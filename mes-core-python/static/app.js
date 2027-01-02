const root = document.documentElement;
const themeBtn = document.getElementById("themeToggle");
const loginView = document.getElementById("loginView");
const dashView = document.getElementById("dashView");
const userBadge = document.getElementById("userBadge");
const userAvatar = document.getElementById("userAvatar");
const userLabel = document.getElementById("userLabel");
const logoutBtn = document.getElementById("logoutBtn");
const mqttDot = document.getElementById("mqttDot");
const mqttText = document.getElementById("mqttText");
const plantClock = document.getElementById("plantClock");
const toastContainer = document.getElementById("toastContainer");

const CIRCUMFERENCE = 2 * Math.PI * 32; // r = 32 -> 201.06

let pollTimer = null;
let cachedRecipes = [];
let cachedOrders = [];
let cachedUnits = [];
let woFilter = "ALL";
let snStatusFilter = "ALL";
let rawJsonVisible = false;
let localRegistrationEnabled = false;
let authMode = "login"; // "login" | "register" | "delete"

/* THEME PERSISTENCE */
const savedTheme = localStorage.getItem("praxis_theme") || "dark";
root.setAttribute("data-theme", savedTheme);
function syncThemeLabel() {
  const isDark = root.getAttribute("data-theme") === "dark";
  themeBtn.textContent = isDark ? t("theme_dark") : t("theme_light");
}
syncThemeLabel();

const ASSET_LABELS = {
  en: {
    press_01: "Stamping Press 01",
    cnc_01: "CNC Center 01",
    conveyor_01: "Conveyor + Scanner 01",
    robot_01: "6-Axis Robot Arm 01",
  },
  "pt-BR": {
    press_01: "Prensa Estampadeira 01",
    cnc_01: "Centro CNC 01",
    conveyor_01: "Esteira + Scanner 01",
    robot_01: "Braço Robótico 6 Eixos 01",
  },
  es: {
    press_01: "Prensa Estampadora 01",
    cnc_01: "Centro CNC 01",
    conveyor_01: "Cinta + Escáner 01",
    robot_01: "Brazo Robótico 6 Ejes 01",
  },
  de: {
    press_01: "Stanzpresse 01",
    cnc_01: "CNC-Zentrum 01",
    conveyor_01: "Förderband + Scanner 01",
    robot_01: "6-Achs-Roboterarm 01",
  },
};

function assetDisplayName(assetId, fallback) {
  return (ASSET_LABELS[currentLang] && ASSET_LABELS[currentLang][assetId]) || fallback;
}

/* LANGUAGE SELECTOR (EN / PT-BR / ES / DE) */
const langSelect = document.getElementById("langSelect");
if (langSelect) {
  langSelect.value = currentLang;
  langSelect.addEventListener("change", () => {
    setLang(langSelect.value);
    syncThemeLabel();
    syncTogglePassLabel();
    renderAuthModeUI();
    updateFaultBadge();
    if (cachedOrders.length) renderWorkOrders(cachedOrders);
    if (cachedUnits.length) renderRecentUnits(cachedUnits);
    if (!dashView.classList.contains("hidden")) loadDashboard();
  });
}
applyI18n();

themeBtn.addEventListener("click", () => {
  const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
  root.setAttribute("data-theme", next);
  localStorage.setItem("praxis_theme", next);
  syncThemeLabel();
});

/* LIVE PLANT CLOCK */
function updateClock() {
  const now = new Date();
  plantClock.textContent = now.toLocaleTimeString("pt-BR", { hour12: false }) + " BRT";
}
updateClock();
setInterval(updateClock, 1000);

