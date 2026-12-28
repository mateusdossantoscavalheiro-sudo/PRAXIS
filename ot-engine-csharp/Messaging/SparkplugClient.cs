using System.Text;
using System.Text.Json;
using MQTTnet;
using MQTTnet.Client;
using MQTTnet.Protocol;
using PraxisOtEngine.Models;

namespace PraxisOtEngine.Messaging;

/// <summary>
/// Cliente MQTT Sparkplug B (JSON codec) com LWT em NDEATH,
/// publicação de NBIRTH/DBIRTH/DDATA e consumo de DCMD.
/// </summary>
public sealed class SparkplugClient : IAsyncDisposable
{
    private readonly IMqttClient _client;
    private readonly string _host;
    private readonly int _port;
    private readonly string _user;
    private readonly string _pass;
    private readonly string _groupId;
    private readonly string _cellId;
    private readonly ILogger<SparkplugClient> _logger;
    private readonly Func<WorkOrderCommand, Task> _onWorkOrder;
    private readonly Func<string, string, Task> _onPackMlCommand;
    private readonly IEnumerable<string> _assets;

    private string NodeTopic(string msgType) => $"spBv1.0/{_groupId}/{msgType}/{_cellId}";
    private string DeviceTopic(string msgType, string deviceId) => $"spBv1.0/{_groupId}/{msgType}/{_cellId}/{deviceId}";

    public SparkplugClient(
        string host,
        int port,
        string user,
        string pass,
        string groupId,
        string cellId,
        IEnumerable<string> assets,
        Func<WorkOrderCommand, Task> onWorkOrder,
        Func<string, string, Task> onPackMlCommand,
        ILogger<SparkplugClient> logger)
    {
        _host = host;
        _port = port;
        _user = user;
        _pass = pass;
        _groupId = groupId;
        _cellId = cellId;
        _assets = assets;
        _onWorkOrder = onWorkOrder;
        _onPackMlCommand = onPackMlCommand;
        _logger = logger;

        _client = new MqttFactory().CreateMqttClient();
        _client.ApplicationMessageReceivedAsync += HandleMessageAsync;
    }

    public async Task ConnectAndPublishBirthsAsync(CancellationToken ct)
    {
        var lwtPayload = JsonSerializer.Serialize(new
        {
            event_type = "NDEATH",
            cell_id = _cellId,
            online = false,
            timestamp = DateTimeOffset.UtcNow.ToString("O")
        });

        var options = new MqttClientOptionsBuilder()
            .WithClientId($"praxis_ot_engine_{_cellId}")
            .WithTcpServer(_host, _port)
            .WithCredentials(_user, _pass)
            .WithCleanSession()
            .WithWillTopic(NodeTopic("NDEATH"))
            .WithWillPayload(lwtPayload)
            .WithWillQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce)
            .WithWillRetain(true)
            .Build();

        await _client.ConnectAsync(options, ct);
        _logger.LogInformation("Conectado ao Mosquitto {Host}:{Port} como '{User}'", _host, _port, _user);

        await _client.SubscribeAsync(new MqttTopicFilterBuilder()
            .WithTopic(DeviceTopic("DCMD", "#"))
            .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce)
            .Build(), ct);

        await PublishRawAsync(NodeTopic("NBIRTH"), new
        {
            event_type = "NBIRTH",
            cell_id = _cellId,
            online = true,
            timestamp = DateTimeOffset.UtcNow.ToString("O")
        }, retain: true);

        foreach (var asset in _assets)
        {
            await PublishRawAsync(DeviceTopic("DBIRTH", asset), new
            {
                event_type = "DBIRTH",
                asset_id = asset,
                packml_state = "IDLE",
                online = true,
                timestamp = DateTimeOffset.UtcNow.ToString("O")
            }, retain: true);
        }

        _logger.LogInformation("NBIRTH e DBIRTH publicados para os ativos: {Assets}", string.Join(", ", _assets));
    }

    public async Task PublishDDataAsync(string deviceId, object payload)
    {
        if (!_client.IsConnected) return;
        await PublishRawAsync(DeviceTopic("DDATA", deviceId), payload, retain: false);
    }

    private async Task PublishRawAsync(string topic, object payload, bool retain)
    {
        var json = JsonSerializer.Serialize(payload);
        var msg = new MqttApplicationMessageBuilder()
            .WithTopic(topic)
            .WithPayload(json)
            .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce)
            .WithRetainFlag(retain)
            .Build();

        await _client.PublishAsync(msg);
    }

    private async Task HandleMessageAsync(MqttApplicationMessageReceivedEventArgs e)
    {
        var topic = e.ApplicationMessage.Topic;
        var payload = e.ApplicationMessage.PayloadSegment.Count > 0
            ? Encoding.UTF8.GetString(e.ApplicationMessage.PayloadSegment)
            : string.Empty;

        var parts = topic.Split('/');
        var deviceId = parts.Length >= 5 ? parts[4] : "controller";

        _logger.LogInformation("DCMD recebido [{DeviceId}]: {Payload}", deviceId, payload);

        try
        {
            using var doc = JsonDocument.Parse(payload);
            var root = doc.RootElement;

            if (deviceId.Equals("controller", StringComparison.OrdinalIgnoreCase) &&
                (root.TryGetProperty("work_order_id", out _) || root.TryGetProperty("process_type", out _)))
            {
                var cmd = JsonSerializer.Deserialize<WorkOrderCommand>(payload);
                if (cmd != null) await _onWorkOrder(cmd);
                return;
            }

            if (root.TryGetProperty("command", out var cmdProp))
            {
                var cmdStr = cmdProp.GetString();
                if (!string.IsNullOrWhiteSpace(cmdStr))
                    await _onPackMlCommand(deviceId, cmdStr);
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Erro ao processar DCMD no tópico {Topic}", topic);
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (_client.IsConnected)
        {
            await _client.DisconnectAsync();
        }
        _client.Dispose();
    }
}
