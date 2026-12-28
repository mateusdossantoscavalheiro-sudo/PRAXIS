import * as THREE from "three";
import { optimizeStaticGroup } from "./GeometryOptimizer";

/**
 * Gera textura leve de piso epóxi industrial com juntas de dilatação.
 */
function createFactoryFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#1c222b";
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 240; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 6 + Math.random() * 20;
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.015)" : "rgba(0,0,0,0.04)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = "rgba(10, 13, 18, 0.55)";
  ctx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Cria faixa de segurança zebrada amarela/preta com repeat proporcional ao comprimento real
 * (evita listras esticadas e elimina diferença visual entre lados horizontais e verticais).
 */
function createHazardStripeTexture(repeatX: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#eab308";
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = "#111827";
  for (let x = -64; x < 320; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 32, 0);
    ctx.lineTo(x + 8, 64);
    ctx.lineTo(x - 24, 64);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWallSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, 1024, 192);
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 1016, 184);

  ctx.fillStyle = "#eab308";
  ctx.fillRect(24, 34, 12, 124);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 56px Arial, sans-serif";
  ctx.fillText(title, 58, 98);
  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 28px Consolas, monospace";
  ctx.fillText(subtitle, 58, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Galpão industrial 360° otimizado para 60 FPS na câmera orbital e 30+ FPS nas câmeras 2/3/4:
 * - TODO o cenário de fundo usa MeshLambertMaterial (custo mínimo de shader por pixel),
 *   reservando o render PBR metálico completo exclusivamente para a célula principal (processo).
 * - Zero z-fighting (faixas zebradas sem sobreposição de cantos, portão afastado da parede,
 *   empilhadeira sem faces coplanares).
 * - Operadores industriais em escala real (~1.75 m) bem modelados e animados.
 */
export function buildFactoryEnvironment(): THREE.Group {
  const root = new THREE.Group();
  root.name = "factory_environment_360";

  const floorTex = createFactoryFloorTexture();

  // Materiais Lambert leves para TODO o cenário de fundo (alta performance, bom volume)
  const matFloor = new THREE.MeshLambertMaterial({ map: floorTex });
  const matWall = new THREE.MeshLambertMaterial({ color: 0x262f3b });
  const matBaseboard = new THREE.MeshLambertMaterial({ color: 0x151a22 });
  const matSteel = new THREE.MeshLambertMaterial({ color: 0x222a36 });
  const matDockDoor = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const matCeiling = new THREE.MeshLambertMaterial({ color: 0x131820 });
  const matWood = new THREE.MeshLambertMaterial({ color: 0x8b6b43 });
  const matCrate = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const matCardboard = new THREE.MeshLambertMaterial({ color: 0x9c7b52 });
  const matRed = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
  const matGreenBin = new THREE.MeshLambertMaterial({ color: 0x15803d });
  const matRackBlue = new THREE.MeshLambertMaterial({ color: 0x1d4ed8 });
  const matDrumBlue = new THREE.MeshLambertMaterial({ color: 0x0369a1 });
  const matOrange = new THREE.MeshLambertMaterial({ color: 0xea580c });
  const matYellow = new THREE.MeshLambertMaterial({ color: 0xeab308 });
  const matCoilSteel = new THREE.MeshLambertMaterial({ color: 0x7a8899 });
  const matHiVis = new THREE.MeshLambertMaterial({ color: 0x84cc16 });
  const matReflective = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
  const matUniform = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const matBoot = new THREE.MeshLambertMaterial({ color: 0x0f1216 });
  const matSkin = new THREE.MeshLambertMaterial({ color: 0xd6a57c });
  const matWhite = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  const matDarkVisor = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const matWalkway = new THREE.MeshLambertMaterial({ color: 0x164e3f });

  // Emissivos simples (MeshBasicMaterial = custo zero de iluminação!)
  const matHighBay = new THREE.MeshBasicMaterial({ color: 0xe2efff });
  const matWindow = new THREE.MeshBasicMaterial({ color: 0x3b6ea5 });

  // Dimensões do galpão abraçando toda a célula
  const centerX = 1.0;
  const centerZ = 0.8;
  const hallW = 26;
  const hallD = 22;
  const hallH = 8.4;

  // 1. Piso Epóxi Industrial
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(hallW, hallD), matFloor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(centerX, 0, centerZ);
  root.add(floor);

  // Corredor de pedestres verde (em y = 0.004 para nunca brigar com o piso)
  const walkway = new THREE.Mesh(new THREE.PlaneGeometry(hallW - 2, 1.3), matWalkway);
  walkway.rotation.x = -Math.PI / 2;
  walkway.position.set(centerX, 0.004, -2.55);
  root.add(walkway);

  // 2. Faixa de Segurança NR-12 (ZERO z-fighting nos cantos e repeat proporcional!)
  const cellMinX = -4.2;
  const cellMaxX = 5.65;
  const cellMinZ = -1.35;
  const cellMaxZ = 3.25;
  const cellW = cellMaxX - cellMinX; // 9.85
  const cellD = cellMaxZ - cellMinZ; // 4.60
  const cellCx = (cellMinX + cellMaxX) / 2;
  const cellCz = (cellMinZ + cellMaxZ) / 2;
  const stripeW = 0.14;

  const matHazardLong = new THREE.MeshBasicMaterial({
    map: createHazardStripeTexture(Math.round(cellW / 0.85)),
  });
  const matHazardShort = new THREE.MeshBasicMaterial({
    map: createHazardStripeTexture(Math.round((cellD - stripeW) / 0.85)),
  });

  // Lados front/back ocupam a largura total (incluindo os 4 cantos) em y = 0.012
  const sFront = new THREE.Mesh(new THREE.PlaneGeometry(cellW + stripeW, stripeW), matHazardLong);
  sFront.rotation.x = -Math.PI / 2;
  sFront.position.set(cellCx, 0.012, cellMaxZ);
  const sBack = sFront.clone();
  sBack.position.z = cellMinZ;

  // Lados left/right param exatamente na borda interna (cellD - stripeW) => ZERO sobreposição nos cantos!
  const sLeft = new THREE.Mesh(new THREE.PlaneGeometry(cellD - stripeW, stripeW), matHazardShort);
  sLeft.rotation.x = -Math.PI / 2;
  sLeft.rotation.z = Math.PI / 2;
  sLeft.position.set(cellMinX, 0.012, cellCz);
  const sRight = sLeft.clone();
  sRight.position.x = cellMaxX;
  root.add(sFront, sBack, sLeft, sRight);

  // 3. Estrutura Estática do Galpão 360° (fundida em poucos draw calls)
  const staticHall = new THREE.Group();

  // Paredes (Back, Front, Left, Right) + Teto
  const wallBack = new THREE.Mesh(new THREE.PlaneGeometry(hallW, hallH), matWall);
  wallBack.position.set(centerX, hallH / 2, centerZ - hallD / 2);
  const wallFront = new THREE.Mesh(new THREE.PlaneGeometry(hallW, hallH), matWall);
  wallFront.rotation.y = Math.PI;
  wallFront.position.set(centerX, hallH / 2, centerZ + hallD / 2);
  const wallLeft = new THREE.Mesh(new THREE.PlaneGeometry(hallD, hallH), matWall);
  wallLeft.rotation.y = Math.PI / 2;
  wallLeft.position.set(centerX - hallW / 2, hallH / 2, centerZ);
  const wallRight = new THREE.Mesh(new THREE.PlaneGeometry(hallD, hallH), matWall);
  wallRight.rotation.y = -Math.PI / 2;
  wallRight.position.set(centerX + hallW / 2, hallH / 2, centerZ);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(hallW, hallD), matCeiling);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(centerX, hallH, centerZ);
  staticHall.add(wallBack, wallFront, wallLeft, wallRight, ceiling);

  // Rodapés industriais
  const bbH = 1.15;
  const bbBack = new THREE.Mesh(new THREE.BoxGeometry(hallW, bbH, 0.14), matBaseboard);
  bbBack.position.set(centerX, bbH / 2, centerZ - hallD / 2 + 0.09);
  const bbFront = bbBack.clone();
  bbFront.position.z = centerZ + hallD / 2 - 0.09;
  const bbLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, bbH, hallD), matBaseboard);
  bbLeft.position.set(centerX - hallW / 2 + 0.09, bbH / 2, centerZ);
  const bbRight = bbLeft.clone();
  bbRight.position.x = centerX + hallW / 2 - 0.09;
  staticHall.add(bbBack, bbFront, bbLeft, bbRight);

  // Pilares de aço H + Vigas de teto
  const pillarGeo = new THREE.BoxGeometry(0.36, hallH, 0.36);
  const beamGeo = new THREE.BoxGeometry(0.28, 0.42, hallD - 0.4);
  for (const px of [-10, -4, 2, 8, 12]) {
    const pBack = new THREE.Mesh(pillarGeo, matSteel);
    pBack.position.set(px, hallH / 2, centerZ - hallD / 2 + 0.22);
    const pFront = pBack.clone();
    pFront.position.z = centerZ + hallD / 2 - 0.22;
    const beam = new THREE.Mesh(beamGeo, matSteel);
    beam.position.set(px, hallH - 0.21, centerZ);
    staticHall.add(pBack, pFront, beam);
  }

  // Luminárias LED lineares (High-Bay) no teto
  const lampGeo = new THREE.BoxGeometry(1.8, 0.08, 0.28);
  for (const lx of [-7, -1, 5, 10]) {
    for (const lz of [-4, 2, 7]) {
      const lamp = new THREE.Mesh(lampGeo, matHighBay);
      lamp.position.set(lx, hallH - 0.46, lz);
      staticHall.add(lamp);
    }
  }

  // Janelas altas (clerestory) na parede do fundo
  for (const wx of [-7, -1, 5]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.35, 0.12), matWindow);
    win.position.set(wx, 6.2, centerZ - hallD / 2 + 0.14);
    staticHall.add(win);
  }

  // Portão seccional de doca na parede direita (afastado 0.22m da parede => ZERO z-fighting!)
  const dockX = centerX + hallW / 2 - 0.22;
  const dockDoor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.2, 4.4), matDockDoor);
  dockDoor.position.set(dockX, 2.1, -2.5);
  staticHall.add(dockDoor);
  // Batentes amarelos e ripas horizontais do portão
  for (const bz of [-4.76, -0.24]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.26, 4.3, 0.16), matYellow);
    jamb.position.set(dockX - 0.04, 2.15, bz);
    staticHall.add(jamb);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 4.72), matYellow);
  lintel.position.set(dockX - 0.04, 4.3, -2.5);
  staticHall.add(lintel);
  for (let sy = 0.65; sy <= 3.85; sy += 0.64) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 4.36), matBaseboard);
    slat.position.set(dockX - 0.1, sy, -2.5);
    staticHall.add(slat);
  }

  // Placa luminosa institucional acima do portão de doca
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 0.82),
    new THREE.MeshBasicMaterial({
      map: createWallSignTexture("VIRALDI ESTAMPARIA", "SECTOR 01 · PRAXIS AUTOMATED CELL"),
    })
  );
  signMesh.rotation.y = -Math.PI / 2;
  signMesh.position.set(dockX - 0.14, 5.2, -2.5);
  root.add(signMesh);

  // Guarda-corpo de segurança amarelo separando o corredor de pedestres da linha traseira
  for (const gx of [-8.0, -4.5, -1.0, 2.5]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.0, 0.07), matYellow);
    post.position.set(gx, 0.5, -3.45);
    staticHall.add(post);
  }
  const railTop = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.06, 0.06), matYellow);
  railTop.position.set(-2.75, 0.98, -3.45);
  const railMid = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.05, 0.05), matYellow);
  railMid.position.set(-2.75, 0.52, -3.45);
  staticHall.add(railTop, railMid);

  // 4. Estantes Porta-Pallets (Racking) cheias nas paredes laterais e fundo direito
  const addRack = (rx: number, rz: number, rotY = 0) => {
    const r = new THREE.Group();
    r.position.set(rx, 0, rz);
    r.rotation.y = rotY;
    for (const px of [-1.4, 0, 1.4]) {
      for (const pz of [-0.48, 0.48]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.2, 0.08), matRackBlue);
        post.position.set(px, 2.1, pz);
        r.add(post);
      }
    }
    for (const ly of [0.22, 1.58, 2.95]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.09, 1.0), matOrange);
      shelf.position.set(0, ly, 0);
      r.add(shelf);
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 0.8), matWood);
      p1.position.set(-0.72, ly + 0.105, 0);
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.62, 0.72), matCardboard);
      c1.position.set(-0.72, ly + 0.475, 0);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.52, 0.74), matCrate);
      c2.position.set(0.68, ly + 0.305, 0);
      r.add(p1, c1, c2);
    }
    staticHall.add(r);
  };
  addRack(-10.2, -3.8, Math.PI / 2);
  addRack(-10.2, 0.6, Math.PI / 2);
  addRack(-10.2, 4.8, Math.PI / 2);
  addRack(11.4, 2.4, -Math.PI / 2);
  addRack(11.4, 6.2, -Math.PI / 2);

  // 5. Bobinas de Aço Bruto (Estamparia Viraldi!) apoiadas em berços de madeira
  const addSteelCoil = (cx: number, cz: number, rotY = 0) => {
    const cg = new THREE.Group();
    cg.position.set(cx, 0, cz);
    cg.rotation.y = rotY;
    const chockL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.9), matWood);
    chockL.position.set(-0.32, 0.11, 0);
    const chockR = chockL.clone();
    chockR.position.x = 0.32;
    const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.82, 18), matCoilSteel);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(0, 0.58, 0);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.86, 14), matBaseboard);
    hole.rotation.x = Math.PI / 2;
    hole.position.set(0, 0.58, 0);
    cg.add(chockL, chockR, coil, hole);
    staticHall.add(cg);
  };
  addSteelCoil(-7.5, -0.8, 0.15);
  addSteelCoil(-6.2, -1.2, -0.05);
  addSteelCoil(8.6, 5.4, 0.4);

  // 6. Pallets de estoque, Tambores de óleo, Lixeiras seletivas e Carrinho de ferramentas
  const addPalletStack = (px: number, pz: number, rotY = 0) => {
    const pg = new THREE.Group();
    pg.position.set(px, 0, pz);
    pg.rotation.y = rotY;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 1.05), matWood);
    base.position.y = 0.07;
    const box1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.52, 0.8), matCardboard);
    box1.position.set(-0.08, 0.40, 0);
    const box2 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.62), matCrate);
    box2.position.set(0.12, 0.84, 0.05);
    pg.add(base, box1, box2);
    staticHall.add(pg);
  };
  addPalletStack(-7.6, -5.6, 0.18);
  addPalletStack(-5.8, -5.9, -0.08);
  addPalletStack(8.6, -5.6, -0.25);
  addPalletStack(6.4, 5.8, 0.12);

  // Tambores azuis de óleo hidráulico / refrigerante
  for (const [dx, dz] of [[6.8, -7.2], [7.55, -7.0], [7.1, -6.2]]) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 14), matDrumBlue);
    drum.position.set(dx, 0.44, dz);
    staticHall.add(drum);
  }

  // Coleta seletiva (4 lixeiras coloridas encostadas na parede direita traseira)
  const binMats = [matRackBlue, matYellow, matRed, matGreenBin];
  binMats.forEach((bm, idx) => {
    const bin = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.78, 0.46), bm);
    bin.position.set(4.1 + idx * 0.56, 0.39, -9.6);
    staticHall.add(bin);
  });

  // Carrinho vermelho de ferramentas perto da área do operador
  const cart = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.88, 0.52), matRed);
  cart.position.set(4.3, 0.52, -1.9);
  const cartTop = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.06, 0.56), matBaseboard);
  cartTop.position.set(4.3, 0.99, -1.9);
  staticHall.add(cart, cartTop);

  // Painel elétrico geral + extintor vermelho
  const wallPanel = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.75, 0.32), matCrate);
  wallPanel.position.set(5.2, 1.25, centerZ - hallD / 2 + 0.28);
  const extBody = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.58, 12), matRed);
  extBody.position.set(-3.75, 1.15, centerZ - hallD / 2 + 0.38);
  staticHall.add(wallPanel, extBody);

  // 7. Linha de Montagem Secundária / Máquinas de Fundo (escala real)
  const addBgMachine = (mx: number, mz: number, accentMat: THREE.Material) => {
    const mg = new THREE.Group();
    mg.position.set(mx, 0, mz);
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.35, 1.55), matCrate);
    body.position.y = 1.18;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.28, 1.62), matSteel);
    crown.position.y = 2.49;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.06), accentMat);
    stripe.position.set(0, 1.95, 0.805);
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.95, 0.06), matBaseboard);
    win.position.set(-0.2, 1.25, 0.805);
    mg.add(body, crown, stripe, win);
    staticHall.add(mg);
  };
  addBgMachine(-6.2, -8.2, matYellow);
  addBgMachine(-2.8, -8.2, matRackBlue);
  addBgMachine(1.2, -8.2, matOrange);

  // Esteira longa de fundo (z = -6.35, vai de x = -7.95 até x = +3.55)
  const bgBelt = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.16, 0.68), matSteel);
  bgBelt.position.set(-2.2, 0.76, -6.35);
  staticHall.add(bgBelt);
  for (const lx of [-7.4, -4.0, -0.4, 3.0]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.68, 0.56), matBaseboard);
    leg.position.set(lx, 0.34, -6.35);
    staticHall.add(leg);
  }

  // Caixa coletora oca no final da esteira de fundo (recebe as caixas caindo)
  const bgCrate = new THREE.Group();
  bgCrate.position.set(3.98, 0, -6.35);
  const crateFloor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 0.92), matBaseboard);
  crateFloor.position.y = 0.04;
  const crateFront = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.68, 0.06), matCrate);
  crateFront.position.set(0, 0.34, 0.45);
  const crateBack = crateFront.clone();
  crateBack.position.z = -0.45;
  const crateLeft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.84), matCrate);
  crateLeft.position.set(-0.45, 0.26, 0); // Mais baixa para as caixas entrarem sem atravessar
  const crateRight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.68, 0.84), matCrate);
  crateRight.position.set(0.45, 0.34, 0);
  bgCrate.add(crateFloor, crateFront, crateBack, crateLeft, crateRight);
  for (const px of [-0.46, 0.46]) {
    for (const pz of [-0.46, 0.46]) {
      const corner = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, 0.07), matYellow);
      corner.position.set(px, 0.36, pz);
      bgCrate.add(corner);
    }
  }
  staticHall.add(bgCrate);

  // 8. Empilhadeira Industrial (sem faces coplanares / ZERO z-fighting!)
  const fk = new THREE.Group();
  fk.position.set(9.1, 0, -2.0);
  fk.rotation.y = -2.35;

  const fkBody = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.70, 1.32), matYellow);
  fkBody.position.set(0, 0.56, 0.10);
  // Contrapeso traseiro recuado e levemente mais estreito para não brigar com as laterais
  const fkCounter = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.60, 0.44), matSteel);
  fkCounter.position.set(0, 0.54, -0.79);
  const fkSeat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.44), matBaseboard);
  fkSeat.position.set(0, 0.98, -0.18);
  const fkSeatBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.10), matBaseboard);
  fkSeatBack.position.set(0, 1.24, -0.36);
  const fkCageTop = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 1.06), matSteel);
  fkCageTop.position.set(0, 2.02, -0.02);
  const fkBeacon = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 10), matOrange);
  fkBeacon.position.set(0, 2.12, -0.25);

  fk.add(fkBody, fkCounter, fkSeat, fkSeatBack, fkCageTop, fkBeacon);
  for (const cx of [-0.42, 0.42]) {
    const pFront = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.08, 0.06), matSteel);
    pFront.position.set(cx, 1.44, 0.46);
    const pBack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.12, 0.06), matSteel);
    pBack.position.set(cx, 1.42, -0.50);
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.30, 0.09), matBaseboard);
    mast.position.set(cx * 0.72, 1.25, 0.88);
    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 1.08), matSteel);
    fork.position.set(cx * 0.62, 0.14, 1.48);
    fk.add(pFront, pBack, mast, fork);
    for (const wz of [-0.56, 0.54]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.17, 14), matBaseboard);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(cx * 1.42, 0.24, wz);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.19, 10), matYellow);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(cx * 1.42, 0.24, wz);
      fk.add(wheel, hub);
    }
  }
  staticHall.add(fk);

  // Funde TODO o cenário estático em ~12 draw calls totais!
  optimizeStaticGroup(staticHall);
  root.add(staticHall);

  // 9. Caixas animadas correndo na esteira de fundo
  const bgBoxes: THREE.Mesh[] = [];
  const bgBoxGeo = new THREE.BoxGeometry(0.46, 0.36, 0.42);
  for (let i = 0; i < 4; i++) {
    const bx = new THREE.Mesh(bgBoxGeo, i % 2 === 0 ? matCardboard : matCrate);
    bx.position.set(-7.2 + i * 2.8, 1.02, -6.35);
    root.add(bx);
    bgBoxes.push(bx);
  }

  // 10. Operadores Industriais Detalhados em Escala Real (~1.75 m)
  const buildOperator = (
    x: number,
    z: number,
    rotY: number,
    helmetMat: THREE.Material,
    hasClipboard: boolean
  ) => {
    const op = new THREE.Group();
    op.position.set(x, 0, z);
    op.rotation.y = rotY;

    // Botas de segurança pretas + pernas
    for (const lx of [-0.105, 0.105]) {
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.22), matBoot);
      boot.position.set(lx, 0.045, 0.04);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.066, 0.78, 10), matUniform);
      leg.position.set(lx, 0.47, 0);
      op.add(boot, leg);
    }

    // Quadril / cinto com fivela e rádio comunicador
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.22), matBoot);
    belt.position.y = 0.87;
    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.12, 0.04), matBoot);
    radio.position.set(0.20, 0.90, 0.02);
    op.add(belt, radio);

    // Tronco animado (respiração sutil) com colete refletivo verde-limão e faixas em H
    const torsoGroup = new THREE.Group();
    torsoGroup.position.y = 0.90;
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.52, 0.23), matHiVis);
    vest.position.y = 0.26;
    const stripeLow = new THREE.Mesh(new THREE.BoxGeometry(0.412, 0.045, 0.242), matReflective);
    stripeLow.position.y = 0.15;
    const stripeHigh = new THREE.Mesh(new THREE.BoxGeometry(0.412, 0.045, 0.242), matReflective);
    stripeHigh.position.y = 0.31;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.08, 10), matSkin);
    neck.position.y = 0.55;
    torsoGroup.add(vest, stripeLow, stripeHigh, neck);

    // Cabeça + Óculos de proteção EPI + Capacete com aba frontal
    const headPivot = new THREE.Group();
    headPivot.position.y = 0.59;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), matSkin);
    head.position.y = 0.095;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.045, 0.06), matDarkVisor);
    visor.position.set(0, 0.10, 0.088);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.128, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      helmetMat
    );
    helmet.position.y = 0.125;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.11), helmetMat);
    brim.position.set(0, 0.122, 0.11);
    brim.rotation.x = 0.12;
    headPivot.add(head, visor, helmet, brim);
    torsoGroup.add(headPivot);

    // Braço Esquerdo articulado (ombro + antebraço + mão + prancheta se tiver)
    const armL = new THREE.Group();
    armL.position.set(-0.255, 0.45, 0);
    const shoulderL = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), matUniform);
    const sleeveL = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.44, 10), matUniform);
    sleeveL.position.y = -0.22;
    const handL = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), matSkin);
    handL.position.y = -0.45;
    armL.add(shoulderL, sleeveL, handL);

    if (hasClipboard) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.30), matWood);
      board.position.set(0.14, -0.43, 0.16);
      board.rotation.x = 0.32;
      const paper = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.022, 0.25), matWhite);
      paper.position.set(0.14, -0.422, 0.16);
      paper.rotation.x = 0.32;
      armL.rotation.x = -0.92;
      armL.add(board, paper);
    }
    torsoGroup.add(armL);

    // Braço Direito articulado (gesticula / anota)
    const armR = new THREE.Group();
    armR.position.set(0.255, 0.45, 0);
    const shoulderR = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), matUniform);
    const sleeveR = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.44, 10), matUniform);
    sleeveR.position.y = -0.22;
    const handR = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), matSkin);
    handR.position.y = -0.45;
    armR.add(shoulderR, sleeveR, handR);
    torsoGroup.add(armR);

    op.add(torsoGroup);
    root.add(op);
    return { op, torsoGroup, headPivot, armL, armR };
  };

  const opA = buildOperator(5.45, -2.55, 1.25, matWhite, true);    // Supervisor c/ prancheta
  const opB = buildOperator(6.48, -2.35, -1.92, matYellow, false); // Operador ouvindo e conversando
  const opC = buildOperator(-4.8, -2.95, 2.85, matYellow, true);   // Técnico inspecionando a linha

  root.userData.updateLife = (elapsedSec: number) => {
    const beltStart = -7.8;
    const beltLen = 11.35; // -7.8 até +3.55 (borda direita da esteira)
    const dropLen = 0.75;  // queda parabólica dentro da caixa coletora
    const cycleLen = beltLen + dropLen + 0.30; // breve pausa invisível após tocar o fundo
    const speed = 0.85;
    const spacing = cycleLen / bgBoxes.length;

    for (let i = 0; i < bgBoxes.length; i++) {
      const box = bgBoxes[i];
      const s = ((elapsedSec * speed) + i * spacing) % cycleLen;
      if (s <= beltLen) {
        box.visible = true;
        box.position.set(beltStart + s, 1.02, -6.35);
        box.rotation.set(0, 0, 0);
      } else if (s <= beltLen + dropLen) {
        const t = (s - beltLen) / dropLen;
        box.visible = true;
        box.position.set(3.55 + t * 0.43, 1.02 - (t * t) * 0.77, -6.35);
        box.rotation.set(0, 0, -0.32 * t);
      } else {
        box.visible = false;
      }
    }

    // Respiração + gestos naturais suaves
    opA.torsoGroup.scale.y = 1 + Math.sin(elapsedSec * 1.6) * 0.012;
    opA.headPivot.rotation.x = Math.sin(elapsedSec * 1.8) * 0.10;
    opA.headPivot.rotation.y = Math.sin(elapsedSec * 0.9) * 0.18;
    opA.armR.rotation.x = -0.75 + Math.sin(elapsedSec * 2.6) * 0.22;

    opB.torsoGroup.scale.y = 1 + Math.sin(elapsedSec * 1.5 + 0.7) * 0.012;
    opB.headPivot.rotation.x = Math.sin(elapsedSec * 2.2 + 1.0) * 0.12;
    opB.armR.rotation.x = -0.48 + Math.sin(elapsedSec * 2.1 + 0.8) * 0.30;
    opB.armL.rotation.x = Math.sin(elapsedSec * 1.4) * 0.12;

    opC.headPivot.rotation.y = Math.sin(elapsedSec * 0.75) * 0.26;
    opC.armR.rotation.x = -0.82 + Math.sin(elapsedSec * 1.9) * 0.14;
  };

  return root;
}
