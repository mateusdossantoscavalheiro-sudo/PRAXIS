import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createConveyorAsset, createPrimaryMachine, createRobotAsset, MachineRig, RobotRig } from "./AssetFactory";
import { CameraId, CameraRig } from "./CameraRig";
import { PartMeshSwapper } from "./PartMeshSwapper";
import { CaptureInspectionOutput, ScannerCapture } from "./ScannerCapture";
import { VisionScanPhase } from "../ui/ScannerVisionOverlay";
import { KinematicFrame } from "../wsClient";

/**
 * Garante 1 único contexto WebGL por vez e faz dispose() completo ao sair.
 */
export class SceneManager {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private envRenderTarget: THREE.WebGLRenderTarget;
  private grid: THREE.GridHelper;
  private robot!: RobotRig;
  private machine!: MachineRig;
  private conveyor!: THREE.Group;
  private part: PartMeshSwapper;
  private cameraRig!: CameraRig;
  private scannerCapture = new ScannerCapture();
  private rafId = 0;
  private disposed = false;
  private lastScannedSerial: string | null = null;
  private scanTimers: number[] = [];
  private onVisionCapture: (out: CaptureInspectionOutput) => void;
  private onVisionDispatched: (out: CaptureInspectionOutput) => void;
  private onScanPhase?: (phase: VisionScanPhase, aspect: number) => void;
  private onFps?: (fps: number) => void;
  private processType: string;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    processType: string,
    theme: "dark" | "light",
    onVisionCapture: (out: CaptureInspectionOutput) => void,
    onVisionDispatched: (out: CaptureInspectionOutput) => void,
    onScanPhase?: (phase: VisionScanPhase, aspect: number) => void,
    onFps?: (fps: number) => void
  ) {
    this.processType = processType;
    this.part = new PartMeshSwapper(processType);
    this.onVisionCapture = onVisionCapture;
    this.onVisionDispatched = onVisionDispatched;
    this.onScanPhase = onScanPhase;
    this.onFps = onFps;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(1); // Mantém 60 FPS mesmo em telas HiDPI/GPUs integradas
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = false; // Evita recálculo de sombras em centenas de malhas chanfradas por frame
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.grid = new THREE.GridHelper(14, 28, 0x2b3648, 0x161d27);
    this.scene.add(this.grid);
    this.setTheme(theme);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9);
    const dir = new THREE.DirectionalLight(0xffffff, 1.45);
    dir.position.set(5, 8, 6);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.5);
    rim.position.set(-5, 4, -4);
    this.scene.add(hemi, dir, rim);

    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed || !this.cameraRig) return;
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      this.renderer.setSize(w, h);
      this.cameraRig.setAspect(w / h);
    });
    this.resizeObserver.observe(container);
  }

  getViewportAspect(): number {
    const w = this.renderer.domElement.clientWidth || 800;
    const h = this.renderer.domElement.clientHeight || 600;
    return w / h;
  }

  setTheme(theme: "dark" | "light"): void {
    this.scene.background = new THREE.Color(theme === "dark" ? 0x080b10 : 0xe8eef5);
    this.grid.visible = true;
  }

  async init(): Promise<void> {
    this.machine = await createPrimaryMachine(this.processType);
    this.machine.root.position.set(0, 0, 0);

    this.robot = await createRobotAsset();
    this.robot.root.position.set(-1.6, 0, 1.3);
    this.robot.root.rotation.y = Math.PI / 2;

    this.conveyor = await createConveyorAsset();
    this.conveyor.position.set(0.6, 0, 1.9);

    this.part.group.position.set(0, 0.88, 0);

    this.scene.add(this.machine.root, this.robot.root, this.conveyor, this.part.group);

    this.cameraRig = new CameraRig(this.getViewportAspect(), this.renderer.domElement, this.robot.cameraMount);

    let frames = 0;
    let lastTime = performance.now();

    const loop = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(loop);
      this.cameraRig.controls.update();
      this.renderer.render(this.scene, this.cameraRig.active);

      frames++;
      const now = performance.now();
      if (now - lastTime >= 1000) {
        this.onFps?.(Math.round((frames * 1000) / (now - lastTime)));
        frames = 0;
        lastTime = now;
      }
    };
    loop();
  }

  setCamera(id: CameraId): void {
    if (this.cameraRig) this.cameraRig.activeId = id;
  }

  private clearScanTimers(): void {
    for (const id of this.scanTimers) {
      window.clearTimeout(id);
    }
    this.scanTimers = [];
  }

  applyFrame(frame: KinematicFrame): void {
    if (this.disposed || !this.robot || !this.machine) return;

    const [j1 = 0, j2 = 0, j3 = 0, j4 = 0, j5 = 0, j6 = 0] = frame.robot_joints;
    this.robot.j1.rotation.y = THREE.MathUtils.lerp(this.robot.j1.rotation.y, j1, 0.25);
    this.robot.j2.rotation.x = THREE.MathUtils.lerp(this.robot.j2.rotation.x, j2, 0.25);
    this.robot.j3.rotation.x = THREE.MathUtils.lerp(this.robot.j3.rotation.x, j3, 0.25);
    this.robot.j4.rotation.z = THREE.MathUtils.lerp(this.robot.j4.rotation.z, j4, 0.25);
    this.robot.j5.rotation.x = THREE.MathUtils.lerp(this.robot.j5.rotation.x, j5, 0.25);
    this.robot.j6.rotation.z = THREE.MathUtils.lerp(this.robot.j6.rotation.z, j6, 0.25);

    this.machine.toolHead.position.y = 1.75 - frame.tool_position * 0.68;
    this.part.setState(frame.part_state, frame.process_type);

    if (frame.step === "SCAN" || frame.step === "DONE") {
      // 0.95 + 0.857 * 0.7 = 1.55 (exatamente sob o eixo óptico da Cam 4!)
      this.part.group.position.set(0.95 + frame.conveyor_pos * 0.7, 0.78, 1.9);
    } else if (frame.step === "LOAD") {
      this.part.group.position.set(-1.0 + frame.step_progress * 1.0, 0.95, 1.0 - frame.step_progress * 1.0);
    } else if (frame.step === "UNLOAD") {
      this.part.group.position.set(frame.step_progress * 0.95, 0.95 - frame.step_progress * 0.17, frame.step_progress * 1.9);
    } else {
      this.part.group.position.set(0, 0.88, 0);
    }

    if (frame.step !== "SCAN" && this.lastScannedSerial && frame.serial_number !== this.lastScannedSerial) {
      this.onScanPhase?.({ phase: "IDLE" }, this.getViewportAspect());
    }

    if (frame.step === "SCAN" && frame.serial_number && frame.serial_number !== this.lastScannedSerial) {
      this.lastScannedSerial = frame.serial_number;
      this.clearScanTimers();

      const sn = frame.serial_number;
      const proc = frame.process_type;
      const pState = frame.part_state;

      // Fase 1 (0 -> 1.25s): Lock óptico e varredura a laser sobre a peça
      this.onScanPhase?.({ phase: "SCANNING", serialNumber: sn, processType: proc }, this.getViewportAspect());

      // Aguarda 340ms p/ a peça estacionar cravada em x=1.55 antes de capturar o PNG da Cam 4
      const tCapture = window.setTimeout(() => {
        if (this.disposed) return;
        void this.scannerCapture
          .captureAndInspect(this.renderer, this.scene, this.cameraRig.scanner, sn, proc, pState)
          .then((out) => {
            if (this.disposed) return;

            // Fase 2 (~1.25s após início do SCAN): Exibe laudo e pisca VERDE ou VERMELHO + quadrado do defeito!
            const tVerdict = window.setTimeout(() => {
              if (this.disposed) return;
              this.onVisionCapture(out);
              this.onScanPhase?.({ phase: "VERDICT", output: out }, this.getViewportAspect());

              // Fase 3 (~2.20s após início do SCAN): Envia resultado final ao C# encerrando o ciclo da peça
              const tFinish = window.setTimeout(() => {
                if (this.disposed) return;
                this.onVisionDispatched(out);
                this.onScanPhase?.({ phase: "IDLE" }, this.getViewportAspect());
              }, 950);
              this.scanTimers.push(tFinish);
            }, 900);
            this.scanTimers.push(tVerdict);
          });
      }, 340);
      this.scanTimers.push(tCapture);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.clearScanTimers();
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.cameraRig?.dispose();
    this.scannerCapture.dispose();
    this.part.disposeCurrent();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.map?.dispose();
            m.bumpMap?.dispose();
            m.roughnessMap?.dispose();
            m.normalMap?.dispose();
          }
          m.dispose();
        });
      }
    });

    this.scene.environment = null;
    this.envRenderTarget.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
