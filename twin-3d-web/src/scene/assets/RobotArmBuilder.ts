import * as THREE from "three";
import { RobotRig } from "../AssetFactory";
import { optimizeStaticGroup } from "./GeometryOptimizer";

function createChamferedBox(w: number, h: number, d: number, bevel = 0.01): THREE.ExtrudeGeometry {
  const hw = Math.max(0.002, w / 2 - bevel);
  const hh = Math.max(0.002, h / 2 - bevel);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.002, d - bevel * 2),
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geo.center();
  return geo;
}

/**
 * Gera texturas de alta resolução para o logotipo do braço, escala de graus J1,
 * avisos de segurança ISO e plaqueta técnica do robô.
 */
function createRobotDecalTexture(
  kind: "ARM_LOGO" | "WORKSPACE_WARN" | "NAMEPLATE" | "DEGREE_SCALE" | "GRIPPER_TAG"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");

  if (kind === "ARM_LOGO") {
    canvas.width = 760;
    canvas.height = 170;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ea580c";
    ctx.fillRect(0, 0, 760, 170);

    // Faixa diagonal técnica preta
    ctx.fillStyle = "#111827";
    ctx.beginPath();
    ctx.moveTo(0, 132);
    ctx.lineTo(760, 132);
    ctx.lineTo(760, 170);
    ctx.lineTo(0, 170);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#111827";
    ctx.font = "900 58px Arial Black, Arial, sans-serif";
    ctx.fillText("VIRALDI", 28, 86);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 46px Consolas, monospace";
    ctx.fillText("VR-2600HD", 365, 84);

    ctx.fillStyle = "#facc15";
    ctx.font = "bold 20px Consolas, monospace";
    ctx.fillText("6-AXIS HEAVY DUTY  ·  MAX PAYLOAD 210 KG  ·  REACH 2650 MM", 28, 158);
  } else if (kind === "WORKSPACE_WARN") {
    canvas.width = 480;
    canvas.height = 160;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, 0, 480, 160);
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 472, 152);

    ctx.fillStyle = "#dc2626";
    ctx.fillRect(12, 12, 456, 44);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 26px Arial, sans-serif";
    ctx.fillText("⚠ PERIGO · ENVELOPE ROBÓTICO", 22, 43);

    ctx.fillStyle = "#111827";
    ctx.font = "bold 22px Arial, sans-serif";
    ctx.fillText("PARTIDA AUTOMÁTICA · 210 KG", 24, 95);
    ctx.font = "bold 18px Consolas, monospace";
    ctx.fillText("MANTENHA FORA DO RAIO DE AÇÃO", 24, 132);
  } else if (kind === "NAMEPLATE") {
    canvas.width = 460;
    canvas.height = 150;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, 460, 150);
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 454, 144);

    ctx.fillStyle = "#f97316";
    ctx.font = "bold 22px Consolas, monospace";
    ctx.fillText("VIRALDI ROBOTICS DIVISION", 18, 36);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 23px Consolas, monospace";
    ctx.fillText("ID: ROBOT_01 | MOD: VR-2600HD", 18, 74);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "17px Consolas, monospace";
    ctx.fillText("400V~ 3PH | 14.5 kVA | MASS: 1140 kg", 18, 114);
  } else if (kind === "DEGREE_SCALE") {
    canvas.width = 1024;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(0, 0, 1024, 64);
    ctx.fillStyle = "#0f172a";
    for (let i = 0; i < 72; i++) {
      const x = (i / 72) * 1024;
      const tall = i % 6 === 0;
      ctx.fillRect(x, 0, tall ? 3 : 1.5, tall ? 28 : 16);
      if (tall) {
        const deg = -180 + i * 5;
        ctx.font = "bold 16px Consolas, monospace";
        ctx.fillText(`${deg}°`, x + 4, 52);
      }
    }
  } else {
    // GRIPPER_TAG (estilo Schunk PGN-plus)
    canvas.width = 400;
    canvas.height = 110;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, 400, 110);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 396, 106);

    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 26px Consolas, monospace";
    ctx.fillText("VRD-PGN 240", 18, 44);
    ctx.fillStyle = "#facc15";
    ctx.font = "bold 18px Arial, sans-serif";
    ctx.fillText("⚠ PINCH POINT · 6.0 BAR", 18, 84);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Adiciona uma coroa circular de parafusos Allen cromados ao redor de um mancal redutor.
 */
