import "./styles.css";
import { getLang, LangCode, setLang, t } from "./i18n";
import { CameraId } from "./scene/CameraRig";
import { SceneManager } from "./scene/SceneManager";
import { ProcessHud } from "./ui/ProcessHud";
import { ScannerVisionOverlay } from "./ui/ScannerVisionOverlay";
import { StandbyCellSummary, TwinWsClient } from "./wsClient";

const app = document.getElementById("app")!;
const ws = new TwinWsClient("ws://127.0.0.1:5050/ws/twin");

const savedTheme = (localStorage.getItem("praxis_theme") as "dark" | "light") || "dark";
document.documentElement.setAttribute("data-theme", savedTheme);

let sceneManager: SceneManager | null = null;
let activeProcess: string | null = null;
let activeCam: CameraId = "OVERVIEW";
let hud: ProcessHud | null = null;
let visionOverlay: ScannerVisionOverlay | null = null;
let connected = false;
let standbyRendered = false;

const PROCESS_INFO: Record<string, { titleKey: string; descKey: string; assets: string[]; svg: string }> = {
  FURACAO: {
    titleKey: "cell_fur_title",
    descKey: "cell_fur_desc",
    assets: ["cnc_01", "robot_01", "conveyor_01"],
    svg: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v11"/><path d="m9 10 3 3 3-3"/><rect x="4" y="16" width="16" height="5" rx="1"/></svg>`,
  },
  USINAGEM: {
    titleKey: "cell_usi_title",
    descKey: "cell_usi_desc",
    assets: ["cnc_01", "robot_01", "conveyor_01"],
    svg: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3"/><path d="M12 19v3"/><path d="M2 12h3"/><path d="M19 12h3"/></svg>`,
  },
  ESTAMPAGEM: {
    titleKey: "cell_est_title",
    descKey: "cell_est_desc",
    assets: ["press_01", "robot_01", "conveyor_01"],
    svg: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="4"/><path d="M12 7v7"/><rect x="6" y="14" width="12" height="3"/><path d="M3 21h18"/></svg>`,
  },
};

let standbyCells: StandbyCellSummary[] = [
  { process_type: "FURACAO", primary_asset: "cnc_01", packml_state: "IDLE", work_order_id: null, produced_qty: 0, target_qty: 0, is_running: false },
  { process_type: "USINAGEM", primary_asset: "cnc_01", packml_state: "IDLE", work_order_id: null, produced_qty: 0, target_qty: 0, is_running: false },
  { process_type: "ESTAMPAGEM", primary_asset: "press_01", packml_state: "IDLE", work_order_id: null, produced_qty: 0, target_qty: 0, is_running: false },
];

function currentTheme(): "dark" | "light" {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function renderHeader(): string {
  const isDark = currentTheme() === "dark";
  const webglCount = activeProcess ? "1 / 1 ATIVO" : "0 / 1 STANDBY";
  return `
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 2 21 7v10l-9 5-9-5V7l9-5Z"></path>
            <path d="M12 22V12"></path>
            <path d="m21 7-9 5-9-5"></path>
          </svg>
        </div>
        <div>
          <div class="brand-title">
            PRAXIS
            <span class="brand-tag">DIGITAL TWIN 3D</span>
          </div>
          <div class="brand-sub">${activeProcess ? `${activeProcess}` : t("subtitle_standby")}</div>
        </div>
      </div>

      <div class="row">
        <div class="telemetry-pill">
          <span class="dot ${connected ? "online" : ""}" id="wsDot"></span>
          <span id="wsLabel">${connected ? t("ws_online") : t("ws_offline")}</span>
        </div>
        <div class="telemetry-pill mono ${activeProcess ? "pill-run" : ""}" id="webglPill">
          WEBGL: ${webglCount}
        </div>
      </div>

      <div class="row">
        <select id="langSelect" class="lang-select mono" title="Language / Idioma">
          <option value="en" ${getLang() === "en" ? "selected" : ""}>EN</option>
          <option value="pt-BR" ${getLang() === "pt-BR" ? "selected" : ""}>PT-BR</option>
          <option value="es" ${getLang() === "es" ? "selected" : ""}>ES</option>
          <option value="de" ${getLang() === "de" ? "selected" : ""}>DE</option>
        </select>
        ${activeProcess ? `<button id="backBtn" type="button">${t("exit_scene")}</button>` : ""}
        <button id="themeBtn" type="button">${isDark ? t("theme_dark") : t("theme_light")}</button>
      </div>
    </header>
  `;
}

function bindHeader(): void {
  document.getElementById("langSelect")?.addEventListener("change", (e) => {
    const val = (e.target as HTMLSelectElement).value as LangCode;
    setLang(val);
    if (!activeProcess) mountStandbyShell();
    else {
      const btn = document.getElementById("themeBtn");
      if (btn) btn.textContent = currentTheme() === "dark" ? t("theme_dark") : t("theme_light");
      const back = document.getElementById("backBtn");
      if (back) back.textContent = t("exit_scene");
    }
  });
  document.getElementById("themeBtn")?.addEventListener("click", () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("praxis_theme", next);
    const btn = document.getElementById("themeBtn");
    if (btn) btn.textContent = next === "dark" ? t("theme_dark") : t("theme_light");
    sceneManager?.setTheme(next);
  });
  document.getElementById("backBtn")?.addEventListener("click", () => closeScene());
}

function mountStandbyShell(): void {
  standbyRendered = true;
  app.innerHTML = `
    <div class="ambient-grid"></div>
    <div class="ambient-glow"></div>
    ${renderHeader()}
    <main class="standby-stage">
      <div class="standby-hero">
        <div>
          <span class="eyebrow">${t("hero_eyebrow")}</span>
          <h1>${t("hero_title")}</h1>
          <p class="muted" style="margin:0;max-width:620px;">
            ${t("hero_desc")}
          </p>
        </div>
        <div class="hero-stats">
          <div class="hero-stat-box">
            <span>${t("stat_active")}</span>
            <strong class="mono" id="statActiveCells">0 / 3</strong>
          </div>
          <div class="hero-stat-box">
            <span>${t("stat_produced")}</span>
            <strong class="mono" id="statTotalProduced">0</strong>
          </div>
        </div>
      </div>

      <section class="standby-grid">
        ${standbyCells
          .map((c) => {
            const info = PROCESS_INFO[c.process_type] ?? {
              titleKey: c.process_type,
              descKey: "",
              assets: [c.primary_asset],
              svg: "",
            };
            return `
              <article class="cell-card" data-cell="${c.process_type}">
                <div class="cell-top">
                  <div class="cell-icon">${info.svg}</div>
                  <span class="pill mono" data-badge="${c.process_type}">${t("standby")}</span>
                </div>
                <div>
                  <span class="eyebrow">${c.process_type}</span>
                  <h2 class="cell-title">${t(info.titleKey)}</h2>
                  <p class="cell-desc">${info.descKey ? t(info.descKey) : ""}</p>
                </div>
                <div class="topology-tags">
                  ${info.assets.map((a) => `<span class="topo-tag">${a}</span>`).join("")}
                  <span class="topo-tag" data-pack="${c.process_type}">PACKML: IDLE</span>
                </div>
                <div class="cell-prog-box">
                  <div class="cell-prog-row mono">
                    <span data-op="${c.process_type}">Sem OP ativa</span>
                    <span data-qty="${c.process_type}">0 / 0</span>
                  </div>
                  <div class="prog-track"><div class="prog-fill" data-fill="${c.process_type}"></div></div>
                </div>
                <button class="primary" type="button" data-open="${c.process_type}">
                  ${t("open_3d")}
                </button>
              </article>
            `;
          })
          .join("")}
      </section>
    </main>
  `;
  bindHeader();
  app.querySelectorAll<HTMLButtonElement>("[data-open]").forEach((btn) => {
    btn.addEventListener("click", () => void openScene(btn.dataset.open!));
  });
  patchStandbyValues();
}

function patchStandbyValues(): void {
  if (!standbyRendered || activeProcess) return;

  let runningCount = 0;
  let producedSum = 0;

  for (const c of standbyCells) {
    if (c.is_running) runningCount++;
    producedSum += c.produced_qty;

    const card = app.querySelector<HTMLElement>(`[data-cell="${c.process_type}"]`);
    const badge = app.querySelector<HTMLElement>(`[data-badge="${c.process_type}"]`);
    const pack = app.querySelector<HTMLElement>(`[data-pack="${c.process_type}"]`);
    const op = app.querySelector<HTMLElement>(`[data-op="${c.process_type}"]`);
    const qty = app.querySelector<HTMLElement>(`[data-qty="${c.process_type}"]`);
    const fill = app.querySelector<HTMLElement>(`[data-fill="${c.process_type}"]`);

    card?.classList.toggle("is-running", c.is_running);
    if (badge) {
      badge.textContent = c.is_running ? `${t("in_op")} · ${c.work_order_id ?? ""}` : t("standby");
      badge.className = `pill mono ${c.is_running ? "pill-run" : ""}`;
    }
    if (pack) pack.textContent = `PACKML: ${c.packml_state}`;
    if (op) op.textContent = c.work_order_id ? `${t("order_lbl")} ${c.work_order_id}` : t("awaiting_dcmd");
    if (qty) qty.textContent = `${c.produced_qty} / ${c.target_qty} ${t("pcs")}`;
    if (fill) {
      const pct = c.target_qty > 0 ? Math.min(100, Math.round((c.produced_qty / c.target_qty) * 100)) : 0;
      fill.style.width = `${pct}%`;
    }
  }

  const statActive = document.getElementById("statActiveCells");
  const statProd = document.getElementById("statTotalProduced");
  if (statActive) statActive.textContent = `${runningCount} / ${standbyCells.length}`;
  if (statProd) statProd.textContent = `${producedSum}`;
}

function selectCamera(camId: CameraId): void {
  activeCam = camId;
  sceneManager?.setCamera(camId);
  visionOverlay?.setVisible(camId === "SCANNER");
  document.querySelectorAll<HTMLButtonElement>("[data-cam]").forEach((b) => {
    b.classList.toggle("active", b.dataset.cam === camId);
  });
  const camLbl = document.getElementById("activeCamLabel");
  if (camLbl) camLbl.textContent = `CAM: ${camId}`;
}

async function openScene(processType: string): Promise<void> {
  closeScene(false);
  standbyRendered = false;
  activeProcess = processType;
  activeCam = "OVERVIEW";

  app.innerHTML = `
    ${renderHeader()}
    <div class="viewer-wrap" id="viewerWrap">
      <div class="pipeline-bar" id="pipelineBar">
        <span class="step-node active" data-step="IDLE">IDLE</span>
        <span class="step-node" data-step="LOAD">1 · LOAD</span>
        <span class="step-node" data-step="PROCESS">2 · PROCESS</span>
        <span class="step-node" data-step="UNLOAD">3 · UNLOAD</span>
        <span class="step-node" data-step="SCAN">4 · SCAN CV</span>
      </div>

      <div class="cam-dock">
        <div class="cam-bar">
          <button type="button" class="cam-btn active" data-cam="OVERVIEW"><span class="kbd">1</span> ${t("cam_overview")}</button>
          <button type="button" class="cam-btn" data-cam="INTERNAL"><span class="kbd">2</span> ${t("cam_internal")}</button>
          <button type="button" class="cam-btn" data-cam="ROBOT_WRIST"><span class="kbd">3</span> ${t("cam_robot")}</button>
          <button type="button" class="cam-btn" data-cam="SCANNER"><span class="kbd">4</span> ${t("cam_scanner")}</button>
        </div>
        <div class="viewport-meta mono">
          <span id="fpsCounter">FPS: --</span>
          <span>·</span>
          <span id="activeCamLabel">CAM: OVERVIEW</span>
          <span>·</span>
          <span>WebGLRenderTarget 320×240</span>
        </div>
      </div>
    </div>
  `;
  bindHeader();

  const wrap = document.getElementById("viewerWrap")!;
  visionOverlay = new ScannerVisionOverlay();
  visionOverlay.setVisible(false);
  wrap.appendChild(visionOverlay.element);

  hud = new ProcessHud();
  wrap.appendChild(hud.element);

  sceneManager = new SceneManager(
    wrap,
    processType,
    currentTheme(),
    (visionOut) => {
      hud?.updateVision(visionOut);
    },
    (visionOut) => {
      if (visionOut.from_opencv) {
        ws.sendVisionResult(visionOut.serial_number, visionOut.status, visionOut.defect_code, visionOut.confidence);
      }
    },
    (phase, aspect) => {
      visionOverlay?.setPhase(phase, aspect);
    },
    (fps) => {
      const el = document.getElementById("fpsCounter");
      if (el) el.textContent = `FPS: ${fps}`;
    }
  );
  await sceneManager.init();
  ws.subscribe(processType);

  wrap.querySelectorAll<HTMLButtonElement>("[data-cam]").forEach((btn) => {
    btn.addEventListener("click", () => selectCamera(btn.dataset.cam as CameraId));
  });
}

function closeScene(rerender = true): void {
  if (sceneManager) {
    sceneManager.dispose();
    sceneManager = null;
  }
  hud = null;
  visionOverlay = null;
  activeProcess = null;
  ws.unsubscribe();
  if (rerender) mountStandbyShell();
}

window.addEventListener("keydown", (e) => {
  if (!activeProcess) return;
  if (e.key === "1") selectCamera("OVERVIEW");
  else if (e.key === "2") selectCamera("INTERNAL");
  else if (e.key === "3") selectCamera("ROBOT_WRIST");
  else if (e.key === "4") selectCamera("SCANNER");
  else if (e.key === "Escape") closeScene();
});

ws.onStatus = (ok) => {
  connected = ok;
  const dot = document.getElementById("wsDot");
  const lbl = document.getElementById("wsLabel");
  dot?.classList.toggle("online", ok);
  if (lbl) lbl.textContent = ok ? t("ws_online") : t("ws_offline");
};

ws.onStandby = (cells) => {
  standbyCells = cells;
  if (!activeProcess) {
    if (!standbyRendered) mountStandbyShell();
    else patchStandbyValues();
  }
};

ws.onFrame = (frame) => {
  if (activeProcess === frame.process_type) {
    sceneManager?.applyFrame(frame);
    hud?.update(frame);

    const activeStep = frame.step === "DONE" ? "SCAN" : frame.step;
    document.querySelectorAll<HTMLElement>("#pipelineBar .step-node").forEach((node) => {
      node.classList.toggle("active", node.dataset.step === activeStep);
    });
  }
};

mountStandbyShell();
ws.connect();