/* TOAST NOTIFICATIONS */
function showToast(message, type = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateX(14px)";
    el.style.transition = "all 0.2s ease";
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

/* PASSWORD SHOW/HIDE */
function syncTogglePassLabel() {
  const inp = document.getElementById("loginPass");
  const btn = document.getElementById("togglePassBtn");
  if (!inp || !btn) return;
  btn.textContent = inp.type === "password" ? t("show") : t("hide");
}
document.getElementById("togglePassBtn").addEventListener("click", () => {
  const inp = document.getElementById("loginPass");
  inp.type = inp.type === "password" ? "text" : "password";
  syncTogglePassLabel();
});

/* LOGIN / CREATE / DELETE ACCOUNT MODE TABS (LOOPBACK ONLY) */
function renderAuthModeUI() {
  const tabs = document.getElementById("authModeTabs");
  const roleField = document.getElementById("authRoleField");
  const localNote = document.getElementById("authLocalNote");
  const eyebrow = document.getElementById("authPanelEyebrow");
  const title = document.getElementById("authPanelTitle");
  const sub = document.getElementById("authPanelSub");
  const passInput = document.getElementById("loginPass");
  const submitBtn = document.getElementById("loginSubmitBtn");
  const submitLabel = document.getElementById("loginSubmitLabel");
  if (!tabs || !eyebrow || !title || !sub || !submitBtn || !submitLabel) return;

  if (!localRegistrationEnabled) {
    authMode = "login";
  }
  tabs.classList.toggle("hidden", !localRegistrationEnabled);
  document.querySelectorAll(".auth-mode-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.authMode === authMode);
  });

  if (authMode === "register" && localRegistrationEnabled) {
    eyebrow.textContent = t("auth_register_eyebrow");
    title.textContent = t("auth_register_title");
    sub.textContent = t("auth_register_desc");
    roleField.classList.remove("hidden");
    localNote.classList.remove("hidden");
    passInput.setAttribute("autocomplete", "new-password");
    submitLabel.textContent = t("auth_register_btn");
    submitBtn.className = "btn btn-primary btn-block";
  } else if (authMode === "delete" && localRegistrationEnabled) {
    eyebrow.textContent = t("auth_delete_eyebrow");
    title.textContent = t("auth_delete_title");
    sub.textContent = t("auth_delete_desc");
    roleField.classList.add("hidden");
    localNote.classList.remove("hidden");
    passInput.setAttribute("autocomplete", "current-password");
    submitLabel.textContent = t("auth_delete_btn");
    submitBtn.className = "btn btn-danger btn-block";
  } else {
    eyebrow.textContent = t("auth_panel_eyebrow");
    title.textContent = t("auth_login_title");
    sub.innerHTML = "";
    const span = document.createElement("span");
    span.textContent = t("auth_login_sub") + " ";
    const link = document.createElement("a");
    link.href = "/local-admin";
    link.className = "inline-link";
    link.textContent = "/local-admin";
    sub.appendChild(span);
    sub.appendChild(link);
    sub.appendChild(document.createTextNode("."));
    roleField.classList.add("hidden");
    localNote.classList.add("hidden");
    passInput.setAttribute("autocomplete", "current-password");
    submitLabel.textContent = t("btn_login");
    submitBtn.className = "btn btn-primary btn-block";
  }
}

document.querySelectorAll(".auth-mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    authMode = btn.dataset.authMode || "login";
    document.getElementById("loginError").classList.add("hidden");
    renderAuthModeUI();
  });
});

/* AUTHENTICATION */
async function checkAuth() {
  try {
    const res = await fetch("/api/auth/me");
    const data = await res.json();
    localRegistrationEnabled = Boolean(data.local_registration_enabled);
    if (data.authenticated) {
      loginView.classList.add("hidden");
      dashView.classList.remove("hidden");
      userBadge.classList.remove("hidden");
      logoutBtn.classList.remove("hidden");
      userAvatar.textContent = data.username.slice(0, 2).toUpperCase();
      userLabel.textContent = `${data.username} · ${data.role.toUpperCase()}`;
      await loadDashboard();
      clearInterval(pollTimer);
      pollTimer = setInterval(loadDashboard, 2000);
    } else {
      loginView.classList.remove("hidden");
      dashView.classList.add("hidden");
      userBadge.classList.add("hidden");
      logoutBtn.classList.add("hidden");
      renderAuthModeUI();
      clearInterval(pollTimer);
    }
  } catch {
    mqttDot.classList.remove("online");
    mqttText.textContent = "MES API · OFFLINE";
  }
}

