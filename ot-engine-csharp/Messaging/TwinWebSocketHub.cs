using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using PraxisOtEngine.Models;
using PraxisOtEngine.Vision;

namespace PraxisOtEngine.Messaging;

/// <summary>
/// Hub WebSocket (/ws/twin) que envia:
/// - Resumo de Standby (2 Hz) para todos os clientes conectados.
/// - Frames de cinemática (20 Hz) SOMENTE da célula que o cliente assinar.
/// </summary>
public sealed class TwinWebSocketHub
{
    private sealed class ClientSession(WebSocket socket)
    {
        public WebSocket Socket { get; } = socket;
        public string? SubscribedProcess { get; set; }
        public SemaphoreSlim SendLock { get; } = new(1, 1);
    }

    private readonly ConcurrentDictionary<Guid, ClientSession> _clients = new();
    private readonly VisionClient _visionClient;
    private readonly ILogger<TwinWebSocketHub> _logger;

    public TwinWebSocketHub(VisionClient visionClient, ILogger<TwinWebSocketHub> logger)
    {
        _visionClient = visionClient;
        _logger = logger;
    }

    public bool HasSubscriberForProcess(string processType) =>
        _clients.Values.Any(s =>
            s.Socket.State == System.Net.WebSockets.WebSocketState.Open &&
            string.Equals(s.SubscribedProcess, processType, StringComparison.OrdinalIgnoreCase));

    public async Task HandleClientAsync(WebSocket socket, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        var session = new ClientSession(socket);
        _clients[id] = session;
        _logger.LogInformation("Cliente 3D conectado ao WebSocket: {ClientId}", id);

        var buffer = new byte[4096];
        try
        {
            while (socket.State == WebSocketState.Open && !ct.IsCancellationRequested)
            {
                var result = await socket.ReceiveAsync(buffer, ct);
                if (result.MessageType == WebSocketMessageType.Close) break;

                var text = Encoding.UTF8.GetString(buffer, 0, result.Count);
                HandleClientMessage(session, text);
            }
        }
        catch (OperationCanceledException) { }
        catch (WebSocketException) { }
        finally
        {
            _clients.TryRemove(id, out _);
            if (socket.State == WebSocketState.Open)
                await socket.CloseAsync(WebSocketCloseStatus.NormalClosure, "closed", CancellationToken.None);
            _logger.LogInformation("Cliente 3D desconectado: {ClientId}", id);
        }
    }

    private void HandleClientMessage(ClientSession session, string text)
    {
        try
        {
            using var doc = JsonDocument.Parse(text);
            var root = doc.RootElement;
            if (!root.TryGetProperty("type", out var typeProp)) return;

            var type = typeProp.GetString();
            if (type == "SUBSCRIBE")
            {
                session.SubscribedProcess = root.TryGetProperty("process_type", out var p)
                    ? p.GetString()?.ToUpperInvariant()
                    : null;
            }
            else if (type == "UNSUBSCRIBE")
            {
                session.SubscribedProcess = null;
            }
            else if (type == "VISION_RESULT")
            {
                var serial = root.GetProperty("serial_number").GetString() ?? "";
                var status = root.GetProperty("status").GetString() ?? "NOK";
                var defect = root.TryGetProperty("defect_code", out var d) ? d.GetString() : null;
                var conf = root.TryGetProperty("confidence", out var c) ? c.GetDouble() : 0.9;
                _visionClient.SubmitExternalVisionResult(serial, status, defect, conf);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Mensagem WebSocket inválida: {Text}", text);
        }
    }

    public async Task BroadcastStandbyAsync(List<CellStandbySummary> summaries)
    {
        if (_clients.IsEmpty) return;
        var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new
        {
            type = "STANDBY_SUMMARY",
            cells = summaries
        }));

        foreach (var session in _clients.Values)
        {
            await SendSafeAsync(session, bytes);
        }
    }

    public async Task BroadcastKinematicFrameAsync(string processType, TwinKinematicFrame frame)
    {
        if (_clients.IsEmpty) return;
        byte[]? bytes = null;

        foreach (var session in _clients.Values)
        {
            if (!string.Equals(session.SubscribedProcess, processType, StringComparison.OrdinalIgnoreCase))
                continue;

            bytes ??= Encoding.UTF8.GetBytes(JsonSerializer.Serialize(frame));
            await SendSafeAsync(session, bytes);
        }
    }

    private static async Task SendSafeAsync(ClientSession session, byte[] bytes)
    {
        if (session.Socket.State != WebSocketState.Open) return;
        if (!await session.SendLock.WaitAsync(0)) return;
        try
        {
            await session.Socket.SendAsync(bytes, WebSocketMessageType.Text, true, CancellationToken.None);
        }
        catch { }
        finally
        {
            session.SendLock.Release();
        }
    }
}
