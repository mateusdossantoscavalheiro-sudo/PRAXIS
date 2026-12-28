using PraxisOtEngine.Models;

namespace PraxisOtEngine.Simulation.ProcessProfiles;

public sealed class MachiningProcess : IProcessProfile
{
    public string ProcessType => "USINAGEM";
    public string PrimaryAssetId => "cnc_01";
    public double ContactDurationSeconds => 3.2;

    private static readonly string[] Defects =
    {
        "USINAGEM_INCOMPLETA",
        "ACABAMENTO_IRREGULAR",
        "DIAMETRO_FORA_TOLERANCIA"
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
        var baseChuck = recipeParams.GetValueOrDefault("chuck_rpm", 1800.0);
        var baseSpeed = recipeParams.GetValueOrDefault("cutting_speed_m_min", 210.0);

        return new Dictionary<string, double>
        {
            ["chuck_rpm"] = active ? Math.Round(baseChuck + (rng.NextDouble() - 0.5) * 30.0, 1) : 0.0,
            ["cutting_speed_m_min"] = active ? Math.Round(baseSpeed + (rng.NextDouble() - 0.5) * 6.0, 1) : 0.0,
            ["spindle_load_pct"] = active ? Math.Round((isFaulty ? 92.0 : 58.0) + rng.NextDouble() * 4.0, 1) : 2.0,
            ["tool_temp_c"] = active ? Math.Round((isFaulty ? 86.0 : 52.0) + stepProgress * 8.0, 1) : 26.0,
            ["vibration_mm_s"] = active ? Math.Round((isFaulty ? 6.8 : 1.9) + rng.NextDouble() * 0.5, 2) : 0.2
        };
    }
}
