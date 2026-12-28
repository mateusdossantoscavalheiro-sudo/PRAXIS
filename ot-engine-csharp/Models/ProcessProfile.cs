namespace PraxisOtEngine.Models;

/// <summary>
/// Contrato de cada perfil de processo industrial da célula PRAXIS.
/// </summary>
public interface IProcessProfile
{
    string ProcessType { get; }
    string PrimaryAssetId { get; }
    double ContactDurationSeconds { get; }
    string PickDefectCode(Random rng);
    Dictionary<string, double> SampleMetrics(
        string step,
        double stepProgress,
        bool isFaulty,
        Dictionary<string, double> recipeParams,
        Random rng);
}
