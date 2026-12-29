using System.Collections.Concurrent;
using PraxisOtEngine.Models;
using PraxisOtEngine.Simulation.ProcessProfiles;
using PraxisOtEngine.Vision;

namespace PraxisOtEngine.Simulation;

/// <summary>
/// Motor de simulação concorrente para os 3 processos (FURACAO, USINAGEM, ESTAMPAGEM).
/// Executa em background via PeriodicTimer (50 ms = 20 Hz).
/// </summary>
public sealed class CellSimulator
{
    private readonly ConcurrentDictionary<string, ProcessChannel> _channels = new(StringComparer.OrdinalIgnoreCase);
    private readonly VisionClient _visionClient;
    private readonly ILogger<CellSimulator> _logger;
    private readonly Random _rng = new();

    public event Func<string, object, Task>? BusinessEventPublished;
    public event Func<string, TwinKinematicFrame, Task>? KinematicFrameProduced;
    public event Func<List<CellStandbySummary>, Task>? StandbySummaryProduced;

    public CellSimulator(VisionClient visionClient, ILogger<CellSimulator> logger)
    {
        _visionClient = visionClient;
        _logger = logger;

        Register(new DrillingProcess());
        Register(new MachiningProcess());
        Register(new StampingProcess());
    }

    private void Register(IProcessProfile profile)
    {
        _channels[profile.ProcessType] = new ProcessChannel(profile);
    }

    public IEnumerable<string> GetAllAssets() => new[] { "press_01", "cnc_01", "conveyor_01", "robot_01" };

    public void DispatchWorkOrder(WorkOrderCommand cmd)
    {
        var key = string.IsNullOrWhiteSpace(cmd.ProcessType) ? "FURACAO" : cmd.ProcessType.ToUpperInvariant();
        if (!_channels.TryGetValue(key, out var ch))
        {
            _logger.LogWarning("Processo desconhecido recebido: {ProcessType}", cmd.ProcessType);
            return;
        }

        lock (ch.Sync)
        {
            if (ch.ActiveOrder != null && ch.State != PackMlState.IDLE)
            {
                ch.OrderQueue.Enqueue(cmd);
                _logger.LogInformation("OP {WorkOrderId} enfileirada em {ProcessType} (posição {Pos})",
                    cmd.WorkOrderId, key, ch.OrderQueue.Count);
                return;
            }
            StartWorkOrderLocked(ch, cmd);
        }

        _logger.LogInformation("OP {WorkOrderId} despachada para {ProcessType} ({Qty} pcs, fault_rate={FaultRate})",
            cmd.WorkOrderId, key, cmd.TargetQty, cmd.FaultRate);
    }

    private static void StartWorkOrderLocked(ProcessChannel ch, WorkOrderCommand cmd)
    {
        ch.ActiveOrder = cmd;
        ch.ProducedQty = 0;
        ch.OkQty = 0;
        ch.NokQty = 0;
        ch.CurrentSerial = null;
        ch.Step = "IDLE";
        ch.StepElapsed = 0;
        ch.PartState = "RAW";
        ch.CurrentDefectCode = null;
        ch.PhysicalDefectFlag = false;
        ch.TransitionTo(PackMlState.STARTING);
    }

    public void HandlePackMlCommand(string deviceId, string command)
    {
        var upper = command.Trim().ToUpperInvariant();
        foreach (var ch in _channels.Values)
        {
            if (deviceId != "controller" && !string.Equals(ch.Profile.PrimaryAssetId, deviceId, StringComparison.OrdinalIgnoreCase))
                continue;

            lock (ch.Sync)
            {
                switch (upper)
                {
                    case "HOLD" when ch.State == PackMlState.EXECUTE:
                        ch.TransitionTo(PackMlState.HELD);
                        break;
                    case "UNHOLD" when ch.State == PackMlState.HELD:
                        ch.TransitionTo(PackMlState.EXECUTE);
                        break;
                    case "ABORT":
                        ch.TransitionTo(PackMlState.ABORTED);
                        ch.ActiveOrder = null;
                        ch.Step = "IDLE";
                        break;
                    case "RESET" when ch.State is PackMlState.ABORTED or PackMlState.COMPLETE or PackMlState.STOPPED:
                        ch.TransitionTo(PackMlState.IDLE);
                        ch.Step = "IDLE";
                        break;
                    case "START" when ch.State == PackMlState.IDLE && ch.ActiveOrder != null:
                        ch.TransitionTo(PackMlState.STARTING);
                        break;
                }
            }
        }
    }

