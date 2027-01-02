import json
import os
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

# Carrega .env da raiz do repositório
load_dotenv(Path(__file__).parent.parent / ".env")

from auth import (
    SESSION_COOKIE_NAME,
    VALID_ROLES,
    WRITE_ROLES,
    check_rate_limit,
    clear_rate_limit,
    create_session_token,
    hash_password,
    is_local_request,
    read_session,
    require_local_only,
    verify_password,
)
from database import get_conn, init_db, utc_now
from mqtt_bridge import MqttBridge

mqtt_bridge = MqttBridge()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    mqtt_bridge.start()
    yield
    mqtt_bridge.stop()


app = FastAPI(title="PRAXIS MES Core", lifespan=lifespan)

STATIC_DIR = Path(__file__).parent / "static"
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


class LoginRequest(BaseModel):
    username: str
    password: str


class RegisterRequest(BaseModel):
    username: str
    password: str
    role: str = "operator"


class PublicRegisterRequest(BaseModel):
    username: str
    password: str
    role: str = "viewer"


class DeleteSelfRequest(BaseModel):
    username: str
    password: str


def _resolve_active_session(request: Request) -> dict | None:
    """
    Valida o cookie assinado E confirma que a conta ainda existe no SQLite
    (revogação imediata quando um usuário é excluído, mesmo se o mesmo username for recriado).
    """
    session = read_session(request)
    if not session:
        return None
    username = session.get("username")
    if not username:
        return None
    uid = session.get("uid")
    conn = get_conn()
    try:
        if uid is not None:
            row = conn.execute(
                "SELECT id, username, role FROM users WHERE id = ? AND username = ?",
                (uid, username),
            ).fetchone()
        else:
            row = conn.execute(
                "SELECT id, username, role FROM users WHERE username = ?",
                (username,),
            ).fetchone()
    finally:
        conn.close()
    if not row:
        return None
    return {"username": row["username"], "role": row["role"], "uid": row["id"]}


def require_session(request: Request) -> dict:
    session = _resolve_active_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Autenticação obrigatória.")
    return session


def require_write_role(session: dict = Depends(require_session)) -> dict:
    if session["role"] not in WRITE_ROLES:
        raise HTTPException(
            status_code=403,
            detail="Perfil somente leitura (viewer). Ação requer operator ou admin.",
        )
    return session


def _create_account(username: str, password: str, role: str) -> dict:
    clean_user = username.strip()
    clean_role = role.strip().lower()
    if len(clean_user) < 3:
        raise HTTPException(status_code=400, detail="Usuário deve ter pelo menos 3 caracteres.")
    if len(password) < 6:
        raise HTTPException(status_code=400, detail="Senha deve ter pelo menos 6 caracteres.")
    if clean_role not in VALID_ROLES:
        allowed = ", ".join(sorted(VALID_ROLES))
        raise HTTPException(status_code=400, detail=f"Perfil inválido. Permitidos: {allowed}.")

    conn = get_conn()
    try:
        conn.execute(
            "INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)",
            (clean_user, hash_password(password), clean_role, utc_now()),
        )
        conn.commit()
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="Usuário já existe.")
    finally:
        conn.close()
    return {"created": True, "username": clean_user, "role": clean_role}


# Realistic baseline defect rates (automotive manufacturing benchmarks):
#   CNC machining/drilling: 3% - 8% scrap/internal rework (FPY 93% - 97%)
#   Hydraulic stamping:     2% - 6% scrap/internal rework (FPY 90% - 97%)
DEFAULT_RECIPE_FAULT_RATES = {
    "REC-FUR-01": 0.045,  # 4.5% (~1 in 22 pcs)
    "REC-USI-01": 0.060,  # 6.0% (~1 in 17 pcs)
    "REC-EST-01": 0.040,  # 4.0% (~1 in 25 pcs)
}


class CreateWorkOrderRequest(BaseModel):
    recipe_id: str
    target_qty: int
    fault_rate: float | None = None


class PackMlCommandRequest(BaseModel):
    command: str


class CloseWorkOrderRequest(BaseModel):
    status: str = "SHORT_CLOSED"  # SHORT_CLOSED | ABORTED
    reason: str


@app.get("/")
def index():
    return FileResponse(str(STATIC_DIR / "index.html"))


@app.get("/health")
def health():
    return {"status": "ok", "mqtt_connected": mqtt_bridge.connected}