document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errBox = document.getElementById("loginError");
  const btn = document.getElementById("loginSubmitBtn");
  const username = document.getElementById("loginUser").value.trim();
  const password = document.getElementById("loginPass").value;
  errBox.classList.add("hidden");

  if (authMode === "delete" && localRegistrationEnabled) {
    if (!confirm(`${t("auth_delete_confirm")} '${username}'?`)) return;
  }

  btn.disabled = true;
  try {
    let endpoint = "/api/auth/login";
    let payload = { username, password };
    if (authMode === "register" && localRegistrationEnabled) {
      endpoint = "/api/auth/register";
      payload = {
        username,
        password,
        role: document.getElementById("authRoleSelect").value,
      };
    } else if (authMode === "delete" && localRegistrationEnabled) {
      endpoint = "/api/auth/delete-self";
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      errBox.className = "status-banner err";
      errBox.textContent = data.detail || t("auth_err_generic");
      errBox.classList.remove("hidden");
      return;
    }

    if (authMode === "register" && localRegistrationEnabled) {
      document.getElementById("loginPass").value = "";
      errBox.className = "status-banner ok";
      errBox.textContent = `${t("auth_register_ok")} '${data.username}' (${data.role}).`;
      errBox.classList.remove("hidden");
      showToast(`${t("auth_register_ok")} ${data.username}`, "ok");
      return;
    }

    if (authMode === "delete" && localRegistrationEnabled) {
      document.getElementById("loginPass").value = "";
      errBox.className = "status-banner ok";
      errBox.textContent = `${t("auth_delete_ok")} '${data.username}'.`;
      errBox.classList.remove("hidden");
      showToast(`${t("auth_delete_ok")} ${data.username}`, "ok");
      return;
    }

    e.target.reset();
    showToast("Sessão operacional iniciada.", "ok");
    await checkAuth();
  } catch {
    errBox.className = "status-banner err";
    errBox.textContent = t("auth_err_network");
    errBox.classList.remove("hidden");
  } finally {
    btn.disabled = false;
  }
});

logoutBtn.addEventListener("click", async () => {
  await fetch("/api/auth/logout", { method: "POST" });
  showToast("Sessão encerrada.");
  checkAuth();
});

/* PACKML COMMANDS */
async function sendPackMl(assetId, command) {
  const res = await fetch(`/api/assets/${assetId}/command`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ command }),
  });
  if (res.ok) {
    showToast(`Comando ${command} enviado para ${assetId}`, "ok");
    loadDashboard();
  } else {
    showToast(`Falha ao enviar ${command} para ${assetId}`, "err");
  }
}
window.sendPackMl = sendPackMl;

/* GAUGE HELPER */
function setGauge(id, pct) {
  const el = document.getElementById(id);
  if (!el) return;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = CIRCUMFERENCE * (1 - clamped / 100);
  el.style.strokeDashoffset = offset.toFixed(2);
}

function assetSvg(assetType) {
  if (assetType === "ROBOT") {
    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4"/><circle cx="12" cy="8" r="2"/><path d="M12 10v5l4 3"/><path d="M7 21h10"/></svg>`;
  }
  if (assetType === "PRESS") {
    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="4"/><path d="M12 7v7"/><rect x="7" y="14" width="10" height="3"/><path d="M3 21h18"/></svg>`;
  }
  if (assetType === "CONVEYOR") {
    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="11" width="20" height="6" rx="3"/><circle cx="6" cy="14" r="1"/><circle cx="12" cy="14" r="1"/><circle cx="18" cy="14" r="1"/></svg>`;
  }
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v8"/><path d="M15 4v8"/><path d="M7 16h10"/></svg>`;
}

function packmlPillClass(state) {
  if (state === "EXECUTE" || state === "STARTING" || state === "COMPLETING") return "pill-run";
  if (state === "HELD" || state === "HOLDING") return "pill-warn";
  if (state === "ABORTED" || state === "STOPPED") return "pill-err";
  return "";
}

