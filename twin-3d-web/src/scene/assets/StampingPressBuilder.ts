import * as THREE from "three";
import { MachineRig } from "../AssetFactory";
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

function createPressScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 360;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0a0f18";
  ctx.fillRect(0, 0, 512, 360);
  ctx.fillStyle = "#1c2738";
  ctx.fillRect(0, 0, 512, 42);
  ctx.fillStyle = "#facc15";
  ctx.font = "bold 19px Consolas, monospace";
  ctx.fillText("VIRALDI-PRESS HP-450H  |  HMI", 14, 27);

  ctx.fillStyle = "#22c55e";
  ctx.fillRect(390, 10, 108, 22);
  ctx.fillStyle = "#052e16";
  ctx.font = "bold 13px Consolas, monospace";
  ctx.fillText("SAFETY OK", 408, 26);

  const cards = [
    { label: "FORÇA DE PRENSAGEM", val: "450.0 kN", x: 16, y: 60, c: "#facc15" },
    { label: "PRESSÃO HIDRÁULICA", val: "185.0 bar", x: 264, y: 60, c: "#38bdf8" },
    { label: "CURSO DO MARTELO", val: "140.0 mm", x: 16, y: 170, c: "#a78bfa" },
    { label: "TEMP. DO ÓLEO HPU", val: "44.2 °C", x: 264, y: 170, c: "#22c55e" },
  ];
  for (const k of cards) {
    ctx.fillStyle = "#111a28";
    ctx.strokeStyle = "#29384d";
    ctx.lineWidth = 2;
    ctx.fillRect(k.x, k.y, 232, 92);
    ctx.strokeRect(k.x, k.y, 232, 92);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 13px Consolas, monospace";
    ctx.fillText(k.label, k.x + 12, k.y + 26);
    ctx.fillStyle = k.c;
    ctx.font = "bold 30px Consolas, monospace";
    ctx.fillText(k.val, k.x + 12, k.y + 68);
  }

  ctx.fillStyle = "#111a28";
  ctx.fillRect(16, 280, 480, 62);
  ctx.strokeStyle = "#29384d";
  ctx.strokeRect(16, 280, 480, 62);
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "15px Consolas, monospace";
  ctx.fillText("CORTINA ÓPTICA: LIVRE  |  MATRIZ: M-EST-450", 28, 308);
  ctx.fillStyle = "#38bdf8";
  ctx.fillText("MODO: AUTOMÁTICO ROBÔ (SINGLE-PART SYNC)", 28, 330);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createPressDecalTexture(
  kind: "BRAND_HEADER" | "CRUSH_WARNING" | "HYDRAULIC_PRESSURE" | "HIGH_VOLTAGE"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");

  if (kind === "BRAND_HEADER") {
    canvas.width = 720;
    canvas.height = 130;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, 720, 130);
    ctx.fillStyle = "#eab308";
    ctx.fillRect(0, 114, 720, 16);

    ctx.fillStyle = "#eab308";
    ctx.fillRect(22, 26, 56, 16);
    ctx.fillRect(42, 42, 16, 30);
    ctx.fillRect(22, 72, 56, 18);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 42px Arial, sans-serif";
    ctx.fillText("VIRALDI-PRESS", 98, 64);
    ctx.fillStyle = "#eab308";
    ctx.font = "bold 42px Consolas, monospace";
    ctx.fillText("HP-450H", 460, 64);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 18px Consolas, monospace";
    ctx.fillText("450 kN H-FRAME HYDRAULIC STAMPING PRESS · NR-12", 98, 96);
  } else if (kind === "CRUSH_WARNING") {
    canvas.width = 560;
    canvas.height = 170;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, 0, 560, 170);
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 552, 162);

    ctx.fillStyle = "#dc2626";
    ctx.fillRect(12, 12, 536, 46);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 28px Arial, sans-serif";
    ctx.fillText("⚠ PERIGO · RISCO DE ESMAGAMENTO", 22, 44);

    ctx.fillStyle = "#111827";
    ctx.font = "bold 24px Arial, sans-serif";
    ctx.fillText("MANTENHA AS MÃOS FORA DA MATRIZ", 26, 98);
    ctx.font = "bold 18px Arial, sans-serif";
    ctx.fillText("NÃO BURLAR A CORTINA DE LUZ OU A PORTA", 26, 136);
  } else if (kind === "HYDRAULIC_PRESSURE") {
    canvas.width = 380;
    canvas.height = 140;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, 380, 140);
    ctx.strokeStyle = "#eab308";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 374, 134);
    ctx.fillStyle = "#eab308";
    ctx.font = "bold 22px Consolas, monospace";
    ctx.fillText("SISTEMA HIDRÁULICO HPU", 20, 38);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 24px Consolas, monospace";
    ctx.fillText("MÁX: 250 BAR · 450 kN", 20, 78);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "16px Consolas, monospace";
    ctx.fillText("ÓLEO ISO VG 46 · DESPRESSURIZE", 20, 112);
  } else {
    canvas.width = 360;
    canvas.height = 160;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, 0, 360, 160);
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 352, 152);
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(12, 12, 336, 40);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 22px Arial, sans-serif";
    ctx.fillText("⚡ PERIGO · 380V TRIFÁSICO", 22, 40);
    ctx.fillStyle = "#111827";
    ctx.font = "bold 19px Consolas, monospace";
    ctx.fillText("BLOCO HPU / INVERSOR", 22, 92);
    ctx.fillText("BLOQUEIO LOTO OBRIGATÓRIO", 22, 126);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Constrói a Prensa Hidráulica Estampadeira H-Frame (press_01 — VIRALDI-PRESS HP-450H):
 * - MESMA posição da peça que o Torno CNC: centro em (0, 0.88, 0), base apoiada em y = 0.82
 * - MESMA janela lateral esquerda para o robot_01 carregar/descarregar sem atravessar paredes
 * - Porta frontal deslizante 100% separada ("press_sliding_door")
 * - Martelo / Ram ("toolHead") guiado por 4 colunas cromadas com punção superior alinhado à peça
 * - Unidade Hidráulica (HPU) completa no topo com tanque, motor, bomba, acumuladores e mangueiras
 * - Cortina de luz óptica NR-12, painel IHM lateral e adesivos industriais
 */