@app.get("/local-admin", dependencies=[Depends(require_local_only)])
def local_admin_page():
    html = """<!doctype html>
<html lang="pt-BR" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PRAXIS — Terminal de Provisionamento Local</title>
  <link rel="stylesheet" href="/static/styles.css" />
</head>
<body class="auth-body">
  <div class="ambient-grid"></div>
  <div class="ambient-glow"></div>

  <header class="topbar">
    <div class="brand">
      <div class="brand-mark">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
          <polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2"></polygon>
          <circle cx="12" cy="12" r="3"></circle>
        </svg>
      </div>
      <div>
        <div class="brand-title">PRAXIS <span class="brand-tag">LOCAL ADMIN</span></div>
        <div class="brand-sub">Provisionamento de Credenciais · IEC 62443 Zona 3</div>
      </div>
    </div>
    <div class="topbar-actions">
      <span class="pill pill-ok"><span class="pulse-dot"></span>LOOPBACK 127.0.0.1 VERIFICADO</span>
      <button id="themeToggle" class="btn btn-ghost" type="button">Tema: Escuro</button>
      <a href="/" class="btn btn-outline">Ir para Login →</a>
    </div>
  </header>

  <main class="auth-stage">
    <section class="auth-panel">
      <div class="auth-panel-header">
        <span class="eyebrow">ACESSO RESTRITO AO HOST FÍSICO</span>
        <h1>Provisionar Operador / Admin</h1>
        <p class="muted">Esta rota rejeita automaticamente conexões externas ou originadas via Cloudflare Tunnel (<code>CF-Connecting-IP</code> / <code>X-Forwarded-For</code>).</p>
      </div>

      <form id="f" class="form-stack">
        <div class="field">
          <label for="regUser">Identificador do Usuário</label>
          <input id="regUser" name="username" placeholder="ex.: op_estamparia" required autocomplete="off" />
        </div>

        <div class="field">
          <label for="regPass">Chave de Acesso (PBKDF2-SHA256)</label>
          <input id="regPass" name="password" type="password" placeholder="••••••••••••" required />
        </div>

        <div class="field">
          <label for="regRole">Nível de Permissão (ISA-95)</label>
          <select id="regRole" name="role">
            <option value="admin">admin — Supervisor de Planta / Engenharia</option>
            <option value="operator">operator — Operador de Célula / NEXUS</option>
            <option value="viewer">viewer — Somente leitura (DROMOS / integrações)</option>
          </select>
        </div>

        <button type="submit" class="btn btn-primary btn-block" id="submitBtn">
          <span>Registrar Credencial no SQLite WAL</span>
        </button>
      </form>

      <div id="msg" class="status-banner hidden"></div>

      <div class="auth-meta">
        <div><span>HASH</span><strong>PBKDF2 · 120k iterações</strong></div>
        <div><span>SESSÃO</span><strong>HttpOnly · SameSite=Lax</strong></div>
      </div>
    </section>
  </main>

  <script>
    const root = document.documentElement;
    const saved = localStorage.getItem('praxis_theme') || 'dark';
    root.setAttribute('data-theme', saved);
    const themeBtn = document.getElementById('themeToggle');
    const syncLabel = () => {
      themeBtn.textContent = root.getAttribute('data-theme') === 'dark' ? 'Tema: Escuro' : 'Tema: Claro';
    };
    syncLabel();
    themeBtn.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      localStorage.setItem('praxis_theme', next);
      syncLabel();
    });

    document.getElementById('f').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('submitBtn');
      const msg = document.getElementById('msg');
      btn.disabled = true;
      const fd = new FormData(e.target);
      try {
        const res = await fetch('/admin/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.fromEntries(fd.entries()))
        });
        const data = await res.json();
        msg.className = 'status-banner ' + (res.ok ? 'ok' : 'err');
        msg.textContent = res.ok
          ? `Credencial '${data.username}' provisionada com sucesso. Você já pode autenticar no painel MES.`
          : (data.detail || 'Falha ao registrar usuário.');
        if (res.ok) e.target.reset();
      } catch {
        msg.className = 'status-banner err';
        msg.textContent = 'Erro de comunicação com o servidor local.';
      } finally {
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>"""
    return HTMLResponse(html)


@app.post("/admin/register", dependencies=[Depends(require_local_only)])
def admin_register(req: RegisterRequest):
    return _create_account(req.username, req.password, req.role)


