using PraxisOtEngine.Messaging;
using PraxisOtEngine.Simulation;
using PraxisOtEngine.Vision;

// Carrega .env da raiz do repositório (se existir) para execução nativa sem Docker
LoadDotEnv();

var builder = WebApplication.CreateBuilder(args);

var wsHost = Environment.GetEnvironmentVariable("OT_WS_HOST") ?? "127.0.0.1";
var wsPort = Environment.GetEnvironmentVariable("OT_WS_PORT") ?? "5050";
builder.WebHost.UseUrls($"http://{wsHost}:{wsPort}");

var visionTimeout = int.TryParse(Environment.GetEnvironmentVariable("VISION_TIMEOUT_MS"), out var vt) ? vt : 500;
builder.Services.AddSingleton(_ => new VisionClient(visionTimeout));
builder.Services.AddSingleton<CellSimulator>();
builder.Services.AddSingleton<TwinWebSocketHub>();

var app = builder.Build();
app.UseWebSockets();

var simulator = app.Services.GetRequiredService<CellSimulator>();
var wsHub = app.Services.GetRequiredService<TwinWebSocketHub>();
var visionClient = app.Services.GetRequiredService<VisionClient>();
visionClient.IsProcessViewed = wsHub.HasSubscriberForProcess;
var logger = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger<SparkplugClient>();

var mqttHost = Environment.GetEnvironmentVariable("MQTT_HOST") ?? "127.0.0.1";
var mqttPort = int.TryParse(Environment.GetEnvironmentVariable("MQTT_PORT"), out var mp) ? mp : 1884;
var mqttUser = Environment.GetEnvironmentVariable("MQTT_OT_USER") ?? "praxis_ot_engine";
var mqttPass = Environment.GetEnvironmentVariable("MQTT_OT_PASS") ?? "";
var groupId = Environment.GetEnvironmentVariable("MQTT_GROUP_ID") ?? "viraldi_estamparia";
var cellId = Environment.GetEnvironmentVariable("MQTT_CELL_ID") ?? "praxis_cell_01";

await using var sparkplug = new SparkplugClient(
    mqttHost, mqttPort, mqttUser, mqttPass, groupId, cellId,
    simulator.GetAllAssets(),
    cmd =>
    {
        simulator.DispatchWorkOrder(cmd);
        return Task.CompletedTask;
    },
    (deviceId, command) =>
    {
        simulator.HandlePackMlCommand(deviceId, command);
        return Task.CompletedTask;
    },
    logger);

simulator.BusinessEventPublished += (deviceId, payload) => sparkplug.PublishDDataAsync(deviceId, payload);
simulator.KinematicFrameProduced += (processType, frame) => wsHub.BroadcastKinematicFrameAsync(processType, frame);
simulator.StandbySummaryProduced += summaries => wsHub.BroadcastStandbyAsync(summaries);

app.MapGet("/health", () => Results.Ok(new { status = "ok", cell_id = cellId }));

app.Map("/ws/twin", async ctx =>
{
    if (!ctx.WebSockets.IsWebSocketRequest)
    {
        ctx.Response.StatusCode = 400;
        return;
    }
    using var socket = await ctx.WebSockets.AcceptWebSocketAsync();
    await wsHub.HandleClientAsync(socket, ctx.RequestAborted);
});

app.MapPost("/api/vision-result", (VisionResultDto dto) =>
{
    visionClient.SubmitExternalVisionResult(dto.serial_number, dto.status, dto.defect_code, dto.confidence);
    return Results.Ok(new { accepted = true });
});

var cts = new CancellationTokenSource();
app.Lifetime.ApplicationStopping.Register(() => cts.Cancel());

try
{
    await sparkplug.ConnectAndPublishBirthsAsync(cts.Token);
}
catch (Exception ex)
{
    logger.LogError(ex, "Falha ao conectar ao Mosquitto em {Host}:{Port}. Verifique se o broker está rodando.", mqttHost, mqttPort);
}

var simTask = Task.Run(() => simulator.RunLoopAsync(cts.Token), cts.Token);
await app.RunAsync();
cts.Cancel();
try { await simTask; } catch (OperationCanceledException) { }

static void LoadDotEnv()
{
    var candidates = new[] { ".env", Path.Combine("..", ".env") };
    foreach (var path in candidates)
    {
        if (!File.Exists(path)) continue;
        foreach (var line in File.ReadAllLines(path))
        {
            var trimmed = line.Trim();
            if (string.IsNullOrEmpty(trimmed) || trimmed.StartsWith('#')) continue;
            var idx = trimmed.IndexOf('=');
            if (idx <= 0) continue;
            var key = trimmed[..idx].Trim();
            var value = trimmed[(idx + 1)..].Trim();
            if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(key)))
                Environment.SetEnvironmentVariable(key, value);
        }
        break;
    }
}

public sealed record VisionResultDto(string serial_number, string status, string? defect_code, double confidence);
