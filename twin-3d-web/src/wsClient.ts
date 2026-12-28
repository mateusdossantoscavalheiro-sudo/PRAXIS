export interface StandbyCellSummary {
  process_type: string;
  primary_asset: string;
  packml_state: string;
  work_order_id: string | null;
  produced_qty: number;
  target_qty: number;
  is_running: boolean;
}

export interface KinematicFrame {
  type: "KINEMATIC_FRAME";
  process_type: string;
  packml_state: string;
  work_order_id: string | null;
  serial_number: string | null;
  step: string;
  step_progress: number;
  part_state: string;
  defect_code: string | null;
  robot_joints: number[];
  tool_position: number;
  conveyor_pos: number;
  metrics: Record<string, number>;
  produced_qty: number;
  target_qty: number;
}

export class TwinWsClient {
  private ws: WebSocket | null = null;
  private url: string;
  public onStandby?: (cells: StandbyCellSummary[]) => void;
  public onFrame?: (frame: KinematicFrame) => void;
  public onStatus?: (connected: boolean) => void;

  constructor(url = "ws://127.0.0.1:5050/ws/twin") {
    this.url = url;
  }

  connect(): void {
    this.ws = new WebSocket(this.url);
    this.ws.onopen = () => this.onStatus?.(true);
    this.ws.onclose = () => {
      this.onStatus?.(false);
      setTimeout(() => this.connect(), 2000);
    };
    this.ws.onerror = () => this.ws?.close();
    this.ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "STANDBY_SUMMARY" && Array.isArray(msg.cells)) {
          this.onStandby?.(msg.cells);
        } else if (msg.type === "KINEMATIC_FRAME") {
          this.onFrame?.(msg);
        }
      } catch {
        // ignore invalid frames
      }
    };
  }

  subscribe(processType: string): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "SUBSCRIBE", process_type: processType }));
    }
  }

  unsubscribe(): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "UNSUBSCRIBE" }));
    }
  }

  sendVisionResult(serialNumber: string, status: string, defectCode: string | null, confidence: number): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: "VISION_RESULT",
        serial_number: serialNumber,
        status,
        defect_code: defectCode,
        confidence,
      }));
    }
  }

  close(): void {
    this.ws?.close();
  }
}