@app.post("/api/auth/register", dependencies=[Depends(require_local_only)])
def auth_register(req: PublicRegisterRequest, request: Request):
    """Cria uma nova conta diretamente pela tela de login (restrito a 127.0.0.1 / ::1)."""
    client_host = request.client.host if request.client else "unknown"
    clean_user = req.username.strip()
    if not check_rate_limit(client_host, f"reg:{clean_user}"):
        raise HTTPException(status_code=429, detail="Muitas tentativas. Aguarde 1 minuto.")
    result = _create_account(clean_user, req.password, req.role)
    clear_rate_limit(client_host, f"reg:{clean_user}")
    return result


@app.post("/api/auth/delete-self", dependencies=[Depends(require_local_only)])
def auth_delete_self(req: DeleteSelfRequest, request: Request, response: Response):
    """Exclui uma conta pela tela de login após validar a própria senha (127.0.0.1 / ::1)."""
    client_host = request.client.host if request.client else "unknown"
    clean_user = req.username.strip()
    if not check_rate_limit(client_host, f"del:{clean_user}"):
        raise HTTPException(status_code=429, detail="Muitas tentativas. Aguarde 1 minuto.")

    conn = get_conn()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            "SELECT id, username, password_hash, role FROM users WHERE username = ?",
            (clean_user,),
        ).fetchone()
        if not row or not verify_password(req.password, row["password_hash"]):
            conn.rollback()
            raise HTTPException(status_code=401, detail="Usuário ou senha inválidos.")

        if row["role"] == "admin":
            admin_count = conn.execute("SELECT COUNT(*) FROM users WHERE role = 'admin'").fetchone()[0]
            if admin_count <= 1:
                conn.rollback()
                raise HTTPException(
                    status_code=409,
                    detail="Não é possível excluir a última conta admin.",
                )

        conn.execute("DELETE FROM users WHERE id = ?", (row["id"],))
        conn.commit()
    finally:
        conn.close()

    clear_rate_limit(client_host, f"del:{clean_user}")
    current_session = _resolve_active_session(request)
    if request.cookies.get(SESSION_COOKIE_NAME) and (
        current_session is None or current_session["username"] == row["username"]
    ):
        response.delete_cookie(SESSION_COOKIE_NAME)
    return {"deleted": True, "username": row["username"], "role": row["role"]}


@app.post("/api/auth/login")
def login(req: LoginRequest, request: Request, response: Response):
    client_host = request.client.host if request.client else "unknown"
    clean_user = req.username.strip()
    if not check_rate_limit(client_host, clean_user):
        raise HTTPException(status_code=429, detail="Muitas tentativas de login. Aguarde 1 minuto.")

    conn = get_conn()
    try:
        row = conn.execute(
            "SELECT id, username, password_hash, role FROM users WHERE username = ?",
            (clean_user,),
        ).fetchone()
    finally:
        conn.close()

    if not row or not verify_password(req.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Usuário ou senha inválidos.")

    clear_rate_limit(client_host, clean_user)
    token = create_session_token(row["username"], row["role"], uid=row["id"])
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
    )
    return {"username": row["username"], "role": row["role"]}


@app.post("/api/auth/logout")
def logout(response: Response):
    response.delete_cookie(SESSION_COOKIE_NAME)
    return {"ok": True}


@app.get("/api/auth/me")
def me(request: Request):
    local_ok = is_local_request(request)
    session = _resolve_active_session(request)
    if not session:
        return {"authenticated": False, "local_registration_enabled": local_ok}
    return {
        "authenticated": True,
        "username": session["username"],
        "role": session["role"],
        "local_registration_enabled": local_ok,
    }


