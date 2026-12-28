import { CaptureInspectionOutput } from "../scene/ScannerCapture";
import { KinematicFrame } from "../wsClient";

interface MetricMeta {
  label: string;
  unit: string;
  max: number;
}

const METRIC_META: Record<string, MetricMeta> = {
  spindle_rpm: { label: "Rotação do Spindle", unit: "RPM", max: 3200 },
  feed_rate_mm_min: { label: "Avanço Linear", unit: "mm/min", max: 300 },
  z_depth_mm: { label: "Profundidade Eixo Z", unit: "mm", max: 20 },
  motor_current_a: { label: "Corrente do Motor", unit: "A", max: 20 },
  coolant_flow_lpm: { label: "Fluido Refrigerante", unit: "L/min", max: 10 },
  chuck_rpm: { label: "Rotação da Placa", unit: "RPM", max: 2600 },
  cutting_speed_m_min: { label: "Velocidade de Corte", unit: "m/min", max: 300 },
  spindle_load_pct: { label: "Carga do Eixo", unit: "%", max: 100 },
  tool_temp_c: { label: "Temp. da Ferramenta", unit: "°C", max: 110 },
  vibration_mm_s: { label: "Vibração RMS", unit: "mm/s", max: 10 },
  press_force_kn: { label: "Força de Prensagem", unit: "kN", max: 600 },
  stroke_position_mm: { label: "Curso do Martelo", unit: "mm", max: 160 },
  hydraulic_pressure_bar: { label: "Pressão Hidráulica", unit: "bar", max: 240 },
  die_temp_c: { label: "Temp. da Matriz", unit: "°C", max: 90 },
  cycle_time_s: { label: "Tempo Nominal", unit: "s", max: 6 },
};

export class ProcessHud {
  public readonly element: HTMLElement;
  private initialized = false;
  private collapsed = false;
  private lastStepKey = "";
  private logs: string[] = [];

  constructor() {
    this.element = document.createElement("aside");
    this.element.className = "hud-drawer";
    this.renderShell();
  }

  private renderShell(): void {
    this.element.innerHTML = `
      <div class="hud-header">
        <div>
          <span class="eyebrow">TELEMETRIA OT · 20 HZ</span>
          <div class="hud-title-row">
            <strong id="hudProc">PROCESSO</strong>
            <span class="pill mono" id="hudPackMl">IDLE</span>
          </div>
        </div>
        <button type="button" class="hud-collapse-btn" id="hudCollapseBtn" title="Recolher / Expandir HUD">−</button>
      </div>

      <div class="hud-body" id="hudBody">
        <div class="hud-grid-2">
          <div class="hud-stat">
            <span>ORDEM ATIVA</span>
            <strong class="mono" id="hudWo">—</strong>
          </div>
          <div class="hud-stat">
            <span>LOTE</span>
            <strong class="mono" id="hudLot">0 / 0</strong>
          </div>
          <div class="hud-stat">
            <span>NÚMERO DE SÉRIE</span>
            <strong class="mono" id="hudSn" style="font-size:11px;">—</strong>
          </div>
          <div class="hud-stat">
            <span>MALHA 3D</span>
            <strong class="mono" id="hudPart">RAW</strong>
          </div>
        </div>

        <div class="hud-section">
          <div class="hud-sec-title">
            <span>CINEMÁTICA DO ROBÔ (6 EIXOS)</span>
            <span class="mono" id="hudStepLabel">IDLE · 0%</span>
          </div>
          <div class="joints-strip mono" id="hudJoints">
            <span>J1: 0°</span><span>J2: 0°</span><span>J3: 0°</span>
          </div>
        </div>

        <div class="hud-section">
          <div class="hud-sec-title">
            <span>VARIÁVEIS FÍSICAS DO PROCESSO</span>
          </div>
          <div id="hudMetrics" class="metrics-stack">
            <div class="muted" style="font-size:12px;">Aguardando stream do Motor C#...</div>
          </div>
        </div>

        <div class="hud-section">
          <div class="hud-sec-title">
            <span>INSPEÇÃO ÓPTICA · CAM 4 (320×240)</span>
            <span class="pill mono" id="hudVisionMode">STANDBY</span>
          </div>
          <div class="vision-box">
            <div class="vision-thumb" id="hudVisionThumb">
              <span class="muted mono" style="font-size:10px;">SEM CAPTURA</span>
            </div>
            <div class="vision-meta">
              <div class="mono" id="hudVisionVerdict" style="font-weight:700;">Aguardando SCAN</div>
              <div class="muted mono" id="hudVisionDetail" style="font-size:11px;">WebGLRenderTarget pronto</div>
              <div class="muted mono" id="hudVisionSn" style="font-size:10.5px;">—</div>
            </div>
          </div>
        </div>

        <div class="hud-section">
          <div class="hud-sec-title"><span>LOG DE SENSORES &amp; TRANSIÇÕES</span></div>
          <div class="sensor-log mono" id="hudLog"></div>
        </div>
      </div>
    `;

    this.element.querySelector("#hudCollapseBtn")?.addEventListener("click", () => {
      this.collapsed = !this.collapsed;
      this.element.classList.toggle("collapsed", this.collapsed);
      const btn = this.element.querySelector("#hudCollapseBtn");
      if (btn) btn.textContent = this.collapsed ? "+" : "−";
    });
  }