/* SMOOTH IN-PLACE ASSETS RENDER */
function renderAssets(assets) {
  const container = document.getElementById("assetsList");
  const onlineCount = assets.filter((a) => a.is_online).length;
  document.getElementById("assetsSummaryPill").textContent = `${onlineCount} / ${assets.length} ONLINE`;

  if (container.children.length !== assets.length) {
    container.innerHTML = assets.map((a) => `
      <div class="asset-card" data-asset-card="${a.asset_id}">
        <div class="asset-left">
          <div class="asset-icon">${assetSvg(a.asset_type)}</div>
          <div>
            <div class="asset-title-row">
              <strong class="mono">${a.asset_id}</strong>
              <span class="pill" data-asset-online="${a.asset_id}"></span>
              <span class="pill mono" data-asset-state="${a.asset_id}"></span>
            </div>
            <div class="asset-name">${a.display_name}</div>
          </div>
        </div>
        <div class="packml-controls">
          <button type="button" class="cmd-btn" onclick="sendPackMl('${a.asset_id}','HOLD')">HOLD</button>
          <button type="button" class="cmd-btn" onclick="sendPackMl('${a.asset_id}','UNHOLD')">UNHOLD</button>
          <button type="button" class="cmd-btn danger" onclick="sendPackMl('${a.asset_id}','ABORT')">ABORT</button>
          <button type="button" class="cmd-btn" onclick="sendPackMl('${a.asset_id}','RESET')">RESET</button>
        </div>
      </div>
    `).join("");
  }

  for (const a of assets) {
    const card = container.querySelector(`[data-asset-card="${a.asset_id}"]`);
    const onlineEl = container.querySelector(`[data-asset-online="${a.asset_id}"]`);
    const stateEl = container.querySelector(`[data-asset-state="${a.asset_id}"]`);
    if (!card || !onlineEl || !stateEl) continue;

    card.classList.toggle("is-executing", a.packml_state === "EXECUTE");
    onlineEl.textContent = a.is_online ? "ONLINE" : "OFFLINE";
    onlineEl.className = `pill ${a.is_online ? "pill-ok" : "pill-err"}`;

    stateEl.textContent = a.packml_state;
    stateEl.className = `pill mono ${packmlPillClass(a.packml_state)}`;

    const nameEl = card.querySelector(".asset-name");
    if (nameEl) nameEl.textContent = assetDisplayName(a.asset_id, a.display_name);
  }
}

/* RECIPE PARAMS PREVIEW */
function updateRecipePreview() {
  const sel = document.getElementById("recipeSelect");
  const box = document.getElementById("recipeParamsPreview");
  const recipe = cachedRecipes.find((r) => r.recipe_id === sel.value);
  if (!recipe) {
    box.innerHTML = "";
    return;
  }
  let params = {};
  try { params = JSON.parse(recipe.params_json); } catch {}
  const tags = Object.entries(params)
    .map(([k, v]) => `<span class="param-tag"><span>${k}:</span><strong>${v}</strong></span>`)
    .join("");
  box.innerHTML = `<span class="param-tag"><span>ativo:</span><strong>${recipe.target_asset}</strong></span>${tags}`;
}

document.getElementById("recipeSelect").addEventListener("change", () => {
  updateRecipePreview();
  if (!faultUserOverridden) {
    const defaults = { "REC-FUR-01": 0.045, "REC-USI-01": 0.06, "REC-EST-01": 0.04 };
    const sel = document.getElementById("recipeSelect").value;
    faultRange.value = String(defaults[sel] ?? 0.045);
    updateFaultBadge();
  }
});

/* QUANTITY PRESET CHIPS & FAULT SLIDER */
document.querySelectorAll("[data-qty]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.getElementById("targetQtyInput").value = btn.dataset.qty;
    document.querySelectorAll("[data-qty]").forEach((b) => b.classList.toggle("active", b === btn));
  });
});

let faultUserOverridden = false;
const faultRange = document.getElementById("faultRange");
const faultBadge = document.getElementById("faultBadge");
function updateFaultBadge() {
  const pct = Number((Number(faultRange.value) * 100).toFixed(1));
  if (pct === 0) {
    faultBadge.textContent = `0% · ${t("nominal")}`;
    faultBadge.className = "pill mono pill-ok";
  } else if (pct <= 10) {
    faultBadge.textContent = `${pct}% · ${t("nominal")}`;
    faultBadge.className = "pill mono pill-ok";
  } else if (pct <= 35) {
    faultBadge.textContent = `${pct}% · ${t("moderate")}`;
    faultBadge.className = "pill mono pill-warn";
  } else {
    faultBadge.textContent = `${pct}% · ${t("critical")}`;
    faultBadge.className = "pill mono pill-err";
  }
}
faultRange.addEventListener("input", () => {
  faultUserOverridden = true;
  updateFaultBadge();
});

/* WORK ORDERS FILTER & TABLE */
document.querySelectorAll("#woFilterTabs .tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    woFilter = btn.dataset.filter;
    document.querySelectorAll("#woFilterTabs .tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderWorkOrders(cachedOrders);
  });
});

