import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtmosphereState } from './Atmosphere';

/** 合成蓬鬆立體團簇樹冠（3 顆錯落低多邊形球體），對標文章微縮樹叢質感 */
function createClusterCanopyGeometry(): THREE.BufferGeometry {
  const g1 = new THREE.IcosahedronGeometry(2.3, 1);
  g1.translate(0, 4.4, 0);

  const g2 = new THREE.IcosahedronGeometry(1.75, 1);
  g2.translate(1.25, 3.8, 0.75);

  const g3 = new THREE.IcosahedronGeometry(1.65, 1);
  g3.translate(-1.15, 3.9, -0.65);

  const merged = mergeGeometries([g1, g2, g3], false)!;
  g1.dispose();
  g2.dispose();
  g3.dispose();
  return merged;
}

export class TreesLayer {
  public readonly group = new THREE.Group();
  private readonly foliageMat: THREE.MeshStandardMaterial;
  private readonly baseTint = new THREE.Color(0xffffff);
  private readonly nightTint = new THREE.Color(0x52645a);

  constructor(trees: [number, number, number, number][]) {
    this.foliageMat = new THREE.MeshStandardMaterial({
      color: this.baseTint.clone(),
      roughness: 0.92,
      metalness: 0.0
    });

    if (trees.length === 0) return;

    const dummy = new THREE.Object3D();

    // 1. 樹幹 InstancedMesh
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 2.8, 5);
    trunkGeo.translate(0, 1.4, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4c3c, roughness: 0.95 });
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
    trunkMesh.receiveShadow = true;

    // 2. 蓬鬆團簇樹冠 InstancedMesh
    const canopyGeo = createClusterCanopyGeometry();
    const canopyMesh = new THREE.InstancedMesh(canopyGeo, this.foliageMat, trees.length);
    canopyMesh.castShadow = true;
    canopyMesh.receiveShadow = true;

    const palette = [
      new THREE.Color(0x476a3f), // Deep forest green
      new THREE.Color(0x557a47), // Natural foliage
      new THREE.Color(0x63854d), // Warm olive green
      new THREE.Color(0x3e5e3a)  // Shaded pine green
    ];

    for (let i = 0; i < trees.length; i++) {
      const [x, z, scale] = trees[i];
      dummy.position.set(x, 0.35, z);
      dummy.rotation.set(0, (i * 2.399) % (Math.PI * 2), 0);
      dummy.scale.set(scale, scale * (0.92 + (i % 4) * 0.05), scale);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);
      canopyMesh.setMatrixAt(i, dummy.matrix);
      canopyMesh.setColorAt(i, palette[i % palette.length]);
    }

    trunkMesh.instanceMatrix.needsUpdate = true;
    canopyMesh.instanceMatrix.needsUpdate = true;
    if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;

    this.group.add(trunkMesh, canopyMesh);
  }

  public update(atmo: AtmosphereState): void {
    this.foliageMat.color.copy(this.baseTint).lerp(this.nightTint, atmo.nightFactor * 0.58);
  }
}
