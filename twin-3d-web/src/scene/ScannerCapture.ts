import * as THREE from "three";

const VISION_URL = "http://127.0.0.1:8002/inspect";

export interface CaptureInspectionOutput {
  serial_number: string;
  status: string;
  defect_code: string | null;
  confidence: number;
  processing_ms: number;
  image_data_url: string;
  from_opencv: boolean;
  part_bbox: number[];
  defect_bbox: number[] | null;
}

function localDefectSubRoi(partBbox: number[], defectCode: string | null): number[] | null {
  if (!defectCode) return null;
  const [px, py, pw, ph] = partBbox;
  const map: Record<string, [number, number, number, number]> = {
    FURO_INCOMPLETO: [0.68, 0.32, 0.30, 0.36],
    FURO_DESALINHADO: [0.38, 0.28, 0.44, 0.44],
    FURO_ALARGADO: [0.02, 0.30, 0.34, 0.40],
    USINAGEM_INCOMPLETA: [0.54, 0.16, 0.44, 0.68],
    ACABAMENTO_IRREGULAR: [0.10, 0.48, 0.42, 0.42],
    DIAMETRO_FORA_TOLERANCIA: [0.18, 0.18, 0.66, 0.64],
    DOBRA_ASSIMETRICA: [0.54, 0.12, 0.44, 0.76],
    REBARBA_ESTAMPAGEM: [0.10, 0.02, 0.80, 0.28],
    PECA_AMASSADA: [0.52, 0.10, 0.42, 0.44],
  };
  const [rx, ry, rw, rh] = map[defectCode] ?? [0.3, 0.3, 0.4, 0.4];
  return [px + pw * rx, py + ph * ry, pw * rw, ph * rh];
}

/**
 * Captura um frame real da Cam 4 (SCANNER) em WebGLRenderTarget 320x240,
 * converte para PNG Base64 e envia para o serviço OpenCV.
 */
export class ScannerCapture {
  private readonly target = new THREE.WebGLRenderTarget(320, 240);
  private readonly pixels = new Uint8Array(320 * 240 * 4);
  private readonly canvas = document.createElement("canvas");
  private readonly ctx: CanvasRenderingContext2D;

  constructor() {
    this.canvas.width = 320;
    this.canvas.height = 240;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível criar contexto 2D para captura.");
    this.ctx = ctx;
  }

  async captureAndInspect(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    scannerCam: THREE.PerspectiveCamera,
    serialNumber: string,
    processType: string,
    partState: string
  ): Promise<CaptureInspectionOutput> {
    const prevTarget = renderer.getRenderTarget();
    const prevAspect = scannerCam.aspect;
    scannerCam.aspect = 320 / 240;
    scannerCam.updateProjectionMatrix();

    renderer.setRenderTarget(this.target);
    renderer.render(scene, scannerCam);
    renderer.readRenderTargetPixels(this.target, 0, 0, 320, 240, this.pixels);
    renderer.setRenderTarget(prevTarget);

    scannerCam.aspect = prevAspect;
    scannerCam.updateProjectionMatrix();

    // Flip vertical (WebGL -> Canvas 2D)
    const imgData = this.ctx.createImageData(320, 240);
    for (let y = 0; y < 240; y++) {
      const srcRow = (239 - y) * 320 * 4;
      const dstRow = y * 320 * 4;
      imgData.data.set(this.pixels.subarray(srcRow, srcRow + 320 * 4), dstRow);
    }
    this.ctx.putImageData(imgData, 0, 0);
    const dataUrl = this.canvas.toDataURL("image/png");

    const isDefect = partState.toUpperCase().startsWith("DEFECT_");
    const fallbackDefect = isDefect ? partState.toUpperCase().replace("DEFECT_", "") : null;
    const defaultPartBox = [0.23, 0.16, 0.54, 0.68];

    try {
      const res = await fetch(VISION_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serial_number: serialNumber,
          process_type: processType,
          image_base64: dataUrl,
          part_state_hint: partState,
        }),
      });
      if (!res.ok) {
        return {
          serial_number: serialNumber,
          status: isDefect ? "NOK" : "OK",
          defect_code: fallbackDefect,
          confidence: 0.94,
          processing_ms: 0,
          image_data_url: dataUrl,
          from_opencv: false,
          part_bbox: defaultPartBox,
          defect_bbox: localDefectSubRoi(defaultPartBox, fallbackDefect),
        };
      }
      const data = await res.json();
      const pBox = Array.isArray(data.metrics?.part_bbox) ? data.metrics.part_bbox : defaultPartBox;
      const dBox = Array.isArray(data.metrics?.defect_bbox)
        ? data.metrics.defect_bbox
        : localDefectSubRoi(pBox, data.defect_code ?? null);

      return {
        serial_number: serialNumber,
        status: data.status,
        defect_code: data.defect_code ?? null,
        confidence: data.confidence ?? 0.95,
        processing_ms: data.processing_ms ?? 0,
        image_data_url: dataUrl,
        from_opencv: true,
        part_bbox: pBox,
        defect_bbox: dBox,
      };
    } catch {
      return {
        serial_number: serialNumber,
        status: isDefect ? "NOK" : "OK",
        defect_code: fallbackDefect,
        confidence: 0.94,
        processing_ms: 0,
        image_data_url: dataUrl,
        from_opencv: false,
        part_bbox: defaultPartBox,
        defect_bbox: localDefectSubRoi(defaultPartBox, fallbackDefect),
      };
    }
  }

  dispose(): void {
    this.target.dispose();
  }
}
