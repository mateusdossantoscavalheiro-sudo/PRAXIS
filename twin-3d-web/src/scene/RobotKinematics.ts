import * as THREE from "three";

export interface RobotJointPose {
  j1: number; // Yaw base (Y)
  j2: number; // Shoulder pitch (X)
  j3: number; // Elbow pitch (X)
  j4: number; // Forearm roll (Z)
  j5: number; // Wrist pitch (X)
  j6: number; // Tool flange roll (Z)
}

/**
 * Cinemática Inversa Analítica de 6 Eixos (6-DOF IK) calibrada exatamente
 * para as dimensões reais dos elos do RobotArmBuilder (VIRALDI VR-2600HD):
 * - Base J1 -> Ombro J2: altura Y = 0.80 m, avanço frontal Z = +0.20 m
 * - Braço J2 -> Cotovelo J3: comprimento L2 = 1.22 m (ao longo de +Y local)
 * - Cotovelo J3 -> Punho J5: offset (Y = +0.05 m, Z = +1.09 m) -> L3 = 1.0911 m
 * - Punho J5 -> Centro de Pega da Garra (TCP): L_tcp = 0.415 m (ao longo de +Z local)
 */
const SHOULDER_Y = 0.80;
const SHOULDER_R = 0.20;
const L2 = 1.22;
const FOREARM_Y = 0.05;
const FOREARM_Z = 1.09;
const L3 = Math.hypot(FOREARM_Y, FOREARM_Z); // 1.091146 m
const DELTA0 = Math.atan2(FOREARM_Y, FOREARM_Z); // 0.04584 rad
const L_TCP = 0.415;

export function solveRobotIK(
  robotBaseWorld: THREE.Vector3,
  targetTcpWorld: THREE.Vector3,
  gripperPitchDownRad: number,
  forearmRollRad = 0,
  flangeRollRad = 0
): RobotJointPose {
  const dx = targetTcpWorld.x - robotBaseWorld.x;
  const dz = targetTcpWorld.z - robotBaseWorld.z;
  const ty = targetTcpWorld.y - robotBaseWorld.y;

  // 1. Eixo 1 (Yaw horizontal apontando +Z_j1 para o alvo)
  const j1 = Math.atan2(dx, dz);
  const rTcp = Math.hypot(dx, dz);

  // 2. Recua do TCP até o centro da junta esférica do punho (J5)
  const rw = rTcp - L_TCP * Math.cos(gripperPitchDownRad);
  const yw = ty + L_TCP * Math.sin(gripperPitchDownRad);

  // 3. Vetor do Ombro (J2) até o Punho (J5) no plano vertical do braço
  const dR = rw - SHOULDER_R;
  const dY = yw - SHOULDER_Y;
  const maxReach = L2 + L3 - 0.02;
  const minReach = Math.abs(L2 - L3) + 0.04;
  const rawDist = Math.hypot(dR, dY);
  const dist = THREE.MathUtils.clamp(rawDist, minReach, maxReach);

  // 4. Lei dos Cossenos (solução industrial Elbow-Up!)
  const cosBeta = THREE.MathUtils.clamp(
    (L2 * L2 + dist * dist - L3 * L3) / (2 * L2 * dist),
    -1,
    1
  );
  const alphaTarget = Math.atan2(dR, dY);
  const j2 = alphaTarget - Math.acos(cosBeta);

  // 5. Posição resultante do cotovelo J3 e inclinação do antebraço até J5
  const r3 = SHOULDER_R + L2 * Math.sin(j2);
  const y3 = SHOULDER_Y + L2 * Math.cos(j2);
  const psi = Math.atan2(-(yw - y3), rw - r3);
  const j3 = psi + DELTA0 - j2;

  // 6. Compensação do punho J5 para manter o ângulo exato de ataque da garra
  const j5 = gripperPitchDownRad - (j2 + j3);

  return {
    j1,
    j2,
    j3,
    j4: forearmRollRad,
    j5,
    j6: flangeRollRad,
  };
}

/**
 * Interpolação suave S-curve (Quintic Smoothstep) sem solavancos mecânicos.
 */
export function smoothQuintic(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}
