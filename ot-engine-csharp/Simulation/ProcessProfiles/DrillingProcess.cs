using PraxisOtEngine.Models;

namespace PraxisOtEngine.Simulation.ProcessProfiles;

public sealed class DrillingProcess : IProcessProfile
{
    public string ProcessType => "FURACAO";
    public string PrimaryAssetId => "cnc_01";
    public double ContactDurationSeconds => 3.0;

    private static readonly string[] Defects =
    {
        "FURO_INCOMPLETO",
        "FURO_DESALINHADO",
        "FURO_ALARGADO"
    };

    public string PickDefectCode(Random rng) => Defects[rng.Next(Defects.Length)];

    public Dictionary<string, double> SampleMetrics(
        string step,
        double stepProgress,
        bool isFaulty,
        Dictionary<string, double> recipeParams,
        Random rng)
    {
        var active = step == "PROCESS";
        var baseRpm = recipeParams.GetValueOrDefault("spindle_rpm", 2400.0);
        var baseFeed = recipeParams.GetValueOrDefault("feed_rate_mm_min", 180.0);
        var targetDepth = recipeParams.GetValueOrDefault("z_depth_mm", 12.5);

        return new Dictionary<string, double>
        {
            ["spindle_rpm"] = active ? Math.Round(baseRpm + (rng.NextDouble() - 0.5) * 40.0, 1) : 0.0,
            ["feed_rate_mm_min"] = active ? Math.Round(baseFeed + (rng.NextDouble() - 0.5) * 8.0, 1) : 0.0,
            ["z_depth_mm"] = active ? Math.Round(targetDepth * Math.Min(1.0, stepProgress) * (isFaulty ? 0.65 : 1.0), 2) : 0.0,
            ["motor_current_a"] = active ? Math.Round((isFaulty ? 14.8 : 8.4) + rng.NextDouble() * 1.2, 2) : 0.9,
            ["coolant_flow_lpm"] = active ? Math.Round(6.2 + (rng.NextDouble() - 0.5) * 0.4, 2) : 0.0
        };
    }
}
