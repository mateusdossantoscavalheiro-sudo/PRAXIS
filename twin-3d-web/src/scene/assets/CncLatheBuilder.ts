import * as THREE from "three";
import { MachineRig } from "../AssetFactory";
import { optimizeStaticGroup } from "./GeometryOptimizer";

/**
 * Gera geometria chanfrada com mais faces para painéis metálicos e blocos usinados.
 */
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
 * Cria a tela de alta definição do painel CNC (DRO de coordenadas + Código G + perfil de corte).
 */
function createGCodeScreenTexture(processType: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 440;
  const ctx = canvas.getContext("2d")!;

  // Fundo escuro estilo Siemens SINUMERIK / Fanuc iHMI
  ctx.fillStyle = "#09101a";
  ctx.fillRect(0, 0, 640, 440);

  // Barra superior de status
  ctx.fillStyle = "#132236";
  ctx.fillRect(0, 0, 640, 42);
  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 18px Consolas, monospace";
  ctx.fillText("VTX-OS CNC v4.8  |  AUTO  |  CH1: MEM", 14, 27);
  ctx.fillStyle = "#22c55e";
  ctx.fillRect(510, 10, 116, 22);
  ctx.fillStyle = "#04130a";
  ctx.font = "bold 14px Consolas, monospace";
  ctx.fillText("READY / NC", 526, 26);

  // Painel esquerdo: DRO de Coordenadas (X, Y, Z, C)
  ctx.fillStyle = "#0e1826";
  ctx.strokeStyle = "#24364d";
  ctx.lineWidth = 2;
  ctx.fillRect(12, 52, 290, 210);
  ctx.strokeRect(12, 52, 290, 210);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 13px Consolas, monospace";
  ctx.fillText("POSIÇÃO ATUAL (WCS G54)", 22, 73);

  const coords = [
    { axis: "X", val: "  000.000", unit: "mm", color: "#38bdf8" },
    { axis: "Y", val: " +000.000", unit: "mm", color: "#38bdf8" },
    { axis: "Z", val: " -012.500", unit: "mm", color: "#facc15" },
    { axis: "C", val: "  090.000", unit: "deg", color: "#a78bfa" },
  ];
  coords.forEach((c, idx) => {
    const y = 108 + idx * 38;
    ctx.fillStyle = c.color;
    ctx.font = "bold 24px Consolas, monospace";
    ctx.fillText(c.axis, 24, y);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(c.val, 56, y);
    ctx.fillStyle = "#64748b";
    ctx.font = "14px Consolas, monospace";
    ctx.fillText(c.unit, 246, y);
  });

  // Painel inferior esquerdo: Spindle, Avanço e Ferramenta Ativa
  ctx.fillStyle = "#0e1826";
  ctx.fillRect(12, 272, 290, 154);
  ctx.strokeRect(12, 272, 290, 154);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 13px Consolas, monospace";
  ctx.fillText("SPINDLE & FERRAMENTA", 22, 293);

  ctx.fillStyle = "#22c55e";
  ctx.font = "bold 20px Consolas, monospace";
  ctx.fillText(processType === "FURACAO" ? "S1: 2400 RPM" : "S1: 1800 RPM", 22, 324);
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "16px Consolas, monospace";
  ctx.fillText("F : 180.0 mm/min (100%)", 22, 352);
  ctx.fillStyle = "#38bdf8";
  ctx.fillText("T0101: CARBIDE_DRILL_12.5", 22, 380);

  // Barra de carga do spindle
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(22, 396, 266, 14);
  ctx.fillStyle = "#22c55e";
  ctx.fillRect(22, 396, 148, 14);

  // Painel direito: Programa G-Code + Simulação de Trajetória
  ctx.fillStyle = "#0c1420";
  ctx.fillRect(312, 52, 316, 250);
  ctx.strokeRect(312, 52, 316, 250);

  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 13px Consolas, monospace";
  ctx.fillText("PROGRAMA: O4501_VIRALDI.NC", 322, 73);

  const gcodeLines = [
    "N10 G54 G90 G17 G40 G80",
    "N20 G21 G99 M08 (COOLANT ON)",
    "N30 T0101 M06 (TURRET IDX 1)",
    "N40 G97 S2400 M03",
    "N50 G00 X0.000 Y0.000 Z5.0",
    "N60 G83 Z-12.5 R2.0 Q3.0 F180",
    "N70 G80 G00 Z45.0 M09",
    "N80 G28 U0. W0. M05",
    "N90 M30",
  ];
  gcodeLines.forEach((line, idx) => {
    const y = 98 + idx * 22;
    if (idx === 5) {
      ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
      ctx.fillRect(316, y - 15, 308, 20);
      ctx.fillStyle = "#facc15";
    } else {
      ctx.fillStyle = "#cbd5e1";
    }
    ctx.font = "13.5px Consolas, monospace";
    ctx.fillText(line, 322, y);
  });

  // Mini janela inferior direita: Wireframe 2D toolpath
  ctx.fillStyle = "#09101a";
  ctx.fillRect(312, 312, 316, 114);
  ctx.strokeRect(312, 312, 316, 114);
  ctx.strokeStyle = "#1e3a5f";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(320, 370);
  ctx.lineTo(620, 370);
  ctx.moveTo(470, 320);
  ctx.lineTo(470, 420);
  ctx.stroke();

  ctx.strokeStyle = "#22c55e";
  ctx.lineWidth = 2;
  ctx.strokeRect(410, 355, 120, 34);
  ctx.strokeStyle = "#facc15";
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(470, 322);
  ctx.lineTo(470, 384);
  ctx.stroke();
  ctx.setLineDash([]);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Gera logos e adesivos de segurança específicos do Torno/Centro CNC.
 */
function createCncDecalTexture(
  kind: "BRAND_HEADER" | "DOOR_INTERLOCK" | "HIGH_VOLTAGE" | "PNEUMATIC_SCHEMATIC" | "TURRET_INDEX"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");

  if (kind === "BRAND_HEADER") {
    canvas.width = 720;
    canvas.height = 130;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, 720, 130);

    // Faixa ciano inferior
    ctx.fillStyle = "#0ea5e9";
    ctx.fillRect(0, 116, 720, 14);

    // Emblema hexagonal estilizado
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(46, 26);
    ctx.lineTo(78, 44);
    ctx.lineTo(78, 82);
    ctx.lineTo(46, 100);
    ctx.lineTo(14, 82);
    ctx.lineTo(14, 44);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 44px Arial, sans-serif";
    ctx.fillText("VIRALDI-TECH", 102, 66);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 44px Consolas, monospace";
    ctx.fillText("VTX-450MT", 435, 66);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 18px Consolas, monospace";
    ctx.fillText("5-AXIS CNC MILL-TURN CENTER  ·  PRAXIS AUTOMATION CELL", 104, 98);
  } else if (kind === "DOOR_INTERLOCK") {
    canvas.width = 520;
    canvas.height = 170;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, 0, 520, 170);
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 512, 162);

    ctx.fillStyle = "#111827";
    ctx.fillRect(12, 12, 496, 44);
    ctx.fillStyle = "#facc15";
    ctx.font = "bold 26px Arial, sans-serif";
    ctx.fillText("⚠ ATENÇÃO · PORTA INTERTRAVADA", 26, 43);

    ctx.fillStyle = "#111827";
    ctx.font = "bold 22px Arial, sans-serif";
    ctx.fillText("NÃO ABRA COM O SPINDLE EM ROTAÇÃO", 24, 94);
    ctx.font = "bold 18px Arial, sans-serif";
    ctx.fillText("PROJEÇÃO DE CAVACOS E FLUIDO · USE EPI", 24, 134);
  } else if (kind === "HIGH_VOLTAGE") {
    canvas.width = 360;
    canvas.height = 180;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, 0, 360, 180);
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 352, 172);

    ctx.fillStyle = "#dc2626";
    ctx.fillRect(12, 12, 336, 42);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 24px Arial, sans-serif";
    ctx.fillText("⚡ PERIGO · 380V TRIFÁSICO", 22, 41);

    ctx.fillStyle = "#111827";
    ctx.font = "bold 20px Arial, sans-serif";
    ctx.fillText("PAINEL DE SERVO-ACIONAMENTO", 22, 95);
    ctx.font = "bold 17px Consolas, monospace";
    ctx.fillText("AGUARDE 5 MIN ANTES DE ABRIR", 22, 135);
  } else if (kind === "PNEUMATIC_SCHEMATIC") {
    canvas.width = 400;
    canvas.height = 140;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, 400, 140);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, 394, 134);

    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 20px Consolas, monospace";
    ctx.fillText("SISTEMA PNEUMÁTICO · 6.0 BAR", 20, 36);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "17px Consolas, monospace";
    ctx.fillText("V1: PORTA AUTO   | V2: PLACA 3-JAW", 20, 74);
    ctx.fillText("V3: TORRE BMT-8  | V4: SOPRO AR", 20, 108);
  } else {
    // TURRET_INDEX (disco frontal numerado da roleta de ferramentas!)
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#18202c";
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(256, 256, 236, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(256, 256, 152, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 30px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < 8; i++) {
      // Estação 1 embaixo (+PI/2 no canvas -> -Y no 3D)
      const a = Math.PI / 2 + (i * Math.PI * 2) / 8;
      const rx = 256 + Math.cos(a) * 196;
      const ry = 256 + Math.sin(a) * 196;
      ctx.fillStyle = i === 0 ? "#facc15" : "#e2e8f0";
      ctx.fillText(`T${i + 1}`, rx, ry);
    }

    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 24px Arial, sans-serif";
    ctx.fillText("VTX-BMT8", 256, 244);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 17px Consolas, monospace";
    ctx.fillText("LIVE TURRET", 256, 274);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Constrói individualmente cada uma das 8 ferramentas industriais da roleta BMT,
 * com geometria específica para cada operação (broca helicoidal, fresa de topo,
 * faceador com insertos, ferramenta OD, barra de mandrilar, sangrador, macho e probe Renishaw).
 */
function buildTurretStationTool(
  stationIndex: number,
  mats: {
    chrome: THREE.Material;
    darkSteel: THREE.Material;
    carbideGold: THREE.Material;
    pvdBlue: THREE.Material;
    ceramicWhite: THREE.Material;
    rubyRed: THREE.Material;
    coolantBlue: THREE.Material;
    coolantOrange: THREE.Material;
  }
): THREE.Group {
  const holder = new THREE.Group();
  holder.name = `turret_tool_station_0${stationIndex + 1}`;

  // Bloco base porta-ferramenta BMT aparafusado na face da roleta (orientado ao longo de -Y local)
  const bmtBlock = new THREE.Mesh(createChamferedBox(0.088, 0.055, 0.092, 0.004), mats.darkSteel);
  bmtBlock.position.y = -0.028;
  holder.add(bmtBlock);

  // Bico articulado de fluido refrigerante (Loc-Line azul + ponteira laranja) ao lado da ferramenta
  const nozzlePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.055, 10), mats.coolantBlue);
  nozzlePipe.position.set(0.036, -0.068, 0.024);
  nozzlePipe.rotation.z = -0.28;
  const nozzleTip = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.022, 10), mats.coolantOrange);
  nozzleTip.rotation.x = Math.PI;
  nozzleTip.rotation.z = -0.28;
  nozzleTip.position.set(0.028, -0.098, 0.024);
  holder.add(nozzlePipe, nozzleTip);

  switch (stationIndex) {
    case 0: {
      // T1 (ATIVA - apontada p/ peça): Mandril ER32 + Broca Helicoidal TiAlN Dourada
      const colletChuck = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.03, 0.048, 24), mats.chrome);
      colletChuck.position.y = -0.078;
      const erNut = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.024, 6), mats.darkSteel);
      erNut.position.y = -0.112;
      holder.add(colletChuck, erNut);

      // Corpo da broca + espirais helicoidais + ponta cônica 118°
      const drillShank = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.115, 20), mats.carbideGold);
      drillShank.position.y = -0.18;
      holder.add(drillShank);

      for (let f = 0; f < 5; f++) {
        const fluteRing = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0028, 8, 18), mats.darkSteel);
        fluteRing.rotation.x = Math.PI / 2 + 0.38;
        fluteRing.position.y = -0.145 - f * 0.017;
        holder.add(fluteRing);
      }

      const drillTip = new THREE.Mesh(new THREE.ConeGeometry(0.0142, 0.024, 20), mats.carbideGold);
      drillTip.rotation.x = Math.PI;
      drillTip.position.y = -0.249;
      holder.add(drillTip);
      break;
    }

    case 1: {
      // T2: Fresa de Topo 4 Cortes (Carbide End Mill revestimento PVD Azul)
      const chuck = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.05, 20), mats.chrome);
      chuck.position.y = -0.08;
      const millBody = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.10, 8), mats.pvdBlue);
      millBody.position.y = -0.155;
      holder.add(chuck, millBody);

      for (let k = 0; k < 4; k++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.085, 0.004), mats.pvdBlue);
        blade.position.y = -0.16;
        blade.rotation.y = (k * Math.PI) / 4;
        holder.add(blade);
      }
      break;
    }

    case 2: {
      // T3: Cabeçote Faceador Pesado (Face / Shell Mill com 6 pastilhas douradas intercambiáveis)
      const arbor = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.045, 20), mats.chrome);
      arbor.position.y = -0.078;
      const cutterHead = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.038, 24), mats.darkSteel);
      cutterHead.position.y = -0.118;
      holder.add(arbor, cutterHead);

      for (let ins = 0; ins < 6; ins++) {
        const ang = (ins / 6) * Math.PI * 2;
        const insert = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.006), mats.carbideGold);
        insert.position.set(Math.cos(ang) * 0.048, -0.132, Math.sin(ang) * 0.048);
        insert.rotation.y = -ang + 0.3;
        holder.add(insert);
      }
      break;
    }

    case 3: {
      // T4: Suporte Quadrado de Torneamento Externo OD + Pastilha Losangular CNMG Dourada
      const shank = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.032), mats.darkSteel);
      shank.position.set(-0.01, -0.11, 0);
      const insertGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.007, 4);
      const insert = new THREE.Mesh(insertGeo, mats.carbideGold);
      insert.position.set(-0.018, -0.168, 0.012);
      insert.rotation.z = Math.PI / 4;
      holder.add(shank, insert);
      break;
    }

    case 4: {
      // T5: Barra de Mandrilar Interna (Anti-Vibration Boring Bar + micro-inserto)
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.045, 18), mats.chrome);
      sleeve.position.y = -0.078;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.13, 16), mats.darkSteel);
      bar.position.y = -0.16;
      const tipInsert = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.016, 3), mats.carbideGold);
      tipInsert.rotation.z = -Math.PI / 2;
      tipInsert.position.set(-0.012, -0.22, 0);
      holder.add(sleeve, bar, tipInsert);
      break;
    }

    case 5: {
      // T6: Lâmina de Sangrar e Cortar (Parting & Grooving Blade)
      const clampBlock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.055, 0.042), mats.chrome);
      clampBlock.position.y = -0.082;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.095, 0.034), mats.darkSteel);
      blade.position.y = -0.145;
      const grooveTip = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.012, 0.012), mats.carbideGold);
      grooveTip.position.set(0, -0.192, 0.014);
      holder.add(clampBlock, blade, grooveTip);
      break;
    }

    case 6: {
      // T7: Macho Máquina / Fresador de Rosca (Thread Tap com anéis de filetes)
      const tapChuck = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.052, 18), mats.chrome);
      tapChuck.position.y = -0.082;
      const tapCore = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.009, 0.105, 16), mats.chrome);
      tapCore.position.y = -0.158;
      holder.add(tapChuck, tapCore);

      for (let t = 0; t < 7; t++) {
        const thread = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.002, 6, 16), mats.carbideGold);
        thread.rotation.x = Math.PI / 2;
        thread.position.y = -0.135 - t * 0.011;
        holder.add(thread);
      }
      break;
    }

    default: {
      // T8: Apalpador Óptico 3D de Inspeção In-Process (Estilo Renishaw Touch Probe c/ Rubi)
      const probeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.068, 24), mats.chrome);
      probeBody.position.y = -0.09;
      const irBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0308, 0.0308, 0.018, 24), mats.darkSteel);
      irBand.position.y = -0.095;
      const ceramicStylus = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0035, 0.0025, 0.075, 12),
        mats.ceramicWhite
      );
      ceramicStylus.position.y = -0.16;
      const rubyBall = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 16, 16), mats.rubyRed);
      rubyBall.position.y = -0.198;
      holder.add(probeBody, irBand, ceramicStylus, rubyBall);
      break;
    }
  }

  return holder;
}

