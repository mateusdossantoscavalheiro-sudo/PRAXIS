using PraxisOtEngine.Models;

namespace PraxisOtEngine.Simulation.ProcessProfiles;

public sealed class StampingProcess : IProcessProfile
{
    public string ProcessType => "ESTAMPAGEM";
    public string PrimaryAssetId => "press_01";
    public double ContactDurationSeconds => 2.4;

    private static readonly string[] Defects =
    {
        "DOBRA_ASSIMETRICA",
        "REBARBA_ESTAMPAGEM",
        "PECA_AMASSADA"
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
        var baseForce = recipeParams.GetValueOrDefault("press_force_kn", 450.0);
        var basePressure = recipeParams.GetValueOrDefault("hydraulic_pressure_bar", 185.0);
        var stroke = active ? Math.Sin(stepProgress * Math.PI) * 140.0 : 0.0;

        return new Dictionary<string, double>
        {
            ["press_force_kn"] = active ? Math.Round(baseForce * Math.Sin(stepProgress * Math.PI) * (isFaulty ? 0.72 : 1.0), 1) : 0.0,
            ["stroke_position_mm"] = Math.Round(stroke, 1),
            ["hydraulic_pressure_bar"] = active ? Math.Round((isFaulty ? basePressure * 0.74 : basePressure) + (rng.NextDouble() - 0.5) * 4.0, 1) : 18.0,
            ["die_temp_c"] = active ? Math.Round(44.0 + stepProgress * 6.0 + (isFaulty ? 12.0 : 0.0), 1) : 28.0,
            ["cycle_time_s"] = Math.Round(ContactDurationSeconds, 2)
        };
    }
}
