import * as THREE from "three";
import { optimizeStaticGroup } from "./GeometryOptimizer";

/**
 * Gera textura procedural de correia transportadora industrial (PVC/PU antracite
 * com trama diamantada antiderrapante, guias laterais e emenda vulcanizada).
 */
function createBeltTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  // Base PVC industrial verde-petróleo ultra escuro / grafite
  ctx.fillStyle = "#14191f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Micro-trama têxtil / grip diamantado
  ctx.strokeStyle = "#1e2630";
  ctx.lineWidth = 2;
  const step = 16;
  for (let x = -canvas.height; x < canvas.width + canvas.height; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + canvas.height, canvas.height);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + canvas.height, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }

  // Ranhuras transversais de tração (cleats sutis de perfil baixo)
  for (let x = 0; x < canvas.width; x += 64) {
    ctx.fillStyle = "#0e1217";
    ctx.fillRect(x, 24, 5, canvas.height - 48);
    ctx.fillStyle = "#232c38";
    ctx.fillRect(x + 5, 24, 3, canvas.height - 48);
  }

  // Bordas seladas da cinta
  ctx.fillStyle = "#0c1014";
  ctx.fillRect(0, 0, canvas.width, 22);
  ctx.fillRect(0, canvas.height - 22, canvas.width, 22);

  // Emenda vulcanizada diagonal discreta
  ctx.strokeStyle = "#090c10";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(480, 0);
  ctx.lineTo(530, canvas.height);
  ctx.stroke();

  // Setas técnicas discretas de sentido na borda da cinta
  ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
  for (let x = 80; x < canvas.width; x += 256) {
    ctx.beginPath();
    ctx.moveTo(x, 256 - 18);
    ctx.lineTo(x + 26, 256);
    ctx.lineTo(x, 256 + 18);
    ctx.lineTo(x + 8, 256);
    ctx.closePath();
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(3, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  // Bump map em tons de cinza
  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = 512;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext("2d")!;
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, 512, 256);
  bctx.strokeStyle = "#b0b0b0";
  bctx.lineWidth = 1.5;
  for (let x = -256; x < 768; x += 12) {
    bctx.beginPath();
    bctx.moveTo(x, 0);
    bctx.lineTo(x + 256, 256);
    bctx.stroke();
    bctx.beginPath();
    bctx.moveTo(x + 256, 0);
    bctx.lineTo(x, 256);
    bctx.stroke();
  }
  for (let x = 0; x < 512; x += 32) {
    bctx.fillStyle = "#d8d8d8";
    bctx.fillRect(x, 12, 3, 232);
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.repeat.set(3, 1);

  return { map, bumpMap };
}

/**
 * Gera placa adesiva de segurança industrial (ISO 7010 / ANSI Z535 / NR-12).
 */
function createSafetyDecalTexture(
  variant: "NO_STEP" | "MOVING_PARTS" | "ELECTRICAL" | "NAMEPLATE" | "FLOW_ARROW"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");

  if (variant === "NO_STEP") {
    canvas.width = 640;
    canvas.height = 180;
    const ctx = canvas.getContext("2d")!;

    // Fundo amarelo segurança com borda preta
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, 0, 640, 180);
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#111827";
    ctx.strokeRect(5, 5, 630, 170);

    // Cabeçalho preto ANSI/NR-12 "ATENÇÃO"
    ctx.fillStyle = "#111827";
    ctx.fillRect(14, 14, 430, 48);
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(42, 23);
    ctx.lineTo(58, 53);
    ctx.lineTo(26, 53);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#111827";
    ctx.font = "bold 24px Arial, sans-serif";
    ctx.fillText("!", 38, 50);

    ctx.fillStyle = "#facc15";
    ctx.font = "bold 30px Arial, sans-serif";
    ctx.fillText("ATENÇÃO / WARNING", 74, 49);

    // Texto principal
    ctx.fillStyle = "#111827";
    ctx.font = "bold 30px Arial, sans-serif";
    ctx.fillText("NÃO SUBA NA ESTEIRA", 24, 104);
    ctx.font = "bold 20px Arial, sans-serif";
    ctx.fillText("PROIBIDO PISAR OU APOIAR — RISCO DE QUEDA", 24, 142);

    // Círculo vermelho de proibição ISO à direita
    const cx = 545;
    const cy = 90;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.fill();

    // Silhueta simplificada de bota/pessoa pisando
    ctx.fillStyle = "#111827";
    ctx.fillRect(cx - 26, cy + 18, 52, 10);
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy - 34);
    ctx.lineTo(cx + 6, cy - 34);
    ctx.lineTo(cx + 10, cy + 6);
    ctx.lineTo(cx + 24, cy + 12);
    ctx.lineTo(cx - 14, cy + 12);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 41, cy - 41);
    ctx.lineTo(cx + 41, cy + 41);
    ctx.stroke();
  } else if (variant === "MOVING_PARTS") {
    canvas.width = 480;
    canvas.height = 160;
    const ctx = canvas.getContext("2d")!;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 480, 160);
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 472, 152);

    // Tarja PERIGO vermelha
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(10, 10, 460, 46);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 28px Arial, sans-serif";
    ctx.fillText("PERIGO · PARTES MÓVEIS", 30, 43);

    // Ícone de rolos/engrenagens
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(52, 105, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(102, 105, 22, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#111827";
    ctx.font = "bold 21px Arial, sans-serif";
    ctx.fillText("MANTENHA MÃOS AFASTADAS", 142, 98);
    ctx.font = "bold 17px Arial, sans-serif";
    ctx.fillText("NR-12 · RISCO DE ESMAGAMENTO", 142, 130);
  } else if (variant === "ELECTRICAL") {
    canvas.width = 320;
    canvas.height = 200;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, 0, 320, 200);
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 310, 190);

    // Triângulo de raio
    ctx.beginPath();
    ctx.moveTo(160, 24);
    ctx.lineTo(222, 124);
    ctx.lineTo(98, 124);
    ctx.closePath();
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.fillStyle = "#111827";
    ctx.font = "bold 54px Arial, sans-serif";
    ctx.fillText("⚡", 132, 112);
    ctx.font = "bold 24px Arial, sans-serif";
    ctx.fillText("380V~ · LOTO", 72, 168);
  } else if (variant === "NAMEPLATE") {
    canvas.width = 520;
    canvas.height = 150;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, 520, 150);
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 512, 142);

    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 24px Consolas, monospace";
    ctx.fillText("VIRALDI ESTAMPARIA · PRAXIS", 22, 38);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 26px Consolas, monospace";
    ctx.fillText("ATIVO: CONVEYOR_01", 22, 76);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "19px Consolas, monospace";
    ctx.fillText("MOD: VRD-BC3600  |  0.75 kW  |  CAP: 120 kg", 22, 116);
  } else {
    // FLOW_ARROW
    canvas.width = 360;
    canvas.height = 80;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, 360, 80);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 356, 76);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 28px Consolas, monospace";
    ctx.fillText("FLUXO  ▶ ▶ ▶", 66, 50);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Cria perfil extrudado chanfrado para longarinas e suportes com mais faces e realismo.
 */
