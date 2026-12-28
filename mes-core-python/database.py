import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_db_path() -> str:
    return os.getenv("MES_DB_PATH", str(Path(__file__).parent / "praxis_mes.db"))


def get_conn() -> sqlite3.Connection:
    db_path = get_db_path()
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_db() -> None:
    conn = get_conn()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'operator',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS assets (
                asset_id TEXT PRIMARY KEY,
                display_name TEXT NOT NULL,
                asset_type TEXT NOT NULL,
                packml_state TEXT NOT NULL DEFAULT 'IDLE',
                is_online INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS recipes (
                recipe_id TEXT PRIMARY KEY,
                process_type TEXT NOT NULL,
                target_asset TEXT NOT NULL,
                params_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (target_asset) REFERENCES assets(asset_id)
            );

            CREATE TABLE IF NOT EXISTS work_orders (
                work_order_id TEXT PRIMARY KEY,
                recipe_id TEXT NOT NULL,
                target_qty INTEGER NOT NULL,
                produced_qty INTEGER NOT NULL DEFAULT 0,
                ok_qty INTEGER NOT NULL DEFAULT 0,
                nok_qty INTEGER NOT NULL DEFAULT 0,
                fault_rate REAL NOT NULL DEFAULT 0.0,
                status TEXT NOT NULL DEFAULT 'CREATED',
                close_reason TEXT,
                created_by TEXT NOT NULL,
                created_at TEXT NOT NULL,
                finished_at TEXT,
                FOREIGN KEY (recipe_id) REFERENCES recipes(recipe_id)
            );

            CREATE TABLE IF NOT EXISTS serial_units (
                serial_number TEXT PRIMARY KEY,
                work_order_id TEXT NOT NULL,
                final_status TEXT NOT NULL,
                defect_code TEXT,
                vision_mode TEXT NOT NULL,
                created_at TEXT NOT NULL,
                completed_at TEXT,
                FOREIGN KEY (work_order_id) REFERENCES work_orders(work_order_id)
            );

            CREATE TABLE IF NOT EXISTS execution_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                serial_number TEXT,
                asset_id TEXT,
                step_name TEXT NOT NULL,
                duration_ms INTEGER NOT NULL DEFAULT 0,
                summary_json TEXT NOT NULL,
                event_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_serial_wo ON serial_units(work_order_id);
            CREATE INDEX IF NOT EXISTS idx_events_sn ON execution_events(serial_number);
            CREATE INDEX IF NOT EXISTS idx_events_asset ON execution_events(asset_id);
            """
        )

        now = utc_now()
        assets_seed = [
            ("press_01", "Prensa Estampadeira 01", "PRESS", "IDLE", 0, now),
            ("cnc_01", "Centro CNC 01", "CNC", "IDLE", 0, now),
            ("conveyor_01", "Esteira + Scanner 01", "CONVEYOR", "IDLE", 0, now),
            ("robot_01", "Braço Robótico 6 Eixos 01", "ROBOT", "IDLE", 0, now),
        ]
        conn.executemany(
            """
            INSERT OR IGNORE INTO assets (asset_id, display_name, asset_type, packml_state, is_online, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            assets_seed,
        )

        recipes_seed = [
            (
                "REC-FUR-01",
                "FURACAO",
                "cnc_01",
                json.dumps({"spindle_rpm": 2400, "feed_rate_mm_min": 180, "z_depth_mm": 12.5}),
                now,
            ),
            (
                "REC-USI-01",
                "USINAGEM",
                "cnc_01",
                json.dumps({"chuck_rpm": 1800, "cutting_speed_m_min": 210}),
                now,
            ),
            (
                "REC-EST-01",
                "ESTAMPAGEM",
                "press_01",
                json.dumps({"press_force_kn": 450, "hydraulic_pressure_bar": 185}),
                now,
            ),
        ]
        conn.executemany(
            """
            INSERT OR IGNORE INTO recipes (recipe_id, process_type, target_asset, params_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            recipes_seed,
        )
        conn.commit()

        # Migração segura para bancos existentes criados antes da coluna close_reason
        cols = [r["name"] for r in conn.execute("PRAGMA table_info(work_orders)").fetchall()]
        if "close_reason" not in cols:
            conn.execute("ALTER TABLE work_orders ADD COLUMN close_reason TEXT")
            conn.commit()
    finally:
        conn.close()
