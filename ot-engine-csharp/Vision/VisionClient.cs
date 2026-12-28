using System.Collections.Concurrent;

namespace PraxisOtEngine.Vision;

public sealed record VisionResult(string Status, string? DefectCode, string VisionMode, double Confidence);

/// <summary>
/// Coordena a validação híbrida: aguarda laudo REAL_OPENCV enviado pelo Twin 3D
/// (via WebSocket/HTTP) por até 500 ms. Se ninguém responder, aplica SYNTHETIC_FALLBACK.
/// </summary>
public sealed class VisionClient
{
    private readonly ConcurrentDictionary<string, TaskCompletionSource<VisionResult>> _pending = new();
    private readonly int _timeoutMs;

    /// <summary>
    /// Retorna true quando há um cliente 3D assistindo ativamente este processo.
    /// Nesse caso estendemos a janela para permitir a inspeção visual + flash do HUD na Cam 4.
    /// Em background (sem 3D aberto), mantém o fallback rápido de 500 ms.
    /// </summary>
    public Func<string, bool>? IsProcessViewed { get; set; }

    public VisionClient(int timeoutMs = 500)
    {
        _timeoutMs = timeoutMs;
    }

    public void SubmitExternalVisionResult(string serialNumber, string status, string? defectCode, double confidence)
    {
        if (_pending.TryRemove(serialNumber, out var tcs))
        {
            tcs.TrySetResult(new VisionResult(status, defectCode, "REAL_OPENCV", confidence));
        }
    }

    public async Task<VisionResult> InspectWithFallbackAsync(
        string serialNumber,
        string processType,
        bool physicalDefectFlag,
        string? simulatedDefectCode)
    {
        var tcs = new TaskCompletionSource<VisionResult>(TaskCreationOptions.RunContinuationsAsynchronously);
        _pending[serialNumber] = tcs;

        var effectiveTimeout = (IsProcessViewed?.Invoke(processType) == true)
            ? Math.Max(_timeoutMs, 3600)
            : _timeoutMs;

        using var cts = new CancellationTokenSource(effectiveTimeout);
        using var reg = cts.Token.Register(() =>
        {
            if (_pending.TryRemove(serialNumber, out var removed))
            {
                removed.TrySetResult(new VisionResult(
                    physicalDefectFlag ? "NOK" : "OK",
                    physicalDefectFlag ? simulatedDefectCode : null,
                    "SYNTHETIC_FALLBACK",
                    physicalDefectFlag ? 0.94 : 0.98));
            }
        });

        return await tcs.Task;
    }
}