function createChamferedBox(w: number, h: number, d: number, bevel = 0.008): THREE.ExtrudeGeometry {
  const hw = w / 2 - bevel;
  const hh = h / 2 - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d - bevel * 2,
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
 * Constrói o modelo 3D definitivo de alta densidade da Esteira Industrial (conveyor_01):
 * - Cintas separadas (topo, curvas nas polias e retorno inferior com snub pulleys)
 * - Roletes motriz, movido, intermediários e de retorno separados
 * - 3 cavaletes/pés estruturados com sapatas niveladoras roscadas e mãos-francesas
 * - Motoredutor trifásico aletado embaixo (underslung gearmotor) + correia/carenagem NR-12 + conduíte
 * - Botoeira lateral com botão cogumelo de emergência + sensores fotoelétricos + guias laterais
 * - Pórtico de visão computacional (Cam 4) com ring-light e lente industrial
 * - Placas adesivas de segurança ("NÃO SUBA NA ESTEIRA", "PARTES MÓVEIS", "380V", Plaqueta)
 */
export function buildDetailedConveyor(): THREE.Group {
  const root = new THREE.Group();
  root.name = "conveyor_01";

  // Materiais PBR industriais
  const matAnodizedAlum = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.78,
    roughness: 0.32,
  });
  const matDarkSteel = new THREE.MeshStandardMaterial({
    color: 0x242c37,
    metalness: 0.72,
    roughness: 0.38,
  });
  const matBrushedInox = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.88,
    roughness: 0.22,
  });
  const matChrome = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.94,
    roughness: 0.14,
  });
  const matBlackRubber = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    metalness: 0.08,
    roughness: 0.88,
  });
  const matSlotGroove = new THREE.MeshStandardMaterial({
    color: 0x0f1319,
    metalness: 0.5,
    roughness: 0.6,
  });
  const matMotorBlue = new THREE.MeshStandardMaterial({
    color: 0x154c79, // Azul petróleo industrial estilo WEG/SEW
    metalness: 0.58,
    roughness: 0.34,
  });
  const matSafetyYellow = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    metalness: 0.28,
    roughness: 0.36,
  });
  const matEmergencyRed = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    metalness: 0.2,
    roughness: 0.35,
  });
  const matCabinetGrey = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.35,
    roughness: 0.45,
  });

  const beltTextures = createBeltTextures();
  const matBelt = new THREE.MeshStandardMaterial({
    map: beltTextures.map,
    bumpMap: beltTextures.bumpMap,
    bumpScale: 0.004,
    metalness: 0.08,
    roughness: 0.78,
  });

  const L = 3.48; // Comprimento entre eixos dos rolos principais (-1.74 a +1.74)
  const beltW = 0.58; // Largura da cinta separada
  const railZ = 0.345; // Posição Z das longarinas laterais
  const centerY = 0.648; // Centro vertical dos tambores
  const drumR = 0.064; // Raio do tambor -> topo da cinta = 0.648 + 0.064 + 0.006 = 0.718 (exato p/ peça em y=0.78!)

  // ============================================================================
  // 1. GRUPO DE CINTAS SEPARADAS (conveyor_belts_group)
  // ============================================================================
  const beltsGroup = new THREE.Group();
  beltsGroup.name = "conveyor_belts_group";

  // 1a. Cinta superior de transporte (malha independente)
  const beltThickness = 0.011;
  const beltTopGeo = new THREE.BoxGeometry(L, beltThickness, beltW, 24, 1, 4);
  const beltTop = new THREE.Mesh(beltTopGeo, matBelt);
  beltTop.name = "belt_top";
  beltTop.position.set(0, centerY + drumR + beltThickness * 0.5 - 0.001, 0);
  beltTop.castShadow = true;
  beltTop.receiveShadow = true;
  beltsGroup.add(beltTop);

  // 1b. Curvas da cinta contornando os rolos motriz (+X) e movido (-X)
  const wrapOuterR = drumR + beltThickness - 0.001;
  const wrapGeo = new THREE.CylinderGeometry(wrapOuterR, wrapOuterR, beltW, 32, 1, true, 0, Math.PI);
  wrapGeo.rotateX(Math.PI / 2);

  const beltWrapHead = new THREE.Mesh(wrapGeo, matBelt);
  beltWrapHead.name = "belt_wrap_head";
  beltWrapHead.position.set(L / 2, centerY, 0);
  beltsGroup.add(beltWrapHead);

  const beltWrapTail = new THREE.Mesh(wrapGeo, matBelt);
  beltWrapTail.name = "belt_wrap_tail";
  beltWrapTail.rotation.y = Math.PI;
  beltWrapTail.position.set(-L / 2, centerY, 0);
  beltsGroup.add(beltWrapTail);

  // 1c. Cinta inferior de retorno (visível por baixo do chassi, desviando dos roletes tensores)
  const beltBottom = new THREE.Mesh(
    new THREE.BoxGeometry(L - 0.04, beltThickness, beltW, 18, 1, 2),
    matBelt
  );
  beltBottom.name = "belt_bottom";
  beltBottom.position.set(0, centerY - drumR - beltThickness * 0.5 + 0.001, 0);
  beltsGroup.add(beltBottom);

  root.add(beltsGroup);

  // ============================================================================
  // 2. GRUPO DE ROLETES E TAMBORES SEPARADOS (conveyor_rollers_group)
  // ============================================================================
  const rollersGroup = new THREE.Group();
  rollersGroup.name = "conveyor_rollers_group";

  const mainDrumGeo = new THREE.CylinderGeometry(drumR, drumR, beltW + 0.05, 36);
  mainDrumGeo.rotateX(Math.PI / 2);
  const mainShaftGeo = new THREE.CylinderGeometry(0.02, 0.02, railZ * 2 + 0.14, 20);
  mainShaftGeo.rotateX(Math.PI / 2);

  // Tambor Motriz (Head Pulley em +L/2)
  const headRoller = new THREE.Group();
  headRoller.name = "head_drive_roller";
  headRoller.position.set(L / 2, centerY, 0);
  headRoller.add(
    new THREE.Mesh(mainDrumGeo, matBlackRubber),
    new THREE.Mesh(mainShaftGeo, matChrome)
  );
  rollersGroup.add(headRoller);

  // Tambor Movido / Retorno (Tail Pulley em -L/2)
  const tailRoller = new THREE.Group();
  tailRoller.name = "tail_return_roller";
  tailRoller.position.set(-L / 2, centerY, 0);
  tailRoller.add(
    new THREE.Mesh(mainDrumGeo, matDarkSteel),
    new THREE.Mesh(mainShaftGeo, matChrome)
  );
  rollersGroup.add(tailRoller);

  // Mesa interna de deslizamento (Slider Bed em inox sob a cinta superior)
  const sliderBed = new THREE.Mesh(
    new THREE.BoxGeometry(L - 0.18, 0.014, beltW + 0.02),
    matBrushedInox
  );
  sliderBed.name = "slider_bed";
  sliderBed.position.set(0, centerY + drumR - 0.008, 0);
  rollersGroup.add(sliderBed);

  // Roletes inferiores de retorno e apoio (visíveis sob a esteira)
  const idlerGeo = new THREE.CylinderGeometry(0.022, 0.022, beltW + 0.06, 20);
  idlerGeo.rotateX(Math.PI / 2);
  const idlerShaftGeo = new THREE.CylinderGeometry(0.008, 0.008, railZ * 2 + 0.02, 12);
  idlerShaftGeo.rotateX(Math.PI / 2);

  for (const rx of [-1.25, -0.65, -0.05, 0.55, 1.38]) {
    const idler = new THREE.Group();
    idler.name = `return_roller_${rx}`;
    idler.position.set(rx, centerY - drumR - 0.032, 0);
    idler.add(new THREE.Mesh(idlerGeo, matBrushedInox), new THREE.Mesh(idlerShaftGeo, matDarkSteel));
    rollersGroup.add(idler);
  }

  root.add(rollersGroup);

  // ============================================================================
  // 3. CHASSI EM ALUMÍNIO EXTRUDADO T-SLOT & MANCAIS (conveyor_frame_group)
  // ============================================================================
  const frameGroup = new THREE.Group();
  frameGroup.name = "conveyor_frame_group";

  const sideRailGeo = createChamferedBox(L - 0.1, 0.125, 0.048, 0.006);
  const slotGeo = new THREE.BoxGeometry(L - 0.14, 0.012, 0.052);
  const boltGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.014, 6); // Parafuso sextavado
  boltGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    const zPos = side * railZ;
    const rail = new THREE.Mesh(sideRailGeo, matAnodizedAlum);
    rail.position.set(0, centerY, zPos);
    rail.castShadow = true;
    rail.receiveShadow = true;
    frameGroup.add(rail);

    // 2 ranhuras T-Slot longitudinais em cada longarina
    for (const dy of [-0.03, 0.03]) {
      const groove = new THREE.Mesh(slotGeo, matSlotGroove);
      groove.position.set(0, centerY + dy, zPos);
      frameGroup.add(groove);
    }

    // Placas de mancal de cabeceira (Head & Tail End Plates) + rolamentos flangeados + esticador
    for (const end of [-1, 1]) {
      const xEnd = end * (L / 2);
      const endPlate = new THREE.Mesh(
        createChamferedBox(0.24, 0.165, 0.026, 0.006),
        matDarkSteel
      );
      endPlate.position.set(xEnd - end * 0.03, centerY, zPos + side * 0.022);
      endPlate.castShadow = true;
      frameGroup.add(endPlate);

      // Mancal de rolamento oval com anel externo
      const bearingHousing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.044, 0.024, 24),
        matDarkSteel
      );
      bearingHousing.rotation.x = Math.PI / 2;
      bearingHousing.position.set(xEnd, centerY, zPos + side * 0.04);
      frameGroup.add(bearingHousing);

      const bearingRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.026, 0.006, 10, 20),
        matChrome
      );
      bearingRing.position.set(xEnd, centerY, zPos + side * 0.053);
      frameGroup.add(bearingRing);

      // 4 parafusos sextavados em cada placa de cabeceira
      for (const bx of [-0.075, 0.075]) {
        for (const by of [-0.052, 0.052]) {
          const bolt = new THREE.Mesh(boltGeo, matChrome);
          bolt.position.set(xEnd - end * 0.03 + bx, centerY + by, zPos + side * 0.038);
          frameGroup.add(bolt);
        }
      }

      // Fuso esticador de correia na extremidade traseira (tail: -X)
      if (end === -1) {
        const tensionRod = new THREE.Mesh(
          new THREE.CylinderGeometry(0.008, 0.008, 0.11, 14),
          matChrome
        );
        tensionRod.rotation.z = Math.PI / 2;
        tensionRod.position.set(xEnd - 0.13, centerY, zPos + side * 0.022);
        frameGroup.add(tensionRod);

        const hexNut = new THREE.Mesh(
          new THREE.CylinderGeometry(0.016, 0.016, 0.018, 6),
          matChrome
        );
        hexNut.rotation.z = Math.PI / 2;
        hexNut.position.set(xEnd - 0.16, centerY, zPos + side * 0.022);
        frameGroup.add(hexNut);
      }
    }
  }

  // Travessas estruturais internas unindo as duas longarinas
  const crossSpacerGeo = new THREE.BoxGeometry(0.05, 0.05, railZ * 2 - 0.04);
  for (const cx of [-1.35, -0.68, 0.0, 0.68, 1.35]) {
    const spacer = new THREE.Mesh(crossSpacerGeo, matDarkSteel);
    spacer.position.set(cx, centerY, 0);
    frameGroup.add(spacer);
  }

  root.add(frameGroup);

  // ============================================================================
  // 4. TRIPÉS / CAVALETES ESTRUTURADOS E PÉS NIVELADORES (conveyor_stands_group)
  // ============================================================================
  const standsGroup = new THREE.Group();
  standsGroup.name = "conveyor_stands_group";

  // 3 pórticos de sustentação com mãos-francesas, travessas em H e sapatas niveladoras roscadas
  const standPositionsX = [-1.42, -0.08, 1.42];

  // Geometria triangular de mão-francesa (gusset bracket)
  const gussetShape = new THREE.Shape();
  gussetShape.moveTo(0, 0);
  gussetShape.lineTo(0.11, 0);
  gussetShape.lineTo(0, -0.11);
  gussetShape.closePath();
  const gussetGeo = new THREE.ExtrudeGeometry(gussetShape, { depth: 0.012, bevelEnabled: false });
  gussetGeo.center();

  for (const sx of standPositionsX) {
    const stand = new THREE.Group();
    stand.name = `stand_${sx}`;

    // Travessa superior sob o chassi (berço do cavalete)
    const saddle = new THREE.Mesh(
      createChamferedBox(0.09, 0.045, railZ * 2 + 0.06, 0.005),
      matDarkSteel
    );
    saddle.position.set(sx, 0.562, 0);
    saddle.castShadow = true;
    stand.add(saddle);

    // Travessa horizontal inferior do cavalete (reforço em H)
    const tieBar = new THREE.Mesh(
      createChamferedBox(0.055, 0.055, railZ * 2 - 0.02, 0.004),
      matDarkSteel
    );
    tieBar.position.set(sx, 0.17, 0);
    tieBar.castShadow = true;
    stand.add(tieBar);

    for (const side of [-1, 1]) {
      const lz = side * (railZ - 0.01);

      // Coluna externa superior (tubo quadrado chanfrado)
      const upperLeg = new THREE.Mesh(
        createChamferedBox(0.068, 0.36, 0.068, 0.005),
        matDarkSteel
      );
      upperLeg.position.set(sx, 0.37, lz);
      upperLeg.castShadow = true;
      stand.add(upperLeg);

      // Tubo telescópico interno cromado/aço de ajuste de altura
      const innerTube = new THREE.Mesh(
        createChamferedBox(0.052, 0.16, 0.052, 0.004),
        matAnodizedAlum
      );
      innerTube.position.set(sx, 0.14, lz);
      stand.add(innerTube);

      // Mãos-francesas triangulares (frente e trás da coluna)
      for (const dir of [-1, 1]) {
        const gusset = new THREE.Mesh(gussetGeo, matDarkSteel);
        if (dir === -1) gusset.rotation.y = Math.PI;
        gusset.position.set(sx + dir * 0.075, 0.51, lz);
        stand.add(gusset);
      }

      // Fuso roscado M16 do pé nivelador
      const threadedStem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.013, 0.013, 0.065, 16),
        matChrome
      );
      threadedStem.position.set(sx, 0.048, lz);
      stand.add(threadedStem);

      // Porca sextavada de travamento do nível
      const lockNut = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 0.016, 6),
        matChrome
      );
      lockNut.position.set(sx, 0.064, lz);
      stand.add(lockNut);

      // Sapata circular articulada antiderrapante no chão + chapa chumbada
      const rubberPad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.058, 0.066, 0.018, 24),
        matBlackRubber
      );
      rubberPad.position.set(sx, 0.009, lz);
      stand.add(rubberPad);

      const steelCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.046, 0.056, 0.014, 24),
        matChrome
      );
      steelCap.position.set(sx, 0.024, lz);
      stand.add(steelCap);
    }

    standsGroup.add(stand);
  }

  // Longarina diagonal de contraventamento inferior entre os cavaletes
  const brace = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.032, 0.032),
    matDarkSteel
  );
  brace.position.set(0, 0.17, -railZ + 0.03);
  standsGroup.add(brace);

  root.add(standsGroup);

  // ============================================================================
  // 5. MOTOREDUTOR TRIFÁSICO INFERIOR (underslung_drive_group)
  // ============================================================================
  const driveGroup = new THREE.Group();
  driveGroup.name = "underslung_drive_group";

  const motorX = 0.96;
  const motorY = 0.29;
  const motorZ = 0.08;

  // Suporte / berço suspenso aparafusado sob o chassi
  for (const bx of [motorX - 0.14, motorX + 0.14]) {
    const hanger = new THREE.Mesh(
      createChamferedBox(0.045, 0.24, 0.48, 0.004),
      matDarkSteel
    );
    hanger.position.set(bx, 0.45, 0.06);
    driveGroup.add(hanger);
  }
  const motorBasePlate = new THREE.Mesh(
    createChamferedBox(0.42, 0.022, 0.34, 0.004),
    matDarkSteel
  );
  motorBasePlate.position.set(motorX - 0.02, 0.39, motorZ);
  driveGroup.add(motorBasePlate);

  // Carcaça cilíndrica do motor elétrico trifásico (eixo alinhado ao eixo Z)
  const statorBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.108, 0.108, 0.28, 32),
    matMotorBlue
  );
  statorBody.rotation.x = Math.PI / 2;
  statorBody.position.set(motorX - 0.08, motorY, motorZ - 0.06);
  statorBody.castShadow = true;
  driveGroup.add(statorBody);

  // 18 aletas radiais de refrigeração ao redor da carcaça do motor
  const finGeo = new THREE.BoxGeometry(0.008, 0.022, 0.24);
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2;
    const fin = new THREE.Mesh(finGeo, matMotorBlue);
    fin.position.set(
      motorX - 0.08 + Math.cos(angle) * 0.112,
      motorY + Math.sin(angle) * 0.112,
      motorZ - 0.06
    );
    fin.rotation.z = angle + Math.PI / 2;
    driveGroup.add(fin);
  }

  // Tampa defletora traseira da ventoinha
  const fanCowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.102, 0.114, 0.09, 28),
    matDarkSteel
  );
  fanCowl.rotation.x = Math.PI / 2;
  fanCowl.position.set(motorX - 0.08, motorY, motorZ - 0.235);
  driveGroup.add(fanCowl);

  // Caixa de ligação elétrica na lateral/topo do motor + prensa-cabo
  const terminalBox = new THREE.Mesh(
    createChamferedBox(0.095, 0.085, 0.095, 0.005),
    matMotorBlue
  );
  terminalBox.position.set(motorX - 0.21, motorY + 0.03, motorZ - 0.05);
  driveGroup.add(terminalBox);

  // Redutor ortogonal (Worm / Helical Bevel Gearbox) acoplado na frente do motor (+Z)
  const gearbox = new THREE.Mesh(
    createChamferedBox(0.18, 0.19, 0.16, 0.008),
    matAnodizedAlum
  );
  gearbox.position.set(motorX - 0.08, motorY, motorZ + 0.15);
  gearbox.castShadow = true;
  driveGroup.add(gearbox);

  // Visor de nível de óleo no redutor
  const oilSight = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.01, 16),
    matSafetyYellow
  );
  oilSight.rotation.z = Math.PI / 2;
  oilSight.position.set(motorX - 0.173, motorY - 0.02, motorZ + 0.15);
  driveGroup.add(oilSight);

  // Eixo de saída do redutor projetando para fora da lateral frontal (+Z)
  const reducerOutShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.22, 20),
    matChrome
  );
  reducerOutShaft.rotation.x = Math.PI / 2;
  reducerOutShaft.position.set(motorX - 0.08, motorY, railZ + 0.02);
  driveGroup.add(reducerOutShaft);

  // Polia motriz (embaixo, no redutor) e Polia movida (em cima, no eixo do head_drive_roller)
  const guardZ = railZ + 0.088;
  const lowerPulleyPos = new THREE.Vector2(motorX - 0.08, motorY);
  const upperPulleyPos = new THREE.Vector2(L / 2, centerY);

  const drivePulley = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.052, 0.032, 24),
    matChrome
  );
  drivePulley.rotation.x = Math.PI / 2;
  drivePulley.position.set(lowerPulleyPos.x, lowerPulleyPos.y, guardZ);
  drivePulley.name = "motor_drive_pulley";
  driveGroup.add(drivePulley);

  const drivenPulley = new THREE.Mesh(
    new THREE.CylinderGeometry(0.064, 0.064, 0.032, 24),
    matChrome
  );
  drivenPulley.rotation.x = Math.PI / 2;
  drivenPulley.position.set(upperPulleyPos.x, upperPulleyPos.y, guardZ);
  drivenPulley.name = "head_driven_pulley";
  driveGroup.add(drivenPulley);

  // Correia sincronizadora / corrente conectando o motor inferior ao rolo da esteira
  const dx = upperPulleyPos.x - lowerPulleyPos.x;
  const dy = upperPulleyPos.y - lowerPulleyPos.y;
  const dist = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);

  for (const offsetPerp of [-0.055, 0.055]) {
    const timingStrand = new THREE.Mesh(
      new THREE.BoxGeometry(dist, 0.012, 0.026),
      matBlackRubber
    );
    timingStrand.position.set(
      (lowerPulleyPos.x + upperPulleyPos.x) / 2 - Math.sin(ang) * offsetPerp,
      (lowerPulleyPos.y + upperPulleyPos.y) / 2 + Math.cos(ang) * offsetPerp,
      guardZ
    );
    timingStrand.rotation.z = ang;
    driveGroup.add(timingStrand);
  }

  // Carenagem oblonga amarela NR-12 cobrindo a transmissão (com fresta de inspeção)
  const guardGroup = new THREE.Group();
  guardGroup.position.set(
    (lowerPulleyPos.x + upperPulleyPos.x) / 2,
    (lowerPulleyPos.y + upperPulleyPos.y) / 2,
    guardZ + 0.004
  );
  guardGroup.rotation.z = ang;

  const guardBack = new THREE.Mesh(
    createChamferedBox(dist + 0.19, 0.175, 0.052, 0.012),
    matSafetyYellow
  );
  guardGroup.add(guardBack);

  // Janela escura gradeada na carenagem amarela
  const guardSlot = new THREE.Mesh(
    new THREE.BoxGeometry(dist * 0.62, 0.055, 0.056),
    matSlotGroove
  );
  guardGroup.add(guardSlot);
  driveGroup.add(guardGroup);

  // Conduíte elétrico flexível saindo do motor até o quadro VFD lateral
  const conduitCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(motorX - 0.25, motorY + 0.03, motorZ - 0.05),
    new THREE.Vector3(motorX - 0.42, motorY + 0.02, railZ - 0.05),
    new THREE.Vector3(0.28, 0.36, railZ + 0.04),
    new THREE.Vector3(0.18, 0.48, railZ + 0.06),
  ]);
  const conduit = new THREE.Mesh(
    new THREE.TubeGeometry(conduitCurve, 24, 0.013, 10, false),
    matBlackRubber
  );
  driveGroup.add(conduit);

  root.add(driveGroup);

  // ============================================================================
  // 6. QUADRO DE COMANDO, EMERGÊNCIA & GUIAS LATERAIS (controls_and_guides)
  // ============================================================================
  const controlsGroup = new THREE.Group();
  controlsGroup.name = "controls_and_guides_group";

  // Gabinete do Inversor / Botoeira NR-12 na lateral frontal (+Z)
  const ctrlBoxX = 0.18;
  const ctrlBox = new THREE.Mesh(
    createChamferedBox(0.24, 0.21, 0.11, 0.008),
    matCabinetGrey
  );
  ctrlBox.position.set(ctrlBoxX, 0.50, railZ + 0.08);
  ctrlBox.castShadow = true;
  controlsGroup.add(ctrlBox);

  // Display luminoso do inversor VFD
  const vfdScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.042, 0.008),
    new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x10b981, emissiveIntensity: 0.7 })
  );
  vfdScreen.position.set(ctrlBoxX - 0.045, 0.545, railZ + 0.136);
  controlsGroup.add(vfdScreen);

  // Botão verde START e vermelho STOP
  const btnStart = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.014, 16),
    new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x15803d, emissiveIntensity: 0.4 })
  );
  btnStart.rotation.x = Math.PI / 2;
  btnStart.position.set(ctrlBoxX - 0.06, 0.465, railZ + 0.138);
  controlsGroup.add(btnStart);

  // Botão Cogumelo de EMERGÊNCIA (colar amarelo + cabeça vermelha)
  const estopCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.01, 20),
    matSafetyYellow
  );
  estopCollar.rotation.x = Math.PI / 2;
  estopCollar.position.set(ctrlBoxX + 0.055, 0.48, railZ + 0.136);
  controlsGroup.add(estopCollar);

  const estopHead = new THREE.Mesh(
    new THREE.CylinderGeometry(0.021, 0.015, 0.024, 20),
    matEmergencyRed
  );
  estopHead.rotation.x = Math.PI / 2;
  estopHead.position.set(ctrlBoxX + 0.055, 0.48, railZ + 0.149);
  controlsGroup.add(estopHead);

  // Guias laterais ajustáveis de contenção de peças (hastes inox + suportes com manípulo)
  const guideRailGeo = new THREE.CylinderGeometry(0.01, 0.01, L - 0.36, 16);
  guideRailGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const gz = side * (beltW / 2 - 0.025);
    const guideBar = new THREE.Mesh(guideRailGeo, matBrushedInox);
    guideBar.position.set(0, 0.775, gz);
    controlsGroup.add(guideBar);

    // Suportes verticais e grampos ajustáveis das guias
    for (const bx of [-1.2, -0.35, 0.45, 1.35]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 0.14, 12),
        matChrome
      );
      post.position.set(bx, 0.72, side * (railZ + 0.018));
      controlsGroup.add(post);

      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, 0.018, 0.09),
        matDarkSteel
      );
      arm.position.set(bx, 0.775, side * (railZ - 0.02));
      controlsGroup.add(arm);

      // Manípulo estrela preto de aperto manual
      const knob = new THREE.Mesh(
        new THREE.CylinderGeometry(0.015, 0.015, 0.014, 8),
        matBlackRubber
      );
      knob.rotation.x = Math.PI / 2;
      knob.position.set(bx, 0.67, side * (railZ + 0.032));
      controlsGroup.add(knob);
    }
  }

  // Barreira óptica fotoelétrica (antes do scanner em x = 0.62)
  const sensorEmitter = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.055, 0.032),
    matDarkSteel
  );
  sensorEmitter.position.set(0.62, 0.785, railZ + 0.01);
  const sensorLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.007, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.2 })
  );
  sensorLed.position.set(0.62, 0.79, railZ - 0.008);

  const sensorReflector = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.052, 0.012),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.45 })
  );
  sensorReflector.position.set(0.62, 0.785, -railZ + 0.005);
  controlsGroup.add(sensorEmitter, sensorLed, sensorReflector);

  root.add(controlsGroup);

  // ============================================================================
  // 7. PÓRTICO DO SCANNER DE VISÃO COMPUTACIONAL — CAM 4 (x_local = 0.95)
  // Nota: Cam 4 está em (1.55, 1.55, 1.9) global => (0.95, 1.55, 0) local.
  // Mantemos todo o corpo da câmera/lente em y >= 1.565 para não bloquear a Cam 4!
  // ============================================================================
  const scannerGroup = new THREE.Group();
  scannerGroup.name = "scanner_gantry_group";
  const scanX = 0.95;

  // Colunas verticais em perfil T-slot anodizado
  for (const side of [-1, 1]) {
    const col = new THREE.Mesh(
      createChamferedBox(0.075, 1.12, 0.075, 0.005),
      matDarkSteel
    );
    col.position.set(scanX, 1.16, side * (railZ + 0.035));
    col.castShadow = true;
    scannerGroup.add(col);

    // Chapa de fixação da coluna na longarina
    const bracket = new THREE.Mesh(
      createChamferedBox(0.13, 0.11, 0.022, 0.004),
      matAnodizedAlum
    );
    bracket.position.set(scanX, 0.65, side * (railZ + 0.076));
    scannerGroup.add(bracket);
  }

  // Travessa superior do pórtico
  const topBeam = new THREE.Mesh(
    createChamferedBox(0.11, 0.085, (railZ + 0.05) * 2 + 0.06, 0.006),
    matDarkSteel
  );
  topBeam.position.set(scanX, 1.74, 0);
  topBeam.castShadow = true;
  scannerGroup.add(topBeam);

  // Coifa de iluminação difusa lateral (aberta no centro para a lente da Cam 4)
  for (const side of [-1, 1]) {
    const baffle = new THREE.Mesh(
      createChamferedBox(0.32, 0.16, 0.018, 0.003),
      matDarkSteel
    );
    baffle.position.set(scanX, 1.63, side * 0.25);
    scannerGroup.add(baffle);

    // Barras de LED brancas industriais internas iluminando a peça sem entrar no centro óptico
    const ledBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.016, 0.024),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 1.4 })
    );
    ledBar.position.set(scanX, 1.58, side * 0.22);
    scannerGroup.add(ledBar);
  }

  // Corpo da Câmera Industrial Cognex/Keyence (acima de y = 1.57)
  const camBody = new THREE.Mesh(
    createChamferedBox(0.13, 0.14, 0.13, 0.008),
    matMotorBlue
  );
  camBody.position.set(scanX, 1.68, 0);
  scannerGroup.add(camBody);

  // Anel externo da objetiva (oco / acima de y = 1.562 para visão livre da Cam 4 em y = 1.55)
  const lensRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.052, 0.012, 12, 28),
    matChrome
  );
  lensRing.rotation.x = Math.PI / 2;
  lensRing.position.set(scanX, 1.585, 0);
  scannerGroup.add(lensRing);

  // Ring-light verde de status ao redor da lente
  const statusHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.068, 0.007, 10, 28),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.2 })
  );
  statusHalo.rotation.x = Math.PI / 2;
  statusHalo.position.set(scanX, 1.58, 0);
  scannerGroup.add(statusHalo);

  // Torre de sinalização Andon no topo do pórtico
  const andonPole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 12), matChrome);
  andonPole.position.set(scanX, 1.82, -railZ);
  scannerGroup.add(andonPole);

  const andonColors = [
    { y: 1.88, c: 0x22c55e, e: 0x15803d },
    { y: 1.93, c: 0xf59e0b, e: 0x78350f },
    { y: 1.98, c: 0xef4444, e: 0x7f1d1d },
  ];
  for (const seg of andonColors) {
    const lamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 0.046, 20),
      new THREE.MeshStandardMaterial({
        color: seg.c,
        emissive: seg.e,
        emissiveIntensity: seg.y === 1.88 ? 0.9 : 0.15,
        roughness: 0.2,
      })
    );
    lamp.position.set(scanX, seg.y, -railZ);
    scannerGroup.add(lamp);
  }

  root.add(scannerGroup);

  // ============================================================================
  // 8. PLACAS ADESIVAS DE SEGURANÇA E IDENTIFICAÇÃO (safety_decals_group)
  // ============================================================================
  const decalsGroup = new THREE.Group();
  decalsGroup.name = "safety_decals_group";

  const texNoStep = createSafetyDecalTexture("NO_STEP");
  const texMoving = createSafetyDecalTexture("MOVING_PARTS");
  const texElec = createSafetyDecalTexture("ELECTRICAL");
  const texNameplate = createSafetyDecalTexture("NAMEPLATE");
  const texFlow = createSafetyDecalTexture("FLOW_ARROW");

  const makeDecalMat = (map: THREE.CanvasTexture) =>
    new THREE.MeshStandardMaterial({
      map,
      roughness: 0.35,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

  const matNoStep = makeDecalMat(texNoStep);
  const matMoving = makeDecalMat(texMoving);
  const matElec = makeDecalMat(texElec);
  const matNameplate = makeDecalMat(texNameplate);
  const matFlow = makeDecalMat(texFlow);

  // 8a. Placa grande "ATENÇÃO — NÃO SUBA NA ESTEIRA" (nas duas laterais da longarina!)
  const noStepFront = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.115), matNoStep);
  noStepFront.position.set(-0.62, centerY, railZ + 0.026);
  decalsGroup.add(noStepFront);

  const noStepBack = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.115), matNoStep);
  noStepBack.rotation.y = Math.PI;
  noStepBack.position.set(-0.62, centerY, -railZ - 0.026);
  decalsGroup.add(noStepBack);

  // 8b. Placa "PERIGO · PARTES MÓVEIS" perto do rolo de entrada (-X) e na carenagem amarela
  const movingTail = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.105), matMoving);
  movingTail.position.set(-1.32, centerY, railZ + 0.026);
  decalsGroup.add(movingTail);

  const movingGuard = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.08), matMoving);
  movingGuard.position.set(
    (lowerPulleyPos.x + upperPulleyPos.x) / 2,
    (lowerPulleyPos.y + upperPulleyPos.y) / 2 + 0.048,
    guardZ + 0.032
  );
  movingGuard.rotation.z = ang;
  decalsGroup.add(movingGuard);

  // 8c. Adesivo "380V~ · LOTO" na porta do quadro de comando e no motor
  const elecPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.072, 0.046), matElec);
  elecPanel.position.set(ctrlBoxX + 0.055, 0.555, railZ + 0.137);
  decalsGroup.add(elecPanel);

  // 8d. Plaqueta metálica "VIRALDI ESTAMPARIA · CONVEYOR_01"
  const nameplate = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.098), matNameplate);
  nameplate.position.set(1.28, centerY, railZ + 0.026);
  decalsGroup.add(nameplate);

  // 8e. Setas de sentido de fluxo
  const flowFront = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.054), matFlow);
  flowFront.position.set(0.58, centerY, railZ + 0.026);
  decalsGroup.add(flowFront);

  const flowBack = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.054), matFlow);
  flowBack.rotation.y = Math.PI;
  flowBack.position.set(0.58, centerY, -railZ - 0.026);
  decalsGroup.add(flowBack);

  root.add(decalsGroup);

  // Funde malhas estáticas mantendo cintas, roletes, polias e adesivos separados!
  optimizeStaticGroup(frameGroup);
  optimizeStaticGroup(standsGroup);
  optimizeStaticGroup(driveGroup, new Set(["motor_drive_pulley", "head_driven_pulley"]));
  optimizeStaticGroup(controlsGroup);
  optimizeStaticGroup(scannerGroup);

  root.userData.beltTexture = beltTextures.map;
  root.userData.rollers = [headRoller, tailRoller, drivePulley, drivenPulley];

  return root;
}