  update(frame: KinematicFrame): void {
    const q = <T extends HTMLElement>(sel: string) => this.element.querySelector<T>(sel);

    const procEl = q("#hudProc");
    const packEl = q("#hudPackMl");
    if (procEl) procEl.textContent = frame.process_type;
    if (packEl) {
      packEl.textContent = frame.packml_state;
      packEl.className = `pill mono ${
        frame.packml_state === "EXECUTE" ? "pill-run" : frame.packml_state === "HELD" ? "pill-warn" : ""
      }`;
    }

    const woEl = q("#hudWo");
    const lotEl = q("#hudLot");
    const snEl = q("#hudSn");
    const partEl = q("#hudPart");
    if (woEl) woEl.textContent = frame.work_order_id ?? "STANDBY";
    if (lotEl) lotEl.textContent = `${frame.produced_qty} / ${frame.target_qty}`;
    if (snEl) snEl.textContent = frame.serial_number ?? "—";
    if (partEl) {
      partEl.textContent = frame.part_state;
      partEl.style.color = frame.part_state.startsWith("DEFECT")
        ? "var(--err)"
        : frame.part_state === "MACHINED_OK"
          ? "var(--ok)"
          : "var(--text)";
    }

    const stepLbl = q("#hudStepLabel");
    if (stepLbl) stepLbl.textContent = `${frame.step} · ${Math.round(frame.step_progress * 100)}%`;

    const jointsEl = q("#hudJoints");
    if (jointsEl) {
      const deg = frame.robot_joints.slice(0, 3).map((r) => Math.round((r * 180) / Math.PI));
      jointsEl.innerHTML = `<span>J1 ${deg[0] ?? 0}°</span><span>J2 ${deg[1] ?? 0}°</span><span>J3 ${deg[2] ?? 0}°</span><span>Z ${Math.round(frame.tool_position * 100)}%</span>`;
    }

    const metricsWrap = q("#hudMetrics");
    if (metricsWrap) {
      const entries = Object.entries(frame.metrics);
      if (!this.initialized || metricsWrap.children.length !== entries.length) {
        this.initialized = true;
        metricsWrap.innerHTML = entries
          .map(([k]) => {
            const meta = METRIC_META[k] ?? { label: k, unit: "", max: 100 };
            return `
              <div class="metric-row" data-mkey="${k}">
                <div class="metric-top">
                  <span>${meta.label}</span>
                  <strong class="mono" data-mval="${k}">0 ${meta.unit}</strong>
                </div>
                <div class="metric-bar"><div class="metric-fill" data-mfill="${k}"></div></div>
              </div>
            `;
          })
          .join("");
      }

      for (const [k, v] of entries) {
        const meta = METRIC_META[k] ?? { label: k, unit: "", max: 100 };
        const valEl = metricsWrap.querySelector<HTMLElement>(`[data-mval="${k}"]`);
        const fillEl = metricsWrap.querySelector<HTMLElement>(`[data-mfill="${k}"]`);
        if (valEl) valEl.textContent = `${v} ${meta.unit}`;
        if (fillEl) {
          const pct = Math.max(0, Math.min(100, (v / meta.max) * 100));
          fillEl.style.width = `${pct.toFixed(1)}%`;
        }
      }
    }

    const stepKey = `${frame.serial_number ?? "IDLE"}:${frame.step}`;
    if (stepKey !== this.lastStepKey && frame.step !== "IDLE") {
      this.lastStepKey = stepKey;
      const ts = new Date().toLocaleTimeString("pt-BR", { hour12: false });
      this.logs.unshift(`[${ts}] ${frame.serial_number ?? "CELL"} → ${frame.step}`);
      if (this.logs.length > 5) this.logs.pop();
      const logEl = q("#hudLog");
      if (logEl) logEl.innerHTML = this.logs.map((l) => `<div>${l}</div>`).join("");
    }
  }

  updateVision(out: CaptureInspectionOutput): void {
    const q = <T extends HTMLElement>(sel: string) => this.element.querySelector<T>(sel);
    const thumb = q("#hudVisionThumb");
    const mode = q("#hudVisionMode");
    const verdict = q("#hudVisionVerdict");
    const detail = q("#hudVisionDetail");
    const sn = q("#hudVisionSn");

    if (thumb) {
      thumb.innerHTML = `<img src="${out.image_data_url}" alt="Cam 4 Capture" />`;
    }
    if (sn) sn.textContent = out.serial_number;

    if (out.from_opencv) {
      if (mode) {
        mode.textContent = "REAL_OPENCV";
        mode.className = "pill mono pill-run";
      }
      if (verdict) {
        verdict.textContent = out.status === "OK" ? "APROVADA (OK)" : `REPROVADA (${out.defect_code ?? "NOK"})`;
        verdict.style.color = out.status === "OK" ? "var(--ok)" : "var(--err)";
      }
      if (detail) {
        detail.textContent = `Conf: ${Math.round(out.confidence * 100)}% · ${out.processing_ms} ms`;
      }
    } else {
      if (mode) {
        mode.textContent = "SYNTHETIC_FALLBACK";
        mode.className = "pill mono pill-warn";
      }
      if (verdict) {
        verdict.textContent = "Fallback OT Engine";
        verdict.style.color = "var(--warn)";
      }
      if (detail) {
        detail.textContent = "Serviço OpenCV (:8002) offline";
      }
    }
  }
}
