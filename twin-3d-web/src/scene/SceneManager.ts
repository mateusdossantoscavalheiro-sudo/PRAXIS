import * as THREE from "three";
import { createConveyorAsset, createPrimaryMachine, createRobotAsset, MachineRig, RobotRig } from "./AssetFactory";
import { buildDispatchCrate, buildInfeedConveyor, InfeedConveyorRig } from "./assets/InfeedSupplyAndCrateBuilder";
import { buildFactoryEnvironment } from "./assets/FactoryEnvironmentBuilder";
import { CameraId, CameraRig } from "./CameraRig";
import { PartMeshSwapper } from "./PartMeshSwapper";
import { RobotJointPose, smoothQuintic, solveRobotIK } from "./RobotKinematics";
import { CaptureInspectionOutput, ScannerCapture } from "./ScannerCapture";
import { VisionScanPhase } from "../ui/ScannerVisionOverlay";
import { KinematicFrame } from "../wsClient";

// Coordenadas-chave da célula industrial PRAXIS
const ROBOT_BASE_POS = new THREE.Vector3(-0.15, 0, 2.15);
const ROBOT_READY_POS = new THREE.Vector3(-0.15, 1.28, 1.25);

const INFEED_CONV_POS = new THREE.Vector3(-2.68, 0, 2.15);
const INFEED_PICK_POS = new THREE.Vector3(-1.90, 0.78, 2.15);
const INFEED_HOVER_POS = new THREE.Vector3(-1.90, 1.18, 2.15);

const DOOR_ENTRY_POS = new THREE.Vector3(0.0, 1.06, 1.20);
const MACHINE_PART_POS = new THREE.Vector3(0.0, 0.88, 0.0);

const OUTFEED_CONV_POS = new THREE.Vector3(2.65, 0, 1.90);
const OUTFEED_DROP_POS = new THREE.Vector3(1.32, 0.78, 1.90);
const OUTFEED_HOVER_POS = new THREE.Vector3(1.32, 1.18, 1.90);
const SCANNER_STOP_POS = new THREE.Vector3(3.60, 0.78, 1.90);
const CONVEYOR_HEAD_X = 4.40;
const CRATE_POS = new THREE.Vector3(4.84, 0, 1.90);

const JAW_OPEN_X = 0.250;
const JAW_CLAMP_X = 0.194;