function renderWorkOrders(orders) {
  const tbody = document.getElementById("woTable");
  const filtered = orders.filter((w) => {
    if (woFilter === "QUEUED") return w.status === "QUEUED" || w.status === "CREATED";
    if (woFilter === "RUNNING") return w.status === "RUNNING" || w.status === "DISPATCHED" || w.status === "HOLDING" || w.status === "HELD";
    if (woFilter === "COMPLETED") return w.status === "COMPLETED";
    return true;
  });

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="muted" style="text-align:center;padding:20px;">${t("no_orders")}</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map((w) => {
    const pct = w.target_qty > 0 ? Math.min(100, Math.round((w.produced_qty / w.target_qty) * 100)) : 0;
    const statusPill = w.status === "COMPLETED"
      ? "pill-ok"
      : (w.status === "RUNNING" || w.status === "DISPATCHED")
        ? "pill-run"
        : (w.status === "QUEUED" || w.status === "SHORT_CLOSED" || w.status === "HOLDING" || w.status === "HELD")
          ? "pill-warn"
          : w.status === "ABORTED" ? "pill-err" : "";

    const canDelete = (w.status === "QUEUED" || w.status === "CREATED") && (w.produced_qty || 0) === 0;
    const canClose = ["DISPATCHED", "RUNNING", "HOLDING", "HELD"].includes(w.status);

    let actionsHtml = `<span class="muted mono" style="font-size:11px;">—</span>`;
    if (canDelete) {
      actionsHtml = `<button type="button" class="cmd-btn danger" onclick="deleteWorkOrder('${w.work_order_id}')">${t("btn_delete")}</button>`;
    } else if (canClose) {
      actionsHtml = `<button type="button" class="cmd-btn danger" onclick="closeWorkOrder('${w.work_order_id}')">${t("btn_close")}</button>`;
    }

    const reasonHtml = w.close_reason
      ? `<div class="muted" style="font-size:10.5px;margin-top:3px;" title="${w.close_reason}">${t("reason_prefix")}: ${w.close_reason}</div>`
      : "";

    return `
      <tr>
        <td class="mono"><strong>${w.work_order_id}</strong></td>
        <td class="mono">${w.recipe_id}</td>
        <td class="prog-cell">
          <div class="prog-top mono">
            <span>${w.produced_qty} / ${w.target_qty} pçs</span>
            <span>${pct}%</span>
          </div>
          <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
        </td>
        <td>
          <div class="qual-split">
            <span class="q-ok">${w.ok_qty} OK</span>
            <span class="muted">/</span>
            <span class="q-nok">${w.nok_qty} NOK</span>
          </div>
        </td>
        <td class="mono">${Number(((w.fault_rate || 0) * 100).toFixed(1))}%</td>
        <td><span class="pill mono ${statusPill}">${w.status}</span>${reasonHtml}</td>
        <td>${w.created_by}</td>
        <td>${actionsHtml}</td>
      </tr>
    `;
  }).join("");
}

async function deleteWorkOrder(woId) {
  if (!confirm(`Excluir a ordem ${woId} da fila? (Permitido apenas com 0 peças produzidas)`)) return;
  const res = await fetch(`/api/work-orders/${encodeURIComponent(woId)}`, { method: "DELETE" });
  const data = await res.json();
  if (res.ok) {
    showToast(`Ordem ${woId} removida da fila.`, "ok");
    await loadDashboard();
  } else {
    showToast(data.detail || "Não foi possível excluir a OP.", "err");
  }
}
window.deleteWorkOrder = deleteWorkOrder;

async function closeWorkOrder(woId) {
  const reason = prompt(
    `Encerrar ${woId} parcialmente (SHORT_CLOSED).\nInforme o motivo obrigatório (ex.: TROCA_PRIORIDADE, FALTA_MATERIAL, ERRO_OPERADOR):`,
    "TROCA_DE_PRIORIDADE"
  );
  if (!reason) return;
  const res = await fetch(`/api/work-orders/${encodeURIComponent(woId)}/close`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "SHORT_CLOSED", reason }),
  });
  const data = await res.json();
  if (res.ok) {
    const extra = data.promoted_next ? ` · Próxima iniciada: ${data.promoted_next}` : "";
    showToast(`Ordem ${woId} encerrada (${reason})${extra}`, "ok");
    await loadDashboard();
  } else {
    showToast(data.detail || "Falha ao encerrar OP.", "err");
  }
}
window.closeWorkOrder = closeWorkOrder;

