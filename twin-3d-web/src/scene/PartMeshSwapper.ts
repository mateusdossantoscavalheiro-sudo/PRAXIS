import * as THREE from "three";
import { buildProcessWorkpiece } from "./assets/WorkpieceModelsBuilder";

/**
 * Gerencia a troca dinâmica dos 15 modelos 3D realistas por processo e estado:
 * - FURACAO:    RAW | MACHINED_OK | DEFECT_FURO_INCOMPLETO | DEFECT_FURO_DESALINHADO | DEFECT_FURO_ALARGADO
 * - USINAGEM:   RAW | MACHINED_OK | DEFECT_USINAGEM_INCOMPLETA | DEFECT_ACABAMENTO_IRREGULAR | DEFECT_DIAMETRO_FORA_TOLERANCIA
 * - ESTAMPAGEM: RAW | MACHINED_OK | DEFECT_DOBRA_ASSIMETRICA | DEFECT_REBARBA_ESTAMPAGEM | DEFECT_PECA_AMASSADA
 */
export class PartMeshSwapper {
  public readonly group = new THREE.Group();
  private currentMeshGroup: THREE.Group | null = null;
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

    this.disposeCurrent();
    this.currentMeshGroup = buildProcessWorkpiece(proc, cleanState);
    this.group.add(this.currentMeshGroup);
  }

  disposeCurrent(): void {
    if (!this.currentMeshGroup) return;
    this.currentMeshGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.map?.dispose();
          }
          m.dispose();
        });
      }
    });
    this.group.remove(this.currentMeshGroup);
    this.currentMeshGroup = null;
  }
}