function lerpAngleShortest(current: number, target: number, t: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

/**
 * Garante 1 único contexto WebGL por vez, alto desempenho (60 FPS sem PMREM cubemap pesado)
 * e coreografia industrial completa a 60 FPS com Cinemática Inversa de 6 Eixos (6-DOF IK).
 */
export class SceneManager {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private factoryEnv: THREE.Group;
  private robot!: RobotRig;
  private machine!: MachineRig;
  private conveyor!: THREE.Group;
  private infeed!: InfeedConveyorRig;
  private crate!: THREE.Group;
  private part: PartMeshSwapper;
  private cameraRig!: CameraRig;
  private scannerCapture = new ScannerCapture();
  private rafId = 0;
  private disposed = false;

  // Estado contínuo de animação 60 FPS sincronizado com frames 20 Hz do Motor OT
  private currentStep = "IDLE";
  private currentSerial: string | null = null;
  private targetPartState = "RAW";
  private stepLocalProgress = 0;
  private stepDurationSec = 1.0;
  private toolPosition = 0;

  // Controle dedicado do ciclo SCAN -> Flash -> Queda no Caixote
  private lastScannedSerial: string | null = null;
  private scanElapsedSec = 0;
  private scanCaptureTriggered = false;
  private scanVerdictTriggered = false;
  private scanDispatchTriggered = false;
  private pendingVisionOutput: CaptureInspectionOutput | null = null;

  // Variáveis reutilizáveis p/ zero alocação por frame
  private readonly tmpTarget = new THREE.Vector3();
  private currentDoorRatio = 0;
  private currentJawOpen = 1;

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

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      stencil: false,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = false;
    // Iluminação analítica direta sem PMREM cubemap lookup por pixel -> triplica o FPS em close-ups!
    this.renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(this.renderer.domElement);

    this.factoryEnv = buildFactoryEnvironment();
    this.scene.add(this.factoryEnv);
    this.scene.fog = new THREE.FogExp2(theme === "dark" ? 0x0b0f16 : 0xdde5f0, 0.024);
    this.setTheme(theme);

    // Iluminação ultra-enxuta (2 luzes globais apenas!) focada no processo principal p/ 60 FPS na orbital e 30+ nas cams 2/3/4
    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x1e293b, 1.45);
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    keyLight.position.set(4.5, 9, 6.5);
    this.scene.add(hemi, keyLight);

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
    const bgHex = theme === "dark" ? 0x0b0f16 : 0xdde5f0;
    this.scene.background = new THREE.Color(bgHex);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(bgHex);
    }
  }

  async init(): Promise<void> {
    this.machine = await createPrimaryMachine(this.processType);
    this.machine.root.position.set(0, 0, 0);

    this.robot = await createRobotAsset();
    this.robot.root.position.copy(ROBOT_BASE_POS);
    this.robot.root.rotation.set(0, 0, 0);

    this.infeed = buildInfeedConveyor(this.processType);
    this.infeed.root.position.copy(INFEED_CONV_POS);

    this.conveyor = await createConveyorAsset();
    this.conveyor.position.copy(OUTFEED_CONV_POS);

    this.crate = buildDispatchCrate();
    this.crate.position.copy(CRATE_POS);

    this.part.group.position.copy(MACHINE_PART_POS);
    this.part.group.visible = false;

    this.scene.add(
      this.machine.root,
      this.robot.root,
      this.infeed.root,
      this.conveyor,
      this.crate,
      this.part.group
    );

    // Posiciona o robô inicialmente em postura Ready elegante
    const readyPose = solveRobotIK(ROBOT_BASE_POS, ROBOT_READY_POS, 0.35, 0, 0);
    this.applyRobotPoseImmediate(readyPose);

    this.cameraRig = new CameraRig(this.getViewportAspect(), this.renderer.domElement, this.robot.cameraMount);

    let frames = 0;
    let fpsTimer = performance.now();
    let prevFrameTime = performance.now();

    const loop = (now: number) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(loop);

      const dt = Math.min(0.08, Math.max(0.001, (now - prevFrameTime) / 1000));
      prevFrameTime = now;

      this.updateChoreography60Fps(dt);
      const updateLife = this.factoryEnv.userData.updateLife as ((sec: number) => void) | undefined;
      if (updateLife) updateLife(now * 0.001);
      this.cameraRig.controls.update();
      this.renderer.render(this.scene, this.cameraRig.active);

      frames++;
      if (now - fpsTimer >= 1000) {
        this.onFps?.(Math.round((frames * 1000) / (now - fpsTimer)));
        frames = 0;
        fpsTimer = now;
      }
    };
    this.rafId = requestAnimationFrame(loop);
  }

  setCamera(id: CameraId): void {
    if (this.cameraRig) this.cameraRig.activeId = id;
  }

  applyFrame(frame: KinematicFrame): void {
    if (this.disposed || !this.robot || !this.machine) return;

    const stepChanged = frame.step !== this.currentStep || frame.serial_number !== this.currentSerial;
    this.currentStep = frame.step;
    this.currentSerial = frame.serial_number;
    this.targetPartState = frame.part_state || "RAW";
    this.toolPosition = frame.tool_position;

    this.stepDurationSec =
      frame.step === "LOAD"
        ? 2.8
        : frame.step === "UNLOAD"
          ? 2.6
          : frame.step === "PROCESS"
            ? this.processType === "ESTAMPAGEM"
              ? 2.4
              : 3.1
            : 2.9;

    if (stepChanged) {
      this.stepLocalProgress = frame.step_progress;
      if (frame.step === "SCAN" && frame.serial_number && frame.serial_number !== this.lastScannedSerial) {
        this.lastScannedSerial = frame.serial_number;
        this.scanElapsedSec = 0;
        this.scanCaptureTriggered = false;
        this.scanVerdictTriggered = false;
        this.scanDispatchTriggered = false;
        this.pendingVisionOutput = null;
      } else if (frame.step !== "SCAN") {
        this.onScanPhase?.({ phase: "IDLE" }, this.getViewportAspect());
      }
    } else {
      // Corrige deriva suave sem causar saltos visuais
      if (Math.abs(frame.step_progress - this.stepLocalProgress) > 0.18) {
        this.stepLocalProgress = THREE.MathUtils.lerp(this.stepLocalProgress, frame.step_progress, 0.35);
      }
    }
  }

  private updateChoreography60Fps(dt: number): void {
    if (!this.robot || !this.machine) return;

    if (this.currentStep !== "IDLE" && this.currentStep !== "MICRO_STOP") {
      this.stepLocalProgress = Math.min(1.0, this.stepLocalProgress + dt / this.stepDurationSec);
    }

    const p = this.stepLocalProgress;
    let desiredDoor = 0;
    let desiredJawOpen = 1;
    let desiredPitch = 0.35;
    let rollJ4 = 0;
    let rollJ6 = 0;
    let outfeedBeltSpeed = 0;
    let infeedBeltSpeed = 0;

    this.tmpTarget.copy(ROBOT_READY_POS);

    if (this.currentStep === "LOAD") {
      this.part.setState("RAW", this.processType);
      this.part.group.visible = true;
      this.part.group.rotation.set(0, 0, 0);

      // Esconde o 1º blank da fila enquanto a peça ativa ocupa o batente; depois avança a fila!
      const b0 = this.infeed.queuedBlanks[0];
      const b1 = this.infeed.queuedBlanks[1];

      if (p < 0.22) {
        // 1) Robô gira à esquerda até a esteira alimentadora (garra aberta)
        const u = smoothQuintic(p / 0.22);
        this.lerpArc(ROBOT_READY_POS, INFEED_HOVER_POS, INFEED_PICK_POS, u, this.tmpTarget);
        desiredPitch = THREE.MathUtils.lerp(0.35, 0.52, u);
        rollJ4 = THREE.MathUtils.lerp(0, -0.24, Math.sin(u * Math.PI));
        desiredJawOpen = 1;
        this.part.group.position.copy(INFEED_PICK_POS);
        if (b0) b0.position.x = 0.22;
        if (b1) b1.position.x = -0.36;
      } else if (p < 0.30) {
        // 2) Mandíbulas da garra Schunk fecham e agarram a peça RAW!
        const u = smoothQuintic((p - 0.22) / 0.08);
        this.tmpTarget.copy(INFEED_PICK_POS);
        desiredPitch = 0.52;
        desiredJawOpen = 1 - u;
        this.part.group.position.copy(INFEED_PICK_POS);
      } else if (p < 0.58) {
        // 3) Robô ergue a peça RAW e gira p/ frente do ativo ENQUANTO a porta deslizante abre!
        const u = smoothQuintic((p - 0.30) / 0.28);
        this.lerpArc(INFEED_PICK_POS, INFEED_HOVER_POS, DOOR_ENTRY_POS, u, this.tmpTarget);
        this.tmpTarget.y += Math.sin(u * Math.PI) * 0.16;
        desiredPitch = THREE.MathUtils.lerp(0.52, 0.22, u);
        rollJ4 = Math.sin(u * Math.PI) * 0.32;
        rollJ6 = Math.sin(u * Math.PI) * -0.28;
        desiredJawOpen = 0;
        desiredDoor = smoothQuintic(Math.min(1, (p - 0.28) / 0.22));

        // Peça viaja presa exatamente no TCP da garra!
        this.part.group.position.copy(this.tmpTarget);
        this.part.group.rotation.y = Math.atan2(
          this.tmpTarget.x - ROBOT_BASE_POS.x,
          this.tmpTarget.z - ROBOT_BASE_POS.z
        ) + Math.PI;

        // Esteira alimentadora anda trazendo o próximo blank para o batente
        infeedBeltSpeed = 1.1;
        if (b0) b0.position.x = THREE.MathUtils.lerp(0.22, 0.78, u);
        if (b1) b1.position.x = THREE.MathUtils.lerp(-0.36, 0.22, u);
      } else if (p < 0.76) {
        // 4) Com a porta 100% aberta, robô entra reto pela porta e assenta a peça RAW em (0, 0.88, 0)
        const u = smoothQuintic((p - 0.58) / 0.18);
        this.tmpTarget.lerpVectors(DOOR_ENTRY_POS, MACHINE_PART_POS, u);
        desiredPitch = THREE.MathUtils.lerp(0.22, 0.14, u);
        desiredJawOpen = 0;
        desiredDoor = 1;
        this.part.group.position.copy(this.tmpTarget);
        this.part.group.rotation.y = (1 - u) * 0.08;
      } else if (p < 0.83) {
        // 5) Garra abre soltando a peça RAW na placa/matriz
        const u = smoothQuintic((p - 0.76) / 0.07);
        this.tmpTarget.copy(MACHINE_PART_POS);
        desiredPitch = 0.14;
        desiredJawOpen = u;
        desiredDoor = 1;
        this.part.group.position.copy(MACHINE_PART_POS);
        this.part.group.rotation.set(0, 0, 0);
      } else {
        // 6) Robô recua para fora da câmara e a porta fecha atrás do braço!
        const u = smoothQuintic((p - 0.83) / 0.17);
        this.lerpArc(MACHINE_PART_POS, DOOR_ENTRY_POS, ROBOT_READY_POS, u, this.tmpTarget);
        desiredPitch = THREE.MathUtils.lerp(0.14, 0.35, u);
        desiredJawOpen = 1;
        desiredDoor = p < 0.90 ? 1 : 1 - smoothQuintic((p - 0.90) / 0.10);
        this.part.group.position.copy(MACHINE_PART_POS);
      }
    } else if (this.currentStep === "PROCESS") {
      // Porta fechada; ferramenta/prensa desce e transforma a peça no ponto morto inferior
      desiredDoor = 0;
      desiredJawOpen = 1;
      this.tmpTarget.copy(ROBOT_READY_POS);
      this.part.group.visible = true;
      this.part.group.position.copy(MACHINE_PART_POS);

      const visualState = p < 0.52 ? "RAW" : this.targetPartState;
      this.part.setState(visualState, this.processType);

      // Gira placa do torno e peça (em USINAGEM) durante corte
      if (this.machine.rotatingChuck) {
        this.machine.rotatingChuck.rotation.x += dt * 16;
      }
      if (this.processType === "USINAGEM") {
        this.part.group.rotation.y += dt * 12;
      } else {
        this.part.group.rotation.set(0, 0, 0);
      }
    } else if (this.currentStep === "UNLOAD") {
      this.part.setState(this.targetPartState, this.processType);
      this.part.group.visible = true;
      this.part.group.rotation.set(0, 0, 0);

      if (p < 0.16) {
        // 1) Porta do ativo se abre enquanto o robô alinha na entrada
        const u = smoothQuintic(p / 0.16);
        desiredDoor = u;
        desiredJawOpen = 1;
        this.tmpTarget.lerpVectors(ROBOT_READY_POS, DOOR_ENTRY_POS, u);
        desiredPitch = THREE.MathUtils.lerp(0.35, 0.20, u);
        this.part.group.position.copy(MACHINE_PART_POS);
      } else if (p < 0.34) {
        // 2) Robô entra pela porta aberta até a peça pronta/defeituosa em (0, 0.88, 0)
        const u = smoothQuintic((p - 0.16) / 0.18);
        desiredDoor = 1;
        desiredJawOpen = 1;
        this.tmpTarget.lerpVectors(DOOR_ENTRY_POS, MACHINE_PART_POS, u);
        desiredPitch = THREE.MathUtils.lerp(0.20, 0.14, u);
        this.part.group.position.copy(MACHINE_PART_POS);
      } else if (p < 0.42) {
        // 3) Mandíbulas fecham segurando a peça processada
        const u = smoothQuintic((p - 0.34) / 0.08);
        desiredDoor = 1;
        desiredJawOpen = 1 - u;
        this.tmpTarget.copy(MACHINE_PART_POS);
        desiredPitch = 0.14;
        this.part.group.position.copy(MACHINE_PART_POS);
      } else if (p < 0.62) {
        // 4) Robô retira a peça de dentro do ativo e a porta se fecha logo após sair!
        const u = smoothQuintic((p - 0.42) / 0.20);
        this.tmpTarget.lerpVectors(MACHINE_PART_POS, DOOR_ENTRY_POS, u);
        this.tmpTarget.y += Math.sin(u * Math.PI) * 0.08;
        desiredPitch = THREE.MathUtils.lerp(0.14, 0.26, u);
        desiredJawOpen = 0;
        desiredDoor = p < 0.54 ? 1 : 1 - smoothQuintic((p - 0.54) / 0.14);
        this.part.group.position.copy(this.tmpTarget);
      } else if (p < 0.84) {
        // 5) Robô gira 6-DOF à direita e pousa a peça sobre a esteira de inspeção!
        const u = smoothQuintic((p - 0.62) / 0.22);
        this.lerpArc(DOOR_ENTRY_POS, OUTFEED_HOVER_POS, OUTFEED_DROP_POS, u, this.tmpTarget);
        desiredPitch = THREE.MathUtils.lerp(0.26, 0.52, u);
        rollJ4 = Math.sin(u * Math.PI) * -0.30;
        rollJ6 = Math.sin(u * Math.PI) * 0.25;
        desiredJawOpen = 0;
        desiredDoor = 0;
        this.part.group.position.copy(this.tmpTarget);
        this.part.group.rotation.y = (1 - u) * (Math.atan2(
          this.tmpTarget.x - ROBOT_BASE_POS.x,
          this.tmpTarget.z - ROBOT_BASE_POS.z
        ) - Math.PI * 0.5);
      } else if (p < 0.90) {
        // 6) Mandíbulas abrem depositando a peça sobre a cinta da esteira
        const u = smoothQuintic((p - 0.84) / 0.06);
        this.tmpTarget.copy(OUTFEED_DROP_POS);
        desiredPitch = 0.52;
        desiredJawOpen = u;
        this.part.group.position.copy(OUTFEED_DROP_POS);
      } else {
        // 7) Robô recolhe de volta para posição neutra Ready
        const u = smoothQuintic((p - 0.90) / 0.10);
        this.lerpArc(OUTFEED_DROP_POS, OUTFEED_HOVER_POS, ROBOT_READY_POS, u, this.tmpTarget);
        desiredPitch = THREE.MathUtils.lerp(0.52, 0.35, u);
        desiredJawOpen = 1;
        this.part.group.position.copy(OUTFEED_DROP_POS);
      }
    } else if (this.currentStep === "SCAN" || this.currentStep === "DONE") {
      desiredDoor = 0;
      desiredJawOpen = 1;
      this.tmpTarget.copy(ROBOT_READY_POS);
      this.part.setState(this.targetPartState, this.processType);

      this.scanElapsedSec += dt;
      const t = this.scanElapsedSec;

      if (t < 0.60) {
        // Fase A: Esteira anda levando a peça da zona de soltura (1.32) até a Cam 4 (3.60)
        const u = smoothQuintic(t / 0.60);
        this.part.group.visible = true;
        this.part.group.rotation.set(0, 0, 0);
        this.part.group.position.lerpVectors(OUTFEED_DROP_POS, SCANNER_STOP_POS, u);
        outfeedBeltSpeed = 2.6;
      } else if (t < 2.35) {
        // Fase B & C: Esteira pausa sob a Cam 4 p/ captura OpenCV + Flash Verde/Vermelho no HUD!
        this.part.group.visible = true;
        this.part.group.rotation.set(0, 0, 0);
        this.part.group.position.copy(SCANNER_STOP_POS);
        outfeedBeltSpeed = 0;

        if (!this.scanCaptureTriggered && this.currentSerial) {
          this.scanCaptureTriggered = true;
          const sn = this.currentSerial;
          const proc = this.processType;
          const st = this.targetPartState;
          this.onScanPhase?.({ phase: "SCANNING", serialNumber: sn, processType: proc }, this.getViewportAspect());

          void this.scannerCapture
            .captureAndInspect(this.renderer, this.scene, this.cameraRig.scanner, sn, proc, st)
            .then((out) => {
              if (!this.disposed) this.pendingVisionOutput = out;
            });
        }

        if (t >= 1.50 && !this.scanVerdictTriggered && this.pendingVisionOutput) {
          this.scanVerdictTriggered = true;
          this.onVisionCapture(this.pendingVisionOutput);
          this.onScanPhase?.({ phase: "VERDICT", output: this.pendingVisionOutput }, this.getViewportAspect());
        }
      } else if (t < 2.96) {
        // Fase D: Esteira volta a girar, leva a peça até a ponta (4.40) e despeja dentro do Caixote (4.84)!
        if (this.scanVerdictTriggered) {
          this.onScanPhase?.({ phase: "IDLE" }, this.getViewportAspect());
        }
        outfeedBeltSpeed = 2.6;

        if (t < 2.64) {
          const u = (t - 2.35) / 0.29;
          this.part.group.visible = true;
          this.part.group.position.set(
            THREE.MathUtils.lerp(SCANNER_STOP_POS.x, CONVEYOR_HEAD_X, u),
            0.78,
            1.90
          );
          this.part.group.rotation.set(0, 0, 0);
        } else {
          // Queda parabólica realista por gravidade para dentro do caixote oco!
          const v = Math.min(1, (t - 2.64) / 0.28);
          this.part.group.visible = v < 0.96;
          this.part.group.position.set(
            CONVEYOR_HEAD_X + v * 0.42,
            0.78 - v * v * 0.56,
            1.90
          );
          this.part.group.rotation.set(0, 0, -v * 0.95);
        }
      } else {
        // Peça desapareceu dentro do caixote -> despacha laudo final ao Motor C#!
        this.part.group.visible = false;
        outfeedBeltSpeed = 0;
        if (!this.scanDispatchTriggered) {
          this.scanDispatchTriggered = true;
          if (this.pendingVisionOutput) {
            this.onVisionDispatched(this.pendingVisionOutput);
          }
          this.onScanPhase?.({ phase: "IDLE" }, this.getViewportAspect());
        }
      }
    } else {
      // IDLE / STANDBY
      desiredDoor = 0;
      desiredJawOpen = 1;
      this.part.group.visible = false;
    }

    // 1. Aplica Cinemática Inversa 6-DOF suave pelo menor arco angular (elimina flick de 180°/-180° em J1!)
    const targetPose = solveRobotIK(ROBOT_BASE_POS, this.tmpTarget, desiredPitch, rollJ4, rollJ6);
    const k = Math.min(1, dt * 16);
    this.robot.j1.rotation.y = lerpAngleShortest(this.robot.j1.rotation.y, targetPose.j1, k);
    this.robot.j2.rotation.x = lerpAngleShortest(this.robot.j2.rotation.x, targetPose.j2, k);
    this.robot.j3.rotation.x = lerpAngleShortest(this.robot.j3.rotation.x, targetPose.j3, k);
    this.robot.j4.rotation.z = lerpAngleShortest(this.robot.j4.rotation.z, targetPose.j4, k);
    this.robot.j5.rotation.x = lerpAngleShortest(this.robot.j5.rotation.x, targetPose.j5, k);
    this.robot.j6.rotation.z = lerpAngleShortest(this.robot.j6.rotation.z, targetPose.j6, k);

    // 2. Abertura / Fechamento paralelo sincronizado das mandíbulas da garra Schunk
    this.currentJawOpen = THREE.MathUtils.lerp(this.currentJawOpen, desiredJawOpen, Math.min(1, dt * 22));
    const jawX = THREE.MathUtils.lerp(JAW_CLAMP_X, JAW_OPEN_X, this.currentJawOpen);
    this.robot.gripperLeftJaw.position.x = -jawX;
    this.robot.gripperRightJaw.position.x = jawX;

    // 3. Deslizamento suave da porta frontal do CNC / Estampadeira
    this.currentDoorRatio = THREE.MathUtils.lerp(this.currentDoorRatio, desiredDoor, Math.min(1, dt * 14));
    if (this.machine.slidingDoor) {
      const closedX = this.machine.doorClosedX ?? -0.12;
      const openX = this.machine.doorOpenX ?? 0.86;
      this.machine.slidingDoor.position.x = THREE.MathUtils.lerp(closedX, openX, this.currentDoorRatio);
    }

    // 4. Movimento vertical da ferramenta / martelo da prensa
    const targetToolY = 1.75 - this.toolPosition * 0.68;
    this.machine.toolHead.position.y = THREE.MathUtils.lerp(
      this.machine.toolHead.position.y,
      targetToolY,
      Math.min(1, dt * 18)
    );

    // 5. Scroll UV das cintas e rotação física dos tambores/polias das duas esteiras!
    if (outfeedBeltSpeed > 0 && this.conveyor) {
      const beltTex = this.conveyor.userData.beltTexture as THREE.CanvasTexture | undefined;
      if (beltTex) beltTex.offset.x -= dt * outfeedBeltSpeed * 0.45;
      const rollers = this.conveyor.userData.rollers as THREE.Object3D[] | undefined;
      if (rollers) {
        for (const r of rollers) r.rotation.z -= dt * outfeedBeltSpeed * 3.8;
      }
    }

    if (infeedBeltSpeed > 0 && this.infeed) {
      this.infeed.beltTexture.offset.x -= dt * infeedBeltSpeed * 0.45;
      for (const r of this.infeed.rollers) {
        r.rotation.z -= dt * infeedBeltSpeed * 3.5;
      }
    }
  }

  private lerpArc(
    a: THREE.Vector3,
    mid: THREE.Vector3,
    b: THREE.Vector3,
    t: number,
    out: THREE.Vector3
  ): void {
    const inv = 1 - t;
    out.x = inv * inv * a.x + 2 * inv * t * mid.x + t * t * b.x;
    out.y = inv * inv * a.y + 2 * inv * t * mid.y + t * t * b.y;
    out.z = inv * inv * a.z + 2 * inv * t * mid.z + t * t * b.z;
  }

  private applyRobotPoseImmediate(pose: RobotJointPose): void {
    this.robot.j1.rotation.y = pose.j1;
    this.robot.j2.rotation.x = pose.j2;
    this.robot.j3.rotation.x = pose.j3;
    this.robot.j4.rotation.z = pose.j4;
    this.robot.j5.rotation.x = pose.j5;
    this.robot.j6.rotation.z = pose.j6;
  }

  dispose(): void {
    this.disposed = true;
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

    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
