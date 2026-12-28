import * as THREE from "three";
import { buildProcessWorkpiece } from "./assets/WorkpieceModelsBuilder";

/**
 * Gerencia a troca instantânea (0.00 ms via cache em memória) dos 15 modelos 3D realistas:
 * - FURACAO:    RAW | MACHINED_OK | DEFECT_FURO_INCOMPLETO | DEFECT_FURO_DESALINHADO | DEFECT_FURO_ALARGADO
 * - USINAGEM:   RAW | MACHINED_OK | DEFECT_USINAGEM_INCOMPLETA | DEFECT_ACABAMENTO_IRREGULAR | DEFECT_DIAMETRO_FORA_TOLERANCIA
 * - ESTAMPAGEM: RAW | MACHINED_OK | DEFECT_DOBRA_ASSIMETRICA | DEFECT_REBARBA_ESTAMPAGEM | DEFECT_PECA_AMASSADA
 */
export class PartMeshSwapper {
  public readonly group = new THREE.Group();
  private cache = new Map<string, THREE.Group>();
  private activeMesh: THREE.Group | null = null;
  private processType: string;
  private lastKey = "";

  constructor(processType = "FURACAO") {
    this.processType = processType.toUpperCase();
    this.setState("RAW", this.processType);
  }

  setState(state: string, processType?: string): void {
    const proc = (processType ?? this.processType).toUpperCase();
    const cleanState = (state || "RAW").toUpperCase();
    const key = `${proc}::${cleanState}`;
    if (key === this.lastKey) return;

    this.lastKey = key;
    this.processType = proc;

    if (this.activeMesh) {
      this.activeMesh.visible = false;
    }

    let cached = this.cache.get(key);
    if (!cached) {
      cached = buildProcessWorkpiece(proc, cleanState);
      this.cache.set(key, cached);
      this.group.add(cached);
    }

    cached.visible = true;
    this.activeMesh = cached;
  }

  disposeCurrent(): void {
    for (const meshGroup of this.cache.values()) {
      meshGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m.dispose());
        }
      });
      this.group.remove(meshGroup);
    }
    this.cache.clear();
    this.activeMesh = null;
  }
}