@app.get("/api/dashboard")
def dashboard(session: dict = Depends(require_session)):
    conn = get_conn()
    try:
        assets = [dict(r) for r in conn.execute("SELECT * FROM assets ORDER BY asset_id").fetchall()]
        recipes = [dict(r) for r in conn.execute("SELECT * FROM recipes ORDER BY recipe_id").fetchall()]
        orders = [
            dict(r)
            for r in conn.execute("SELECT * FROM work_orders ORDER BY created_at DESC LIMIT 20").fetchall()
        ]
        recent_units = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM serial_units ORDER BY completed_at DESC LIMIT 18"
            ).fetchall()
        ]
        totals = conn.execute(
            "SELECT COALESCE(SUM(produced_qty),0) AS produced, COALESCE(SUM(ok_qty),0) AS ok, COALESCE(SUM(nok_qty),0) AS nok FROM work_orders"
        ).fetchone()
        # OEE real a partir de execution_events (micro-paradas e tempo de ciclo ideal vs real)
        ev_rows = conn.execute(
            "SELECT step_name, duration_ms FROM execution_events"
        ).fetchall()
        ideal_map = {
            "LOAD": 2800,
            "UNLOAD": 2600,
            "PROCESS_FURACAO": 3000,
            "PROCESS_USINAGEM": 3200,
            "PROCESS_ESTAMPAGEM": 2400,
        }
        run_ms = 0
        downtime_ms = 0
        ideal_ms = 0
        for ev in ev_rows:
            step = ev["step_name"]
            dur = max(0, int(ev["duration_ms"] or 0))
            if step == "MICRO_STOP":
                downtime_ms += dur
            elif step in ideal_map:
                run_ms += dur
                # Compatível com ciclos antigos de 1000ms já salvos no banco
                if step in ("LOAD", "UNLOAD") and dur < 1600:
                    ideal_ms += 1000
                else:
                    ideal_ms += ideal_map[step]

        online_count = sum(1 for a in assets if a["is_online"])
        online_ratio = (online_count / len(assets)) if assets else 0.0
        uptime_ratio = (run_ms / (run_ms + downtime_ms)) if (run_ms + downtime_ms) > 0 else 1.0
        availability = online_ratio * uptime_ratio

        produced = totals["produced"]
        ok = totals["ok"]
        quality = (ok / produced) if produced > 0 else 1.0
        performance = min(1.0, ideal_ms / run_ms) if run_ms > 0 else 0.0
        oee = availability * performance * quality
        return {
            "mqtt_connected": mqtt_bridge.connected,
            "assets": assets,
            "recipes": recipes,
            "work_orders": orders,
            "recent_units": recent_units,
            "oee": {
                "availability": round(availability * 100, 1),
                "performance": round(performance * 100, 1),
                "quality": round(quality * 100, 1),
                "oee": round(oee * 100, 1),
                "produced": produced,
                "ok": ok,
                "nok": totals["nok"],
            },
        }
    finally:
        conn.close()