    public async Task RunLoopAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(50)); // 20 Hz
        var standbyTick = 0;

        while (await timer.WaitForNextTickAsync(ct))
        {
            const double dt = 0.05;
            standbyTick++;

            foreach (var ch in _channels.Values)
            {
                await TickChannelAsync(ch, dt);
            }

            if (standbyTick >= 10) // 2 Hz
            {
                standbyTick = 0;
                var summaries = _channels.Values.Select(ch =>
                {
                    lock (ch.Sync)
                    {
                        return new CellStandbySummary
                        {
                            ProcessType = ch.Profile.ProcessType,
                            PrimaryAsset = ch.Profile.PrimaryAssetId,
                            PackMlState = ch.State.ToString(),
                            WorkOrderId = ch.ActiveOrder?.WorkOrderId,
                            ProducedQty = ch.ProducedQty,
                            TargetQty = ch.ActiveOrder?.TargetQty ?? 0,
                            IsRunning = ch.State is PackMlState.STARTING or PackMlState.EXECUTE or PackMlState.COMPLETING
                        };
                    }
                }).ToList();

                if (StandbySummaryProduced != null)
                    await StandbySummaryProduced.Invoke(summaries);
            }
        }
    }

    private async Task TickChannelAsync(ProcessChannel ch, double dt)
    {
        var eventsToPublish = new List<(string DeviceId, object Payload)>();
        TwinKinematicFrame? frame = null;

        lock (ch.Sync)
        {
            if (ch.PendingStateEvent != null)
            {
                eventsToPublish.Add((ch.Profile.PrimaryAssetId, ch.PendingStateEvent));
                ch.PendingStateEvent = null;
            }

            switch (ch.State)
            {
                case PackMlState.STARTING:
                    ch.StepElapsed += dt;
                    if (ch.StepElapsed >= 0.4)
                    {
                        ch.StepElapsed = 0;
                        ch.TransitionTo(PackMlState.EXECUTE);
                        StartNextUnit(ch);
                    }
                    break;

                case PackMlState.EXECUTE when ch.ActiveOrder != null:
                    ch.StepElapsed += dt;
                    if (ch.Step == "SCAN" && !ch.VisionPending && ch.StepElapsed == dt)
                    {
                        ch.VisionPending = true;
                        _ = ResolveVisionAsync(ch, ch.ActiveOrder);
                    }
                    AdvanceExecuteStep(ch, eventsToPublish);
                    break;

                case PackMlState.HOLDING when ch.ActiveOrder != null && ch.Step == "MICRO_STOP":
                    ch.StepElapsed += dt;
                    AdvanceExecuteStep(ch, eventsToPublish);
                    break;

                case PackMlState.COMPLETING:
                    ch.StepElapsed += dt;
                    if (ch.StepElapsed >= 0.4)
                    {
                        ch.StepElapsed = 0;
                        ch.Step = "IDLE";
                        ch.TransitionTo(PackMlState.IDLE);
                        ch.ActiveOrder = null;
                        if (ch.OrderQueue.Count > 0)
                        {
                            StartWorkOrderLocked(ch, ch.OrderQueue.Dequeue());
                        }
                    }
                    break;
            }

            frame = BuildFrame(ch);
        }

        foreach (var (deviceId, payload) in eventsToPublish)
        {
            if (BusinessEventPublished != null)
                await BusinessEventPublished.Invoke(deviceId, payload);
        }

        if (frame != null && KinematicFrameProduced != null)
            await KinematicFrameProduced.Invoke(ch.Profile.ProcessType, frame);
    }

    // Probabilidade de micro-parada/travamento por etapa e referência de MTBF industrial real (horas).
    private static readonly Dictionary<string, (double Chance, double MinSec, double MaxSec, string MtbfRef, string[] Reasons)> AssetJamProfiles = new()
    {
        ["press_01"]    = (0.055, 1.2, 2.8, "500-2000h",   new[] { "QUEDA_PRESSAO_HIDRAULICA", "SENSOR_MATRIZ_OBSTRUIDO", "EMPERRO_CHAPA" }),
        ["cnc_01"]      = (0.035, 1.0, 2.2, "1000-3000h",  new[] { "TROCA_FERRAMENTA_LENTA", "SOBRECARGA_SPINDLE", "FLUXO_REFRIGERANTE_BAIXO" }),
        ["conveyor_01"] = (0.025, 0.8, 1.8, "2000-5000h",  new[] { "TRAVAMENTO_PECA_SENSOR", "DESLIZAMENTO_CORREIA" }),
        ["robot_01"]    = (0.010, 0.6, 1.4, "8000-15000h", new[] { "INTERLOCK_ZONA_SEGURANCA", "FALHA_SINAL_GARRA" })
    };

    // Taxas base realistas de defeito por processo (benchmarks automotivos:
    // usinagem/furação CNC 3%–8%; estampagem 2%–6%; FPY típico 90%–97%).
    // Aplicadas somente se o comando chegar com FaultRate negativo (ausente);
    // valores explícitos >= 0 enviados pelo MES/NEXUS são sempre respeitados.
    private static readonly Dictionary<string, double> DefaultProcessDefectRates = new()
    {
        ["FURACAO"]    = 0.045, // 4,5% (~1 em 22 peças)
        ["USINAGEM"]   = 0.060, // 6,0% (~1 em 17 peças)
        ["ESTAMPAGEM"] = 0.040  // 4,0% (~1 em 25 peças)
    };

    private void StartNextUnit(ProcessChannel ch)
    {
        ch.UnitSeq++;
        var dateTag = DateTime.UtcNow.ToString("yyyyMMdd");
        ch.CurrentSerial = $"SN-{dateTag}-{ch.Profile.ProcessType[..3]}-{ch.UnitSeq:D4}";
        ch.Step = "LOAD";
        ch.StepElapsed = 0;
        ch.CurrentStepDuration = SampleStepDuration("LOAD", 2.8);
        ch.PartState = "RAW";
        ch.CurrentDefectCode = null;
        var baseRate = DefaultProcessDefectRates.GetValueOrDefault(ch.Profile.ProcessType, 0.045);
        var orderRate = ch.ActiveOrder?.FaultRate ?? baseRate;
        ch.PhysicalDefectFlag = _rng.NextDouble() < (orderRate < 0 ? baseRate : orderRate);
        ch.VisionPending = false;
    }

    private double SampleStepDuration(string step, double nominalSec)
    {
        // Jitter natural de ciclo industrial (-2% a +14%) para variar a Performance do OEE
        var factor = 0.98 + _rng.NextDouble() * 0.16;
        return Math.Round(nominalSec * factor, 3);
    }

    private bool TryTriggerMicroStop(ProcessChannel ch, string assetId, string resumeStep)
    {
        if (!AssetJamProfiles.TryGetValue(assetId, out var prof)) return false;
        if (_rng.NextDouble() >= prof.Chance) return false;

        var dur = prof.MinSec + _rng.NextDouble() * (prof.MaxSec - prof.MinSec);
        ch.MicroStopAssetId = assetId;
        ch.MicroStopDurationSec = Math.Round(dur, 2);
        ch.MicroStopRemainingSec = ch.MicroStopDurationSec;
        ch.MicroStopReason = prof.Reasons[_rng.Next(prof.Reasons.Length)];
        ch.MicroStopMtbfRef = prof.MtbfRef;
        ch.MicroStopResumeStep = resumeStep;
        ch.Step = "MICRO_STOP";
        ch.StepElapsed = 0;
        ch.TransitionTo(PackMlState.HOLDING);
        _logger.LogWarning("Micro-parada em {AssetId} ({Reason}) por {Duration}s [MTBF ref: {Mtbf}]",
            assetId, ch.MicroStopReason, ch.MicroStopDurationSec, ch.MicroStopMtbfRef);
        return true;
    }

    private void AdvanceExecuteStep(ProcessChannel ch, List<(string, object)> events)
    {
        var order = ch.ActiveOrder!;

        if (ch.Step == "MICRO_STOP")
        {
            ch.MicroStopRemainingSec -= 0.05;
            if (ch.MicroStopRemainingSec <= 0)
            {
                events.Add((ch.MicroStopAssetId, new
                {
                    event_type = "STEP_COMPLETED",
                    work_order_id = order.WorkOrderId,
                    serial_number = ch.CurrentSerial,
                    asset_id = ch.MicroStopAssetId,
                    step_name = "MICRO_STOP",
                    duration_ms = (int)(ch.MicroStopDurationSec * 1000),
                    packml_state = PackMlState.EXECUTE.ToString(),
                    summary = new
                    {
                        reason = ch.MicroStopReason,
                        mtbf_ref_hours = ch.MicroStopMtbfRef
                    },
                    timestamp = DateTimeOffset.UtcNow.ToString("O")
                }));
                ch.TransitionTo(PackMlState.EXECUTE);
                ch.Step = ch.MicroStopResumeStep;
                ch.StepElapsed = 0;
            }
            return;
        }

        if (ch.Step == "LOAD")
        {
            if (ch.StepElapsed >= ch.CurrentStepDuration)
            {
                events.Add(("robot_01", new
                {
                    event_type = "STEP_COMPLETED",
                    work_order_id = order.WorkOrderId,
                    serial_number = ch.CurrentSerial,
                    asset_id = "robot_01",
                    step_name = "LOAD",
                    duration_ms = (int)(ch.CurrentStepDuration * 1000),
                    packml_state = ch.State.ToString(),
                    timestamp = DateTimeOffset.UtcNow.ToString("O")
                }));
                ch.CurrentStepDuration = SampleStepDuration("PROCESS", ch.Profile.ContactDurationSeconds);
                if (!TryTriggerMicroStop(ch, "robot_01", "PROCESS"))
                {
                    ch.Step = "PROCESS";
                    ch.StepElapsed = 0;
                }
            }
        }
        else if (ch.Step == "PROCESS")
        {
            if (ch.StepElapsed >= ch.CurrentStepDuration)
            {
                if (ch.PhysicalDefectFlag)
                {
                    ch.CurrentDefectCode = ch.Profile.PickDefectCode(_rng);
                    ch.PartState = $"DEFECT_{ch.CurrentDefectCode}";
                }
                else
                {
                    ch.CurrentDefectCode = null;
                    ch.PartState = "MACHINED_OK";
                }

                events.Add((ch.Profile.PrimaryAssetId, new
                {
                    event_type = "STEP_COMPLETED",
                    work_order_id = order.WorkOrderId,
                    serial_number = ch.CurrentSerial,
                    asset_id = ch.Profile.PrimaryAssetId,
                    step_name = $"PROCESS_{ch.Profile.ProcessType}",
                    duration_ms = (int)(ch.CurrentStepDuration * 1000),
                    packml_state = ch.State.ToString(),
                    summary = ch.Profile.SampleMetrics("PROCESS", 1.0, ch.PhysicalDefectFlag, order.Params, _rng),
                    timestamp = DateTimeOffset.UtcNow.ToString("O")
                }));

                ch.CurrentStepDuration = SampleStepDuration("UNLOAD", 2.6);
                if (!TryTriggerMicroStop(ch, ch.Profile.PrimaryAssetId, "UNLOAD"))
                {
                    ch.Step = "UNLOAD";
                    ch.StepElapsed = 0;
                }
            }
        }
        else if (ch.Step == "UNLOAD")
        {
            if (ch.StepElapsed >= ch.CurrentStepDuration)
            {
                events.Add(("robot_01", new
                {
                    event_type = "STEP_COMPLETED",
                    work_order_id = order.WorkOrderId,
                    serial_number = ch.CurrentSerial,
                    asset_id = "robot_01",
                    step_name = "UNLOAD",
                    duration_ms = (int)(ch.CurrentStepDuration * 1000),
                    packml_state = ch.State.ToString(),
                    timestamp = DateTimeOffset.UtcNow.ToString("O")
                }));
                if (!TryTriggerMicroStop(ch, "conveyor_01", "SCAN"))
                {
                    ch.Step = "SCAN";
                    ch.StepElapsed = 0;
                    ch.VisionPending = true;
                    _ = ResolveVisionAsync(ch, order);
                }
            }
        }
        else if (ch.Step == "SCAN")
        {
            // Aguarda conclusão da visão (OpenCV real ou fallback de 500 ms).
            if (!ch.VisionPending)
            {
                ch.ProducedQty++;
                if (ch.LastVisionStatus == "OK") ch.OkQty++; else ch.NokQty++;

                events.Add(("conveyor_01", new
                {
                    event_type = "UNIT_COMPLETED",
                    work_order_id = order.WorkOrderId,
                    recipe_id = order.RecipeId,
                    process_type = ch.Profile.ProcessType,
                    serial_number = ch.CurrentSerial,
                    status = ch.LastVisionStatus,
                    defect_code = ch.LastVisionDefect,
                    vision_mode = ch.LastVisionMode,
                    produced_qty = ch.ProducedQty,
                    ok_qty = ch.OkQty,
                    nok_qty = ch.NokQty,
                    target_qty = order.TargetQty,
                    packml_state = ch.State.ToString(),
                    summary = new { confidence = ch.LastVisionConfidence, primary_asset = ch.Profile.PrimaryAssetId },
                    timestamp = DateTimeOffset.UtcNow.ToString("O")
                }));

                if (ch.ProducedQty >= order.TargetQty)
                {
                    ch.Step = "DONE";
                    ch.StepElapsed = 0;
                    ch.TransitionTo(PackMlState.COMPLETING);
                }
                else
                {
                    StartNextUnit(ch);
                }
            }
        }
    }

    private async Task ResolveVisionAsync(ProcessChannel ch, WorkOrderCommand order)
    {
        var serial = ch.CurrentSerial ?? "SN-UNKNOWN";
        var result = await _visionClient.InspectWithFallbackAsync(
            serial,
            ch.Profile.ProcessType,
            ch.PhysicalDefectFlag,
            ch.CurrentDefectCode);

        lock (ch.Sync)
        {
            ch.LastVisionStatus = result.Status;
            ch.LastVisionDefect = result.DefectCode;
            ch.LastVisionMode = result.VisionMode;
            ch.LastVisionConfidence = result.Confidence;
            ch.VisionPending = false;
        }
    }

    private TwinKinematicFrame BuildFrame(ProcessChannel ch)
    {
        var duration = ch.Step switch
        {
            "LOAD" => 2.8,
            "PROCESS" => ch.Profile.ContactDurationSeconds,
            "UNLOAD" => 2.6,
            "SCAN" => 2.9,
            _ => 1.0
        };
        var p = Math.Clamp(ch.StepElapsed / duration, 0.0, 1.0);
        var joints = ch.Step switch
        {
            "LOAD" => p < 0.30
                ? new[] { -1.57, 0.55, -0.25, -0.20, 0.22, 0.0 }
                : p < 0.80
                    ? new[] { 3.07, 0.70, -0.32, 0.0, -0.24, 0.0 }
                    : new[] { 3.00, 0.32, -0.45, 0.0, 0.48, 0.0 },
            "UNLOAD" => p < 0.55
                ? new[] { 3.07, 0.70, -0.32, 0.0, -0.24, 0.0 }
                : new[] { 1.74, 0.52, -0.22, -0.25, 0.22, 0.20 },
            _ => new[] { 3.00, 0.32, -0.45, 0.0, 0.48, 0.0 }
        };

        var metrics = ch.Profile.SampleMetrics(
            ch.Step, p, ch.PhysicalDefectFlag,
            ch.ActiveOrder?.Params ?? new Dictionary<string, double>(),
            _rng);

        // Em SCAN, desliza rapidamente até x_global = 1.55 (conveyor_pos = 0.857) e estaciona sob a Cam 4
        var scanConveyorPos = p < 0.18 ? (0.50 + (p / 0.18) * 0.357) : 0.857;

        return new TwinKinematicFrame
        {
            ProcessType = ch.Profile.ProcessType,
            PackMlState = ch.State.ToString(),
            WorkOrderId = ch.ActiveOrder?.WorkOrderId,
            SerialNumber = ch.CurrentSerial,
            Step = ch.Step,
            StepProgress = Math.Round(p, 3),
            PartState = ch.PartState,
            DefectCode = ch.CurrentDefectCode,
            RobotJoints = joints,
            ToolPosition = ch.Step == "PROCESS" ? Math.Round(Math.Sin(p * Math.PI), 3) : 0.0,
            ConveyorPos = ch.Step == "SCAN" ? Math.Round(scanConveyorPos, 3) : ch.Step == "LOAD" ? Math.Round(p * 0.3, 3) : 0.0,
            Metrics = metrics,
            ProducedQty = ch.ProducedQty,
            TargetQty = ch.ActiveOrder?.TargetQty ?? 0
        };
    }

    private sealed class ProcessChannel(IProcessProfile profile)
    {
        public object Sync { get; } = new();
        public IProcessProfile Profile { get; } = profile;
        public PackMlState State { get; private set; } = PackMlState.IDLE;
        public WorkOrderCommand? ActiveOrder { get; set; }
        public Queue<WorkOrderCommand> OrderQueue { get; } = new();
        public string Step { get; set; } = "IDLE";
        public double StepElapsed { get; set; }
        public double CurrentStepDuration { get; set; } = 1.0;
        public string MicroStopAssetId { get; set; } = "";
        public double MicroStopDurationSec { get; set; }
        public double MicroStopRemainingSec { get; set; }
        public string MicroStopReason { get; set; } = "";
        public string MicroStopMtbfRef { get; set; } = "";
        public string MicroStopResumeStep { get; set; } = "PROCESS";
        public string? CurrentSerial { get; set; }
        public string PartState { get; set; } = "RAW";
        public string? CurrentDefectCode { get; set; }
        public bool PhysicalDefectFlag { get; set; }
        public int UnitSeq { get; set; }
        public int ProducedQty { get; set; }
        public int OkQty { get; set; }
        public int NokQty { get; set; }
        public bool VisionPending { get; set; }
        public string LastVisionStatus { get; set; } = "OK";
        public string? LastVisionDefect { get; set; }
        public string LastVisionMode { get; set; } = "SYNTHETIC_FALLBACK";
        public double LastVisionConfidence { get; set; } = 0.99;
        public object? PendingStateEvent { get; set; }

        public void TransitionTo(PackMlState next)
        {
            if (State == next) return;
            var prev = State;
            State = next;
            PendingStateEvent = new
            {
                event_type = "PACKML_STATE",
                asset_id = Profile.PrimaryAssetId,
                process_type = Profile.ProcessType,
                work_order_id = ActiveOrder?.WorkOrderId,
                prev_state = prev.ToString(),
                packml_state = next.ToString(),
                timestamp = DateTimeOffset.UtcNow.ToString("O")
            };
        }
    }
}