/* RECENT SERIAL UNITS DROPDOWN SELECTOR */
function renderRecentUnits(units) {
  cachedUnits = units || [];
  const select = document.getElementById("recentUnitsSelect");
  if (!select) return;

  const filtered = cachedUnits.filter((u) => {
    if (snStatusFilter === "OK") return u.final_status === "OK";
    if (snStatusFilter === "NOK") return u.final_status !== "OK";
    return true;
  });

  if (!filtered.length) {
    select.innerHTML = `<option value="">${cachedUnits.length ? t("no_part_filter") : t("waiting_parts")}</option>`;
    return;
  }

  const currentVal = select.value;
  select.innerHTML =
    `<option value="">— ${t("select_recent")} (${filtered.length}) —</option>` +
    filtered
      .map((u) => {
        const modeTag = u.vision_mode === "REAL_OPENCV" ? "CV" : "SYN";
        const defect = u.defect_code ? ` · ${u.defect_code}` : "";
        return `<option value="${u.serial_number}">${u.serial_number}  [${u.final_status}${defect} · ${modeTag}]</option>`;
      })
      .join("");

  if (currentVal && filtered.some((u) => u.serial_number === currentVal)) {
    select.value = currentVal;
  }
}

document.getElementById("recentUnitsSelect").addEventListener("change", (e) => {
  const sn = e.target.value;
  if (sn) inspectSerial(sn);
});

document.querySelectorAll("#snStatusFilters [data-snfilter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    snStatusFilter = btn.dataset.snfilter;
    document.querySelectorAll("#snStatusFilters [data-snfilter]").forEach((b) => b.classList.toggle("active", b === btn));
    renderRecentUnits(cachedUnits);
  });
});

/* DASHBOARD POLLING */
async function loadDashboard() {
  const res = await fetch("/api/dashboard");
  if (res.status === 401) return checkAuth();
  const d = await res.json();

  mqttDot.classList.toggle("online", !!d.mqtt_connected);
  mqttText.textContent = d.mqtt_connected ? t("mqtt_online") : t("mqtt_offline");

  const o = d.oee;
  document.getElementById("kpiOeeVal").textContent = `${o.oee}%`;
  document.getElementById("kpiAvailVal").textContent = `${o.availability}%`;
  const onlineAssets = d.assets.filter((a) => a.is_online).length;
  document.getElementById("kpiAvailSub").textContent = `${onlineAssets}/${d.assets.length} ${t("online_of")}`;
  document.getElementById("kpiPerfVal").textContent = `${o.performance}%`;
  document.getElementById("kpiQualVal").textContent = `${o.quality}%`;
  document.getElementById("kpiQualSub").textContent = `${o.ok} OK · ${o.nok} NOK (${o.produced} total)`;

  setGauge("gaugeOee", o.oee);
  setGauge("gaugeAvail", o.availability);
  setGauge("gaugePerf", o.performance);
  setGauge("gaugeQual", o.quality);
  const gQual = document.getElementById("gaugeQual");
  gQual.style.stroke = o.quality >= 85 ? "var(--ok)" : o.quality >= 60 ? "var(--warn)" : "var(--err)";

  renderAssets(d.assets);

  cachedRecipes = d.recipes;
  const select = document.getElementById("recipeSelect");
  if (!select.options.length && d.recipes.length) {
    select.innerHTML = d.recipes
      .map((r) => `<option value="${r.recipe_id}">${r.recipe_id} — ${r.process_type}</option>`)
      .join("");
    updateRecipePreview();
  }

  cachedOrders = d.work_orders;
  renderWorkOrders(d.work_orders);
  renderRecentUnits(d.recent_units || []);
}

