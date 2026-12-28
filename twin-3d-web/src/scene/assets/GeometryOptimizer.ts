import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Funde malhas estáticas que compartilham o mesmo Material dentro de um Group,
 * preservando intactos quaisquer sub-grupos nomeados em `preserveNames`
 * (ex.: portas móveis, cintas, roletes, juntas do robô, garras, câmeras).
 *
 * Reduz centenas de draw calls WebGL para poucas dezenas mantendo 100% do visual!
 */
export function optimizeStaticGroup(
  root: THREE.Object3D,
  preserveNames: Set<string> = new Set()
): void {
  root.updateMatrixWorld(true);
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const buckets = new Map<
    THREE.Material,
    { geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }
  >();

  const collect = (node: THREE.Object3D) => {
    if (node !== root && preserveNames.has(node.name)) {
      return; // Não entra em sub-grupos móveis/animados!
    }

    for (const child of [...node.children]) {
      if (preserveNames.has(child.name)) continue;

      if (child instanceof THREE.Mesh) {
        // Só funde malhas opacas de material único e sem filhos próprios
        const mat = child.material;
        if (
          !Array.isArray(mat) &&
          !mat.transparent &&
          child.children.length === 0 &&
          child.geometry instanceof THREE.BufferGeometry
        ) {
          let cloned = child.geometry.clone();
          // Normaliza para non-indexed caso misture Cylinder/Box/Extrude
          if (cloned.index) {
            const nonIdx = cloned.toNonIndexed();
            cloned.dispose();
            cloned = nonIdx;
          }
          // Remove atributos extras incompatíveis (ex.: uv ausente em algum primitivo)
          if (!cloned.attributes.uv) {
            const count = cloned.attributes.position.count;
            cloned.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
          }

          const relMatrix = new THREE.Matrix4().multiplyMatrices(rootInverse, child.matrixWorld);
          cloned.applyMatrix4(relMatrix);

          let bucket = buckets.get(mat);
          if (!bucket) {
            bucket = { geos: [], meshes: [] };
            buckets.set(mat, bucket);
          }
          bucket.geos.push(cloned);
          bucket.meshes.push(child);
          continue;
        }
      }

      if (child.children.length > 0) {
        collect(child);
      }
    }
  };

  collect(root);

  for (const [mat, bucket] of buckets.entries()) {
    if (bucket.geos.length < 2) {
      bucket.geos.forEach((g) => g.dispose());
      continue;
    }

    const merged = mergeGeometries(bucket.geos, false);
    bucket.geos.forEach((g) => g.dispose());
    if (!merged) continue;

    for (const m of bucket.meshes) {
      m.geometry.dispose();
      m.parent?.remove(m);
    }

    const mergedMesh = new THREE.Mesh(merged, mat);
    mergedMesh.name = `merged_${mat.uuid.slice(0, 6)}`;
    root.add(mergedMesh);
  }
}
