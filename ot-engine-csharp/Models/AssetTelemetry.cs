using System.Text.Json.Serialization;

namespace PraxisOtEngine.Models;

/// <summary>
/// Frame de cinemática (20 Hz) enviado SOMENTE via WebSocket local ao Viewport 3D.
/// Não é publicado no MQTT/MES.
/// </summary>
public sealed class TwinKinematicFrame
{
    [JsonPropertyName("type")]
    public string Type { get; set; } = "KINEMATIC_FRAME";

    [JsonPropertyName("process_type")]
    public string ProcessType { get; set; } = string.Empty;

    [JsonPropertyName("packml_state")]
    public string PackMlState { get; set; } = nameof(Models.PackMlState.IDLE);

    [JsonPropertyName("work_order_id")]
    public string? WorkOrderId { get; set; }

    [JsonPropertyName("serial_number")]
    public string? SerialNumber { get; set; }

    [JsonPropertyName("step")]
    public string Step { get; set; } = "IDLE"; // IDLE, LOAD, PROCESS, UNLOAD, SCAN, DONE

    [JsonPropertyName("step_progress")]
    public double StepProgress { get; set; }

    [JsonPropertyName("part_state")]
    public string PartState { get; set; } = "RAW"; // RAW, MACHINED_OK, DEFECT_*

    [JsonPropertyName("defect_code")]
    public string? DefectCode { get; set; }

    [JsonPropertyName("robot_joints")]
    public double[] RobotJoints { get; set; } = new double[6];

    [JsonPropertyName("tool_position")]
    public double ToolPosition { get; set; }

    [JsonPropertyName("conveyor_pos")]
    public double ConveyorPos { get; set; }

    [JsonPropertyName("metrics")]
    public Dictionary<string, double> Metrics { get; set; } = new();

    [JsonPropertyName("produced_qty")]
    public int ProducedQty { get; set; }

    [JsonPropertyName("target_qty")]
    public int TargetQty { get; set; }

    [JsonPropertyName("timestamp_ms")]
    public long TimestampMs { get; set; } = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
}

/// <summary>
/// Resumo leve enviado a 2 Hz para a tela de Standby do Viewport 3D.
/// </summary>
public sealed class CellStandbySummary
{
    [JsonPropertyName("process_type")]
    public string ProcessType { get; set; } = string.Empty;

    [JsonPropertyName("primary_asset")]
    public string PrimaryAsset { get; set; } = string.Empty;

    [JsonPropertyName("packml_state")]
    public string PackMlState { get; set; } = nameof(Models.PackMlState.IDLE);

    [JsonPropertyName("work_order_id")]
    public string? WorkOrderId { get; set; }

    [JsonPropertyName("produced_qty")]
    public int ProducedQty { get; set; }

    [JsonPropertyName("target_qty")]
    public int TargetQty { get; set; }

    [JsonPropertyName("is_running")]
    public bool IsRunning { get; set; }
}