/* DISPATCH NEW WORK ORDER */
document.getElementById("woForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("dispatchBtn");
  btn.disabled = true;
  const fd = new FormData(e.target);
  const body = {
    recipe_id: fd.get("recipe_id"),
    target_qty: Number(fd.get("target_qty")),
    fault_rate: Number(fd.get("fault_rate")),
  };
  try {
    const res = await fetch("/api/work-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (res.ok) {
      const msg = data.status === "QUEUED"
        ? `Ordem ${data.work_order_id} adicionada à FILA (aguardando ${data.queued_behind}).`
        : `Ordem ${data.work_order_id} despachada via Sparkplug B!`;
      showToast(msg, "ok");
      await loadDashboard();
    } else {
      showToast(data.detail || "Erro ao criar Ordem de Produção.", "err");
    }
  } finally {
    btn.disabled = false;
  }
});

/* VISUAL GENEALOGY INSPECTOR */
async function inspectSerial(sn) {
  const clean = sn.trim();
  if (!clean) return;
  document.getElementById("genInput").value = clean;

  const visual = document.getElementById("genVisual");
  const rawBox = document.getElementById("genResult");
  const rawBtn = document.getElementById("toggleRawJsonBtn");

  const res = await fetch(`/api/genealogy/${encodeURIComponent(clean)}`);
  const data = await res.json();

  if (!res.ok) {
    visual.innerHTML = `<div class="status-banner err">${data.detail || "Número de série não localizado."}</div>`;
    rawBox.classList.add("hidden");
    rawBtn.classList.add("hidden");
    return;
  }

  rawBox.textContent = JSON.stringify(data, null, 2);
  rawBtn.classList.remove("hidden");

  const u = data.unit;
  const events = data.events || [];
  const isOk = u && u.final_status === "OK";

  const passportHtml = u ? `
    <div class="passport-grid">
      <div class="passport-item">
        <span>${t("pass_sn")}</span>
        <strong class="mono">${u.serial_number}</strong>
      </div>
      <div class="passport-item">
        <span>${t("pass_wo")}</span>
        <strong class="mono">${u.work_order_id}</strong>
      </div>
      <div class="passport-item">
        <span>${t("pass_verdict")}</span>
        <span class="pill mono ${isOk ? "pill-ok" : "pill-err"}">${u.final_status}${u.defect_code ? ` · ${u.defect_code}` : ""}</span>
      </div>
      <div class="passport-item">
        <span>${t("pass_vision")}</span>
        <span class="pill mono ${u.vision_mode === "REAL_OPENCV" ? "pill-run" : ""}">${u.vision_mode}</span>
      </div>
      <div class="passport-item">
        <span>${t("pass_done")}</span>
        <strong class="mono" style="font-size:11.5px;">${new Date(u.completed_at).toLocaleTimeString("pt-BR", { hour12: false })}</strong>
      </div>
    </div>
  ` : "";

  const timelineHtml = events.length ? `
    <div class="timeline">
      ${events.map((ev) => {
        let summary = {};
        try { summary = JSON.parse(ev.summary_json || "{}"); } catch {}
        const metricChips = Object.entries(summary)
          .map(([k, v]) => `<span class="param-tag"><span>${k}:</span><strong>${v}</strong></span>`)
          .join("");
        const timeStr = ev.event_at ? new Date(ev.event_at).toLocaleTimeString("pt-BR", { hour12: false }) : "";
        return `
          <div class="tl-node">
            <div class="tl-head">
              <div>
                <strong class="mono">${ev.step_name}</strong>
                <span class="pill mono" style="margin-left:8px;">${ev.asset_id}</span>
              </div>
              <div class="mono muted" style="font-size:11.5px;">${ev.duration_ms} ms · ${timeStr}</div>
            </div>
            ${metricChips ? `<div class="tl-metrics">${metricChips}</div>` : ""}
          </div>
        `;
      }).join("")}
    </div>
  ` : `<div class="empty-state">Nenhum evento intermediário registrado para este SN.</div>`;

  visual.innerHTML = passportHtml + timelineHtml;
}
window.inspectSerial = inspectSerial;

document.getElementById("genForm").addEventListener("submit", (e) => {
  e.preventDefault();
  inspectSerial(document.getElementById("genInput").value);
});

document.getElementById("toggleRawJsonBtn").addEventListener("click", (e) => {
  rawJsonVisible = !rawJsonVisible;
  document.getElementById("genResult").classList.toggle("hidden", !rawJsonVisible);
  e.target.textContent = rawJsonVisible ? t("btn_hide_json") : t("btn_raw_json");
});

checkAuth();
