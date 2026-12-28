namespace PraxisOtEngine.Models;

/// <summary>
/// Estados padrão PackML (ISA-TR88.00.02) simplificados para a célula PRAXIS.
/// </summary>
public enum PackMlState
{
    IDLE,
    STARTING,
    EXECUTE,
    HOLDING,
    HELD,
    UNHOLDING,
    COMPLETING,
    COMPLETE,
    ABORTING,
    ABORTED,
    CLEARING,
    STOPPING,
    STOPPED
}