function addBoltCircle(
  parent: THREE.Object3D,
  radius: number,
  count: number,
  axis: "X" | "Y" | "Z",
  offsetOnAxis: number,
  mat: THREE.Material
): void {
  const boltGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.014, 6);
  if (axis === "X") boltGeo.rotateZ(Math.PI / 2);
  if (axis === "Z") boltGeo.rotateX(Math.PI / 2);

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const b = new THREE.Mesh(boltGeo, mat);
    if (axis === "X") {
      b.position.set(offsetOnAxis, Math.cos(a) * radius, Math.sin(a) * radius);
    } else if (axis === "Y") {
      b.position.set(Math.cos(a) * radius, offsetOnAxis, Math.sin(a) * radius);
    } else {
      b.position.set(Math.cos(a) * radius, Math.sin(a) * radius, offsetOnAxis);
    }
    parent.add(b);
  }
}

/**
 * Constrói um servo-motor industrial AC detalhado (carcaça preta aletada + freio + tampa laranja do encoder + conector M23).
 */
function buildServoMotorUnit(
  radius: number,
  length: number,
  matBody: THREE.Material,
  matCap: THREE.Material,
  matChrome: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 24), matBody);
  body.castShadow = true;
  g.add(body);

  // Aletas longitudinais
  const finCount = 12;
  const finGeo = new THREE.BoxGeometry(0.007, length * 0.82, 0.018);
  for (let i = 0; i < finCount; i++) {
    const a = (i / finCount) * Math.PI * 2;
    const fin = new THREE.Mesh(finGeo, matBody);
    fin.position.set(Math.cos(a) * (radius + 0.004), 0, Math.sin(a) * (radius + 0.004));
    fin.rotation.y = -a;
    g.add(fin);
  }

  // Tampa traseira laranja do resolver/encoder
  const capH = length * 0.24;
  const encoderCap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.9, radius * 0.98, capH, 24),
    matCap
  );
  encoderCap.position.y = length / 2 + capH / 2 - 0.002;
  g.add(encoderCap);

  // Conectores M23 cromados de potência e sinal
  for (const dx of [-radius * 0.45, radius * 0.45]) {
    const conn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.036, 14), matChrome);
    conn.rotation.x = Math.PI / 2;
    conn.position.set(dx, length / 2 + capH * 0.3, radius * 0.85);
    g.add(conn);
  }

  return g;
}

/**
 * Constrói o Braço Robótico Industrial Pesado de 6 Eixos (robot_01 — VIRALDI VR-2600HD):
 * - Baseado na anatomia real do KUKA KR QUANTEC / ABB IRB 6700 (alcance de 2.65 m p/ alcançar CNC, Prensa e Esteira!)
 * - 6 Graus de Liberdade 100% separados na árvore (j1, j2, j3, j4, j5, j6)
 * - Base pesada octogonal aparafusada com motor J1, tomadas multipolares Harting, engates hidráulicos/pneumáticos
 * - Cilindro hidropneumático de contrapeso traseiro com acumulador e manômetro
 * - Dress Pack externo (conduíte corrugado preto + mangueiras pneumáticas azul/laranja) subindo pelo braço e antebraço
 * - Câmera POV Industrial Física montada em suporte lateral no antebraço (j3), enquadrando o próprio braço, punho e garra!
 * - Garra Paralela Pesada estilo Schunk PGN-plus com mandíbulas separadas (gripperLeftJaw / gripperRightJaw) e sensor Força-Torque LED
 */
