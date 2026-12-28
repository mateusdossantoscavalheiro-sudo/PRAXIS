import { CaptureInspectionOutput } from "../scene/ScannerCapture";

export type VisionScanPhase =
  | { phase: "IDLE" }
  | { phase: "SCANNING"; serialNumber: string; processType: string }
  | { phase: "VERDICT"; output: CaptureInspectionOutput };

/**
 * HUD / Filtro de Visão Computacional exclusivo da Cam 4 (SCANNER).
 * Simula um monitor óptico industrial (estilo Cognex In-Sight / Keyence CV-X):
 * - Retículo técnico, vinheta óptica e telemetria do sensor
 * - Quadrado principal de identificação da peça + varredura a laser durante a análise
 * - Flash VERDE (peça conforme) ou flash VERMELHO + segundo quadrado VERMELHO cravado
 *   exatamente sobre a região física do defeito na peça 3D!
 */
export class ScannerVisionOverlay {
  public readonly element: HTMLElement;
  private visible = false;

  constructor() {
    this.element = document.createElement("div");
    this.element.className = "cv-overlay hidden";
    this.element.innerHTML = `
      <div class="cv-scanlines"></div>
      <div class="cv-vignette"></div>

      <div class="cv-topbar mono">
        <div class="cv-top-left">
          <span class="cv-rec-dot"></span>
          <strong>CAM-04 · COGNEX/OPENCV OPTICAL INSPECTOR</strong>
          <span class="cv-dim">320×240 ROI · ISO-100 · SHUTTER 1/800s</span>
        </div>
        <div class="cv-status-banner" id="cvStatusBanner">AGUARDANDO PEÇA NA ZONA ÓPTICA</div>
      </div>

      <!-- Fiduciais de canto do quadro óptico -->
      <div class="cv-frame-corner tl"></div>
      <div class="cv-frame-corner tr"></div>
      <div class="cv-frame-corner bl"></div>
      <div class="cv-frame-corner br"></div>
      <div class="cv-crosshair"></div>

      <!-- Quadrado 1: Bounding Box de Identificação da Peça -->
      <div class="cv-part-box hidden" id="cvPartBox">
        <div class="cv-box-tag mono" id="cvPartTag">ROI-01 · IDENTIFICANDO PEÇA...</div>
        <div class="cv-laser-bar" id="cvLaserBar"></div>
      </div>

      <!-- Quadrado 2: Bounding Box Vermelho da Anomalia / Defeito Físico -->
      <div class="cv-defect-box hidden" id="cvDefectBox">
        <div class="cv-defect-tag mono" id="cvDefectTag">DEFEITO DETECTADO</div>
      </div>
    `;
  }

  setVisible(show: boolean): void {
    this.visible = show;
    this.element.classList.toggle("hidden", !show);
  }

  setPhase(state: VisionScanPhase, viewportAspect: number): void {
    const banner = this.element.querySelector<HTMLElement>("#cvStatusBanner")!;
    const partBox = this.element.querySelector<HTMLElement>("#cvPartBox")!;
    const partTag = this.element.querySelector<HTMLElement>("#cvPartTag")!;
    const laserBar = this.element.querySelector<HTMLElement>("#cvLaserBar")!;
    const defectBox = this.element.querySelector<HTMLElement>("#cvDefectBox")!;
    const defectTag = this.element.querySelector<HTMLElement>("#cvDefectTag")!;

    this.element.classList.remove("cv-flash-ok", "cv-flash-nok", "cv-is-scanning");

    if (state.phase === "IDLE") {
      banner.textContent = "AGUARDANDO PEÇA NA ZONA ÓPTICA";
      banner.className = "cv-status-banner";
      partBox.classList.add("hidden");
      defectBox.classList.add("hidden");
      return;
    }

    if (state.phase === "SCANNING") {
      this.element.classList.add("cv-is-scanning");
      banner.textContent = `INSPECIONANDO ${state.serialNumber} · VARREDURA GEOMÉTRICA...`;
      banner.className = "cv-status-banner scanning";

      // Caixa inicial centralizada enquanto realiza o lock óptico
      this.positionBox(partBox, [0.22, 0.16, 0.56, 0.68], viewportAspect);
      partBox.className = "cv-part-box scanning";
      partTag.textContent = `ROI-01 · ${state.serialNumber} [ANALISANDO...]`;
      laserBar.classList.remove("hidden");
      defectBox.classList.add("hidden");
      return;
    }

    // phase === "VERDICT"
    const out = state.output;
    const isOk = out.status === "OK";
    laserBar.classList.add("hidden");

    const pBox = out.part_bbox ?? [0.22, 0.16, 0.56, 0.68];
    this.positionBox(partBox, pBox, viewportAspect);

    if (isOk) {
      this.element.classList.add("cv-flash-ok");
      banner.textContent = `✔ PEÇA CONFORME [OK] · CONF ${Math.round(out.confidence * 100)}% · ENVIANDO LAUDO`;
      banner.className = "cv-status-banner ok";
      partBox.className = "cv-part-box ok";
      partTag.textContent = `✔ ${out.serial_number} · APROVADA (${Math.round(out.confidence * 100)}%)`;
      defectBox.classList.add("hidden");
    } else {
      this.element.classList.add("cv-flash-nok");
      const code = out.defect_code ?? "ANOMALIA_GEOMETRICA";
      banner.textContent = `✖ NÃO CONFORME [NOK] · ${code} · REGISTRANDO REPROVAÇÃO`;
      banner.className = "cv-status-banner nok";
      partBox.className = "cv-part-box tracked-nok";
      partTag.textContent = `ROI-01 · ${out.serial_number}`;

      const dBox = out.defect_bbox ?? [0.46, 0.28, 0.26, 0.34];
      this.positionBox(defectBox, dBox, viewportAspect);
      defectBox.className = "cv-defect-box";
      defectTag.textContent = `✖ ${code}`;
    }
  }

  /**
   * Converte coordenadas normalizadas [nx, ny, nw, nh] da captura 4:3 (320x240)
   * para porcentagens exatas na tela independentemente do aspect ratio do monitor.
   */
  private positionBox(el: HTMLElement, bbox: number[], viewportAspect: number): void {
    const [nx, ny, nw, nh] = bbox;
    const captureAspect = 320 / 240;
    const safeAspect = viewportAspect > 0.2 ? viewportAspect : captureAspect;
    const scaleX = captureAspect / safeAspect;

    const cx = nx + nw / 2;
    const screenW = nw * scaleX;
    const screenLeft = 0.5 + (cx - 0.5) * scaleX - screenW / 2;

    el.style.left = `${(screenLeft * 100).toFixed(2)}%`;
    el.style.top = `${(ny * 100).toFixed(2)}%`;
    el.style.width = `${(screenW * 100).toFixed(2)}%`;
    el.style.height = `${(nh * 100).toFixed(2)}%`;
  }
}
