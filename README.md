# PRAXIS — MES + On-Demand 3D Digital Twin + Computer Vision

[![Architecture](https://img.shields.io/badge/Architecture-ISA--95%20%7C%20IEC%2062443-1f6feb)](./README.md)
[![Runtime](https://img.shields.io/badge/Runtime-Windows%20Native%20%7C%20No%20Docker%20Required-2ea043)](./README.md)
[![3D Engine](https://img.shields.io/badge/3D%20Twin-Three.js%20%7C%20WebGL%20On--Demand-f59e0b)](./README.md)
[![i18n](https://img.shields.io/badge/i18n-EN%20%7C%20PT--BR%20%7C%20ES%20%7C%20DE-8b5cf6)](./README.md)

A **Manufacturing Execution System (MES)** integrated with an **on-demand 3D Digital Twin** and **Computer Vision quality inspection**, built for the fictional factory **Viraldi Estamparia**.

Runs **100% natively on Windows via VS Code (no Docker required)** and **without Godot, Unity, or Visual Studio**.

---

## Table of Contents

1. [Architecture (ISA-95 / IEC 62443)](#1-architecture-isa-95--iec-62443)
2. [Default Ports](#2-default-ports)
3. [Prerequisites (Windows)](#3-prerequisites-windows)
4. [Initial Setup (First Time)](#4-initial-setup-first-time)
5. [How to Run the Project](#5-how-to-run-the-project)
6. [Validation Tests](#6-validation-tests)
7. [Troubleshooting](#7-troubleshooting)
8. [Official OEE Calculation & Micro-Stoppages](#8-official-oee-calculation--micro-stoppages-industrial-mtbf)
9. [3D Scene, Models, Defects & Computer Vision](#9-3d-scene-models-defects--computer-vision)
10. [Secure External Exposure (Cloudflare Tunnel)](#10-secure-external-exposure-cloudflare-tunnel)
11. [Docker Compose (Optional)](#11-docker-compose-optional)

---

## 1. Architecture (ISA-95 / IEC 62443)

- **Zone 3 (IT — Level 3): `mes-core-python/`** — FastAPI + SQLite (`WAL`) + Industrial Dark Mode Cockpit (Light Mode toggle persisted in `localStorage`).
  - Control-room styled login terminal and `/local-admin` user provisioning page.
  - Animated SVG radial gauges for OEE, Availability, Performance, and Quality; recipe parameter preview; work-order filters; compact serial selector (`<select>`) with `All / OK / NOK` filters; and a **Visual Genealogy Timeline** (with raw JSON toggle).
  - Session protected by `HttpOnly` signed cookies. User registration (`/local-admin` and `/admin/register`) is **blocked externally** (requires `127.0.0.1` / `::1` and absence of `CF-Connecting-IP` / `X-Forwarded-For`).
  - Publishes `STATE` and `DCMD`; consumes `NBIRTH`/`NDEATH`/`DBIRTH`/`DDEATH`/`DDATA`.
- **Zone 2 (Local DMZ): `mosquitto/`** — Eclipse Mosquitto on port `1884` with mandatory authentication and strict `acl.conf`.
- **Zone 1 (Local OT — Levels 0/1/2):**
  - **`ot-engine-csharp/`** — Headless OT Engine in C# (.NET 8) + `MQTTnet`. Runs all 3 processes (`FURACAO`, `USINAGEM`, `ESTAMPAGEM`) concurrently at 20 Hz via `PeriodicTimer`, with asset-level micro-stoppage simulation (`MICRO_STOP`) and per-process FIFO work-order queue. Exposes local WebSocket at `ws://127.0.0.1:5050/ws/twin`.
  - **`vision-service-python/`** — FastAPI + `opencv-python-headless` (100% CPU) on port `8002`. Endpoint `POST /inspect` for geometric inspection in `< 100 ms`.
  - **`twin-3d-web/`** — TypeScript + Three.js + Vite with flicker-free Standby panel (2 Hz), **1 active WebGL context at a time** (full `dispose()` on exit), 60 FPS analytical 6-DOF IK robot choreography, **4 high-detail procedural industrial 3D assets**, **15 workpiece variations**, a **lightweight 360° industrial factory hall** (`FactoryEnvironmentBuilder.ts`), cycle pipeline bar (`IDLE → LOAD → PROCESS → UNLOAD → SCAN`), 4-camera dock (`1`–`4` and `ESC`), FPS counter, **collapsible engineering HUD**, **Cam 4 optical overlay**, and **4-language i18n (`EN / PT-BR / ES / DE`)**.

**Data separation rule:** 20 Hz kinematics only travel over the local WebSocket. Only business events (PackML transitions, step completions, vision verdict, and `serial_number` genealogy) are published to the MES/SQLite.

---

## 2. Default Ports

| Service | Address / Port |
| :--- | :--- |
| Eclipse Mosquitto | `127.0.0.1:1884` |
| MES Core (FastAPI) | `http://127.0.0.1:8003` |
| OT Engine (WebSocket) | `ws://127.0.0.1:5050/ws/twin` |
| Vision Service (OpenCV) | `http://127.0.0.1:8002` |
| 3D Viewport (Vite) | `http://127.0.0.1:5173` |

---

## 3. Prerequisites (Windows)

```powershell
# Eclipse Mosquitto
winget install EclipseFoundation.Mosquitto

# .NET 8 SDK
winget install Microsoft.DotNet.SDK.8

# Python 3.11+ (verify with python --version)
```

---

## 4. Initial Setup (First Time)

From the repository root (`PRAXIS`):

1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Edit `.env` and set your passwords for `MQTT_MES_PASS` and `MQTT_OT_PASS` (do not modify `.env.example`).
3. Generate `mosquitto/config/passwd`:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\mosquitto\setup_passwd.ps1
   ```
4. Install Python dependencies for MES and Vision:
   ```powershell
   python -m pip install -r mes-core-python/requirements.txt
   python -m pip install -r vision-service-python/requirements.txt
   ```

---

## 5. How to Run the Project

### Option A — Native inside VS Code (Recommended)
- **Start all 5 services in integrated VS Code tabs:** press **`Ctrl + Shift + B`** (`PRAXIS: Start All`).
- **Stop all services:** menu **`Terminal → Run Task... → PRAXIS: Stop All`**.

### Option B — External PowerShell Script (1 command)
```powershell
powershell -ExecutionPolicy Bypass -File .\start_local.ps1
```
To stop all services:
```powershell
powershell -ExecutionPolicy Bypass -File .\stop_local.ps1
```

### Option C — Manual (5 separate terminals)
Run one command per terminal from the repository root (`PRAXIS`):

1. **Mosquitto (`1884`):**
   ```powershell
   & "C:\Program Files\mosquitto\mosquitto.exe" -c mosquitto/config/mosquitto.conf -v
   ```
2. **OT Engine C# (`5050`):**
   ```powershell
   cd ot-engine-csharp
   dotnet run
   ```
3. **MES Core (`8003`):**
   ```powershell
   cd mes-core-python
   uvicorn app:app --host 127.0.0.1 --port 8003 --reload
   ```
   - Local user provisioning: `http://127.0.0.1:8003/local-admin`
   - Dashboard / Login: `http://127.0.0.1:8003`
4. **Vision Service OpenCV (`8002`):**
   ```powershell
   cd vision-service-python
   uvicorn vision_api:app --host 127.0.0.1 --port 8002
   ```
5. **Digital Twin 3D (`5173`):**
   ```powershell
   cd twin-3d-web
   npm.cmd run dev
   ```
   - Standby / 3D Viewport: `http://127.0.0.1:5173`

---

## 6. Validation Tests

### Test external block on `/local-admin` (must return `403 Forbidden`)
```powershell
curl.exe -i -H "CF-Connecting-IP: 203.0.113.10" http://127.0.0.1:8003/local-admin
```

### Dispatch a Work Order via CLI (without MES)
```powershell
& "C:\Program Files\mosquitto\mosquitto_pub.exe" -h 127.0.0.1 -p 1884 -u praxis_mes -P "<YOUR_PASSWORD>" -t "spBv1.0/viraldi_estamparia/DCMD/praxis_cell_01/controller" -m '{"work_order_id":"OP-0001","recipe_id":"REC-FUR-01","process_type":"FURACAO","target_qty":3,"fault_rate":0.0}'
```

### Test Computer Vision (OpenCV CPU)
With the Vision Service running on port `8002`:
```powershell
python vision-service-python/test_vision.py
```

---

## 7. Troubleshooting

- **`running scripts is disabled on this system` when running `.ps1`:**
  Use `powershell -ExecutionPolicy Bypass -File .\mosquitto\setup_passwd.ps1` (or `npm.cmd` instead of `npm`).
- **`Invalid username or password` at `http://127.0.0.1:8003`:**
  `/` is **login only**. Create the first user at `http://127.0.0.1:8003/local-admin`.
- **`ModuleNotFoundError: No module named 'cv2'` (or `fastapi`, `paho`):**
  Install using the same Python interpreter:
  `python -m pip install -r vision-service-python/requirements.txt`
- **`No .NET SDKs were found` or `dotnet` not recognized:**
  Install with `winget install Microsoft.DotNet.SDK.8` and **restart** your VS Code terminal.
- **Red MQTT dot / assets showing `OFFLINE`:**
  Confirm Mosquitto (`1884`) and the C# OT Engine are running, and `.env` passwords match `mosquitto/config/passwd`.
- **Stale UI after CSS/JS updates:**
  Press `Ctrl + F5` (hard reload) on `http://127.0.0.1:8003` and `http://127.0.0.1:5173`.
- **Cam 4 HUD showing `SYNTHETIC_FALLBACK` instead of `REAL_OPENCV`:**
  Ensure `vision_api.py` (port `8002`) is running; otherwise the OT Engine automatically falls back after 500 ms so no work order stalls.
- **Keyboard shortcuts `1`–`4` or `ESC` not switching cameras:**
  Click once inside the 3D Viewport browser tab to focus keyboard input.
- **Port already in use (`1884`, `5050`, `5173`, `8003`, `8002`):**
  Run `PRAXIS: Stop All` in VS Code (or `powershell -ExecutionPolicy Bypass -File .\stop_local.ps1`) to terminate any leftover processes before restarting.
- **Language selector not updating or mixed labels after update:**
  Both front-ends (`mes-core-python/static/i18n.js` and `twin-3d-web/src/i18n.ts`) persist the selected language (`en`, `pt-BR`, `es`, `de`) in `localStorage` under `praxis_lang`. Press `Ctrl + F5` after pulling updates.

---

## 8. Official OEE Calculation & Micro-Stoppages (Industrial MTBF)

OEE in the MES (`mes-core-python/app.py`) is **never hardcoded**: it is calculated directly from real `execution_events` and `serial_units` records in SQLite.

$$\text{OEE} = \text{Availability} \times \text{Performance} \times \text{Quality}$$

- **Availability:** `(online_assets / total_assets) × (run_ms / (run_ms + downtime_ms))`, where `downtime_ms` is the sum of `MICRO_STOP` events.
- **Performance:** `min(1.0, ideal_ms / run_ms)`, comparing nominal cycle times (`LOAD: 2800 ms`, `UNLOAD: 2600 ms`, `PROCESS_FURACAO: 3000 ms`, `PROCESS_USINAGEM: 3200 ms`, `PROCESS_ESTAMPAGEM: 2400 ms`) against actual durations (with `-2%` to `+14%` natural jitter).
- **Quality:** `ok_qty / produced_qty`.
- **FIFO Queue & Auditing (ISA-95 / IATF 16949):** work orders dispatched to a busy recipe are queued as **`QUEUED`** (deletable only while `0/N`) and auto-promoted when the active order finishes. Active orders can be short-closed (`SHORT_CLOSED` / `ABORTED`) with a mandatory `close_reason`.

### Micro-Stoppage Table (`ot-engine-csharp/Simulation/CellSimulator.cs`)

| Asset | Equipment | Real MTBF (Ref.) | Chance / step | Simulated duration | Typical causes |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `press_01` | Stamping Press | 500–2,000 h | `5.5%` | `1.2 – 2.8 s` | Hydraulic drop, die sensor blocked, sheet jam |
| `cnc_01` | CNC Center | 1,000–3,000 h | `3.5%` | `1.0 – 2.2 s` | Slow tool change, spindle overload, low coolant |
| `conveyor_01` | Conveyor + Scanner | 2,000–5,000 h | `2.5%` | `0.8 – 1.8 s` | Sensor jam, belt slip |
| `robot_01` | 6-Axis Robot Arm | 8,000–15,000 h | `1.0%` | `0.6 – 1.4 s` | Safety interlock, gripper signal fault |

### Realistic Default Scrap / Defect Rates (`mes-core-python/app.py` & `CellSimulator.cs`)

When `fault_rate` is omitted via API (or left at the UI default), **PRAXIS** applies realistic automotive manufacturing benchmarks instead of `0%`:

| Recipe / Process | Industry Benchmark | Default `fault_rate` | Approx. Frequency |
| :--- | :--- | :---: | :---: |
| **`REC-FUR-01` (`FURACAO`)** | Automotive CNC machining: `3%–8%` scrap (FPY `93%–97%`) | **`4.5%`** (`0.045`) | ~1 in 22 pcs |
| **`REC-USI-01` (`USINAGEM`)** | Automotive CNC turning/machining: `3%–8%` scrap (FPY `93%–97%`) | **`6.0%`** (`0.060`) | ~1 in 17 pcs |
| **`REC-EST-01` (`ESTAMPAGEM`)** | Automotive stamping: `2%–6%` scrap (FPY `90%–97%`) | **`4.0%`** (`0.040`) | ~1 in 25 pcs |

Explicit `fault_rate` values (`0.0` to `1.0`) passed via the slider, MQTT, or `NEXUS` (which scales rates `×1.8` under `VIGILIA HIGH` risk, capped at `18%`) are always honored.

---

## 9. 3D Models, Workpieces, Defects & Computer Vision

### Industrial 3D Assets, 6-DOF IK Choreography & FPS Optimization (`twin-3d-web/src/scene/`)
- **`infeed_conveyor_01` (`InfeedSupplyAndCrateBuilder.ts`):** side raw-blank supply conveyor feeding `RAW` parts to the pneumatic pick stop next to the robot.
- **`conveyor_01` (`ConveyorBuilder.ts`):** main inspection/outfeed conveyor with UV-scrolling belts, rotating rollers/pulleys, T-slot aluminum frame, 3 telescopic H-stands, underslung gearmotor with NR-12 guard, VFD box, Cam 4 optical gantry (`x = 3.60`), and safety decals.
- **`dispatch_crate_01` (`InfeedSupplyAndCrateBuilder.ts`):** hollow steel gitterbox with stainless chute at the end of the conveyor (`x = 4.84`), where inspected parts drop by gravity and exit the cycle.
- **`cnc_01` (`CncLatheBuilder.ts` — `VIRALDI-TECH VTX-450MT`) & `press_01` (`StampingPressBuilder.ts` — `VIRALDI-PRESS HP-450H`):** positioned at `(0, 0, 0)` with motorized **sliding front doors** (`cnc_sliding_door` / `press_sliding_door`) and an interior ceiling camera (`Cam 2`).
- **`robot_01` (`RobotArmBuilder.ts` + `RobotKinematics.ts` — `VIRALDI VR-2600HD`):** analytical 6-DOF inverse kinematics (`J1`–`J6`) at 60 FPS with synchronized parallel gripper jaws (`gripperLeftJaw` / `gripperRightJaw`). Picks `RAW` from the infeed conveyor, loads through the open door, retreats while the machine processes, unloads the finished/defective part, and places it on the inspection conveyor.
- **Performance (`GeometryOptimizer.ts`):** merges static meshes by material via `BufferGeometryUtils.mergeGeometries`, caches all 15 workpiece models in memory (`0.00 ms` swap), and uses a **2-light global rig** paired with `MeshLambertMaterial`/`MeshBasicMaterial` on the surrounding factory hall for high FPS across orbital and interior cameras.
- **360° Factory Hall (`FactoryEnvironmentBuilder.ts`):** surrounds the cell with a full-scale industrial hall — columns, overhead beams, high-bay LEDs, clerestory windows, sectional dock door, safety guardrails, pallet racking, raw steel coils, oil drums, recycling bins, tool cart, forklift, 3 animated operators, and a secondary background assembly line where boxes travel along the belt and **drop into a hollow collection crate** at the end before resetting.

### Workpiece Models & Defect Catalog (`WorkpieceModelsBuilder.ts`)
Each process has **5 distinct metallic 3D models** (`RAW`, `MACHINED_OK`, and 3 realistic physical defects — no artificial red paint or error rings):

| Process | `RAW` Base | `MACHINED_OK` | Simulated Defects (`DEFECT_*`) |
| :--- | :--- | :--- | :--- |
| **`FURACAO`** | Solid motor end-bell housing (no holes) | Central through-bore + 4 chamfered ears + 2 M8 holes | `FURO_INCOMPLETO`, `FURO_DESALINHADO`, `FURO_ALARGADO` |
| **`USINAGEM`** | Pre-machined octagonal flange + raw billet block | Polished rotor hub with 8 fins & 8-tooth castellated crown | `USINAGEM_INCOMPLETA`, `ACABAMENTO_IRREGULAR`, `DIAMETRO_FORA_TOLERANCIA` |
| **`ESTAMPAGEM`** | Flat cold-rolled metal sheet | Symmetrical embossed tray with 3 stiffening ribs | `DOBRA_ASSIMETRICA`, `REBARBA_ESTAMPAGEM`, `PECA_AMASSADA` |

### Computer Vision Inspection Pipeline
1. **Capture (`ScannerCapture.ts`):** when the part stops under **Cam 4 (`x = 3.60`)**, Three.js renders a `320×240` frame via `WebGLRenderTarget` and posts it as PNG Base64 to `POST http://127.0.0.1:8002/inspect`.
2. **OpenCV CPU Analysis (`vision_api.py`):** segments the metallic part contour (`part_bbox`), measures edge density (`Canny`), classifies the part (supporting pure `HoughCircles`/contour mode for `test_vision.py`), and computes the defect sub-region (`defect_bbox`).
3. **Cam 4 Optical Overlay (`ScannerVisionOverlay.ts`):** displays the cyan `ROI-01` laser sweep; flashes **green** (`OK`) or **red** (`NOK`) with a pulsing red bounding box centered on the defective area before sending the `REAL_OPENCV` result back to the OT Engine.
4. **Hybrid Background Fallback:** if no 3D client is viewing that process, `VisionClient.cs` applies `SYNTHETIC_FALLBACK` after `500 ms` so background work orders never stall.

---

## 10. Secure External Exposure (Cloudflare Tunnel)

Create users locally at `http://127.0.0.1:8003/local-admin` before exposing only the MES Core (`8003`):

```powershell
cloudflared tunnel --url http://127.0.0.1:8003
```

Requests arriving through the tunnel include `CF-Connecting-IP` and are **automatically blocked (`403 Forbidden`)** on `/local-admin` and `/admin/register`.

---

## 11. Docker Compose (Optional)

For third-party deployments using Docker:
```bash
docker compose up -d
```

---

## 12. Ecosystem Integration — NEXUS (Level 4 Order Orchestrator & APS)

**PRAXIS** executes Work Orders (`OPs`) dispatched by **NEXUS** (*Level 4 Order Orchestrator & APS*) without changing any internal `PRAXIS` logic, MQTT ACLs, or 3D/OpenCV code. `PRAXIS` MES Core runs on port **`8003`** so it never collides with **`VIGILIA`** on **`8000`**.

### Port Map Across the Integrated Trio

| System | Role | Address |
| :--- | :--- | :--- |
| **VIGILIA** | Level 2/3 UNS & read-only plant health advisor | `http://127.0.0.1:8000` |
| **PRAXIS** | Level 3 MES execution, 3D Digital Twin & OpenCV Vision | `http://127.0.0.1:8003` (`5173` / `8002` / `5050` / `1884`) |
| **NEXUS** | Level 4 `.txt` order intake, batch splitting, rework & receipts | `http://127.0.0.1:8050` |

### Step-by-Step Integration (Windows PowerShell)

1. **Start `PRAXIS` (MES Core on `8003`):**
   - Press **`Ctrl + Shift + B`** (`PRAXIS: Start All`) in VS Code, or run:
     ```powershell
     powershell -ExecutionPolicy Bypass -File .\start_local.ps1
     ```
2. **Create a dedicated `NEXUS` account inside `PRAXIS`:**
   - Open **`http://127.0.0.1:8003/local-admin`** (local loopback only).
   - Register a user such as **`nexus_bot`** with role **`operator`** and choose a strong password.
3. **Start `VIGILIA` on port `8000`** (Minimal Mode, Full Plant, or Docker Compose) and note your `VIGILIA` login credentials.
4. **Configure `NEXUS/.env`:**
   ```powershell
   cd ..\NEXUS
   Copy-Item .env.example .env
   ```
   Edit `NEXUS\.env`:
   ```env
   VIGILIA_API_URL=http://127.0.0.1:8000
   VIGILIA_USERNAME=your_vigilia_username
   VIGILIA_PASSWORD=your_vigilia_password
   VIGILIA_TIMEOUT_SEC=1.5

   PRAXIS_API_URL=http://127.0.0.1:8003
   PRAXIS_USERNAME=nexus_bot
   PRAXIS_PASSWORD=your_praxis_password
   PRAXIS_MOCK_ENABLED=false
   PRAXIS_POLL_INTERVAL_SEC=2.0
   ```
5. **Verify live connectivity (no work orders created):**
   ```powershell
   python scripts\verify_live_integration.py
   ```
   Expected output: `VIGILIA [OK]`, `PRAXIS [OK]`, `NEXUS [OK]`, `source_status=LIVE`, `PRAXIS login -> HTTP 200`, and `PRAXIS /api/dashboard -> HTTP 200`.
6. **Start `NEXUS` and execute an end-to-end order:**
   ```powershell
   python dashboard\app.py
   ```
   Open **`http://127.0.0.1:8050`**, upload **`examples\order_live_smoke.txt`** (`PED-2026-LIVE`, `4 pcs`, `REC-FUR-01` → `FURACAO` on `cnc_01`), and click **Dispatch**.
   - **NEXUS** calls `POST /api/work-orders` on `PRAXIS`, saves the returned `OP-XXXX` as `praxis_ref_id`, and polls `GET /api/dashboard` every `2s`.
   - If `PRAXIS` reports scrap (`NOK`), **NEXUS** automatically spawns a `REWORK` OP for the exact deficit (up to `max_rework_cycles`).
   - Once `total_ok >= target_quantity`, **NEXUS** issues the immutable **Fulfillment Receipt** (JSON + printable HTML/PDF).

**Validated live:** `NEXUS` dispatched `PED-2026-LIVE` (`OP-0034`, `4/4 OK`, receipt `RCP-PED-2026-LIVE`), risk-split `PED-2026-0042` (`20 pcs`) into two sequential `10`-piece work orders (`OP-0035` → `OP-0036`) on the **3D Digital Twin**, executed bilateral cancellation propagating `ABORTED` + `Reason: PRIORITY_CHANGE` (`OP-0053`), and recovered real automotive-rate defects (`4 NOK` across `OP-0055`/`OP-0056`) via targeted rework OPs (`OP-0057`/`OP-0058` → `39/39 OK`, receipt `RCP-PED-2026-TRIO67`).
