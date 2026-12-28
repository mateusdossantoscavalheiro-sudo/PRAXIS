import json
import logging
import os
import paho.mqtt.client as mqtt

from database import get_conn, utc_now

logger = logging.getLogger("praxis.mqtt")


class MqttBridge:
    def __init__(self) -> None:
        self.host = os.getenv("MQTT_HOST", "127.0.0.1")
        self.port = int(os.getenv("MQTT_PORT", "1884"))
        self.user = os.getenv("MQTT_MES_USER", "praxis_mes")
        self.password = os.getenv("MQTT_MES_PASS", "")
        self.group_id = os.getenv("MQTT_GROUP_ID", "viraldi_estamparia")
        self.cell_id = os.getenv("MQTT_CELL_ID", "praxis_cell_01")
        self.state_topic = "spBv1.0/STATE/praxis_mes_host"
        self.connected = False

        self.client = mqtt.Client(
            callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
            client_id="praxis_mes_bridge",
        )
        self.client.username_pw_set(self.user, self.password)
        self.client.will_set(
            self.state_topic,
            payload=json.dumps({"state": "OFFLINE", "timestamp": utc_now()}),
            qos=1,
            retain=True,
        )
        self.client.on_connect = self._on_connect
        self.client.on_disconnect = self._on_disconnect
        self.client.on_message = self._on_message

    def start(self) -> None:
        try:
            self.client.connect_async(self.host, self.port, keepalive=30)
            self.client.loop_start()
        except Exception as exc:
            logger.warning("Não foi possível iniciar MQTT bridge: %s", exc)

    def stop(self) -> None:
        try:
            if self.connected:
                self.client.publish(
                    self.state_topic,
                    json.dumps({"state": "OFFLINE", "timestamp": utc_now()}),
                    qos=1,
                    retain=True,
                )
            self.client.loop_stop()
            self.client.disconnect()
        except Exception:
            pass

    def publish_work_order(self, payload: dict) -> None:
        topic = f"spBv1.0/{self.group_id}/DCMD/{self.cell_id}/controller"
        self.client.publish(topic, json.dumps(payload), qos=1, retain=False)

    def publish_packml_command(self, device_id: str, command: str) -> None:
        topic = f"spBv1.0/{self.group_id}/DCMD/{self.cell_id}/{device_id}"
        self.client.publish(topic, json.dumps({"command": command}), qos=1, retain=False)

    def dispatch_next_queued(self, conn, recipe_id: str) -> str | None:
        """
        Promove automaticamente a próxima OP na fila (FIFO) para a receita informada,
        evitando sobrescrever ordens em execução (padrão ISA-95).
        """
        active = conn.execute(
            "SELECT 1 FROM work_orders WHERE recipe_id = ? AND status IN ('DISPATCHED', 'RUNNING', 'HOLDING', 'HELD') LIMIT 1",
            (recipe_id,),
        ).fetchone()
        if active:
            return None

        nxt = conn.execute(
            """
            SELECT w.*, r.process_type, r.params_json
            FROM work_orders w
            JOIN recipes r ON r.recipe_id = w.recipe_id
            WHERE w.recipe_id = ? AND w.status = 'QUEUED'
            ORDER BY w.created_at ASC
            LIMIT 1
            """,
            (recipe_id,),
        ).fetchone()
        if not nxt:
            return None

        conn.execute(
            "UPDATE work_orders SET status = 'DISPATCHED' WHERE work_order_id = ?",
            (nxt["work_order_id"],),
        )
        self.publish_work_order(
            {
                "command": "DISPATCH_OP",
                "work_order_id": nxt["work_order_id"],
                "recipe_id": nxt["recipe_id"],
                "process_type": nxt["process_type"],
                "target_qty": nxt["target_qty"],
                "fault_rate": nxt["fault_rate"],
                "params": json.loads(nxt["params_json"]),
            }
        )
        logger.info("OP da fila promovida automaticamente: %s (%s)", nxt["work_order_id"], nxt["process_type"])
        return nxt["work_order_id"]

    def _on_connect(self, client, userdata, flags, reason_code, properties) -> None:
        if reason_code == 0:
            self.connected = True
            logger.info("MES conectado ao Mosquitto %s:%s", self.host, self.port)
            client.publish(
                self.state_topic,
                json.dumps({"state": "ONLINE", "timestamp": utc_now()}),
                qos=1,
                retain=True,
            )
            prefix = f"spBv1.0/{self.group_id}"
            for topic in (
                f"{prefix}/NBIRTH/{self.cell_id}",
                f"{prefix}/NDEATH/{self.cell_id}",
                f"{prefix}/DBIRTH/{self.cell_id}/#",
                f"{prefix}/DDEATH/{self.cell_id}/#",
                f"{prefix}/DDATA/{self.cell_id}/#",
            ):
                client.subscribe(topic, qos=1)
        else:
            logger.error("Falha na conexão MQTT: %s", reason_code)

    def _on_disconnect(self, client, userdata, disconnect_flags, reason_code, properties) -> None:
        self.connected = False
        logger.warning("MES desconectado do Mosquitto: %s", reason_code)

    def _on_message(self, client, userdata, msg) -> None:
        try:
            payload = json.loads(msg.payload.decode("utf-8"))
        except Exception:
            return

        parts = msg.topic.split("/")
        if len(parts) < 4:
            return
        msg_type = parts[2]
        device_id = parts[4] if len(parts) >= 5 else None
        now = utc_now()

        conn = get_conn()
        try:
            if msg_type == "NDEATH":
                conn.execute("UPDATE assets SET is_online = 0, updated_at = ?", (now,))
            elif msg_type == "NBIRTH":
                conn.execute("UPDATE assets SET is_online = 1, updated_at = ?", (now,))
            elif msg_type == "DBIRTH" and device_id:
                conn.execute(
                    "UPDATE assets SET is_online = 1, packml_state = ?, updated_at = ? WHERE asset_id = ?",
                    (payload.get("packml_state", "IDLE"), now, device_id),
                )
            elif msg_type == "DDEATH" and device_id:
                conn.execute(
                    "UPDATE assets SET is_online = 0, updated_at = ? WHERE asset_id = ?",
                    (now, device_id),
                )
            elif msg_type == "DDATA":
                self._handle_ddata(conn, device_id, payload, now)
            conn.commit()
        finally:
            conn.close()

    def _handle_ddata(self, conn, device_id: str | None, payload: dict, now: str) -> None:
        event_type = payload.get("event_type")
        if event_type == "PACKML_STATE":
            asset_id = payload.get("asset_id") or device_id
            state = payload.get("packml_state", "IDLE")
            if asset_id:
                conn.execute(
                    "UPDATE assets SET packml_state = ?, is_online = 1, updated_at = ? WHERE asset_id = ?",
                    (state, now, asset_id),
                )
            wo_id = payload.get("work_order_id")
            if wo_id:
                wo_status = "RUNNING" if state in ("STARTING", "EXECUTE", "COMPLETING") else (
                    "ABORTED" if state == "ABORTED" else "COMPLETED" if state == "IDLE" else state
                )
                finished = now if wo_status in ("COMPLETED", "ABORTED") else None
                conn.execute(
                    """
                    UPDATE work_orders
                    SET status = ?, finished_at = COALESCE(?, finished_at)
                    WHERE work_order_id = ? AND status NOT IN ('COMPLETED', 'SHORT_CLOSED', 'ABORTED')
                    """,
                    (wo_status, finished, wo_id),
                )
                if wo_status in ("COMPLETED", "ABORTED"):
                    row = conn.execute("SELECT recipe_id FROM work_orders WHERE work_order_id = ?", (wo_id,)).fetchone()
                    if row:
                        self.dispatch_next_queued(conn, row["recipe_id"])

        elif event_type == "STEP_COMPLETED":
            conn.execute(
                """
                INSERT INTO execution_events (serial_number, asset_id, step_name, duration_ms, summary_json, event_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.get("serial_number"),
                    payload.get("asset_id") or device_id,
                    payload.get("step_name", "STEP"),
                    int(payload.get("duration_ms", 0)),
                    json.dumps(payload.get("summary", {})),
                    payload.get("timestamp", now),
                ),
            )

        elif event_type == "UNIT_COMPLETED":
            wo_id = payload.get("work_order_id")
            sn = payload.get("serial_number")
            status = payload.get("status", "OK")
            defect = payload.get("defect_code")
            vision_mode = payload.get("vision_mode", "SYNTHETIC_FALLBACK")
            if sn and wo_id:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO serial_units
                    (serial_number, work_order_id, final_status, defect_code, vision_mode, created_at, completed_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (sn, wo_id, status, defect, vision_mode, now, payload.get("timestamp", now)),
                )
            if wo_id:
                produced = int(payload.get("produced_qty", 0))
                ok_qty = int(payload.get("ok_qty", 0))
                nok_qty = int(payload.get("nok_qty", 0))
                target = int(payload.get("target_qty", 0))
                wo_status = "COMPLETED" if target > 0 and produced >= target else "RUNNING"
                finished = now if wo_status == "COMPLETED" else None
                conn.execute(
                    """
                    UPDATE work_orders
                    SET produced_qty = ?, ok_qty = ?, nok_qty = ?, status = ?, finished_at = COALESCE(?, finished_at)
                    WHERE work_order_id = ? AND status NOT IN ('SHORT_CLOSED', 'ABORTED')
                    """,
                    (produced, ok_qty, nok_qty, wo_status, finished, wo_id),
                )
                if wo_status == "COMPLETED":
                    row = conn.execute("SELECT recipe_id FROM work_orders WHERE work_order_id = ?", (wo_id,)).fetchone()
                    if row:
                        self.dispatch_next_queued(conn, row["recipe_id"])
