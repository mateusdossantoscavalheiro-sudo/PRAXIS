import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildDetailedConveyor } from "./assets/ConveyorBuilder";
import { buildDetailedCncLathe } from "./assets/CncLatheBuilder";
import { buildDetailedStampingPress } from "./assets/StampingPressBuilder";
import { buildDetailedRobotArm } from "./assets/RobotArmBuilder";

export interface RobotRig {
  root: THREE.Group;
  j1: THREE.Object3D;
  j2: THREE.Object3D;
  j3: THREE.Object3D;
  j4: THREE.Object3D;
  j5: THREE.Object3D;
  j6: THREE.Object3D;
  wrist: THREE.Object3D;
  cameraMount: THREE.Object3D;
  gripperLeftJaw: THREE.Object3D;
  gripperRightJaw: THREE.Object3D;
}

export interface MachineRig {
  root: THREE.Group;
  toolHead: THREE.Object3D;
  slidingDoor?: THREE.Object3D;
  doorClosedX?: number;
  doorOpenX?: number;
  rotatingChuck?: THREE.Object3D;
}

const loader = new GLTFLoader();

async function tryLoadGlb(path: string): Promise<THREE.Group | null> {
  return new Promise((resolve) => {
    loader.load(
      path,
      (gltf) => resolve(gltf.scene),
      undefined,
      () => resolve(null)
    );
  });
}

export async function createRobotAsset(): Promise<RobotRig> {
  const glb = await tryLoadGlb("/models/robot_6axis.glb");
  if (glb) {
    const root = new THREE.Group();
    root.name = "robot_01";
    root.add(glb);
    const wrist = new THREE.Object3D();
    wrist.position.set(0, 1.8, 0.8);
    root.add(wrist);
    return {
      root,
      j1: glb,
      j2: glb,
      j3: glb,
      j4: wrist,
      j5: wrist,
      j6: wrist,
      wrist,
      cameraMount: wrist,
      gripperLeftJaw: wrist,
      gripperRightJaw: wrist,
    };
  }

  return buildDetailedRobotArm();
}

export async function createPrimaryMachine(processType: string): Promise<MachineRig> {
  const isPress = processType === "ESTAMPAGEM";
  const glbPath = isPress ? "/models/press_01.glb" : "/models/cnc_01.glb";
  const glb = await tryLoadGlb(glbPath);

  if (glb) {
    const root = new THREE.Group();
    root.name = isPress ? "press_01" : "cnc_01";
    root.add(glb);
    const toolHead = new THREE.Object3D();
    toolHead.position.set(0, 1.5, 0);
    root.add(toolHead);
    return { root, toolHead };
  }

  if (!isPress) {
    return buildDetailedCncLathe(processType);
  }

  return buildDetailedStampingPress();
}

export async function createConveyorAsset(): Promise<THREE.Group> {
  const glb = await tryLoadGlb("/models/conveyor_01.glb");
  if (glb) {
    const root = new THREE.Group();
    root.name = "conveyor_01";
    root.add(glb);
    return root;
  }
  return buildDetailedConveyor();
}