@app.post("/api/work-orders")
def create_work_order(req: CreateWorkOrderRequest, session: dict = Depends(require_write_role)):
    if req.target_qty <= 0 or req.target_qty > 500:
        raise HTTPException(status_code=400, detail="Quantidade deve estar entre 1 e 500.")
    effective_fault_rate = (
        DEFAULT_RECIPE_FAULT_RATES.get(req.recipe_id, 0.045)
        if req.fault_rate is None
        else float(req.fault_rate)
    )
    if not (0.0 <= effective_fault_rate <= 1.0):
        raise HTTPException(status_code=400, detail="fault_rate deve estar entre 0.0 e 1.0.")

    conn = get_conn()
    try:
        recipe = conn.execute("SELECT * FROM recipes WHERE recipe_id = ?", (req.recipe_id,)).fetchone()
        if not recipe:
            raise HTTPException(status_code=404, detail="Receita não encontrada.")

        # Regra MES (ISA-95): nunca sobrescrever OP ativa do mesmo processo -> enfileirar (QUEUED)
        busy = conn.execute(
            """
            SELECT work_order_id FROM work_orders
            WHERE recipe_id = ? AND status IN ('DISPATCHED', 'RUNNING', 'HOLDING', 'HELD')
            LIMIT 1
            """,
            (req.recipe_id,),
        ).fetchone()

        # Sequencial seguro (mesmo se alguma OP QUEUED tiver sido excluída)
        last = conn.execute(
            "SELECT work_order_id FROM work_orders ORDER BY work_order_id DESC LIMIT 1"
        ).fetchone()
        next_num = int(last["work_order_id"].split("-")[1]) + 1 if last and "-" in last["work_order_id"] else 1
        wo_id = f"OP-{next_num:04d}"

        initial_status = "QUEUED" if busy else "DISPATCHED"
        conn.execute(
            """
            INSERT INTO work_orders (work_order_id, recipe_id, target_qty, fault_rate, status, created_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (wo_id, req.recipe_id, req.target_qty, effective_fault_rate, initial_status, session["username"], utc_now()),
        )
        conn.commit()
    finally:
        conn.close()

    if initial_status == "DISPATCHED":
        mqtt_bridge.publish_work_order(
            {
                "command": "DISPATCH_OP",
                "work_order_id": wo_id,
                "recipe_id": recipe["recipe_id"],
                "process_type": recipe["process_type"],
                "target_qty": req.target_qty,
                "fault_rate": effective_fault_rate,
                "params": json.loads(recipe["params_json"]),
            }
        )
    return {
        "work_order_id": wo_id,
        "status": initial_status,
        "fault_rate": effective_fault_rate,
        "queued_behind": busy["work_order_id"] if busy else None,
    }


@app.delete("/api/work-orders/{work_order_id}")
def delete_work_order(work_order_id: str, session: dict = Depends(require_write_role)):
    """
    Regra de auditoria MES (IATF 16949): só permite excluir OP que ainda não produziu nenhuma peça
    e esteja em CREATED ou QUEUED.
    """
    conn = get_conn()
    try:
        wo = conn.execute("SELECT * FROM work_orders WHERE work_order_id = ?", (work_order_id,)).fetchone()
        if not wo:
            raise HTTPException(status_code=404, detail="Ordem de Produção não encontrada.")
        if wo["produced_qty"] > 0 or wo["status"] not in ("CREATED", "QUEUED"):
            raise HTTPException(
                status_code=409,
                detail="OP já iniciada/produzida não pode ser excluída. Use Encerrar c/ Motivo.",
            )
        conn.execute("DELETE FROM work_orders WHERE work_order_id = ?", (work_order_id,))
        conn.commit()
        return {"deleted": True, "work_order_id": work_order_id}
    finally:
        conn.close()


@app.post("/api/work-orders/{work_order_id}/close")
def close_work_order(work_order_id: str, req: CloseWorkOrderRequest, session: dict = Depends(require_write_role)):
    """
    Encerra uma OP incompleta/em andamento com justificativa obrigatória (SHORT_CLOSED ou ABORTED),
    enviando ABORT ao ativo se necessário e promovendo automaticamente a próxima OP QUEUED.
    """
    new_status = req.status.strip().upper()
    if new_status not in ("SHORT_CLOSED", "ABORTED"):
        raise HTTPException(status_code=400, detail="status deve ser SHORT_CLOSED ou ABORTED.")
    reason = req.reason.strip()
    if len(reason) < 3:
        raise HTTPException(status_code=400, detail="Informe um motivo obrigatório (mín. 3 caracteres).")

    conn = get_conn()
    try:
        wo = conn.execute(
            """
            SELECT w.*, r.target_asset
            FROM work_orders w
            JOIN recipes r ON r.recipe_id = w.recipe_id
            WHERE w.work_order_id = ?
            """,
            (work_order_id,),
        ).fetchone()
        if not wo:
            raise HTTPException(status_code=404, detail="Ordem de Produção não encontrada.")
        if wo["status"] in ("COMPLETED", "SHORT_CLOSED", "ABORTED"):
            raise HTTPException(status_code=409, detail="OP já está encerrada.")

        was_active = wo["status"] in ("DISPATCHED", "RUNNING", "HOLDING", "HELD")
        conn.execute(
            """
            UPDATE work_orders
            SET status = ?, close_reason = ?, finished_at = ?
            WHERE work_order_id = ?
            """,
            (new_status, reason, utc_now(), work_order_id),
        )

        if was_active:
            mqtt_bridge.publish_packml_command(wo["target_asset"], "ABORT")

        promoted = mqtt_bridge.dispatch_next_queued(conn, wo["recipe_id"])
        conn.commit()
        return {
            "work_order_id": work_order_id,
            "status": new_status,
            "close_reason": reason,
            "promoted_next": promoted,
        }
    finally:
        conn.close()


@app.post("/api/assets/{asset_id}/command")
def send_packml_command(asset_id: str, req: PackMlCommandRequest, session: dict = Depends(require_write_role)):
    cmd = req.command.upper()
    if cmd not in ("START", "HOLD", "UNHOLD", "RESET", "ABORT"):
        raise HTTPException(status_code=400, detail="Comando PackML inválido.")
    mqtt_bridge.publish_packml_command(asset_id, cmd)
    return {"sent": True, "asset_id": asset_id, "command": cmd}


@app.get("/api/genealogy/{serial_number}")
def genealogy(serial_number: str, session: dict = Depends(require_session)):
    conn = get_conn()
    try:
        unit = conn.execute(
            "SELECT * FROM serial_units WHERE serial_number = ?", (serial_number.strip(),)
        ).fetchone()
        events = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM execution_events WHERE serial_number = ? ORDER BY id ASC",
                (serial_number.strip(),),
            ).fetchall()
        ]
        if not unit and not events:
            raise HTTPException(status_code=404, detail="Número de série não encontrado.")
        return {"unit": dict(unit) if unit else None, "events": events}
    finally:
        conn.close()