export function buildDetailedStampingPress(): MachineRig {
  const root = new THREE.Group();
  root.name = "press_01";

  const matFrameDark = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    metalness: 0.68,
    roughness: 0.42,
  });
  const matFrameLight = new THREE.MeshStandardMaterial({
    color: 0xd0d8e4,
    metalness: 0.35,
    roughness: 0.36,
  });
  const matCastIron = new THREE.MeshStandardMaterial({
    color: 0x12161d,
    metalness: 0.58,
    roughness: 0.6,
  });
  const matSafetyYellow = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    metalness: 0.3,
    roughness: 0.34,
  });
  const matChrome = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.94,
    roughness: 0.14,
  });
  const matMotorBlue = new THREE.MeshStandardMaterial({
    color: 0x154c79,
    metalness: 0.58,
    roughness: 0.34,
  });
  const matHydHose = new THREE.MeshStandardMaterial({
    color: 0x181c22,
    metalness: 0.15,
    roughness: 0.72,
  });
  const matHydRed = new THREE.MeshStandardMaterial({
    color: 0xc2410c,
    metalness: 0.32,
    roughness: 0.4,
  });
  const matToolSteel = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.85,
    roughness: 0.25,
  });
  const matGlass = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    metalness: 0.12,
    roughness: 0.08,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });

  // ============================================================================
  // 1. ESTRUTURA H-FRAME FECHADA (press_hframe_group) — Sem faces coincidentes!
  // ============================================================================
  const hframe = new THREE.Group();
  hframe.name = "press_hframe_group";

  // Base inferior maciça (y: 0.04 a 0.72) + sapatas niveladoras de chumbamento
  const bed = new THREE.Mesh(createChamferedBox(1.96, 0.68, 1.48, 0.015), matCastIron);
  bed.position.set(0, 0.38, 0);
  bed.castShadow = true;
  bed.receiveShadow = true;
  hframe.add(bed);

  for (const fx of [-0.88, 0.0, 0.88]) {
    for (const fz of [-0.66, 0.66]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.04, 20), matFrameDark);
      foot.position.set(fx, 0.02, fz);
      hframe.add(foot);
    }
  }

  // Parede traseira estrutural afastada 2 cm atrás das colunas (evita z-fighting)
  const backPlate = new THREE.Mesh(createChamferedBox(2.02, 1.72, 0.14, 0.012), matFrameDark);
  backPlate.position.set(0, 1.56, -0.74);
  backPlate.castShadow = true;
  hframe.add(backPlate);

  // Lado esquerdo: janela/abertura padronizada para o robot_01 entrar em (0, 0.88, 0)!
  const leftRearCol = new THREE.Mesh(createChamferedBox(0.18, 1.72, 0.44, 0.01), matFrameLight);
  leftRearCol.position.set(-0.91, 1.56, -0.44);
  leftRearCol.castShadow = true;
  const leftFrontCol = new THREE.Mesh(createChamferedBox(0.20, 1.72, 0.30, 0.01), matFrameDark);
  leftFrontCol.position.set(-0.91, 1.56, 0.59);
  leftFrontCol.castShadow = true;
  const leftTopBeam = new THREE.Mesh(createChamferedBox(0.18, 0.42, 0.66, 0.01), matFrameLight);
  leftTopBeam.position.set(-0.91, 2.21, 0.11);
  hframe.add(leftRearCol, leftFrontCol, leftTopBeam);

  // Lado direito: coluna H-Frame sólida + reforço frontal escuro saliente 1 cm
  const rightSideWall = new THREE.Mesh(createChamferedBox(0.20, 1.72, 1.32, 0.012), matFrameLight);
  rightSideWall.position.set(0.90, 1.56, -0.01);
  rightSideWall.castShadow = true;
  const rightFrontCol = new THREE.Mesh(createChamferedBox(0.32, 1.72, 0.14, 0.01), matFrameDark);
  rightFrontCol.position.set(0.84, 1.56, 0.72);
  hframe.add(rightSideWall, rightFrontCol);

  // Coroa superior pesada (Crown) que ancora o cilindro principal e a HPU
  const crown = new THREE.Mesh(createChamferedBox(2.04, 0.32, 1.58, 0.016), matFrameDark);
  crown.position.set(0, 2.48, 0.02);
  crown.castShadow = true;
  hframe.add(crown);

  // Faixa de destaque amarela industrial na testa da coroa
  const yellowStripe = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.035, 0.02), matSafetyYellow);
  yellowStripe.position.set(0, 2.34, 0.815);
  hframe.add(yellowStripe);

  // 4 Colunas-Guia Cilíndricas Cromadas internas (4-Post Die Guidance)
  for (const gx of [-0.56, 0.56]) {
    for (const gz of [-0.36, 0.36]) {
      const guideRod = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.62, 24), matChrome);
      guideRod.position.set(gx, 1.56, gz);
      hframe.add(guideRod);

      // Bucha flangeada inferior de fixação
      const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.07, 20), matToolSteel);
      bushing.position.set(gx, 0.78, gz);
      hframe.add(bushing);
    }
  }

  // Trilhos lineares da porta frontal deslizante
  const upperRail = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.04, 0.045), matChrome);
  upperRail.position.set(-0.02, 2.30, 0.79);
  const lowerRail = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.04, 0.045), matChrome);
  lowerRail.position.set(-0.02, 0.72, 0.79);
  hframe.add(upperRail, lowerRail);

  root.add(hframe);

  // ============================================================================
  // 2. BOLSTER E MATRIZ INFERIOR (press_die_bolster_group)
  // Apoia a peça exatamente em y = 0.82 -> centro da peça (h=0.12) = (0, 0.88, 0)!
  // ============================================================================
  const dieGroup = new THREE.Group();
  dieGroup.name = "press_die_bolster_group";

  // Chapa bolster usinada com T-slots visuais
  const bolster = new THREE.Mesh(createChamferedBox(1.36, 0.06, 0.96, 0.006), matToolSteel);
  bolster.position.set(0, 0.75, 0);
  bolster.receiveShadow = true;
  dieGroup.add(bolster);

  // Ranhuras T-slot na face superior do bolster
  for (const tz of [-0.36, -0.22, 0.22, 0.36]) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.008, 0.022), matCastIron);
    slot.position.set(0, 0.781, tz);
    dieGroup.add(slot);
  }

  // Sapata da Matriz Inferior (Lower Die Shoe) apoiando a peça em y = 0.82
  const lowerDieShoe = new THREE.Mesh(createChamferedBox(0.68, 0.04, 0.64, 0.004), matFrameDark);
  lowerDieShoe.position.set(0, 0.80, 0);
  dieGroup.add(lowerDieShoe);

  // 4 Grampos hidráulicos Quick Die Change (QDC) amarelos ao redor da matriz
  for (const qx of [-0.42, 0.42]) {
    for (const qz of [-0.26, 0.26]) {
      const clamp = new THREE.Mesh(createChamferedBox(0.09, 0.055, 0.075, 0.004), matSafetyYellow);
      clamp.position.set(qx, 0.808, qz);
      dieGroup.add(clamp);
    }
  }

  root.add(dieGroup);

  // ============================================================================
  // 3. MARTELO / RAM HIDRÁULICO E ESTAMPO SUPERIOR (toolHead)
  // Desce de y = 1.75 (repouso) até y = 1.07 (contato exato com a peça em y=0.94!)
  // ============================================================================
  const toolHead = new THREE.Group();
  toolHead.name = "press_ram_assembly";
  toolHead.position.set(0, 1.75, 0);

  // Bloco principal do Martelo (Ram) em amarelo industrial
  const ramBlock = new THREE.Mesh(createChamferedBox(1.18, 0.24, 0.80, 0.012), matSafetyYellow);
  ramBlock.position.set(0, 0.14, 0);
  ramBlock.castShadow = true;
  toolHead.add(ramBlock);

  // 4 Buchas deslizantes abraçando as colunas-guia cromadas
  for (const gx of [-0.56, 0.56]) {
    for (const gz of [-0.36, 0.36]) {
      const guideCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.26, 20), matFrameDark);
      guideCollar.position.set(gx, 0.14, gz);
      toolHead.add(guideCollar);
    }
  }

  // Haste cromada do cilindro hidráulico principal + 2 hastes estabilizadoras
  const mainPistonRod = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.86, 28), matChrome);
  mainPistonRod.position.set(0, 0.62, 0);
  toolHead.add(mainPistonRod);

  for (const sx of [-0.34, 0.34]) {
    const auxRod = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.82, 20), matChrome);
    auxRod.position.set(sx, 0.60, 0);
    toolHead.add(auxRod);
  }

  // Estampo / Punção Superior fixado sob o martelo (face inferior em y_local = -0.13)
  const upperDieShoe = new THREE.Mesh(createChamferedBox(0.64, 0.07, 0.58, 0.006), matToolSteel);
  upperDieShoe.position.set(0, -0.01, 0);
  const punchPlate = new THREE.Mesh(createChamferedBox(0.42, 0.09, 0.42, 0.005), matFrameDark);
  punchPlate.position.set(0, -0.085, 0);
  toolHead.add(upperDieShoe, punchPlate);

  root.add(toolHead);

  // ============================================================================
  // 4. PORTA FRONTAL DESLIZANTE 100% SEPARADA (press_sliding_door)
  // ============================================================================
  const slidingDoor = new THREE.Group();
  slidingDoor.name = "press_sliding_door";
  slidingDoor.position.set(-0.10, 1.51, 0.815);

  const doorW = 1.16;
  const doorH = 1.54;
  const thick = 0.05;

  const leftStile = new THREE.Mesh(createChamferedBox(0.13, doorH, thick, 0.006), matFrameLight);
  leftStile.position.x = -doorW / 2 + 0.065;
  const rightStile = new THREE.Mesh(createChamferedBox(0.14, doorH, thick, 0.006), matFrameDark);
  rightStile.position.x = doorW / 2 - 0.07;
  const topRail = new THREE.Mesh(createChamferedBox(doorW - 0.27, 0.14, thick, 0.006), matFrameLight);
  topRail.position.set(-0.005, doorH / 2 - 0.07, 0);
  const botKick = new THREE.Mesh(createChamferedBox(doorW - 0.27, 0.30, thick, 0.006), matSafetyYellow);
  botKick.position.set(-0.005, -doorH / 2 + 0.15, 0);

  const winW = doorW - 0.28;
  const winH = doorH - 0.46;
  const glassPane = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, 0.012), matGlass);
  glassPane.position.set(-0.005, 0.08, 0);

  // Puxador tubular inox vertical
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.56, 16), matChrome);
  handle.position.set(doorW / 2 - 0.065, 0.04, 0.064);

  // Adesivo NR-12 na faixa inferior da porta (acompanha a porta!)
  const crushDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.19),
    new THREE.MeshStandardMaterial({
      map: createPressDecalTexture("CRUSH_WARNING"),
      roughness: 0.32,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  crushDecal.position.set(-0.02, -doorH / 2 + 0.15, 0.028);

  slidingDoor.add(leftStile, rightStile, topRail, botKick, glassPane, handle, crushDecal);
  root.add(slidingDoor);

  // ============================================================================
  // 5. UNIDADE HIDRÁULICA (HPU) COMPLETA NO TOPO (press_hpu_roof_group)
  // ============================================================================
  const hpu = new THREE.Group();
  hpu.name = "press_hpu_roof_group";
  const roofY = 2.64;

  // Cilindro hidráulico principal central (bloco pesado + tampa flangeada)
  const mainCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.62, 32), matFrameDark);
  mainCylinder.position.set(0, roofY + 0.31, 0);
  mainCylinder.castShadow = true;
  const cylFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 24), matToolSteel);
  cylFlange.position.set(0, roofY + 0.04, 0);
  hpu.add(mainCylinder, cylFlange);

  // Reservatório de óleo hidráulico (HPU Tank) traseiro direito
  const oilTank = new THREE.Mesh(createChamferedBox(0.64, 0.42, 0.48, 0.01), matFrameDark);
  oilTank.position.set(0.58, roofY + 0.21, -0.32);
  oilTank.castShadow = true;
  hpu.add(oilTank);

  // Visor de nível de óleo vertical
  const sightGlass = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.22, 0.018), matSafetyYellow);
  sightGlass.position.set(0.58, roofY + 0.22, -0.075);
  hpu.add(sightGlass);

  // Motor elétrico azul (estilo WEG) + bomba hidráulica de pistões axiais
  const pumpMotor = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.32, 24), matMotorBlue);
  pumpMotor.rotation.z = Math.PI / 2;
  pumpMotor.position.set(0.54, roofY + 0.54, -0.32);
  const hydPump = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.16, 20), matChrome);
  hydPump.rotation.z = Math.PI / 2;
  hydPump.position.set(0.28, roofY + 0.54, -0.32);
  hpu.add(pumpMotor, hydPump);

  // 2 Acumuladores Hidropneumáticos de Nitrogênio (vasos vermelhos/laranja à esquerda)
  for (let i = 0; i < 2; i++) {
    const ax = -0.58 + i * 0.19;
    const accBody = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.44, 24), matHydRed);
    accBody.position.set(ax, roofY + 0.26, -0.28);
    const accCap = new THREE.Mesh(new THREE.SphereGeometry(0.072, 20, 14), matHydRed);
    accCap.position.set(ax, roofY + 0.48, -0.28);
    hpu.add(accBody, accCap);
  }

  // Bloco Manifold de válvulas proporcionais hidráulicas + manômetro
  const manifold = new THREE.Mesh(createChamferedBox(0.34, 0.16, 0.20, 0.006), matToolSteel);
  manifold.position.set(-0.34, roofY + 0.12, 0.22);
  const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.022, 24), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 }));
  gauge.rotation.x = Math.PI / 2;
  gauge.position.set(-0.34, roofY + 0.24, 0.28);
  hpu.add(manifold, gauge);

  // Mangueiras hidráulicas de alta pressão curvas conectando HPU -> Manifold -> Cilindro Principal
  const hose1 = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.22, roofY + 0.54, -0.32),
      new THREE.Vector3(0.08, roofY + 0.62, -0.10),
      new THREE.Vector3(-0.22, roofY + 0.30, 0.18),
      new THREE.Vector3(-0.26, roofY + 0.16, 0.22),
    ]),
    24, 0.015, 10, false
  );
  const hose2 = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.26, roofY + 0.16, 0.22),
      new THREE.Vector3(-0.18, roofY + 0.38, 0.24),
      new THREE.Vector3(-0.12, roofY + 0.50, 0.14),
      new THREE.Vector3(-0.08, roofY + 0.50, 0.0),
    ]),
    20, 0.014, 10, false
  );
  const hose3 = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.48, roofY + 0.14, -0.22),
      new THREE.Vector3(-0.48, roofY + 0.14, 0.06),
      new THREE.Vector3(-0.40, roofY + 0.14, 0.20),
    ]),
    16, 0.013, 10, false
  );
  hpu.add(
    new THREE.Mesh(hose1, matHydHose),
    new THREE.Mesh(hose2, matHydHose),
    new THREE.Mesh(hose3, matHydHose)
  );

  // Torre Andon de 4 cores no topo frontal direito
  const andonPole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.14, 14), matChrome);
  andonPole.position.set(0.86, roofY + 0.07, 0.68);
  hpu.add(andonPole);
  const stack = [
    { y: 0.17, c: 0x38bdf8, e: 0x0284c7, i: 0.45 },
    { y: 0.23, c: 0x22c55e, e: 0x16a34a, i: 1.0 },
    { y: 0.29, c: 0xf59e0b, e: 0x78350f, i: 0.2 },
    { y: 0.35, c: 0xef4444, e: 0x7f1d1d, i: 0.2 },
  ];
  for (const s of stack) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.056, 20),
      new THREE.MeshStandardMaterial({ color: s.c, emissive: s.e, emissiveIntensity: s.i, roughness: 0.2 })
    );
    seg.position.set(0.86, roofY + s.y, 0.68);
    hpu.add(seg);
  }

  root.add(hpu);

  // ============================================================================
  // 6. CORTINA DE LUZ ÓPTICA NR-12 + PAINEL IHM LATERAL
  // ============================================================================
  const safety = new THREE.Group();
  safety.name = "press_safety_and_hmi_group";

  // Torres emissora/receptora da Cortina de Luz Óptica (amarelo segurança) nas bordas frontais
  for (const side of [-1, 1]) {
    const lcTower = new THREE.Mesh(createChamferedBox(0.042, 0.88, 0.042, 0.004), matSafetyYellow);
    lcTower.position.set(side * 0.64, 1.24, 0.785);
    const lcLens = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.80, 0.044), matCastIron);
    lcLens.position.set(side * 0.625, 1.24, 0.785);
    safety.add(lcTower, lcLens);
  }

  // Painel IHM em braço lateral direito
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.30, 14), matFrameDark);
  arm.rotation.x = Math.PI / 2;
  arm.position.set(1.04, 1.50, 0.78);
  const hmiBox = new THREE.Group();
  hmiBox.position.set(1.08, 1.44, 0.94);
  hmiBox.rotation.y = -0.32;

  hmiBox.add(new THREE.Mesh(createChamferedBox(0.46, 0.56, 0.10, 0.008), matFrameDark));
  const texScreen = createPressScreenTexture();
  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.39, 0.275),
    new THREE.MeshStandardMaterial({
      map: texScreen,
      emissive: 0xffffff,
      emissiveMap: texScreen,
      emissiveIntensity: 0.68,
      roughness: 0.2,
    })
  );
  screenMesh.position.set(0, 0.09, 0.052);
  hmiBox.add(screenMesh);

  // Botão bi-manual / emergência no painel
  const estopRing = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.012, 18), matSafetyYellow);
  estopRing.rotation.x = Math.PI / 2;
  estopRing.position.set(0.14, -0.17, 0.054);
  const estopRed = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.015, 0.025, 18), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
  estopRed.rotation.x = Math.PI / 2;
  estopRed.position.set(0.14, -0.17, 0.068);
  hmiBox.add(estopRing, estopRed);

  safety.add(arm, hmiBox);
  root.add(safety);

  // ============================================================================
  // 7. MARCA / LOGO & ADESIVOS DE SEGURANÇA (press_decals_group)
  // ============================================================================
  const decals = new THREE.Group();
  decals.name = "press_decals_group";
  const decalMat = (map: THREE.CanvasTexture) =>
    new THREE.MeshStandardMaterial({ map, roughness: 0.32, polygonOffset: true, polygonOffsetFactor: -2 });

  const brand = new THREE.Mesh(
    new THREE.PlaneGeometry(1.16, 0.21),
    decalMat(createPressDecalTexture("BRAND_HEADER"))
  );
  brand.position.set(-0.24, 2.49, 0.812);
  decals.add(brand);

  const hydDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36, 0.13),
    decalMat(createPressDecalTexture("HYDRAULIC_PRESSURE"))
  );
  hydDecal.position.set(0.58, roofY + 0.22, -0.072);
  decals.add(hydDecal);

  const hvDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.14),
    decalMat(createPressDecalTexture("HIGH_VOLTAGE"))
  );
  hvDecal.rotation.y = Math.PI / 2;
  hvDecal.position.set(1.005, 1.15, -0.08);
  decals.add(hvDecal);

  root.add(decals);

  optimizeStaticGroup(hframe);
  optimizeStaticGroup(dieGroup);
  optimizeStaticGroup(toolHead);
  optimizeStaticGroup(slidingDoor);
  optimizeStaticGroup(hpu);
  optimizeStaticGroup(safety);

  return {
    root,
    toolHead,
    slidingDoor,
    doorClosedX: -0.10,
    doorOpenX: 0.86,
  };
}
