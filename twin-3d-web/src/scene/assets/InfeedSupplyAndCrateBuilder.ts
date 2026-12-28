import * as THREE from "three";
import { optimizeStaticGroup } from "./GeometryOptimizer";
import { buildProcessWorkpiece } from "./WorkpieceModelsBuilder";

export interface InfeedConveyorRig {
  root: THREE.Group;
  beltTexture: THREE.CanvasTexture;
  rollers: THREE.Object3D[];
  queuedBlanks: THREE.Group[];
}

function createInfeedBeltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#151a21";
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = "#222b36";
  ctx.lineWidth = 2;
  for (let x = -256; x < 768; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 256, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 256, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  for (let x = 0; x < 512; x += 64) {
    ctx.fillStyle = "#0e1217";
    ctx.fillRect(x, 16, 4, 224);
  }

  ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
  for (let x = 60; x < 512; x += 170) {
    ctx.beginPath();
    ctx.moveTo(x, 112);
    ctx.lineTo(x + 22, 128);
    ctx.lineTo(x, 144);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLabelTexture(title: string, sub: string, accentColor: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = 120;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#111827";
  ctx.fillRect(0, 0, 480, 120);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 474, 114);

  ctx.fillStyle = accentColor;
  ctx.font = "bold 24px Consolas, monospace";
  ctx.fillText(title, 20, 48);
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "bold 19px Arial, sans-serif";
  ctx.fillText(sub, 20, 88);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Esteira Lateral Alimentadora de Matéria-Prima (RAW Infeed Conveyor) posicionada ao lado esquerdo do robô.
 * Traz uma fila de peças RAW prontas para o robô apanhar no batente óptico!
 */
export function buildInfeedConveyor(processType: string): InfeedConveyorRig {
  const root = new THREE.Group();
  root.name = "infeed_conveyor_01";

  const matAlum = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.75, roughness: 0.32 });
  const matDark = new THREE.MeshStandardMaterial({ color: 0x1e2631, metalness: 0.68, roughness: 0.42 });
  const matChrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.18 });
  const matYellow = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.28, roughness: 0.36 });
  const beltTexture = createInfeedBeltTexture();
  const matBelt = new THREE.MeshStandardMaterial({ map: beltTexture, metalness: 0.08, roughness: 0.8 });

  const L = 1.85; // Vai de x_local = -0.925 até +0.925 (batente de pega na ponta direita +X)
  const beltW = 0.52;
  const railZ = 0.305;
  const centerY = 0.65;
  const drumR = 0.06;

  // Cinta superior animada (preservada da fusão estática)
  const beltTop = new THREE.Mesh(new THREE.BoxGeometry(L, 0.012, beltW), matBelt);
  beltTop.name = "infeed_belt_top";
  beltTop.position.set(0, centerY + drumR + 0.005, 0);
  root.add(beltTop);

  const beltBottom = new THREE.Mesh(new THREE.BoxGeometry(L - 0.06, 0.01, beltW), matBelt);
  beltBottom.name = "infeed_belt_bottom";
  beltBottom.position.set(0, centerY - drumR - 0.005, 0);
  root.add(beltBottom);

  // Tambores nas extremidades (giram junto com a cinta)
  const rollers: THREE.Object3D[] = [];
  const drumGeo = new THREE.CylinderGeometry(drumR, drumR, beltW + 0.03, 18);
  drumGeo.rotateX(Math.PI / 2);
  for (const sideX of [-L / 2, L / 2]) {
    const roller = new THREE.Group();
    roller.name = sideX > 0 ? "infeed_head_roller" : "infeed_tail_roller";
    roller.position.set(sideX, centerY, 0);
    const cyl = new THREE.Mesh(drumGeo, matDark);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.02, drumR * 2.04, beltW + 0.05), matChrome);
    roller.add(cyl, bar);
    rollers.push(roller);
    root.add(roller);
  }

  // Estrutura estática (será otimizada em poucos draw calls)
  const staticFrame = new THREE.Group();
  staticFrame.name = "infeed_static_frame";

  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(L, 0.115, 0.042), matAlum);
    rail.position.set(0, centerY, s * railZ);
    const groove = new THREE.Mesh(new THREE.BoxGeometry(L - 0.06, 0.014, 0.046), matDark);
    groove.position.set(0, centerY, s * railZ);
    const guide = new THREE.Mesh(new THREE.BoxGeometry(L - 0.16, 0.035, 0.014), matChrome);
    guide.position.set(-0.06, 0.755, s * (beltW / 2 - 0.015));
    staticFrame.add(rail, groove, guide);
  }

  // Batente pneumático amarelo de parada da peça RAW na ponta direita (+X) + sensor LED verde
  const endStopBar = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.075, beltW + 0.08), matYellow);
  endStopBar.position.set(L / 2 + 0.015, 0.75, 0);
  const stopLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.012, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.1 })
  );
  stopLed.position.set(L / 2 - 0.12, 0.79, railZ + 0.015);
  staticFrame.add(endStopBar, stopLed);

  // 2 Cavaletes em H com sapatas niveladoras
  for (const sx of [-0.68, 0.68]) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, railZ * 2), matDark);
    tie.position.set(sx, 0.16, 0);
    const topSaddle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, railZ * 2 + 0.04), matDark);
    topSaddle.position.set(sx, 0.57, 0);
    staticFrame.add(tie, topSaddle);

    for (const sz of [-railZ + 0.01, railZ - 0.01]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.06), matDark);
      leg.position.set(sx, 0.29, sz);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.022, 14), matChrome);
      foot.position.set(sx, 0.011, sz);
      staticFrame.add(leg, foot);
    }
  }

  optimizeStaticGroup(staticFrame);
  root.add(staticFrame);

  // Placa adesiva frontal "SUPRIMENTO MATÉRIA-PRIMA (RAW)"
  const decal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.14),
    new THREE.MeshStandardMaterial({
      map: createLabelTexture("ALIMENTAÇÃO · RAW BLANK", "ESTEIRA DE SUPRIMENTO AO ROBÔ", "#38bdf8"),
      roughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  decal.position.set(-0.05, centerY, railZ + 0.024);
  root.add(decal);

  // 2 Peças RAW em fila de espera sobre a esteira alimentadora (animadas quando o robô puxa uma peça!)
  const queuedBlanks: THREE.Group[] = [];
  for (let i = 0; i < 2; i++) {
    const rawBlank = buildProcessWorkpiece(processType, "RAW");
    rawBlank.position.set(0.10 - i * 0.55, 0.78, 0);
    root.add(rawBlank);
    queuedBlanks.push(rawBlank);
  }

  return { root, beltTexture, rollers, queuedBlanks };
}

/**
 * Caixote Metálico Industrial Vazado (Steel Gitterbox / Dispatch Tote Bin)
 * posicionado exatamente no final da esteira principal para receber as peças despachadas!
 */
export function buildDispatchCrate(): THREE.Group {
  const root = new THREE.Group();
  root.name = "dispatch_crate_01";

  const matBinSteel = new THREE.MeshStandardMaterial({ color: 0x263241, metalness: 0.72, roughness: 0.38 });
  const matCornerYellow = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.32, roughness: 0.36 });
  const matInnerMat = new THREE.MeshStandardMaterial({ color: 0x0b0e13, metalness: 0.1, roughness: 0.92 });
  const matInoxChute = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.24 });

  const staticBin = new THREE.Group();

  const W = 0.78;
  const D = 0.84;
  const H = 0.56;
  const wallT = 0.032;

  // Base tipo pallet com entradas para garfo de empilhadeira + fundo amortecedor escuro interno
  const baseSlab = new THREE.Mesh(new THREE.BoxGeometry(W, 0.08, D), matBinSteel);
  baseSlab.position.y = 0.08;
  const innerCushion = new THREE.Mesh(new THREE.BoxGeometry(W - wallT * 2, 0.02, D - wallT * 2), matInnerMat);
  innerCushion.position.y = 0.13;
  staticBin.add(baseSlab, innerCushion);

  // Sapatas / túneis de empilhadeira
  for (const fx of [-W / 2 + 0.08, 0, W / 2 - 0.08]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.04, D), matBinSteel);
    skid.position.set(fx, 0.02, 0);
    staticBin.add(skid);
  }

  // 4 Paredes laterais com nervuras corrugadas (INTERIOR 100% OCO E ABERTO POR CIMA!)
  const frontWall = new THREE.Mesh(new THREE.BoxGeometry(W, H, wallT), matBinSteel);
  frontWall.position.set(0, 0.12 + H / 2, D / 2 - wallT / 2);
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(W, H, wallT), matBinSteel);
  backWall.position.set(0, 0.12 + H / 2, -D / 2 + wallT / 2);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, H, D - wallT * 2), matBinSteel);
  leftWall.position.set(-W / 2 + wallT / 2, 0.12 + H / 2, 0);
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, H, D - wallT * 2), matBinSteel);
  rightWall.position.set(W / 2 - wallT / 2, 0.12 + H / 2, 0);
  staticBin.add(frontWall, backWall, leftWall, rightWall);

  // Nervuras horizontais de reforço nas paredes externas
  for (const ry of [0.26, 0.42, 0.58]) {
    const ribF = new THREE.Mesh(new THREE.BoxGeometry(W + 0.015, 0.026, 0.018), matBinSteel);
    ribF.position.set(0, ry, D / 2 + 0.004);
    const ribB = ribF.clone();
    ribB.position.z = -D / 2 - 0.004;
    staticBin.add(ribF, ribB);
  }

  // 4 Colunas angulares amarelas com orelhas de empilhamento
  for (const cx of [-W / 2, W / 2]) {
    for (const cz of [-D / 2, D / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.055, H + 0.12, 0.055), matCornerYellow);
      post.position.set(cx, 0.08 + (H + 0.12) / 2, cz);
      staticBin.add(post);
    }
  }

  // Calha defletora em aço inox conectando a saída da esteira (-X) para dentro da boca do caixote!
  const chuteLip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.014, 0.56), matInoxChute);
  chuteLip.position.set(-W / 2 - 0.04, 0.65, 0);
  chuteLip.rotation.z = -0.38;
  staticBin.add(chuteLip);

  optimizeStaticGroup(staticBin);
  root.add(staticBin);

  // Placa frontal do caixote
  const crateTag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.54, 0.135),
    new THREE.MeshStandardMaterial({
      map: createLabelTexture("CAIXOTE DE DESPACHO", "LOTE INSPECIONADO · SAÍDA CÉLULA", "#eab308"),
      roughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  crateTag.position.set(0, 0.42, D / 2 + 0.016);
  root.add(crateTag);

  return root;
}