export function buildDetailedRobotArm(): RobotRig {
  const root = new THREE.Group();
  root.name = "robot_01";

  // Materiais PBR de alto contraste industrial (Laranja KUKA/ABB + Fundição Grafite + Cromo)
  const matRobotOrange = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    metalness: 0.42,
    roughness: 0.3,
  });
  const matCastGraphite = new THREE.MeshStandardMaterial({
    color: 0x181f29,
    metalness: 0.66,
    roughness: 0.42,
  });
  const matMotorBlack = new THREE.MeshStandardMaterial({
    color: 0x0f131a,
    metalness: 0.55,
    roughness: 0.5,
  });
  const matMachinedAlum = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.84,
    roughness: 0.24,
  });
  const matChrome = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.94,
    roughness: 0.14,
  });
  const matDressHose = new THREE.MeshStandardMaterial({
    color: 0x12151b,
    metalness: 0.12,
    roughness: 0.78,
  });
  const matAirBlue = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    metalness: 0.2,
    roughness: 0.34,
  });
  const matSafetyYellow = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.25,
    roughness: 0.35,
  });
  const matRubberPad = new THREE.MeshStandardMaterial({
    color: 0x111317,
    metalness: 0.05,
    roughness: 0.92,
  });
  const matCyanLed = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  const matGreenLed = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 1.3,
    roughness: 0.2,
  });

  const makeDecalMat = (map: THREE.CanvasTexture) =>
    new THREE.MeshStandardMaterial({
      map,
      roughness: 0.32,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

  // ============================================================================
  // EIXO 0: PEDESTAL ESTRUTURAL, BASE FUNDIDA, TOMADAS HARTING & MOTOR J1
  // ============================================================================
  const baseFixed = new THREE.Group();
  baseFixed.name = "robot_base_fixed_j0";

  // Placa de chumbamento octogonal no piso + 12 chumbadores M24 cromados
  const floorPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.50, 0.045, 8), matCastGraphite);
  floorPlate.position.y = 0.0225;
  floorPlate.receiveShadow = true;
  baseFixed.add(floorPlate);
  addBoltCircle(baseFixed, 0.43, 12, "Y", 0.05, matChrome);

  // Pedestal cônico nervurado pesado
  const pedestalCore = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.41, 0.34, 32), matCastGraphite);
  pedestalCore.position.y = 0.21;
  pedestalCore.castShadow = true;
  baseFixed.add(pedestalCore);

  // 8 Nervuras radiais de reforço (Gussets) entre a placa de piso e o cilindro da base
  for (let r = 0; r < 8; r++) {
    const a = (r / 8) * Math.PI * 2;
    const rib = new THREE.Mesh(createChamferedBox(0.026, 0.24, 0.11, 0.004), matCastGraphite);
    rib.position.set(Math.cos(a) * 0.37, 0.16, Math.sin(a) * 0.37);
    rib.rotation.y = -a + Math.PI / 2;
    baseFixed.add(rib);
  }

  // Escala graduada em graus (-180°..+180°) no colar superior da base fixa
  const texScale = createRobotDecalTexture("DEGREE_SCALE");
  texScale.wrapS = THREE.RepeatWrapping;
  const scaleRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.346, 0.346, 0.036, 40, 1, true),
    new THREE.MeshStandardMaterial({ map: texScale, metalness: 0.5, roughness: 0.35 })
  );
  scaleRing.position.y = 0.36;
  baseFixed.add(scaleRing);

  // Caixa traseira de conexões elétricas (Harting HAN) + pneumática + cabo umbilical (-Z da base)
  const junctionBox = new THREE.Mesh(createChamferedBox(0.30, 0.20, 0.15, 0.008), matCastGraphite);
  junctionBox.position.set(0, 0.21, -0.40);
  baseFixed.add(junctionBox);

  // 3 Tomadas multipolares industriais Harting em alumínio fundido
  for (const hx of [-0.09, 0.0, 0.09]) {
    const hartingHood = new THREE.Mesh(createChamferedBox(0.052, 0.085, 0.055, 0.004), matMachinedAlum);
    hartingHood.position.set(hx, 0.19, -0.49);
    baseFixed.add(hartingHood);
  }

  // Cabo umbilical grosso de potência/controle saindo dos conectores para o chão
  const umbilicalCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.15, -0.51),
    new THREE.Vector3(0, 0.06, -0.62),
    new THREE.Vector3(-0.18, 0.025, -0.72),
  ]);
  baseFixed.add(
    new THREE.Mesh(new THREE.TubeGeometry(umbilicalCurve, 18, 0.028, 12, false), matDressHose)
  );

  // Servo-Motor vertical do Eixo 1 montado no mancal traseiro da base
  const motorJ1 = buildServoMotorUnit(0.085, 0.26, matMotorBlack, matRobotOrange, matChrome);
  motorJ1.position.set(0.24, 0.36, -0.30);
  baseFixed.add(motorJ1);

  // Plaqueta metálica na lateral da base
  const baseNameplate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.26, 0.085),
    makeDecalMat(createRobotDecalTexture("NAMEPLATE"))
  );
  baseNameplate.position.set(0, 0.22, 0.415);
  baseFixed.add(baseNameplate);

  root.add(baseFixed);

  // ============================================================================
  // EIXO 1 (J1): TORRETA / CARROSSEL ROTATIVO + CILINDRO DE CONTRAPESO (Yaw Y)
  // ============================================================================
  const j1 = new THREE.Group();
  j1.name = "robot_axis1_j1";
  j1.position.set(0, 0.39, 0);

  // Prato giratório sobre rolamento de rolos cruzados
  const carouselDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.08, 36), matRobotOrange);
  carouselDisc.position.y = 0.04;
  carouselDisc.castShadow = true;
  j1.add(carouselDisc);
  addBoltCircle(j1, 0.31, 16, "Y", 0.084, matChrome);

  // Garfo fundido duplo do ombro (desloca o pivô J2 para frente +Z = +0.20, igual ao KUKA/ABB!)
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(createChamferedBox(0.11, 0.46, 0.44, 0.014), matRobotOrange);
    cheek.position.set(side * 0.175, 0.27, 0.06);
    cheek.castShadow = true;
    j1.add(cheek);
  }

  // Bloco central estrutural da torreta
  const turretCore = new THREE.Mesh(createChamferedBox(0.25, 0.26, 0.36, 0.01), matCastGraphite);
  turretCore.position.set(0, 0.19, -0.02);
  j1.add(turretCore);

  // Cilindro Hidropneumático de Contrapeso Traseiro (Counterbalance Cylinder + Acumulador + Manômetro)
  const cbGroup = new THREE.Group();
  cbGroup.name = "counterbalance_cylinder";
  cbGroup.position.set(0, 0.26, -0.22);
  cbGroup.rotation.x = 0.42;

  const cbBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.44, 24), matMotorBlack);
  cbBarrel.position.y = 0.14;
  cbBarrel.castShadow = true;
  const cbPistonRod = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.26, 20), matChrome);
  cbPistonRod.position.y = 0.42;
  const cbClevis = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 18), matCastGraphite);
  cbClevis.rotation.z = Math.PI / 2;
  cbGroup.add(cbBarrel, cbPistonRod, cbClevis);

  // Pequeno acumulador lateral de nitrogênio + manômetro no contrapeso
  const miniAcc = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.22, 16), matCastGraphite);
  miniAcc.position.set(-0.11, 0.14, 0);
  const cbGauge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.015, 18),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 })
  );
  cbGauge.rotation.z = Math.PI / 2;
  cbGauge.position.set(-0.155, 0.20, 0);
  cbGroup.add(miniAcc, cbGauge);
  j1.add(cbGroup);

  // Redutor Cicloidal Nabtesco + Servo-Motor Lateral do Eixo 2 (no lado esquerdo do ombro)
  const gearboxJ2 = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.09, 32), matCastGraphite);
  gearboxJ2.rotation.z = Math.PI / 2;
  gearboxJ2.position.set(-0.26, 0.41, 0.20);
  j1.add(gearboxJ2);
  addBoltCircle(j1, 0.135, 12, "X", -0.308, matChrome);

  const motorJ2 = buildServoMotorUnit(0.088, 0.27, matMotorBlack, matRobotOrange, matChrome);
  motorJ2.rotation.z = Math.PI / 2;
  motorJ2.position.set(-0.43, 0.41, 0.20);
  j1.add(motorJ2);

  // Tampa direita do mancal J2
  const capRightJ2 = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.06, 32), matCastGraphite);
  capRightJ2.rotation.z = Math.PI / 2;
  capRightJ2.position.set(0.25, 0.41, 0.20);
  j1.add(capRightJ2);
  addBoltCircle(j1, 0.125, 12, "X", 0.282, matChrome);

  root.add(j1);

  // ============================================================================
  // EIXO 2 (J2): BRAÇO PRINCIPAL INFERIOR ESCULTURAL (Pitch X, L = 1.22 m)
  // ============================================================================
  const j2 = new THREE.Group();
  j2.name = "robot_axis2_j2";
  j2.position.set(0, 0.41, 0.20); // Altura total do pivô J2 ao chão = 0.80 m

  const arm2Len = 1.22;

  // Cubos circulares inferior e superior do braço principal
  const lowerHub2 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 28), matRobotOrange);
  lowerHub2.rotation.z = Math.PI / 2;
  const upperHub2 = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.21, 28), matRobotOrange);
  upperHub2.rotation.z = Math.PI / 2;
  upperHub2.position.y = arm2Len;
  j2.add(lowerHub2, upperHub2);

  // Corpo central chanfrado da viga do braço + cavidades laterais escuras de alívio de peso
  const mainBeam2 = new THREE.Mesh(createChamferedBox(0.20, arm2Len, 0.26, 0.018), matRobotOrange);
  mainBeam2.position.y = arm2Len / 2;
  mainBeam2.castShadow = true;
  j2.add(mainBeam2);

  for (const side of [-1, 1]) {
    // Rebaixo usinado grafite (estética industrial fundida)
    const pocket = new THREE.Mesh(createChamferedBox(0.018, 0.84, 0.13, 0.004), matCastGraphite);
    pocket.position.set(side * 0.096, arm2Len / 2, 0);
    j2.add(pocket);

    // Logotipo "VIRALDI VR-2600HD" nas duas laterais do braço!
    const logoPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.152),
      makeDecalMat(createRobotDecalTexture("ARM_LOGO"))
    );
    logoPlane.position.set(side * 0.106, arm2Len / 2 + 0.04, 0);
    logoPlane.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    if (side === 1) logoPlane.rotation.z = Math.PI / 2;
    else logoPlane.rotation.z = -Math.PI / 2;
    j2.add(logoPlane);
  }

  // Adesivo de aviso de raio de ação na face frontal do braço J2
  const warnArmDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.21, 0.07),
    makeDecalMat(createRobotDecalTexture("WORKSPACE_WARN"))
  );
  warnArmDecal.position.set(0, 0.34, 0.132);
  j2.add(warnArmDecal);

  // Dress Pack Externo (Conduíte corrugado preto + mangueiras pneumáticas subindo pelo braço J2)
  const dressCurveJ2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.14, 0.05, -0.14),
    new THREE.Vector3(0.15, 0.42, -0.15),
    new THREE.Vector3(0.15, 0.86, -0.14),
    new THREE.Vector3(0.14, 1.18, -0.12),
  ]);
  j2.add(new THREE.Mesh(new THREE.TubeGeometry(dressCurveJ2, 24, 0.026, 12, false), matDressHose));

  // Braçadeiras guia do Dress Pack
  for (const cy of [0.32, 0.72, 1.04]) {
    const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 8, 16), matCastGraphite);
    clamp.rotation.x = Math.PI / 2;
    clamp.position.set(0.15, cy, -0.145);
    j2.add(clamp);
  }

  j1.add(j2);

  // ============================================================================
  // EIXO 3 (J3): COTOVELO, CULATRA TRI-SERVO & CÂMERA POV LATERAL (Pitch X)
  // ============================================================================
  const j3 = new THREE.Group();
  j3.name = "robot_axis3_j3";
  j3.position.set(0, arm2Len, 0);

  // Carcaça central do cotovelo + Redutor Cicloidal J3
  const elbowHousing = new THREE.Mesh(createChamferedBox(0.24, 0.27, 0.42, 0.014), matRobotOrange);
  elbowHousing.position.set(0, 0.04, 0.02);
  elbowHousing.castShadow = true;
  j3.add(elbowHousing);

  const gearboxJ3 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 28), matCastGraphite);
  gearboxJ3.rotation.z = Math.PI / 2;
  gearboxJ3.position.set(0.145, 0, 0);
  j3.add(gearboxJ3);
  addBoltCircle(j3, 0.11, 10, "X", 0.183, matChrome);

  const motorJ3 = buildServoMotorUnit(0.072, 0.22, matMotorBlack, matRobotOrange, matChrome);
  motorJ3.rotation.z = -Math.PI / 2;
  motorJ3.position.set(0.28, 0, 0);
  j3.add(motorJ3);

  // Culatra Traseira (-Z) com os 3 Servo-Motores dos Eixos do Punho (J4, J5, J6 — clássico KUKA/ABB!)
  // Rebaixada em Y para eliminar z-fighting com o topo de elbowHousing (y=0.175)
  const rearCowl = new THREE.Mesh(createChamferedBox(0.22, 0.20, 0.24, 0.01), matCastGraphite);
  rearCowl.position.set(0, 0.05, -0.30);
  j3.add(rearCowl);

  const wristMotorOffsets = [
    { x: -0.06, y: 0.095 },
    { x: 0.06, y: 0.095 },
    { x: 0.0, y: 0.005 },
  ];
  for (const wm of wristMotorOffsets) {
    const sm = buildServoMotorUnit(0.046, 0.18, matMotorBlack, matRobotOrange, matChrome);
    sm.rotation.x = -Math.PI / 2;
    sm.position.set(wm.x, wm.y, -0.49);
    j3.add(sm);
  }

  // ----------------------------------------------------------------------------
  // CÂMERA POV INDUSTRIAL FÍSICA NA LATERAL DO BRAÇO (Cam 3 — ROBOT_WRIST)
  // Montada em suporte outrigger na lateral (-X) do cotovelo, apontando para a
  // garra: mostra o tubo laranja do antebraço entrando pela esquerda da tela,
  // o punho J4/J5/J6 articulando e as mandíbulas pegando/largando a peça!
  // ----------------------------------------------------------------------------
  const povCamRig = new THREE.Group();
  povCamRig.name = "robot_lateral_pov_camera";

  // Braço suporte fresado em alumínio aeroespacial (Outrigger Bracket mais afastado p/ visão limpa da garra!)
  const bracketHoriz = new THREE.Mesh(createChamferedBox(0.24, 0.032, 0.045, 0.004), matMachinedAlum);
  bracketHoriz.position.set(-0.22, 0.16, 0.14);
  const bracketRiser = new THREE.Mesh(createChamferedBox(0.034, 0.135, 0.045, 0.004), matMachinedAlum);
  bracketRiser.position.set(-0.34, 0.22, 0.14);
  povCamRig.add(bracketHoriz, bracketRiser);

  // Corpo físico da câmera Machine Vision IP67 (orientada para a garra com amplo campo visual)
  const camPos = new THREE.Vector3(-0.34, 0.285, 0.18);
  const camFocus = new THREE.Vector3(0.0, -0.02, 1.32); // Centro de ação da garra!
  const dxCam = camFocus.x - camPos.x; // +0.26
  const dyCam = camFocus.y - camPos.y; // -0.23
  const dzCam = camFocus.z - camPos.z; // +1.12
  const horizDist = Math.hypot(dxCam, dzCam);
  const yawAlpha = Math.atan2(dxCam, dzCam); // ~0.228 rad
  const pitchBeta = Math.atan2(-dyCam, horizDist); // ~0.200 rad

  const physicalCamPod = new THREE.Group();
  physicalCamPod.position.copy(camPos);
  physicalCamPod.rotation.order = "YXZ";
  physicalCamPod.rotation.y = yawAlpha;
  physicalCamPod.rotation.x = pitchBeta;

  const camBodyBox = new THREE.Mesh(createChamferedBox(0.068, 0.062, 0.105, 0.006), matCastGraphite);
  const camCoolingBand = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.066, 0.04), matAirBlue);
  const camLensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.038, 20), matChrome);
  camLensBarrel.rotation.x = Math.PI / 2;
  camLensBarrel.position.z = 0.065;
  const camHood = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.024, 0.022, 4, 1, true), matMotorBlack);
  camHood.rotation.x = Math.PI / 2;
  camHood.rotation.y = Math.PI / 4;
  camHood.position.z = 0.088;
  const camRecLed = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 10), matGreenLed);
  camRecLed.position.set(0.022, 0.022, -0.054);

  physicalCamPod.add(camBodyBox, camCoolingBand, camLensBarrel, camHood, camRecLed);
  povCamRig.add(physicalCamPod);

  // Cabo blindado PoE saindo da câmera para a carcaça do braço
  const camCable = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, 0.28, 0.11),
    new THREE.Vector3(-0.26, 0.20, 0.04),
    new THREE.Vector3(-0.12, 0.12, 0.02),
  ]);
  povCamRig.add(new THREE.Mesh(new THREE.TubeGeometry(camCable, 14, 0.006, 8, false), matDressHose));

  // Nó Âncora da PerspectiveCamera (Cam 3): posicionado logo à frente do parasol (z+0.11)
  // Em Three.js a câmera olha para -Z local, então giramos Y em PI + yawAlpha e X em -pitchBeta!
  const cameraMount = new THREE.Group();
  cameraMount.name = "robot_pov_camera_mount";
  cameraMount.position.set(
    camPos.x + Math.sin(yawAlpha) * 0.11,
    camPos.y - Math.sin(pitchBeta) * 0.11,
    camPos.z + Math.cos(yawAlpha) * 0.11
  );
  cameraMount.rotation.order = "YXZ";
  cameraMount.rotation.y = Math.PI + yawAlpha;
  cameraMount.rotation.x = -pitchBeta;
  povCamRig.add(cameraMount);

  j3.add(povCamRig);
  j2.add(j3);

  // ============================================================================
  // EIXO 4 (J4): TUBO DO ANTEBRAÇO ROTATIVO IN-LINE (Roll Z, L = 0.90 m)
  // ============================================================================
  const j4 = new THREE.Group();
  j4.name = "robot_axis4_j4";
  j4.position.set(0, 0.05, 0.20); // Sai da frente do cotovelo ao longo de +Z

  // Colar de giro do Eixo 4
  const j4Collar = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.118, 0.09, 28), matCastGraphite);
  j4Collar.rotation.x = Math.PI / 2;
  j4Collar.position.z = 0.045;
  j4.add(j4Collar);

  // Tubo cônico elegante em laranja industrial do antebraço
  const forearmTube = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.108, 0.64, 28), matRobotOrange);
  forearmTube.rotation.x = Math.PI / 2;
  forearmTube.position.z = 0.41;
  forearmTube.castShadow = true;
  j4.add(forearmTube);

  // Dress Pack espiralado (Triflex R) + tubo de ar azul acompanhando o antebraço até o punho
  const forearmDressCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.11, 0.08, 0.04),
    new THREE.Vector3(0.115, 0.105, 0.26),
    new THREE.Vector3(0.095, 0.105, 0.50),
    new THREE.Vector3(0.085, 0.085, 0.72),
  ]);
  j4.add(new THREE.Mesh(new THREE.TubeGeometry(forearmDressCurve, 22, 0.020, 10, false), matDressHose));

  const airLineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.085, 0.10, 0.04),
    new THREE.Vector3(0.09, 0.122, 0.36),
    new THREE.Vector3(0.068, 0.102, 0.72),
  ]);
  j4.add(new THREE.Mesh(new THREE.TubeGeometry(airLineCurve, 20, 0.0065, 8, false), matAirBlue));

  // Garfo fixo que segura os mancais do Eixo 5 na ponta do antebraço (z = 0.74..0.88)
  const wristClevisBase = new THREE.Mesh(createChamferedBox(0.175, 0.145, 0.08, 0.008), matRobotOrange);
  wristClevisBase.position.z = 0.76;
  j4.add(wristClevisBase);

  for (const side of [-1, 1]) {
    const forkEar = new THREE.Mesh(createChamferedBox(0.036, 0.135, 0.16, 0.006), matRobotOrange);
    forkEar.position.set(side * 0.072, 0, 0.85);
    j4.add(forkEar);

    const earCap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.018, 20), matCastGraphite);
    earCap.rotation.z = Math.PI / 2;
    earCap.position.set(side * 0.095, 0, 0.89);
    j4.add(earCap);
  }

  j3.add(j4);

  // ============================================================================
  // EIXO 5 (J5): INCLINAÇÃO DO PUNHO OCO (Pitch X)
  // ============================================================================
  const j5 = new THREE.Group();
  j5.name = "robot_axis5_j5";
  j5.position.set(0, 0, 0.89); // Pivô J5 na ponta do garfo do antebraço

  const wristKnuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.105, 24), matCastGraphite);
  wristKnuckle.rotation.z = Math.PI / 2;
  const wristNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.11, 24), matCastGraphite);
  wristNeck.rotation.x = Math.PI / 2;
  wristNeck.position.z = 0.065;
  j5.add(wristKnuckle, wristNeck);

  j4.add(j5);

  // ============================================================================
  // EIXO 6 (J6): FLANGE ROTATIVO ISO + SENSOR FORÇA-TORQUE + GARRA SCHUNK PGN
  // ============================================================================
  const j6 = new THREE.Group();
  j6.name = "robot_axis6_j6";
  j6.position.set(0, 0, 0.12); // Flange rotativo infinito em torno de Z

  // Flange ISO 9409-1 em aço cromo + pino-guia
  const isoFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.024, 28), matChrome);
  isoFlange.rotation.x = Math.PI / 2;
  isoFlange.position.z = 0.012;
  j6.add(isoFlange);

  // Sensor de Força/Torque 6-DOF + Troca Rápida ATI com Anel LED Ciano
  const ftSensorBody = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.044, 28), matMachinedAlum);
  ftSensorBody.rotation.x = Math.PI / 2;
  ftSensorBody.position.z = 0.046;
  const ftLedRing = new THREE.Mesh(new THREE.TorusGeometry(0.069, 0.0045, 10, 28), matCyanLed);
  ftLedRing.position.z = 0.046;
  j6.add(ftSensorBody, ftLedRing);

  // Corpo Principal da Garra Paralela Pesada (estilo Schunk PGN-plus 240)
  // Dimensionada para abraçar a peça de 0.42 m do PRAXIS com folga realista!
  const gripperChassis = new THREE.Mesh(createChamferedBox(0.56, 0.11, 0.095, 0.008), matCastGraphite);
  gripperChassis.position.z = 0.118;
  gripperChassis.castShadow = true;
  j6.add(gripperChassis);

  // Trilho-guia prismático em T-slot cromado na face frontal da garra
  const tSlotGuide = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.038, 0.022), matChrome);
  tSlotGuide.position.z = 0.172;
  j6.add(tSlotGuide);

  // Adesivo técnico "VRD-PGN 240 · PINCH POINT" no topo do corpo da garra
  const gripperDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.066),
    makeDecalMat(createRobotDecalTexture("GRIPPER_TAG"))
  );
  gripperDecal.rotation.x = -Math.PI / 2;
  gripperDecal.position.set(0, 0.056, 0.118);
  j6.add(gripperDecal);

  // Engates pneumáticos push-in azuis + micro-tubos alimentando os cilindros da garra
  for (const px of [-0.14, 0.14]) {
    const fitting = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 12), matAirBlue);
    fitting.position.set(px, 0.062, 0.10);
    j6.add(fitting);

    // Sensores magnéticos Reed Switch com LED verde nas ranhuras
    const reedLed = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.006), matGreenLed);
    reedLed.position.set(px * 0.7, 0.036, 0.167);
    j6.add(reedLed);
  }

  // MANDÍBULAS PARALELAS SEPARADAS (gripperLeftJaw & gripperRightJaw)
  // Podem deslizar linearmente em X durante as animações de pega/soltura!
  const buildGripperFinger = (side: -1 | 1, name: string): THREE.Group => {
    const jaw = new THREE.Group();
    jaw.name = name;
    jaw.position.set(side * 0.228, 0, 0.175); // Abertura calibrada para peça 0.42 m

    // Base corredora T-slot parafusada
    const baseCarriage = new THREE.Mesh(createChamferedBox(0.048, 0.088, 0.045, 0.004), matMachinedAlum);
    baseCarriage.position.z = 0.02;
    jaw.add(baseCarriage);

    // Dedo estrutural alongado em aço ferramenta chanfrado
    const fingerBeam = new THREE.Mesh(createChamferedBox(0.032, 0.095, 0.185, 0.005), matCastGraphite);
    fingerBeam.position.z = 0.125;
    fingerBeam.castShadow = true;
    jaw.add(fingerBeam);

    // Reforço chanfrado externo em amarelo segurança na ponta da garra
    const tipAccent = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.075, 0.055), matSafetyYellow);
    tipAccent.position.set(side * 0.018, 0, 0.175);
    jaw.add(tipAccent);

    // Almofadas internas frisadas de poliuretano antiderrapante (contato com a peça)
    for (const pz of [0.095, 0.165]) {
      const pad = new THREE.Mesh(createChamferedBox(0.014, 0.082, 0.048, 0.003), matRubberPad);
      pad.position.set(-side * 0.019, 0, pz);
      jaw.add(pad);
    }

    return jaw;
  };

  const gripperLeftJaw = buildGripperFinger(-1, "gripper_left_jaw");
  const gripperRightJaw = buildGripperFinger(1, "gripper_right_jaw");
  j6.add(gripperLeftJaw, gripperRightJaw);

  j5.add(j6);

  // Funde malhas estáticas individualmente DENTRO de cada elo rígido sem fundir as juntas J1..J6 nem as garras!
  optimizeStaticGroup(baseFixed);
  optimizeStaticGroup(gripperLeftJaw);
  optimizeStaticGroup(gripperRightJaw);
  optimizeStaticGroup(j6, new Set(["gripper_left_jaw", "gripper_right_jaw"]));
  optimizeStaticGroup(j5, new Set(["robot_axis6_j6"]));
  optimizeStaticGroup(j4, new Set(["robot_axis5_j5"]));
  optimizeStaticGroup(j3, new Set(["robot_axis4_j4", "robot_pov_camera_mount"]));
  optimizeStaticGroup(j2, new Set(["robot_axis3_j3"]));
  optimizeStaticGroup(j1, new Set(["robot_axis2_j2"]));

  return {
    root,
    j1,
    j2,
    j3,
    j4,
    j5,
    j6,
    wrist: j6,
    cameraMount,
    gripperLeftJaw,
    gripperRightJaw,
  };
}
