import * as THREE from "three";
import { optimizeStaticGroup } from "./GeometryOptimizer";

let sharedGrainBrushed: THREE.CanvasTexture | null = null;
let sharedGrainRaw: THREE.CanvasTexture | null = null;

/**
 * Gera (e reutiliza em cache!) textura sutil de metal escovado / tarugo bruto
 * para zero travamento de CPU durante trocas de peça em tempo real.
 */
function createMetalGrainTexture(rawMillScale: boolean): THREE.CanvasTexture {
  if (!rawMillScale && sharedGrainBrushed) return sharedGrainBrushed;
  if (rawMillScale && sharedGrainRaw) return sharedGrainRaw;

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = rawMillScale ? "#5a6370" : "#cfd8e3";
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 220; i++) {
    const y = Math.random() * 256;
    const alpha = rawMillScale ? 0.14 : 0.07;
    ctx.strokeStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(15,23,42,${alpha})`;
    ctx.lineWidth = rawMillScale ? 1.8 : 1.0;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y + (rawMillScale ? (Math.random() - 0.5) * 8 : 0));
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (rawMillScale) sharedGrainRaw = tex;
  else sharedGrainBrushed = tex;
  return tex;
}

/**
 * Cria o contorno externo da Tampa de Mancal de Motor Elétrico (círculo + 4 orelhas de fixação).
 */
function createMotorEndBellShape(outerR = 0.155, earReach = 0.196, earHalfW = 0.032): THREE.Shape {
  const s = new THREE.Shape();
  const segments = 96;

  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    let r = outerR;

    // 4 orelhas suaves nos ângulos 0 (+X), PI/2 (+Y shape), PI (-X), 3PI/2 (-Y shape)
    for (const earAngle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
      let diff = Math.abs(Math.atan2(Math.sin(a - earAngle), Math.cos(a - earAngle)));
      const angularHalfW = earHalfW / outerR;
      if (diff < angularHalfW) {
        const t = Math.cos((diff / angularHalfW) * (Math.PI / 2));
        r = Math.max(r, outerR + (earReach - outerR) * Math.pow(t, 0.65));
      }
    }

    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

/**
 * Cria um furo circular (THREE.Path) para subtração real booleana em THREE.Shape.holes.
 */
function makeCircularHole(cx: number, cy: number, radius: number, segs = 28): THREE.Path {
  const p = new THREE.Path();
  p.absarc(cx, cy, radius, 0, Math.PI * 2, true);
  return p;
}

// ============================================================================
// FAMÍLIA 1: FURAÇÃO — TAMPA DE MANCAL DE MOTOR ELÉTRICO (5 MODELOS)
// Base da peça sempre em y = -0.06. Sem anéis vermelhos nem cores artificiais!
// ============================================================================
function buildDrillingMotorCover(state: string): THREE.Group {
  const g = new THREE.Group();
  g.name = `part_furacao_${state}`;

  const grainBrushed = createMetalGrainTexture(false);
  const grainCast = createMetalGrainTexture(true);

  const matCastIron = new THREE.MeshStandardMaterial({
    color: 0x8592a2,
    map: grainCast,
    metalness: 0.68,
    roughness: 0.48,
  });
  const matMachinedRim = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    map: grainBrushed,
    metalness: 0.9,
    roughness: 0.2,
  });
  const matDarkBoreWall = new THREE.MeshStandardMaterial({
    color: 0x2b3440,
    metalness: 0.75,
    roughness: 0.45,
  });

  const isRaw = state === "RAW";
  const isOk = state === "MACHINED_OK";
  const isIncomplete = state.includes("FURO_INCOMPLETO");
  const isMisaligned = state.includes("FURO_DESALINHADO");
  const isOversized = state.includes("FURO_ALARGADO");

  // Offset de desalinhamento (se FURO_DESALINHADO)
  const offX = isMisaligned ? 0.026 : 0;
  const offY = isMisaligned ? -0.021 : 0; // Em Shape 2D rotacionado X=+PI/2 ou -PI/2, ajustamos p/ +Z

  // 1. Flange Base com 4 Orelhas e Furos Passantes Reais (Shape + Holes!)
  const baseShape = createMotorEndBellShape(0.152, 0.196, 0.035);

  const earCoords: Array<{ x: number; y: number; tag: string }> = [
    { x: 0.174, y: 0, tag: "RIGHT" },
    { x: -0.174, y: 0, tag: "LEFT" },
    { x: 0, y: 0.174, tag: "TOP" },
    { x: 0, y: -0.174, tag: "BOTTOM" },
  ];

  const countersinks: Array<{ x: number; z: number; r: number }> = [];

  if (!isRaw) {
    // Furo central do eixo do motor
    const centerR = 0.038;
    baseShape.holes.push(makeCircularHole(offX, offY, centerR, 36));

    // Furos das 4 orelhas externas conforme o estado/defeito
    for (const ear of earCoords) {
      let hr = 0.0155;
      let hx = ear.x + offX;
      let hy = ear.y + offY;

      if (isIncomplete && ear.tag === "RIGHT") {
        // Orelha direita NÃO perfurada! (apenas uma marca rasa no topo depois)
        continue;
      }
      if (isIncomplete && ear.tag === "BOTTOM") {
        // Furo minúsculo que não terminou de alargar
        hr = 0.0055;
      }
      if (isOversized && ear.tag === "LEFT") {
        // Orelha esquerda esgarçada / sobre-furada severamente
        hr = 0.029;
      }
      if (isOversized && ear.tag === "BOTTOM") {
        hr = 0.025;
        hx += 0.007;
      }

      baseShape.holes.push(makeCircularHole(hx, hy, hr, 24));
      countersinks.push({ x: hx, z: -hy, r: hr });
    }
  }

  const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.003,
    bevelThickness: 0.003,
  });
  baseGeo.rotateX(-Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, [matCastIron, matDarkBoreWall]);
  baseMesh.position.y = -0.057;
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  g.add(baseMesh);

  // 2. Parede Anelar Externa Usinada da Tampa (encaixe na carcaça do estator)
  const rimShape = new THREE.Shape();
  rimShape.absarc(0, 0, 0.150, 0, Math.PI * 2, false);
  rimShape.holes.push(makeCircularHole(0, 0, 0.128, 48));
  const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.003,
    bevelThickness: 0.003,
  });
  rimGeo.rotateX(-Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, matMachinedRim);
  rimMesh.position.y = -0.035;
  rimMesh.castShadow = true;
  g.add(rimMesh);

  // 3. 4 Nervuras Radiais Internas de Fundição (a 45° para não cruzar as orelhas)
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.026, 0.014), matCastIron);
    rib.position.set(Math.cos(a) * 0.095, -0.022, Math.sin(a) * 0.095);
    rib.rotation.y = -a;
    g.add(rib);
  }

  // 4. Cubo Central do Rolamento (Bearing Housing Boss + 2 abas internas do retentor)
  const bossShape = new THREE.Shape();
  const bossSegs = 64;
  for (let i = 0; i <= bossSegs; i++) {
    const a = (i / bossSegs) * Math.PI * 2;
    let r = 0.064;
    for (const tabAng of [Math.PI / 4, (5 * Math.PI) / 4]) {
      const diff = Math.abs(Math.atan2(Math.sin(a - tabAng), Math.cos(a - tabAng)));
      if (diff < 0.34) {
        const t = Math.cos((diff / 0.34) * (Math.PI / 2));
        r = Math.max(r, 0.064 + 0.024 * t);
      }
    }
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) bossShape.moveTo(x, y);
    else bossShape.lineTo(x, y);
  }
  bossShape.closePath();

  if (!isRaw) {
    bossShape.holes.push(makeCircularHole(offX, offY, 0.038, 36));
    // 2 furinhos M8 nas abas internas do mancal
    for (const tabAng of [Math.PI / 4, (5 * Math.PI) / 4]) {
      const tx = Math.cos(tabAng) * 0.074 + offX * 0.6;
      const ty = Math.sin(tabAng) * 0.074 + offY * 0.6;
      const tr = isOversized && tabAng < Math.PI ? 0.014 : 0.0075;
      if (!(isIncomplete && tabAng < Math.PI)) {
        bossShape.holes.push(makeCircularHole(tx, ty, tr, 16));
      }
    }
  }

  const bossGeo = new THREE.ExtrudeGeometry(bossShape, {
    depth: 0.058,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.003,
    bevelThickness: 0.003,
  });
  bossGeo.rotateX(-Math.PI / 2);
  const bossMesh = new THREE.Mesh(bossGeo, [matCastIron, matMachinedRim]);
  bossMesh.position.y = -0.035;
  bossMesh.castShadow = true;
  g.add(bossMesh);

  // Assento anelar usinado brilhante no topo do mancal central (quando furado)
  if (!isRaw) {
    const seatRing = new THREE.Mesh(
      new THREE.RingGeometry(0.038, 0.054, 36),
      matMachinedRim
    );
    seatRing.rotation.x = -Math.PI / 2;
    seatRing.position.set(offX, 0.0265, -offY);
    g.add(seatRing);

    // Chanfros metálicos brilhantes nos furos feitos (ou rebarba irregular se FURO_ALARGADO)
    for (const cs of countersinks) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(cs.r, cs.r + (isOversized && cs.r > 0.02 ? 0.007 : 0.004), isOversized ? 9 : 24),
        matMachinedRim
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cs.x, -0.0315, cs.z);
      g.add(ring);
    }
  }

  // Marca rasa de broca que não furou na orelha direita (+X) quando FURO_INCOMPLETO
  if (isIncomplete) {
    const shallowDimple = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.002, 0.005, 16),
      matMachinedRim
    );
    shallowDimple.position.set(0.174, -0.033, 0);
    g.add(shallowDimple);
  }

  // Se MACHINED_OK, pequeno chanfro limpo extra de acabamento no anel externo
  if (isOk) {
    const outerPolish = new THREE.Mesh(new THREE.RingGeometry(0.130, 0.149, 48), matMachinedRim);
    outerPolish.rotation.x = -Math.PI / 2;
    outerPolish.position.y = 0.0125;
    g.add(outerPolish);
  }

  return g;
}

// ============================================================================
// FAMÍLIA 2: USINAGEM — CUBO FLANGEADO / COROA DE ROTOR CNC (5 MODELOS)
// Base octogonal já pronta embaixo + tarugo bruto em cima no RAW -> peça esculpida!
// ============================================================================
function buildMachiningRotorHub(state: string): THREE.Group {
  const g = new THREE.Group();
  g.name = `part_usinagem_${state}`;

  const texRaw = createMetalGrainTexture(true);
  const texMilled = createMetalGrainTexture(false);

  const matMilledAlloy = new THREE.MeshStandardMaterial({
    color: 0xdbe4ef,
    map: texMilled,
    metalness: 0.91,
    roughness: 0.18,
  });
  const matPocketWall = new THREE.MeshStandardMaterial({
    color: 0xaab7c8,
    metalness: 0.85,
    roughness: 0.28,
  });
  const matRawBillet = new THREE.MeshStandardMaterial({
    color: 0x525b68,
    map: texRaw,
    metalness: 0.56,
    roughness: 0.72,
  });

  const isRaw = state === "RAW";
  const isIncomplete = state.includes("USINAGEM_INCOMPLETA");
  const isIrregular = state.includes("ACABAMENTO_IRREGULAR");
  const isOutTol = state.includes("DIAMETRO_FORA_TOLERANCIA");

  // 1. Base Octogonal de Fixação (já pré-usinada em TODOS os estados, inclusive no RAW!)
  const octShape = new THREE.Shape();
  const octR = 0.188;
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i * Math.PI) / 4;
    const x = Math.cos(a) * octR;
    const y = Math.sin(a) * octR;
    if (i === 0) octShape.moveTo(x, y);
    else octShape.lineTo(x, y);
  }
  octShape.closePath();

  // Furo central só aparece após usinagem (no RAW o tarugo ainda tapa o centro)
  if (!isRaw) {
    octShape.holes.push(makeCircularHole(0, 0, 0.056, 32));
  }
  // 4 pequenos furos de fixação nos cantos da base pré-pronta
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    octShape.holes.push(makeCircularHole(Math.cos(a) * 0.154, Math.sin(a) * 0.154, 0.011, 16));
  }

  const octGeo = new THREE.ExtrudeGeometry(octShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.003,
    bevelThickness: 0.003,
  });
  octGeo.rotateX(-Math.PI / 2);
  const baseFlange = new THREE.Mesh(octGeo, matMilledAlloy);
  baseFlange.position.y = -0.057;
  baseFlange.castShadow = true;
  baseFlange.receiveShadow = true;
  g.add(baseFlange);

  if (isRaw) {
    // RAW: Bloco bruto maciço de metal laminado/serrado ainda intacto sobre a base octogonal!
    const rawBlockShape = new THREE.Shape();
    const bw = 0.128;
    const ch = 0.018;
    rawBlockShape.moveTo(-bw + ch, -bw);
    rawBlockShape.lineTo(bw - ch, -bw);
    rawBlockShape.lineTo(bw, -bw + ch);
    rawBlockShape.lineTo(bw, bw - ch);
    rawBlockShape.lineTo(bw - ch, bw);
    rawBlockShape.lineTo(-bw + ch, bw);
    rawBlockShape.lineTo(-bw, bw - ch);
    rawBlockShape.lineTo(-bw, -bw + ch);
    rawBlockShape.closePath();

    const rawGeo = new THREE.ExtrudeGeometry(rawBlockShape, {
      depth: 0.092,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.003,
      bevelThickness: 0.003,
    });
    rawGeo.rotateX(-Math.PI / 2);
    const rawBillet = new THREE.Mesh(rawGeo, matRawBillet);
    rawBillet.position.y = -0.031;
    rawBillet.castShadow = true;
    g.add(rawBillet);
    return g;
  }

  // CORPO USINADO (OK ou com defeitos físicos geométricos reais!)
  // Anel intermediário com bolsos/aletas radiais fresadas
  const bodyShape = new THREE.Shape();
  if (isOutTol) {
    // DIAMETRO_FORA_TOLERANCIA: perfil quadrado/facetado reto demais e deslocado fora de centro!
    const ox = 0.022;
    const oy = -0.018;
    bodyShape.moveTo(-0.125 + ox, -0.135 + oy);
    bodyShape.lineTo(0.145 + ox, -0.120 + oy);
    bodyShape.lineTo(0.140 + ox, 0.138 + oy);
    bodyShape.lineTo(-0.132 + ox, 0.132 + oy);
    bodyShape.closePath();
    bodyShape.holes.push(makeCircularHole(0, 0, 0.056, 32));
  } else {
    bodyShape.absarc(0, 0, 0.138, 0, Math.PI * 2, false);
    bodyShape.holes.push(makeCircularHole(0, 0, 0.056, 36));
  }

  const midDrumGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.003,
    bevelThickness: 0.003,
  });
  midDrumGeo.rotateX(-Math.PI / 2);
  const midDrum = new THREE.Mesh(midDrumGeo, [matMilledAlloy, matPocketWall]);
  midDrum.position.y = -0.031;
  midDrum.castShadow = true;
  g.add(midDrum);

  // 8 Aletas / Nervuras Radiais externas usinadas ao redor do tambor
  const ribCount = 8;
  for (let i = 0; i < ribCount; i++) {
    const a = (i / ribCount) * Math.PI * 2;
    // Se ACABAMENTO_IRREGULAR, faltam nervuras/dentes no setor quebrado (i === 2 || i === 3)
    if (isIrregular && (i === 2 || i === 3)) continue;

    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.042, 0.018), matMilledAlloy);
    fin.position.set(Math.cos(a) * 0.142, -0.009, Math.sin(a) * 0.142);
    fin.rotation.y = -a;
    g.add(fin);
  }

  // Colarinho Superior + Coroa Castelada de 8 Dentes de Acionamento
  const crownShape = new THREE.Shape();
  const crownR = isOutTol ? 0.126 : 0.106;
  crownShape.absarc(isOutTol ? 0.02 : 0, isOutTol ? -0.015 : 0, crownR, 0, Math.PI * 2, false);
  crownShape.holes.push(makeCircularHole(0, 0, 0.064, 36));

  const crownGeo = new THREE.ExtrudeGeometry(crownShape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.0025,
    bevelThickness: 0.0025,
  });
  crownGeo.rotateX(-Math.PI / 2);
  const crownRing = new THREE.Mesh(crownGeo, matMilledAlloy);
  crownRing.position.y = 0.014;
  g.add(crownRing);

  // 8 Dentes castelados no topo da coroa
  for (let t = 0; t < 8; t++) {
    if (isIrregular && (t === 2 || t === 3 || t === 4)) continue; // Dentes quebrados/arrancados!
    const a = (t / 8) * Math.PI * 2;
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.020, 0.028), matMilledAlloy);
    tooth.position.set(
      Math.cos(a) * (crownR - 0.018) + (isOutTol ? 0.02 : 0),
      0.052,
      Math.sin(a) * (crownR - 0.018) - (isOutTol ? 0.015 : 0)
    );
    tooth.rotation.y = -a;
    g.add(tooth);
  }

  // Defeito 1: USINAGEM_INCOMPLETA -> Metade direita (+X) do bloco bruto original NÃO foi removida!
  if (isIncomplete) {
    const leftoverChunk = new THREE.Mesh(
      new THREE.BoxGeometry(0.132, 0.094, 0.245),
      matRawBillet
    );
    leftoverChunk.position.set(0.068, 0.016, 0);
    leftoverChunk.castShadow = true;
    g.add(leftoverChunk);
  }

  // Defeito 2: ACABAMENTO_IRREGULAR -> Rasgo / corte diagonal profundo de colisão da fresa na parede
  if (isIrregular) {
    const gougeScars = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.055, 0.022),
      matRawBillet
    );
    gougeScars.position.set(-0.078, 0.022, 0.078);
    gougeScars.rotation.y = 0.65;
    gougeScars.rotation.z = 0.28;
    g.add(gougeScars);
  }

  return g;
}

// ============================================================================
// FAMÍLIA 3: ESTAMPAGEM — CHAPA / BANDEJA ESTRUTURAL CONFORMADA (5 MODELOS)
// RAW = chapa plana -> MACHINED_OK = bandeja embutida c/ nervuras -> 3 defeitos físicos!
// ============================================================================
function buildStampingSheetBracket(state: string): THREE.Group {
  const g = new THREE.Group();
  g.name = `part_estampagem_${state}`;

  const texSheet = createMetalGrainTexture(false);
  const matSheetSteel = new THREE.MeshStandardMaterial({
    color: 0xc8d4e3,
    map: texSheet,
    metalness: 0.87,
    roughness: 0.25,
  });
  const matInnerDraw = new THREE.MeshStandardMaterial({
    color: 0xaec0d4,
    map: texSheet,
    metalness: 0.84,
    roughness: 0.3,
  });
  const matTornEdge = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    metalness: 0.4,
    roughness: 0.85,
  });

  const isRaw = state === "RAW";
  const isAsymmetric = state.includes("DOBRA_ASSIMETRICA");
  const isWeakBurr = state.includes("REBARBA_ESTAMPAGEM");
  const isCrushedTorn = state.includes("PECA_AMASSADA");

  if (isRaw) {
    // RAW: Chapa metálica plana simples laminada a frio (0.37 x 0.015 x 0.31 m)
    const blankShape = new THREE.Shape();
    const hw = 0.185;
    const hd = 0.155;
    blankShape.moveTo(-hw, -hd);
    blankShape.lineTo(hw, -hd);
    blankShape.lineTo(hw, hd);
    blankShape.lineTo(-hw, hd);
    blankShape.closePath();

    const blankGeo = new THREE.ExtrudeGeometry(blankShape, {
      depth: 0.013,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.002,
      bevelThickness: 0.002,
    });
    blankGeo.rotateX(-Math.PI / 2);
    const blankMesh = new THREE.Mesh(blankGeo, matSheetSteel);
    blankMesh.position.y = -0.058;
    blankMesh.castShadow = true;
    blankMesh.receiveShadow = true;
    g.add(blankMesh);
    return g;
  }

  if (isAsymmetric) {
    // DEFECT_DOBRA_ASSIMETRICA: Lado esquerdo (-X) dobrado/conformado, lado direito (+X) plano e torto!
    const leftFlange = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.014, 0.30), matSheetSteel);
    leftFlange.position.set(-0.09, -0.053, 0);

    // Parede e platô conformados APENAS na metade esquerda (-X)
    const leftRaisedShape = new THREE.Shape();
    leftRaisedShape.moveTo(-0.12, -0.09);
    leftRaisedShape.lineTo(-0.005, -0.09);
    leftRaisedShape.lineTo(-0.005, 0.09);
    leftRaisedShape.lineTo(-0.12, 0.09);
    leftRaisedShape.closePath();
    const leftDrawGeo = new THREE.ExtrudeGeometry(leftRaisedShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.018,
      bevelThickness: 0.018,
    });
    leftDrawGeo.rotateX(-Math.PI / 2);
    const leftDraw = new THREE.Mesh(leftDrawGeo, matInnerDraw);
    leftDraw.position.set(-0.01, -0.035, 0);

    // Metade direita (+X) ficou uma aba plana não estampada e levemente torcida fora de simetria!
    const rightUnbentWing = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.014, 0.305), matSheetSteel);
    rightUnbentWing.position.set(0.092, -0.038, 0.014);
    rightUnbentWing.rotation.z = 0.14;
    rightUnbentWing.rotation.y = -0.09;

    g.add(leftFlange, leftDraw, rightUnbentWing);
    return g;
  }

  // Flange perimetral externo da chapa estampada
  const flangeShape = new THREE.Shape();
  if (isWeakBurr) {
    // DEFECT_REBARBA_ESTAMPAGEM: bordas onduladas/enrugadas com rebarbas irregulares!
    const pts = 40;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const wave = 1.0 + Math.sin(a * 9) * 0.055 + Math.cos(a * 5) * 0.035;
      const rx = Math.cos(a) * 0.188 * wave;
      const ry = Math.sin(a) * 0.158 * wave;
      if (i === 0) flangeShape.moveTo(rx, ry);
      else flangeShape.lineTo(rx, ry);
    }
    flangeShape.closePath();
  } else {
    const hw = 0.182;
    const hd = 0.152;
    const r = 0.018;
    flangeShape.moveTo(-hw + r, -hd);
    flangeShape.lineTo(hw - r, -hd);
    flangeShape.quadraticCurveTo(hw, -hd, hw, -hd + r);
    flangeShape.lineTo(hw, hd - r);
    flangeShape.quadraticCurveTo(hw, hd, hw - r, hd);
    flangeShape.lineTo(-hw + r, hd);
    flangeShape.quadraticCurveTo(-hw, hd, -hw, hd - r);
    flangeShape.lineTo(-hw, -hd + r);
    flangeShape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
    flangeShape.closePath();
  }

  // Se PECA_AMASSADA (excesso de curso rompeu/rasgou um canto da chapa!), abre uma fenda real na chapa
  if (isCrushedTorn) {
    const tearHole = new THREE.Path();
    tearHole.moveTo(0.055, 0.045);
    tearHole.lineTo(0.138, 0.062);
    tearHole.lineTo(0.125, 0.105);
    tearHole.lineTo(0.048, 0.082);
    tearHole.closePath();
    flangeShape.holes.push(tearHole);
  }

  const flangeGeo = new THREE.ExtrudeGeometry(flangeShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.002,
    bevelThickness: 0.002,
  });
  flangeGeo.rotateX(-Math.PI / 2);
  const flangeMesh = new THREE.Mesh(flangeGeo, matSheetSteel);
  flangeMesh.position.y = -0.058;
  flangeMesh.castShadow = true;
  flangeMesh.receiveShadow = true;
  g.add(flangeMesh);

  // Bojo Central Embutido (Raised Embossed Cavity com paredes inclinadas suaves, igual à foto 4!)
  const panShape = new THREE.Shape();
  const pw = 0.108;
  const pd = 0.082;
  panShape.moveTo(-pw, -pd);
  panShape.lineTo(pw, -pd);
  panShape.lineTo(pw, pd);
  panShape.lineTo(-pw, pd);
  panShape.closePath();

  // Em REBARBA_ESTAMPAGEM a dobra ficou super rasa/fraca (quase não estampou)
  const drawDepth = isWeakBurr ? 0.008 : 0.036;
  const drawBevel = isWeakBurr ? 0.009 : 0.024;

  const panGeo = new THREE.ExtrudeGeometry(panShape, {
    depth: drawDepth,
    bevelEnabled: true,
    bevelSegments: 4,
    bevelSize: drawBevel,
    bevelThickness: drawBevel * 0.85,
  });
  panGeo.rotateX(-Math.PI / 2);
  const panMesh = new THREE.Mesh(panGeo, matInnerDraw);
  panMesh.position.y = -0.044;
  if (isCrushedTorn) {
    // Dobra esmagada/afundada torta num lado
    panMesh.rotation.z = -0.11;
    panMesh.rotation.x = 0.08;
  }
  panMesh.castShadow = true;
  g.add(panMesh);

  // 3 Nervuras de Rigidez Estampadas no topo do platô (somente na peça OK ou amassada)
  if (!isWeakBurr) {
    for (const rz of [-0.045, 0, 0.045]) {
      const bead = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.011, 0.175, 16), matSheetSteel);
      bead.rotation.z = Math.PI / 2;
      bead.position.set(isCrushedTorn && rz < 0 ? -0.02 : 0, 0.012, rz);
      g.add(bead);
    }
  }

  // Detalhe de aba rasgada/dobrada para cima na falha PECA_AMASSADA (excesso de pressão quebrou a dobra)
  if (isCrushedTorn) {
    const buckledFlap = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.012, 0.052), matTornEdge);
    buckledFlap.position.set(0.095, -0.022, -0.075);
    buckledFlap.rotation.z = 0.48;
    buckledFlap.rotation.x = -0.35;
    g.add(buckledFlap);
  }

  return g;
}

/**
 * Fábrica central das 15 variações de peças 3D (3 processos x [RAW, MACHINED_OK + 3 DEFECT_*]).
 */
export function buildProcessWorkpiece(processType: string, partState: string): THREE.Group {
  const proc = (processType || "FURACAO").toUpperCase();
  const st = (partState || "RAW").toUpperCase();

  let built: THREE.Group;
  if (proc === "USINAGEM") {
    built = buildMachiningRotorHub(st);
  } else if (proc === "ESTAMPAGEM") {
    built = buildStampingSheetBracket(st);
  } else {
    built = buildDrillingMotorCover(st);
  }
  optimizeStaticGroup(built);
  return built;
}
