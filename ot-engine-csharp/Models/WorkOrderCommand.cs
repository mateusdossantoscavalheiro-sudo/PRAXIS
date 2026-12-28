using System.Text.Json.Serialization;

namespace PraxisOtEngine.Models;

public sealed class WorkOrderCommand
{
    [JsonPropertyName("command")]
    public string Command { get; set; } = "DISPATCH_OP";

    [JsonPropertyName("work_order_id")]
    public string WorkOrderId { get; set; } = string.Empty;

    [JsonPropertyName("recipe_id")]
    public string RecipeId { get; set; } = string.Empty;

    [JsonPropertyName("process_type")]
    public string ProcessType { get; set; } = "FURACAO";

    [JsonPropertyName("target_qty")]
    public int TargetQty { get; set; } = 1;

    [JsonPropertyName("fault_rate")]
    public double FaultRate { get; set; } = 0.0;

    [JsonPropertyName("params")]
    public Dictionary<string, double> Params { get; set; } = new();
}

public sealed class PackMlCommand
{
    [JsonPropertyName("command")]
    public string Command { get; set; } = string.Empty; // START, HOLD, UNHOLD, RESET, ABORT
}
