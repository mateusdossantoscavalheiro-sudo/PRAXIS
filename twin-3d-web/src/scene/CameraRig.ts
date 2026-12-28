import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export type CameraId = "OVERVIEW" | "INTERNAL" | "ROBOT_WRIST" | "SCANNER";

export class CameraRig {
  public readonly overview: THREE.PerspectiveCamera;
  public readonly internal: THREE.PerspectiveCamera;
  public readonly robotWrist: THREE.PerspectiveCamera;
  public readonly scanner: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;
  public activeId: CameraId = "OVERVIEW";

  constructor(aspect: number, domElement: HTMLElement, wristNode: THREE.Object3D) {
    this.overview = new THREE.PerspectiveCamera(48, aspect, 0.1, 100);
    this.overview.position.set(4.5, 3.6, 5.2);
    this.controls = new OrbitControls(this.overview, domElement);
    this.controls.enableDamping = true;
    this.controls.target.set(0.4, 0.9, 0);

    this.internal = new THREE.PerspectiveCamera(52, aspect, 0.05, 50);
    this.internal.position.set(0, 1.45, 1.35);
    this.internal.lookAt(0, 0.85, 0);

    // Cam 3: acoplada ao suporte lateral POV do antebraço do robô (enquadra braço + punho + garra)
    this.robotWrist = new THREE.PerspectiveCamera(62, aspect, 0.04, 40);
    this.robotWrist.position.set(0, 0, 0);
    this.robotWrist.rotation.set(0, 0, 0);
    wristNode.add(this.robotWrist);

    this.scanner = new THREE.PerspectiveCamera(44, aspect, 0.08, 10);
    this.scanner.up.set(0, 0, -1);
    this.scanner.position.set(1.55, 1.55, 1.9);
    this.scanner.lookAt(1.55, 0.75, 1.9);
  }

  get active(): THREE.PerspectiveCamera {
    switch (this.activeId) {
      case "INTERNAL": return this.internal;
      case "ROBOT_WRIST": return this.robotWrist;
      case "SCANNER": return this.scanner;
      default: return this.overview;
    }
  }

  setAspect(aspect: number): void {
    this.overview.aspect = aspect;
    this.overview.updateProjectionMatrix();
    this.internal.aspect = aspect;
    this.internal.updateProjectionMatrix();
    this.robotWrist.aspect = aspect;
    this.robotWrist.updateProjectionMatrix();
    this.scanner.aspect = aspect;
    this.scanner.updateProjectionMatrix();
  }

  dispose(): void {
    this.controls.dispose();
  }
}