/**
 * Constrói o Centro de Torneamento & Fresamento CNC Multitarefa (cnc_01):
 * - Carcaça bicolor industrial moderna com interior em inox iluminado e extrator de cavacos
 * - Porta frontal deslizante 100% separada ("cnc_sliding_door") com vidro panorâmico e visor rotativo
 * - Torno interno separado ("cnc_lathe_assembly"): cabeçote, placa de 3 castanhas escalonadas, mesa e contraponto
 * - Roleta revólver BMT de 8 posições ("cnc_tool_turret") dentro do toolHead com 8 ferramentas únicas
 * - Console articulado ("cnc_control_pendant") com tela LCD de Código G, DRO, teclado e volante MPG
 * - Teto técnico exposto ("cnc_roof_systems") com servo-motor Z, esteira porta-cabos, manifold pneumático FRL, válvulas, mangueiras curvas e coletor de névoa
 * - Logos e placas adesivas de segurança NR-12 / ISO 7010
 */
export function buildDetailedCncLathe(processType: string): MachineRig {
  const root = new THREE.Group();
  root.name = "cnc_01";

  // Paleta de materiais PBR estilo DMG MORI / Mazak moderno
  const matHullLight = new THREE.MeshStandardMaterial({
    color: 0xd8e0ea, // Branco-titânio acetinado industrial
    metalness: 0.32,
    roughness: 0.36,
  });
  const matHullDark = new THREE.MeshStandardMaterial({
    color: 0x1b232e, // Grafite antracite profundo
    metalness: 0.62,
    roughness: 0.4,
  });
  const matCastIron = new THREE.MeshStandardMaterial({
    color: 0x12171f,
    metalness: 0.55,
    roughness: 0.62,
  });
  const matInoxChamber = new THREE.MeshStandardMaterial({
    color: 0x9fb0c4,
    metalness: 0.84,
    roughness: 0.26,
  });
  const matChrome = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.94,
    roughness: 0.14,
  });
  const matCarbideGold = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.86,
    roughness: 0.2,
  });
  const matPvdBlue = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    metalness: 0.82,
    roughness: 0.24,
  });
  const matCeramicWhite = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    metalness: 0.08,
    roughness: 0.2,
  });
  const matRubyRed = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    emissive: 0x881337,
    emissiveIntensity: 0.45,
    metalness: 0.2,
    roughness: 0.1,
  });
  const matPneumaticBlue = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    metalness: 0.18,
    roughness: 0.35,
  });
  const matPneumaticOrange = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    metalness: 0.18,
    roughness: 0.35,
  });
  const matBrass = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.88,
    roughness: 0.25,
  });
  const matCyanGlow = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });
  const matSafetyGlass = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    metalness: 0.15,
    roughness: 0.08,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });

  // ============================================================================
  // 1. CARCAÇA EXTERNA E CÂMARA INTERNA EM INOX (cnc_enclosure_group)
  // ============================================================================
  const enclosure = new THREE.Group();
  enclosure.name = "cnc_enclosure_group";

  // Base pesada em ferro fundido + pés niveladores + bandeja inferior de fluido
  const heavyBase = new THREE.Mesh(createChamferedBox(2.04, 0.68, 1.56, 0.015), matCastIron);
  heavyBase.position.set(0, 0.36, 0);
  heavyBase.castShadow = true;
  heavyBase.receiveShadow = true;
  enclosure.add(heavyBase);

  // Sapatas niveladoras de fundição nos cantos
  for (const fx of [-0.92, 0.0, 0.92]) {
    for (const fz of [-0.72, 0.72]) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.04, 20), matHullDark);
      pad.position.set(fx, 0.02, fz);
      enclosure.add(pad);
    }
  }

  // Rampa inclinada interna de escoamento de cavacos (Slant-Bed Inox Floor)
  const slantFloor = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.04, 1.24), matInoxChamber);
  slantFloor.position.set(0, 0.73, -0.02);
  slantFloor.receiveShadow = true;
  enclosure.add(slantFloor);

  // Parede traseira interna em inox + fole sanfonado vertical do eixo Z/Y
  const backWallInox = new THREE.Mesh(new THREE.BoxGeometry(1.82, 1.62, 0.06), matInoxChamber);
  backWallInox.position.set(0, 1.52, -0.64);
  enclosure.add(backWallInox);

  const backHullOuter = new THREE.Mesh(createChamferedBox(2.08, 1.72, 0.14, 0.012), matHullDark);
  backHullOuter.position.set(0, 1.56, -0.76);
  backHullOuter.castShadow = true;
  enclosure.add(backHullOuter);

  // Guias lineares verticais traseiras e fole telescópico onde corre o cabeçote da roleta
  for (const gx of [-0.22, 0.22]) {
    const linearRail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.45, 0.04), matChrome);
    linearRail.position.set(gx, 1.55, -0.58);
    enclosure.add(linearRail);
  }
  for (let rib = 0; rib < 14; rib++) {
    const bellow = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.035, 0.045), matCastIron);
    bellow.position.set(0, 1.0 + rib * 0.085, -0.59);
    bellow.rotation.x = rib % 2 === 0 ? 0.22 : -0.22;
    enclosure.add(bellow);
  }

  // Luminária tubular LED interna no teto da câmara (emissiva, sem PointLight extra p/ manter 60 FPS)
  const chamberLamp = new THREE.Mesh(
    new THREE.BoxGeometry(1.25, 0.03, 0.07),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 1.5 })
  );
  chamberLamp.position.set(0, 2.24, 0.34);
  enclosure.add(chamberLamp);

  // Parede lateral esquerda fechada (o robô agora carrega/descarrega pela porta frontal!)
  const leftSideWall = new THREE.Mesh(createChamferedBox(0.18, 1.72, 1.36, 0.012), matHullLight);
  leftSideWall.position.set(-0.92, 1.56, -0.01);
  leftSideWall.castShadow = true;
  const leftFrontColumn = new THREE.Mesh(createChamferedBox(0.18, 1.72, 0.14, 0.01), matHullDark);
  leftFrontColumn.position.set(-0.92, 1.56, 0.745);
  enclosure.add(leftSideWall, leftFrontColumn);

  // Coluna lateral direita fechada bicolor + armário elétrico traseiro
  const rightSideWall = new THREE.Mesh(createChamferedBox(0.20, 1.72, 1.36, 0.012), matHullLight);
  rightSideWall.position.set(0.92, 1.56, -0.01);
  rightSideWall.castShadow = true;
  enclosure.add(rightSideWall);

  // Friso chanfrado escuro frontal direito (saliente 1 cm para fora, sem brigar com a parede lateral)
  const rightFrontColumn = new THREE.Mesh(createChamferedBox(0.34, 1.72, 0.14, 0.01), matHullDark);
  rightFrontColumn.position.set(0.86, 1.56, 0.745);
  enclosure.add(rightFrontColumn);

  // Armário elétrico acoplado atrás/direita com venezianas de ventilação
  const elecCabinet = new THREE.Mesh(createChamferedBox(0.32, 1.85, 0.96, 0.01), matHullDark);
  elecCabinet.position.set(1.16, 1.25, -0.22);
  elecCabinet.castShadow = true;
  enclosure.add(elecCabinet);

  for (let lv = 0; lv < 8; lv++) {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.018, 0.42), matCastIron);
    louver.position.set(1.325, 1.45 + lv * 0.048, -0.22);
    enclosure.add(louver);
  }

  // Extrator lateral de cavacos (Chip Conveyor Chute) saindo pela esquerda traseira
  const chipChuteHoriz = new THREE.Mesh(createChamferedBox(0.55, 0.24, 0.34, 0.008), matHullDark);
  chipChuteHoriz.position.set(-1.18, 0.26, -0.42);
  const chipChuteRamp = new THREE.Mesh(createChamferedBox(0.52, 0.22, 0.32, 0.008), matHullDark);
  chipChuteRamp.position.set(-1.48, 0.48, -0.42);
  chipChuteRamp.rotation.z = -0.62;
  enclosure.add(chipChuteHoriz, chipChuteRamp);

  // Teto / Coroa estrutural superior com friso LED ciano estilo DMG MORI
  const crownRoof = new THREE.Mesh(createChamferedBox(2.06, 0.26, 1.62, 0.014), matHullDark);
  crownRoof.position.set(0, 2.48, 0.02);
  crownRoof.castShadow = true;
  enclosure.add(crownRoof);

  const cyanLedStrip = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.018, 0.02), matCyanGlow);
  cyanLedStrip.position.set(0, 2.36, 0.83);
  enclosure.add(cyanLedStrip);

  // Trilhos lineares superior e inferior por onde a porta frontal desliza
  const upperDoorRail = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.045, 0.05), matChrome);
  upperDoorRail.position.set(-0.04, 2.32, 0.81);
  const lowerDoorRail = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.045, 0.05), matChrome);
  lowerDoorRail.position.set(-0.04, 0.71, 0.81);
  enclosure.add(upperDoorRail, lowerDoorRail);

  root.add(enclosure);

  // ============================================================================
  // 2. PORTA FRONTAL DESLIZANTE 100% SEPARADA (cnc_sliding_door)
  // Cobre toda a abertura frontal entre leftFrontColumn (-0.83) e rightFrontColumn (+0.69)
  // ============================================================================
  const slidingDoor = new THREE.Group();
  slidingDoor.name = "cnc_sliding_door";
  slidingDoor.position.set(-0.07, 1.515, 0.835); // Fechada: cobre de -0.84 a +0.70 sem frestas!

  const doorW = 1.54;
  const doorH = 1.56;
  const frameThick = 0.055;

  // Moldura metálica externa da porta (4 barras para deixar o centro realmente vazado/transparente!)
  const doorLeftStile = new THREE.Mesh(createChamferedBox(0.14, doorH, frameThick, 0.008), matHullLight);
  doorLeftStile.position.x = -doorW / 2 + 0.07;

  const doorRightStile = new THREE.Mesh(createChamferedBox(0.16, doorH, frameThick, 0.008), matHullDark);
  doorRightStile.position.x = doorW / 2 - 0.08;

  const doorTopRail = new THREE.Mesh(createChamferedBox(doorW - 0.28, 0.16, frameThick, 0.008), matHullLight);
  doorTopRail.position.set(-0.01, doorH / 2 - 0.08, 0);

  const doorBottomKick = new THREE.Mesh(createChamferedBox(doorW - 0.28, 0.34, frameThick, 0.008), matHullLight);
  doorBottomKick.position.set(-0.01, -doorH / 2 + 0.17, 0);

  slidingDoor.add(doorLeftStile, doorRightStile, doorTopRail, doorBottomKick);

  // Borracha preta de vedação do visor panorâmico
  const winW = doorW - 0.30;
  const winH = doorH - 0.50;
  const winCenterY = 0.09;

  const gasketTop = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.03, 0.022, 0.058), matCastIron);
  gasketTop.position.set(-0.01, winCenterY + winH / 2, 0);
  const gasketBot = gasketTop.clone();
  gasketBot.position.y = winCenterY - winH / 2;
  slidingDoor.add(gasketTop, gasketBot);

  // Painel de Policarbonato / Vidro de Segurança Transparente
  const windowGlass = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, 0.014), matSafetyGlass);
  windowGlass.position.set(-0.01, winCenterY, 0);
  slidingDoor.add(windowGlass);

  // Visor Rotativo Centrífugo ("Spin Window" típico de torno CNC moderno no canto do vidro)
  const spinWindowRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.012, 12, 32), matHullDark);
  spinWindowRing.position.set(-0.24, -0.14, 0.014);
  const spinWindowHub = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.024, 18), matChrome);
  spinWindowHub.rotation.x = Math.PI / 2;
  spinWindowHub.position.set(-0.24, -0.14, 0.014);
  slidingDoor.add(spinWindowRing, spinWindowHub);

  // Puxador tubular ergonômico vertical em aço inox escovado
  const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.62, 18), matChrome);
  handleBar.position.set(doorW / 2 - 0.075, 0.02, 0.068);
  for (const hy of [-0.26, 0.30]) {
    const standoff = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.055, 14), matHullDark);
    standoff.rotation.x = Math.PI / 2;
    standoff.position.set(doorW / 2 - 0.075, hy, 0.04);
    slidingDoor.add(standoff);
  }
  slidingDoor.add(handleBar);

  // Chave de intertravamento eletromecânico de segurança (Interlock Switch) no topo direito da porta
  const interlockSwitch = new THREE.Mesh(createChamferedBox(0.065, 0.095, 0.045, 0.004), matPneumaticOrange);
  interlockSwitch.position.set(doorW / 2 - 0.04, doorH / 2 - 0.09, 0.038);
  slidingDoor.add(interlockSwitch);

  root.add(slidingDoor);

  // ============================================================================
  // 3. O TORNO EM SI SEPARADO DENTRO DA CÂMARA (cnc_lathe_assembly)
  // ============================================================================
  const latheAssembly = new THREE.Group();
  latheAssembly.name = "cnc_lathe_assembly";

  // 3a. Cabeçote Fixo Esquerdo (Main Spindle Headstock)
  const headstockHousing = new THREE.Mesh(createChamferedBox(0.38, 0.56, 0.52, 0.012), matHullDark);
  headstockHousing.position.set(-0.66, 1.04, 0);
  headstockHousing.castShadow = true;
  latheAssembly.add(headstockHousing);

  const spindleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.21, 0.08, 32), matInoxChamber);
  spindleCollar.rotation.z = Math.PI / 2;
  spindleCollar.position.set(-0.45, 1.04, 0);
  latheAssembly.add(spindleCollar);

  // 3b. Placa Hidráulica de 3 Castanhas Autocentrantes Separada ("cnc_chuck_3jaw")
  const chuckGroup = new THREE.Group();
  chuckGroup.name = "cnc_chuck_3jaw";
  chuckGroup.position.set(-0.36, 1.04, 0);

  const chuckBody = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.11, 36), matChrome);
  chuckBody.rotation.z = Math.PI / 2;
  chuckBody.castShadow = true;
  chuckGroup.add(chuckBody);

  // Furo central de passagem de barra do fuso (spindle bore)
  const chuckBore = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.115, 24), matCastIron);
  chuckBore.rotation.z = Math.PI / 2;
  chuckGroup.add(chuckBore);

  // 3 Castanhas Escalonadas (Stepped Hard Jaws) a 120°
  for (let j = 0; j < 3; j++) {
    const jAng = (j * Math.PI * 2) / 3;
    const jawGroup = new THREE.Group();
    jawGroup.rotation.x = jAng;

    const jawBase = new THREE.Mesh(createChamferedBox(0.045, 0.095, 0.042, 0.003), matHullDark);
    jawBase.position.set(0.068, 0.105, 0);
    const jawStep = new THREE.Mesh(createChamferedBox(0.036, 0.065, 0.038, 0.003), matHullDark);
    jawStep.position.set(0.098, 0.082, 0);
    jawGroup.add(jawBase, jawStep);
    chuckGroup.add(jawGroup);
  }
  latheAssembly.add(chuckGroup);

  // 3c. Mesa / Morsa Hidráulica Indexada Eixo-C sob a peça em (0, 0.82, 0)
  // Garante apoio visual realista para a peça que fica em (0, 0.88, 0) tanto em FURACAO quanto USINAGEM!
  const rotaryTablePedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.06, 32), matHullDark);
  rotaryTablePedestal.position.set(0, 0.77, 0);
  const tSlotPlatter = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.025, 32), matChrome);
  tSlotPlatter.position.set(0, 0.808, 0);
  latheAssembly.add(rotaryTablePedestal, tSlotPlatter);

  // Mordentes laterais autocentrantes abraçando a base da peça (0.42 x 0.42)
  for (const vz of [-0.235, 0.235]) {
    const viseJaw = new THREE.Mesh(createChamferedBox(0.28, 0.065, 0.045, 0.004), matHullDark);
    viseJaw.position.set(0, 0.848, vz);
    latheAssembly.add(viseJaw);
  }

  // 3d. Contraponto Hidráulico Separado à Direita ("cnc_tailstock")
  const tailstockGroup = new THREE.Group();
  tailstockGroup.name = "cnc_tailstock";
  tailstockGroup.position.set(0.56, 1.04, 0);

  const tailBody = new THREE.Mesh(createChamferedBox(0.26, 0.34, 0.32, 0.008), matHullDark);
  tailBody.position.set(0.06, -0.08, 0);
  const quill = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.16, 24), matChrome);
  quill.rotation.z = Math.PI / 2;
  quill.position.set(-0.11, 0, 0);
  const liveCenterCone = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.075, 24), matChrome);
  liveCenterCone.rotation.z = Math.PI / 2;
  liveCenterCone.position.set(-0.225, 0, 0);
  tailstockGroup.add(tailBody, quill, liveCenterCone);

  // Barramento inclinado (Slant Ways) do contraponto
  const tailBed = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.34), matCastIron);
  tailBed.position.set(0.58, 0.81, 0);
  latheAssembly.add(tailBed, tailstockGroup);

  root.add(latheAssembly);

  // ============================================================================
  // 4. CABEÇOTE MÓVEL + ROLETA REVÓLVER DE 8 FERRAMENTAS (toolHead / cnc_tool_turret)
  // Nota: SceneManager move toolHead.position.y de 1.75 (repouso) até 1.07 (corte).
  // A ferramenta T1 tem ponta em y_local = -0.25 -> toca y = 0.82..0.94 da peça!
  // ============================================================================
  const toolHead = new THREE.Group();
  toolHead.name = "cnc_tool_head_saddle";
  toolHead.position.set(0, 1.75, 0);

  // Carro vertical / cabeçote motorizado que desliza nas guias traseiras
  const saddleCasting = new THREE.Mesh(createChamferedBox(0.36, 0.38, 0.54, 0.01), matHullDark);
  saddleCasting.position.set(0, 0.21, -0.28);
  saddleCasting.castShadow = true;
  toolHead.add(saddleCasting);

  // Servo-motor auxiliar de ferramentas acionadas (Live Tooling Drive) atrás do carro
  const liveToolMotor = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.22, 24), matCastIron);
  liveToolMotor.rotation.x = Math.PI / 2;
  liveToolMotor.position.set(0, 0.26, -0.44);
  toolHead.add(liveToolMotor);

  // Roleta / Disco Revólver Indexável Separado ("cnc_tool_turret_carousel")
  const turretCarousel = new THREE.Group();
  turretCarousel.name = "cnc_tool_turret_carousel";
  turretCarousel.position.set(0, 0.21, -0.01); // Centro da roleta em y_local = +0.21

  const turretRadius = 0.215;

  // Tambor octogonal/cilíndrico chanfrado da roleta BMT
  const turretDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(turretRadius, turretRadius, 0.145, 16),
    matHullDark
  );
  turretDrum.rotation.x = Math.PI / 2;
  turretDrum.castShadow = true;
  turretCarousel.add(turretDrum);

  // Placa frontal numerada T1..T8 com anel cromado central
  const texTurretFace = createCncDecalTexture("TURRET_INDEX");
  const turretFrontCap = new THREE.Mesh(
    new THREE.CircleGeometry(turretRadius - 0.008, 32),
    new THREE.MeshStandardMaterial({ map: texTurretFace, metalness: 0.45, roughness: 0.35 })
  );
  turretFrontCap.position.z = 0.074;
  turretCarousel.add(turretFrontCap);

  const centerLockCap = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.025, 24), matChrome);
  centerLockCap.rotation.x = Math.PI / 2;
  centerLockCap.position.z = 0.084;
  turretCarousel.add(centerLockCap);

  // Monta as 8 ferramentas distintas radialmente ao redor da roleta!
  // i = 0 fica embaixo (-Y), alinhada com a peça (0, 0, 0)!
  const toolMats = {
    chrome: matChrome,
    darkSteel: matHullDark,
    carbideGold: matCarbideGold,
    pvdBlue: matPvdBlue,
    ceramicWhite: matCeramicWhite,
    rubyRed: matRubyRed,
    coolantBlue: matPneumaticBlue,
    coolantOrange: matPneumaticOrange,
  };

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI * 2) / 8; // 0 = -Y (apontado para baixo)
    const stationMount = new THREE.Group();
    stationMount.rotation.z = angle;

    const toolAssembly = buildTurretStationTool(i, toolMats);
    toolAssembly.position.y = -turretRadius + 0.005;
    stationMount.add(toolAssembly);

    turretCarousel.add(stationMount);
  }

  toolHead.add(turretCarousel);
  root.add(toolHead);

  // ============================================================================
  // 5. CONSOLE / PAINEL DE CONTROLE G-CODE ARTICULADO (cnc_control_pendant)
  // ============================================================================
  const pendantGroup = new THREE.Group();
  pendantGroup.name = "cnc_control_pendant";

  // Braço tubular articulado preso à coluna direita
  const swivelArmHoriz = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.34, 16), matHullDark);
  swivelArmHoriz.rotation.x = Math.PI / 2;
  swivelArmHoriz.position.set(1.04, 1.52, 0.84);
  const swivelPost = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.32, 16), matChrome);
  swivelPost.position.set(1.08, 1.46, 0.98);
  pendantGroup.add(swivelArmHoriz, swivelPost);

  // Gabinete inclinado/angulado do console IHM
  const consolePod = new THREE.Group();
  consolePod.position.set(1.08, 1.42, 1.02);
  consolePod.rotation.y = -0.32; // Levemente virado para a frente da máquina

  const consoleHousing = new THREE.Mesh(createChamferedBox(0.50, 0.64, 0.11, 0.01), matHullDark);
  consoleHousing.castShadow = true;
  consolePod.add(consoleHousing);

  // Moldura prateada ao redor da tela
  const screenBezel = new THREE.Mesh(createChamferedBox(0.45, 0.32, 0.016, 0.004), matInoxChamber);
  screenBezel.position.set(0, 0.12, 0.054);
  consolePod.add(screenBezel);

  // Tela LCD luminosa com DRO + G-Code!
  const texScreen = createGCodeScreenTexture(processType);
  const lcdPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.288),
    new THREE.MeshStandardMaterial({
      map: texScreen,
      emissive: 0xffffff,
      emissiveMap: texScreen,
      emissiveIntensity: 0.68,
      roughness: 0.2,
    })
  );
  lcdPlane.position.set(0, 0.12, 0.064);
  consolePod.add(lcdPlane);

  // Mesa inclinada do teclado físico, overrides, Cycle Start/Hold, MPG e E-Stop
  const keypadDeck = new THREE.Mesh(createChamferedBox(0.46, 0.24, 0.13, 0.006), matHullLight);
  keypadDeck.position.set(0, -0.17, 0.04);
  keypadDeck.rotation.x = -0.24;
  consolePod.add(keypadDeck);

  // Matriz de teclas físicas do teclado MDI G-Code
  const keyGeo = new THREE.BoxGeometry(0.022, 0.022, 0.008);
  for (let kr = 0; kr < 4; kr++) {
    for (let kc = 0; kc < 6; kc++) {
      const key = new THREE.Mesh(keyGeo, matCastIron);
      key.position.set(-0.18 + kc * 0.03, -0.095 - kr * 0.03, 0.102 + kr * 0.007);
      key.rotation.x = -0.24;
      consolePod.add(key);
    }
  }

  // Volante Gerador de Pulsos Manuais (MPG Handwheel cromado)
  const mpgWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.022, 28), matChrome);
  mpgWheel.rotation.x = Math.PI / 2 - 0.24;
  mpgWheel.position.set(0.075, -0.155, 0.115);
  const mpgKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.024, 12), matCastIron);
  mpgKnob.rotation.x = Math.PI / 2 - 0.24;
  mpgKnob.position.set(0.075, -0.125, 0.132);
  consolePod.add(mpgWheel, mpgKnob);

  // Botões CYCLE START (verde), FEED HOLD (vermelho/âmbar) e EMERGÊNCIA (cogumelo)
  const btnCycleStart = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.014, 18),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.7 })
  );
  btnCycleStart.rotation.x = Math.PI / 2 - 0.24;
  btnCycleStart.position.set(-0.16, -0.245, 0.128);

  const btnFeedHold = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.014, 18),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.5 })
  );
  btnFeedHold.rotation.x = Math.PI / 2 - 0.24;
  btnFeedHold.position.set(-0.11, -0.245, 0.128);

  const estopYellow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 0.012, 20),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 })
  );
  estopYellow.rotation.x = Math.PI / 2 - 0.24;
  estopYellow.position.set(0.17, -0.22, 0.12);

  const estopMushroom = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.016, 0.026, 20),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3 })
  );
  estopMushroom.rotation.x = Math.PI / 2 - 0.24;
  estopMushroom.position.set(0.17, -0.215, 0.138);

  consolePod.add(btnCycleStart, btnFeedHold, estopYellow, estopMushroom);
  pendantGroup.add(consolePod);
  root.add(pendantGroup);

  // ============================================================================
  // 6. TETO TÉCNICO: SERVO-MOTOR EXPOSTO, PNEUMÁTICA & COLETOR DE NÉVOA
  // ============================================================================
  const roofSystems = new THREE.Group();
  roofSystems.name = "cnc_roof_systems_group";
  const roofY = 2.61;

  // 6a. Servo-Motor Vertical do Eixo Z + Acoplamento + Esteira Porta-Cabos (Drag Chain)
  const servoPedestal = new THREE.Mesh(createChamferedBox(0.28, 0.14, 0.28, 0.008), matInoxChamber);
  servoPedestal.position.set(0, roofY + 0.07, -0.34);
  roofSystems.add(servoPedestal);

  const zServoMotor = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.34, 28), matCastIron);
  zServoMotor.position.set(0, roofY + 0.31, -0.34);
  zServoMotor.castShadow = true;
  roofSystems.add(zServoMotor);

  // Aletas verticais no servo-motor Z
  for (let sf = 0; sf < 14; sf++) {
    const a = (sf / 14) * Math.PI * 2;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.28, 0.024), matCastIron);
    fin.position.set(Math.cos(a) * 0.102, roofY + 0.31, -0.34 + Math.sin(a) * 0.102);
    fin.rotation.y = -a;
    roofSystems.add(fin);
  }

  // Tampa amarela/laranja do encoder incremental no topo do servo-motor + conectores M23
  const servoEncoderCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.096, 0.065, 24),
    matPneumaticOrange
  );
  servoEncoderCap.position.set(0, roofY + 0.51, -0.34);
  roofSystems.add(servoEncoderCap);

  // Esteira porta-cabos articulada (Drag Chain em U) no teto
  const dragChainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.08, roofY + 0.48, -0.34),
    new THREE.Vector3(0.42, roofY + 0.48, -0.34),
    new THREE.Vector3(0.54, roofY + 0.26, -0.34),
    new THREE.Vector3(0.32, roofY + 0.06, -0.34),
    new THREE.Vector3(0.85, roofY + 0.06, -0.34),
  ]);
  const dragChain = new THREE.Mesh(
    new THREE.TubeGeometry(dragChainCurve, 28, 0.032, 8, false),
    matCastIron
  );
  roofSystems.add(dragChain);

  // 6b. Bloco Manifold Pneumático & Unidade FRL (Filtro-Regulador-Lubrificador) à mostra!
  const pneuMountPlate = new THREE.Mesh(createChamferedBox(0.56, 0.24, 0.02, 0.004), matInoxChamber);
  pneuMountPlate.position.set(-0.56, roofY + 0.13, 0.18);
  roofSystems.add(pneuMountPlate);

  // Unidade FRL (2 copos translúcidos + corpo + manopla azul + manômetro)
  for (let cupIdx = 0; cupIdx < 2; cupIdx++) {
    const fx = -0.74 + cupIdx * 0.095;
    const frlHead = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.07), matHullDark);
    frlHead.position.set(fx, roofY + 0.17, 0.23);
    const polyBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.085, 16), matSafetyGlass);
    polyBowl.position.set(fx, roofY + 0.09, 0.23);
    const bowlGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.025, 0.082, 8, 1, true), matChrome);
    bowlGuard.position.set(fx, roofY + 0.09, 0.23);
    roofSystems.add(frlHead, polyBowl, bowlGuard);
  }

  // Manopla azul de ajuste de pressão + Manômetro circular branco
  const regKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.035, 16), matPneumaticBlue);
  regKnob.position.set(-0.74, roofY + 0.225, 0.23);
  const pressureGauge = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.016, 20), matCeramicWhite);
  pressureGauge.rotation.x = Math.PI / 2;
  pressureGauge.position.set(-0.74, roofY + 0.17, 0.272);
  roofSystems.add(regKnob, pressureGauge);

  // Ilha de 5 Válvulas Solenoides Pneumáticas (Festo/SMC) com silenciadores de bronze e mangueiras PU!
  const manifoldRail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.065), matChrome);
  manifoldRail.position.set(-0.44, roofY + 0.14, 0.23);
  roofSystems.add(manifoldRail);

  for (let v = 0; v < 5; v++) {
    const vx = -0.53 + v * 0.045;
    const valveSlice = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.085, 0.075), matHullDark);
    valveSlice.position.set(vx, roofY + 0.18, 0.235);

    // LED indicador da solenoide
    const valveLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.008, 0.008),
      new THREE.MeshStandardMaterial({
        color: v % 2 === 0 ? 0x22c55e : 0xf59e0b,
        emissive: v % 2 === 0 ? 0x16a34a : 0xd97706,
        emissiveIntensity: 1.1,
      })
    );
    valveLed.position.set(vx, roofY + 0.225, 0.255);

    // Silenciador em bronze sinterizado
    const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, 0.025, 10), matBrass);
    muffler.position.set(vx, roofY + 0.235, 0.22);

    // Engate push-in azul + Mangueira curva de poliuretano entrando no teto da máquina!
    const hoseMat = v < 3 ? matPneumaticBlue : matPneumaticOrange;
    const targetX = v === 0 ? -0.15 : -0.45 + v * 0.12;
    const targetZ = v === 0 ? 0.72 : -0.12; // V1 vai até o cilindro pneumático da porta frontal!

    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(vx, roofY + 0.16, 0.275),
      new THREE.Vector3(vx, roofY + 0.11, 0.38),
      new THREE.Vector3((vx + targetX) / 2, roofY + 0.035, (0.38 + targetZ) / 2),
      new THREE.Vector3(targetX, roofY + 0.01, targetZ),
    ]);
    const hose = new THREE.Mesh(
      new THREE.TubeGeometry(hoseCurve, 22, 0.0065, 8, false),
      hoseMat
    );

    roofSystems.add(valveSlice, valveLed, muffler, hose);
  }

  // Cilindro Pneumático Atuador da Porta Automática no topo frontal
  const doorCylinderTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.68, 18), matChrome);
  doorCylinderTube.rotation.z = Math.PI / 2;
  doorCylinderTube.position.set(-0.36, roofY + 0.03, 0.74);
  roofSystems.add(doorCylinderTube);

  // 6c. Coletor de Névoa de Óleo (Mist Collector) + Duto Flexível à direita do teto
  const mistCollector = new THREE.Mesh(createChamferedBox(0.38, 0.34, 0.42, 0.01), matHullLight);
  mistCollector.position.set(0.68, roofY + 0.17, 0.15);
  mistCollector.castShadow = true;
  roofSystems.add(mistCollector);

  const mistExhaustGrill = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 24), matHullDark);
  mistExhaustGrill.position.set(0.68, roofY + 0.35, 0.15);
  roofSystems.add(mistExhaustGrill);

  const mistDuctCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.49, roofY + 0.18, 0.15),
    new THREE.Vector3(0.34, roofY + 0.18, 0.15),
    new THREE.Vector3(0.28, roofY + 0.02, 0.05),
  ]);
  const mistDuct = new THREE.Mesh(
    new THREE.TubeGeometry(mistDuctCurve, 18, 0.048, 14, false),
    matCastIron
  );
  roofSystems.add(mistDuct);

  // 6d. Torre Luminosa Andon Industrial de 4 segmentos no topo frontal direito
  const andonStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.14, 14), matChrome);
  andonStem.position.set(0.88, roofY + 0.07, 0.70);
  roofSystems.add(andonStem);

  const stackLights = [
    { y: 0.17, c: 0x38bdf8, e: 0x0284c7, i: 0.5 },
    { y: 0.23, c: 0x22c55e, e: 0x16a34a, i: 1.0 },
    { y: 0.29, c: 0xf59e0b, e: 0x78350f, i: 0.18 },
    { y: 0.35, c: 0xef4444, e: 0x7f1d1d, i: 0.18 },
  ];
  for (const sl of stackLights) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.056, 20),
      new THREE.MeshStandardMaterial({
        color: sl.c,
        emissive: sl.e,
        emissiveIntensity: sl.i,
        roughness: 0.2,
      })
    );
    seg.position.set(0.88, roofY + sl.y, 0.70);
    roofSystems.add(seg);
  }

  root.add(roofSystems);

  // ============================================================================
  // 7. MARCA / LOGO & ADESIVOS DE SEGURANÇA (cnc_decals_group)
  // ============================================================================
  const decals = new THREE.Group();
  decals.name = "cnc_decals_group";

  const makeDecalMat = (map: THREE.CanvasTexture) =>
    new THREE.MeshStandardMaterial({
      map,
      roughness: 0.32,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

  // 7a. Emblema principal "VIRALDI-TECH · VTX-450MT" na testa frontal da coroa
  const brandHeader = new THREE.Mesh(
    new THREE.PlaneGeometry(1.12, 0.20),
    makeDecalMat(createCncDecalTexture("BRAND_HEADER"))
  );
  brandHeader.position.set(-0.28, 2.49, 0.832);
  decals.add(brandHeader);

  // 7b. Adesivo de segurança na folha inferior da porta deslizante (acompanha a porta!)
  const doorWarnDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.15),
    makeDecalMat(createCncDecalTexture("DOOR_INTERLOCK"))
  );
  doorWarnDecal.position.set(-0.04, -0.61, 0.03);
  slidingDoor.add(doorWarnDecal);

  // 7c. Adesivo 380V Trifásico no armário elétrico lateral/traseiro
  const hvDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.16),
    makeDecalMat(createCncDecalTexture("HIGH_VOLTAGE"))
  );
  hvDecal.rotation.y = Math.PI / 2;
  hvDecal.position.set(1.322, 1.15, -0.22);
  decals.add(hvDecal);

  // 7d. Diagrama do Manifold Pneumático junto às válvulas no teto
  const pneuDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.30, 0.105),
    makeDecalMat(createCncDecalTexture("PNEUMATIC_SCHEMATIC"))
  );
  pneuDecal.position.set(-0.43, roofY + 0.065, 0.192);
  decals.add(pneuDecal);

  root.add(decals);

  // Funde geometrias estáticas por subconjunto preservando porta deslizante, placa 3-castanhas e roleta!
  optimizeStaticGroup(enclosure);
  optimizeStaticGroup(slidingDoor);
  optimizeStaticGroup(chuckGroup);
  optimizeStaticGroup(latheAssembly, new Set(["cnc_chuck_3jaw"]));
  optimizeStaticGroup(turretCarousel);
  optimizeStaticGroup(pendantGroup);
  optimizeStaticGroup(roofSystems);

  return {
    root,
    toolHead,
    slidingDoor,
    doorClosedX: -0.07,
    doorOpenX: 1.44,
    rotatingChuck: chuckGroup,
  };
}
