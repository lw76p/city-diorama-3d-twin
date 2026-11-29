import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MetroLineData, MetroStationData, RoadData, Vec2, WaterData } from '../types';
import type { AtmosphereState } from './Atmosphere';

interface PathSample {
  points: THREE.Vector3[];
  cumDist: number[];
  totalLen: number;
  width: number;
}

interface TrainAgent {
  pathIdx: number;
  dist: number;
  speed: number;
  dir: 1 | -1;
  mesh: THREE.Mesh;
}

interface CarAgent {
  pathIdx: number;
  dist: number;
  baseSpeed: number;
  speed: number;
  dir: 1 | -1;
  laneOffset: number;
  isBus: boolean;
}

interface PedestrianAgent {
  pathIdx: number;
  dist: number;
  speed: number;
  dir: 1 | -1;
  sidewalkOffset: number;
  phase: number;
}

function buildPathSample(pts: Vec2[], y: number, width: number): PathSample | null {
  if (pts.length < 2) return null;
  const vecs = pts.map(([x, z]) => new THREE.Vector3(x, y, z));
  const cumDist: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < vecs.length; i++) {
    totalLen += vecs[i].distanceTo(vecs[i - 1]);
    cumDist.push(totalLen);
  }
  if (totalLen < 20) return null;
  return { points: vecs, cumDist, totalLen, width };
}

function samplePath(
  path: PathSample,
  dist: number,
  outPos: THREE.Vector3,
  outTangent: THREE.Vector3
): void {
  const d = THREE.MathUtils.clamp(dist, 0, path.totalLen);
  const { points, cumDist } = path;
  let idx = 0;
  for (let i = 0; i < cumDist.length - 1; i++) {
    if (d <= cumDist[i + 1]) {
      idx = i;
      break;
    }
  }
  const segStart = cumDist[idx];
  const segLen = Math.max(0.001, cumDist[idx + 1] - segStart);
  const t = (d - segStart) / segLen;
  outPos.lerpVectors(points[idx], points[idx + 1], t);
  outTangent.subVectors(points[idx + 1], points[idx]).normalize();
}

function isPointInWaters(px: number, pz: number, waters: WaterData[]): boolean {
  for (const w of waters) {
    const ring = w.ring;
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0];
      const zi = ring[i][1];
      const xj = ring[j][0];
      const zj = ring[j][1];
      if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi) {
        inside = !inside;
      }
    }
    if (inside) return true;
  }
  return false;
}

/** 計算點 (px, pz) 到任意道路折線的最短水平距離，用於排除落在柏油車道或路口中央的路燈 */
function isPointOnAnyRoadway(px: number, pz: number, paths: PathSample[], pad = 0.65): boolean {
  for (let p = 0; p < paths.length; p++) {
    const path = paths[p];
    const limit = path.width * 0.5 + pad;
    const limitSq = limit * limit;
    const pts = path.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i].x;
      const az = pts[i].z;
      const bx = pts[i + 1].x;
      const bz = pts[i + 1].z;
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      let t = 0;
      if (lenSq > 1e-6) {
        t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
      }
      const ex = px - (ax + t * dx);
      const ez = pz - (az + t * dz);
      if (ex * ex + ez * ez < limitSq) return true;
    }
  }
  return false;
}

function createWheelsGeometry(halfW: number, halfL: number, radius: number): THREE.BufferGeometry {
  const wheels: THREE.BufferGeometry[] = [];
  const positions: [number, number][] = [
    [-halfW, halfL],
    [halfW, halfL],
    [-halfW, -halfL],
    [halfW, -halfL]
  ];
  for (const [wx, wz] of positions) {
    const cyl = new THREE.CylinderGeometry(radius, radius, 0.34, 8);
    cyl.rotateZ(Math.PI / 2);
    cyl.translate(wx, radius, wz);
    wheels.push(cyl.toNonIndexed());
  }
  const merged = mergeGeometries(wheels, false)!;
  wheels.forEach((g) => g.dispose());
  return merged;
}

function createDualLightGeometry(halfW: number, y: number, z: number, w = 0.34, h = 0.22, d = 0.32): THREE.BufferGeometry {
  const left = new THREE.BoxGeometry(w, h, d);
  left.translate(-halfW, y, z);
  const right = new THREE.BoxGeometry(w, h, d);
  right.translate(halfW, y, z);
  const merged = mergeGeometries([left.toNonIndexed(), right.toNonIndexed()], false)!;
  left.dispose();
  right.dispose();
  return merged;
}

function createSedanBodyGeometry(): THREE.BufferGeometry {
  const lower = new THREE.BoxGeometry(1.86, 0.62, 4.25);
  lower.translate(0, 0.62, 0);
  const hood = new THREE.BoxGeometry(1.74, 0.22, 1.35);
  hood.translate(0, 0.98, 1.32);
  const trunk = new THREE.BoxGeometry(1.72, 0.2, 0.9);
  trunk.translate(0, 0.96, -1.52);
  const merged = mergeGeometries([lower.toNonIndexed(), hood.toNonIndexed(), trunk.toNonIndexed()], false)!;
  lower.dispose();
  hood.dispose();
  trunk.dispose();
  return merged;
}

function createSedanCabinGeometry(): THREE.BufferGeometry {
  const cabin = new THREE.CylinderGeometry(0.95, 1.24, 0.68, 4);
  cabin.rotateY(Math.PI / 4);
  cabin.scale(0.96, 1.0, 1.36);
  cabin.translate(0, 1.22, -0.15);
  return cabin;
}

function createBusBodyGeometry(): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(2.35, 2.25, 8.2);
  body.translate(0, 1.55, 0);
  const ac = new THREE.BoxGeometry(1.45, 0.34, 3.2);
  ac.translate(0, 2.82, -0.2);
  const merged = mergeGeometries([body.toNonIndexed(), ac.toNonIndexed()], false)!;
  body.dispose();
  ac.dispose();
  return merged;
}

function createBusGlassGeometry(): THREE.BufferGeometry {
  const glass = new THREE.BoxGeometry(2.41, 0.92, 7.6);
  glass.translate(0, 1.88, 0.15);
  return glass;
}

/**
 * 沿真實彎曲道路建立流光溢彩絲帶幾何（雙向車道各一條，緊貼彎道、絕不穿出路面）
 * UV.x ∈ [0, 1] 橫跨車道寬度（可渲染雙條細霓虹車燈絲線 + 柔和光暈）
 * UV.y = 累積行駛距離（公尺），配合著色器產生長曝光流光脈衝
 */
function buildRoadLightStreamGeometry(
  path: PathSample,
  dir: 1 | -1,
  laneOffset: number,
  ribbonWidth: number,
  seed: number
): THREE.BufferGeometry {
  const pts = dir === 1 ? path.points : [...path.points].reverse();
  const hw = ribbonWidth * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const seeds: number[] = [];
  const indices: number[] = [];

  let accDist = 0;
  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    if (i > 0) accDist += curr.distanceTo(pts[i - 1]);
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;

    // 嚴格靠右行駛偏移向量 (-dz, dx)
    const rx = -dz;
    const rz = dx;
    const cx = curr.x + rx * laneOffset;
    const cz = curr.z + rz * laneOffset;
    const cy = curr.y + 0.32;

    positions.push(cx + rx * hw, cy, cz + rz * hw);
    positions.push(cx - rx * hw, cy, cz - rz * hw);
    uvs.push(0, accDist, 1, accDist);
    seeds.push(seed, seed);

    if (i < pts.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1);
      indices.push(base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geo.setIndex(indices);
  return geo.toNonIndexed();
}

/** 對標文章效果 3：長曝光流光溢彩道路絲帶著色器（雙軌細霓虹燈絲 + 金白/品紅/赤紅流光脈衝） */
function createLightStreamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uRainBoost: { value: 0 }
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uRainBoost;
      varying vec2 vUv;
      varying float vSeed;

      // 單道長曝光流光脈衝（頭部最亮，後方拉出長絲綢拖尾）
      float lightPulse(float dist, float speed, float cycleLen, float phase) {
        float t = fract((dist - uTime * speed) / cycleLen + phase);
        // t 接近 1.0 為車燈前端（最亮核），往 0.0 方向長拖尾漸隱
        float head = smoothstep(0.92, 0.995, t) * 1.45;
        float tail = smoothstep(0.32, 0.98, t) * pow(t, 2.2) * 0.85;
        return head + tail;
      }

      void main() {
        if (uIntensity < 0.01) discard;

        // 橫向雙條細車燈光絲（模擬左右雙頭燈／雙尾燈軌跡）+ 柔和寬光暈
        float lane1 = exp(-pow((vUv.x - 0.28) * 11.0, 2.0));
        float lane2 = exp(-pow((vUv.x - 0.72) * 11.0, 2.0));
        float dualLines = max(lane1, lane2);
        float softGlow = exp(-pow((vUv.x - 0.5) * 3.1, 2.0)) * 0.42;

        float dist = vUv.y;
        // 兩組不同速度與週期的流光波，營造豐富交錯感
        float pRed1 = lightPulse(dist, 34.0, 115.0, vSeed);
        float pRed2 = lightPulse(dist, 26.0, 155.0, vSeed * 2.37 + 0.41);
        float pGold = lightPulse(dist, 42.0, 130.0, vSeed * 1.73 + 0.19);
        float pCyan = lightPulse(dist, 48.0, 190.0, vSeed * 3.11 + 0.67);

        // 依車道方向奇偶交替主色調（正向暖金白＋赤紅尾流，對向霓虹品紅＋琥珀金）
        vec3 redCol = vec3(1.0, 0.18, 0.36);
        vec3 amberCol = vec3(1.0, 0.76, 0.28);
        vec3 whiteGold = vec3(1.0, 0.95, 0.82);
        vec3 violetAccent = vec3(0.68, 0.38, 1.0);

        vec3 streamColor =
          redCol * (pRed1 + pRed2 * 0.75) * 1.15 +
          mix(amberCol, whiteGold, 0.55) * pGold * 1.05 +
          violetAccent * pCyan * 0.38;

        // 基礎微弱霓虹絲帶讓路網在夜景中保持流暢連貫
        float baseShimmer = 0.08 + 0.05 * sin(dist * 0.08 - uTime * 2.5 + vSeed * 6.28);
        streamColor += mix(redCol, amberCol, fract(vSeed * 4.3)) * baseShimmer;

        float mask = (dualLines * 1.15 + softGlow * (1.0 + uRainBoost * 0.45));
        float alpha = clamp(length(streamColor) * mask * uIntensity, 0.0, 0.95);
        if (alpha < 0.008) discard;

        gl_FragColor = vec4(streamColor * mask * (1.1 + uRainBoost * 0.25), alpha);
      }
    `
  });
}

function createLightPoolTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 212, 128, 0.9)');
  grad.addColorStop(0.35, 'rgba(255, 186, 92, 0.36)');
  grad.addColorStop(1, 'rgba(255, 160, 60, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export class TransitAndTraffic {
  public readonly metroGroup = new THREE.Group();
  public readonly trafficGroup = new THREE.Group();
  public readonly streetLightsGroup = new THREE.Group();
  public readonly stationPickables: THREE.Object3D[] = [];

  private readonly metroPaths: PathSample[] = [];
  private readonly trains: TrainAgent[] = [];
  private readonly metroGlowMat: THREE.MeshBasicMaterial;
  private readonly stationRingMeshes: THREE.Mesh[] = [];

  private readonly roadPaths: PathSample[] = [];
  private readonly walkPaths: PathSample[] = [];
  private readonly sedans: CarAgent[] = [];
  private readonly buses: CarAgent[] = [];
  private readonly pedestrians: PedestrianAgent[] = [];

  private pedHeadMesh: THREE.InstancedMesh | null = null;
  private pedTorsoMesh: THREE.InstancedMesh | null = null;
  private pedLeftLegMesh: THREE.InstancedMesh | null = null;
  private pedRightLegMesh: THREE.InstancedMesh | null = null;
  private pedLeftArmMesh: THREE.InstancedMesh | null = null;
  private pedRightArmMesh: THREE.InstancedMesh | null = null;
  private pedHatMesh: THREE.InstancedMesh | null = null;
  private pedPackMesh: THREE.InstancedMesh | null = null;
  private pedUmbrellaMesh: THREE.InstancedMesh | null = null;

  private sedanBodyMesh: THREE.InstancedMesh | null = null;
  private sedanCabinMesh: THREE.InstancedMesh | null = null;
  private sedanWheelsMesh: THREE.InstancedMesh | null = null;
  private sedanHeadLights: THREE.InstancedMesh | null = null;
  private sedanTailLights: THREE.InstancedMesh | null = null;

  private busBodyMesh: THREE.InstancedMesh | null = null;
  private busGlassMesh: THREE.InstancedMesh | null = null;
  private busWheelsMesh: THREE.InstancedMesh | null = null;
  private busHeadLights: THREE.InstancedMesh | null = null;
  private busTailLights: THREE.InstancedMesh | null = null;

  private readonly lightStreamMat: THREE.ShaderMaterial;
  private lightStreamMesh: THREE.Mesh | null = null;

  private readonly headLightMat: THREE.MeshBasicMaterial;
  private readonly tailLightMat: THREE.MeshBasicMaterial;
  private readonly streetLightMat: THREE.MeshBasicMaterial;
  private readonly lightPoolMat: THREE.MeshBasicMaterial;

  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpTan = new THREE.Vector3();
  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);
  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly lookMatrix = new THREE.Matrix4();

  constructor(
    metroLines: MetroLineData[],
    stations: MetroStationData[],
    roads: RoadData[],
    streetLights: Vec2[],
    waters: WaterData[] = []
  ) {
    // 1. 半透明發光紫色地鐵穿透線
    this.metroGlowMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.65
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xf3e8ff,
      transparent: true,
      opacity: 0.94
    });

    for (const line of metroLines) {
      const y = line.bridge ? 8.5 : 2.1;
      const sample = buildPathSample(line.points, y, 4);
      if (!sample) continue;
      this.metroPaths.push(sample);

      const curve = new THREE.CatmullRomCurve3(sample.points);
      const segs = Math.min(200, Math.max(40, Math.floor(sample.totalLen / 10)));
      this.metroGroup.add(
        new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 2.2, 8, false), this.metroGlowMat),
        new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 0.85, 6, false), coreMat)
      );
    }

    const trainGeo = new THREE.BoxGeometry(2.8, 2.0, 22);
    const trainMat = new THREE.MeshBasicMaterial({ color: 0xfaf5ff });
    for (let i = 0; i < this.metroPaths.length; i++) {
      const p = this.metroPaths[i];
      for (let j = 0; j < 2; j++) {
        const mesh = new THREE.Mesh(trainGeo, trainMat);
        this.metroGroup.add(mesh);
        this.trains.push({
          pathIdx: i,
          dist: (p.totalLen / 2) * j,
          speed: 44 + j * 5,
          dir: j % 2 === 0 ? 1 : -1,
          mesh
        });
      }
    }

    const boxGeo = new THREE.BoxGeometry(9, 7, 9);
    const boxMat = new THREE.MeshStandardMaterial({
      color: 0x9333ea,
      emissive: 0x7e22ce,
      emissiveIntensity: 0.68,
      transparent: true,
      opacity: 0.86,
      roughness: 0.35
    });
    const ringGeo = new THREE.RingGeometry(6.5, 9.2, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd8b4fe,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide
    });

    for (const st of stations) {
      const box = new THREE.Mesh(boxGeo, boxMat);
      box.position.set(st.x, 4.2, st.z);
      box.userData = { kind: 'station', station: st };
      this.metroGroup.add(box);
      this.stationPickables.push(box);

      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(st.x, 1.5, st.z);
      this.metroGroup.add(ring);
      this.stationRingMeshes.push(ring);
    }

    // 2. 沿真實彎曲路網流動的流光溢彩車軌系統（對標文章效果 3）
    this.lightStreamMat = createLightStreamMaterial();
    this.headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff6d6, transparent: true, opacity: 0.55 });
    this.tailLightMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c, transparent: true, opacity: 0.55 });

    const streamGeos: THREE.BufferGeometry[] = [];
    let streamIdx = 0;

    for (const r of roads) {
      const sample = buildPathSample(r.points, r.bridge ? 3.2 : 0.62, r.width);
      if (!sample) continue;

      if (r.rank === 'footway' && sample.totalLen >= 25) {
        this.walkPaths.push(sample);
        continue;
      }

      if (r.rank !== 'primary' && r.rank !== 'secondary' && r.rank !== 'local') continue;
      if (sample.totalLen < 55) continue;
      this.roadPaths.push(sample);
      this.walkPaths.push(sample);

      // 主幹道與次幹道鋪設雙向靠右流光絲帶（緊貼真實道路每一處轉彎）
      if (r.rank === 'primary' || r.rank === 'secondary' || sample.totalLen > 120) {
        const laneOff = THREE.MathUtils.clamp(sample.width * 0.25, 1.75, 3.1);
        const ribbonW = r.rank === 'primary' ? 2.8 : 2.2;
        streamGeos.push(buildRoadLightStreamGeometry(sample, 1, laneOff, ribbonW, (streamIdx++ * 0.37) % 1));
        streamGeos.push(buildRoadLightStreamGeometry(sample, -1, laneOff, ribbonW, (streamIdx++ * 0.53) % 1));
      }
    }

    if (streamGeos.length > 0) {
      const mergedStreams = mergeGeometries(streamGeos, false);
      if (mergedStreams) {
        this.lightStreamMesh = new THREE.Mesh(mergedStreams, this.lightStreamMat);
        this.lightStreamMesh.renderOrder = 4;
        this.trafficGroup.add(this.lightStreamMesh);
      }
      streamGeos.forEach((g) => g.dispose());
    }

    // 3. 多部件實體小汽車與城市公交大巴（嚴格靠右行駛、均勻防追尾）
    if (this.roadPaths.length > 0) {
      const laneCounts = new Map<string, number>();
      const totalTarget = 240;

      for (let i = 0; i < totalTarget; i++) {
        const pathIdx = i % this.roadPaths.length;
        const p = this.roadPaths[pathIdx];
        const dir: 1 | -1 = Math.floor(i / this.roadPaths.length) % 2 === 0 ? 1 : -1;
        const laneKey = `${pathIdx}:${dir}`;
        const slot = laneCounts.get(laneKey) || 0;
        const maxPerLane = Math.max(1, Math.floor(p.totalLen / 34));
        if (slot >= maxPerLane) continue;
        laneCounts.set(laneKey, slot + 1);

        const isBus = i % 9 === 0 && p.width >= 10 && p.totalLen > 120;
        const laneOffset = THREE.MathUtils.clamp(p.width * 0.25, 1.75, 3.1);
        const laneSpeed = p.width >= 14 ? 21 : p.width >= 11 ? 17 : 13;

        const agent: CarAgent = {
          pathIdx,
          dist: (p.totalLen / maxPerLane) * slot + 8,
          baseSpeed: laneSpeed,
          speed: laneSpeed,
          dir,
          laneOffset,
          isBus
        };
        if (isBus) this.buses.push(agent);
        else this.sedans.push(agent);
      }

      const glassMat = new THREE.MeshStandardMaterial({ color: 0x24303d, roughness: 0.2, metalness: 0.62 });
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.9 });

      if (this.sedans.length > 0) {
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.28 });
        this.sedanBodyMesh = new THREE.InstancedMesh(createSedanBodyGeometry(), bodyMat, this.sedans.length);
        this.sedanCabinMesh = new THREE.InstancedMesh(createSedanCabinGeometry(), glassMat, this.sedans.length);
        this.sedanWheelsMesh = new THREE.InstancedMesh(createWheelsGeometry(0.92, 1.32, 0.34), wheelMat, this.sedans.length);
        this.sedanHeadLights = new THREE.InstancedMesh(createDualLightGeometry(0.62, 0.66, 2.15), this.headLightMat, this.sedans.length);
        this.sedanTailLights = new THREE.InstancedMesh(createDualLightGeometry(0.62, 0.68, -2.14), this.tailLightMat, this.sedans.length);

        const sedanPalette = [
          new THREE.Color(0xf1f5f9),
          new THREE.Color(0xb6c1cc),
          new THREE.Color(0x3a4959),
          new THREE.Color(0x28313b),
          new THREE.Color(0x9a3d35),
          new THREE.Color(0xc9b99b)
        ];
        for (let i = 0; i < this.sedans.length; i++) {
          this.sedanBodyMesh.setColorAt(i, sedanPalette[i % sedanPalette.length]);
        }
        if (this.sedanBodyMesh.instanceColor) this.sedanBodyMesh.instanceColor.needsUpdate = true;

        for (const m of [this.sedanBodyMesh, this.sedanCabinMesh, this.sedanWheelsMesh, this.sedanHeadLights, this.sedanTailLights]) {
          m.frustumCulled = false;
          if (m === this.sedanBodyMesh || m === this.sedanCabinMesh) m.castShadow = true;
          this.trafficGroup.add(m);
        }
      }

      if (this.buses.length > 0) {
        const busBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.16 });
        this.busBodyMesh = new THREE.InstancedMesh(createBusBodyGeometry(), busBodyMat, this.buses.length);
        this.busGlassMesh = new THREE.InstancedMesh(createBusGlassGeometry(), glassMat, this.buses.length);
        this.busWheelsMesh = new THREE.InstancedMesh(createWheelsGeometry(1.16, 2.55, 0.46), wheelMat, this.buses.length);
        this.busHeadLights = new THREE.InstancedMesh(createDualLightGeometry(0.84, 0.85, 4.14, 0.42, 0.28, 0.3), this.headLightMat, this.buses.length);
        this.busTailLights = new THREE.InstancedMesh(createDualLightGeometry(0.84, 0.92, -4.14, 0.42, 0.34, 0.3), this.tailLightMat, this.buses.length);

        const busPalette = [
          new THREE.Color(0xdbe8e1),
          new THREE.Color(0x4b7c9b),
          new THREE.Color(0xe6ded2)
        ];
        for (let i = 0; i < this.buses.length; i++) {
          this.busBodyMesh.setColorAt(i, busPalette[i % busPalette.length]);
        }
        if (this.busBodyMesh.instanceColor) this.busBodyMesh.instanceColor.needsUpdate = true;

        for (const m of [this.busBodyMesh, this.busGlassMesh, this.busWheelsMesh, this.busHeadLights, this.busTailLights]) {
          m.frustumCulled = false;
          if (m === this.busBodyMesh) m.castShadow = true;
          this.trafficGroup.add(m);
        }
      }
    }

    // 4. 道路兩側實體金屬路燈桿（燈桿＋懸臂＋燈罩＋發光燈泡＋路面暖金光池）
    this.streetLightMat = new THREE.MeshBasicMaterial({
      color: 0xffdf99,
      transparent: true,
      opacity: 0.25
    });
    this.lightPoolMat = new THREE.MeshBasicMaterial({
      map: createLightPoolTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    // 沿所有主次幹道與支路外側每隔 28m 擺放實體路燈，嚴格過濾任何落在車道或十字路口中央的位置
    const lampTransforms: { x: number; y: number; z: number; angle: number }[] = [];
    for (const path of this.roadPaths) {
      if (path.width < 8) continue;
      const step = 28;
      const offset = path.width * 0.5 + 1.45;
      for (let d = 14; d < path.totalLen - 10; d += step) {
        samplePath(path, d, this.tmpPos, this.tmpTan);
        const rx = -this.tmpTan.z;
        const rz = this.tmpTan.x;
        for (const side of [-1, 1]) {
          if (lampTransforms.length >= 460) break;
          const lx = this.tmpPos.x + rx * side * offset;
          const lz = this.tmpPos.z + rz * side * offset;

          // 1) 嚴格檢查不得落在任何一條相鄰／對向／交叉機動車道的柏油路面上
          if (isPointOnAnyRoadway(lx, lz, this.roadPaths, 0.75)) continue;

          // 2) 與既有路燈保持至少 16m 間距，避免路口重複扎堆
          let tooClose = false;
          for (let k = 0; k < lampTransforms.length; k++) {
            const dx = lampTransforms[k].x - lx;
            const dz = lampTransforms[k].z - lz;
            if (dx * dx + dz * dz < 256) {
              tooClose = true;
              break;
            }
          }
          if (tooClose) continue;

          // 燈臂朝向路面中央
          const faceAngle = Math.atan2(-rx * side, -rz * side);
          lampTransforms.push({ x: lx, y: this.tmpPos.y, z: lz, angle: faceAngle });
        }
      }
    }
    // 若尚有額外資料點則併入
    if (lampTransforms.length === 0) {
      for (const [x, z] of streetLights) {
        lampTransforms.push({ x, y: 0.55, z, angle: 0 });
      }
    }

    if (lampTransforms.length > 0) {
      const poleCyl = new THREE.CylinderGeometry(0.11, 0.17, 5.6, 6);
      poleCyl.translate(0, 2.8, 0);
      const armBox = new THREE.BoxGeometry(0.14, 0.14, 1.45);
      armBox.translate(0, 5.52, 0.65);
      const hoodBox = new THREE.BoxGeometry(0.42, 0.16, 0.72);
      hoodBox.translate(0, 5.45, 1.25);
      const poleGeo = mergeGeometries([poleCyl.toNonIndexed(), armBox.toNonIndexed(), hoodBox.toNonIndexed()], false)!;
      poleCyl.dispose();
      armBox.dispose();
      hoodBox.dispose();

      const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a434d, roughness: 0.6, metalness: 0.45 });
      const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampTransforms.length);
      poles.castShadow = true;

      const bulbGeo = new THREE.SphereGeometry(0.32, 6, 6);
      bulbGeo.translate(0, 5.26, 1.25);
      const bulbs = new THREE.InstancedMesh(bulbGeo, this.streetLightMat, lampTransforms.length);

      const poolGeo = new THREE.PlaneGeometry(13.5, 13.5);
      poolGeo.rotateX(-Math.PI / 2);
      const pools = new THREE.InstancedMesh(poolGeo, this.lightPoolMat, lampTransforms.length);

      const dummy = new THREE.Object3D();
      lampTransforms.forEach((lt, i) => {
        dummy.position.set(lt.x, lt.y, lt.z);
        dummy.rotation.set(0, lt.angle, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poles.setMatrixAt(i, dummy.matrix);
        bulbs.setMatrixAt(i, dummy.matrix);

        dummy.position.set(lt.x + Math.sin(lt.angle) * 1.3, lt.y + 0.08, lt.z + Math.cos(lt.angle) * 1.3);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        pools.setMatrixAt(i, dummy.matrix);
      });
      poles.instanceMatrix.needsUpdate = true;
      bulbs.instanceMatrix.needsUpdate = true;
      pools.instanceMatrix.needsUpdate = true;
      this.streetLightsGroup.add(poles, bulbs, pools);
    }

    // 5. 道路人行道與公園步道動態行走行人（320 位多色服裝微縮行人，嚴格排除雙幅道路內側車道）
    if (this.walkPaths.length > 0) {
      const totalPeds = 320;
      let attempts = 0;
      while (this.pedestrians.length < totalPeds && attempts < 2000) {
        const i = attempts++;
        const pathIdx = i % this.walkPaths.length;
        const p = this.walkPaths[pathIdx];
        const side = i % 2 === 0 ? 1 : -1;
        const isFootway = p.width <= 4.5;
        const sidewalkOffset = isFootway
          ? side * (0.4 + (i % 3) * 0.45)
          : side * (p.width * 0.5 + 1.35 + (i % 3) * 0.5);

        // 檢查該側沿途 3 個抽樣點是否落在相鄰機動車道或河面內（徹底避免雙幅車道內側或河裡出現行人）
        if (!isFootway) {
          let invalid = false;
          for (const frac of [0.2, 0.5, 0.8]) {
            samplePath(p, p.totalLen * frac, this.tmpPos, this.tmpTan);
            const rx = -this.tmpTan.z;
            const rz = this.tmpTan.x;
            const sx = this.tmpPos.x + rx * sidewalkOffset;
            const sz = this.tmpPos.z + rz * sidewalkOffset;
            if (isPointOnAnyRoadway(sx, sz, this.roadPaths, 0.5) || isPointInWaters(sx, sz, waters)) {
              invalid = true;
              break;
            }
          }
          if (invalid) continue;
        }

        this.pedestrians.push({
          pathIdx,
          dist: Math.random() * p.totalLen,
          speed: 1.45 + Math.random() * 0.95,
          dir: Math.floor(i / 2) % 2 === 0 ? 1 : -1,
          sidewalkOffset,
          phase: Math.random() * Math.PI * 2
        });
      }

      const headGeo = new THREE.SphereGeometry(0.24, 6, 6);
      headGeo.translate(0, 1.54, 0);
      const torsoGeo = new THREE.CylinderGeometry(0.22, 0.25, 0.68, 6);
      torsoGeo.translate(0, 1.02, 0);

      // 左右雙腿＋左右雙臂（樞軸分設於髖部與肩部，自然前後交替擺動）
      const leftLegGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.68, 6);
      leftLegGeo.translate(-0.1, -0.34, 0);
      const rightLegGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.68, 6);
      rightLegGeo.translate(0.1, -0.34, 0);

      const leftArmGeo = new THREE.CylinderGeometry(0.06, 0.055, 0.54, 6);
      leftArmGeo.translate(-0.27, -0.24, 0);
      const rightArmGeo = new THREE.CylinderGeometry(0.06, 0.055, 0.54, 6);
      rightArmGeo.translate(0.27, -0.24, 0);

      // 多樣帽飾、背包與雨天自動撐起的小雨傘
      const hatGeo = new THREE.CylinderGeometry(0.26, 0.3, 0.14, 8);
      hatGeo.translate(0, 1.78, 0);
      const packGeo = new THREE.BoxGeometry(0.32, 0.42, 0.22);
      packGeo.translate(0, 1.08, -0.26);
      const umbGeo = new THREE.ConeGeometry(0.68, 0.26, 8);
      umbGeo.translate(0.18, 2.24, 0.05);

      this.pedHeadMesh = new THREE.InstancedMesh(
        headGeo,
        new THREE.MeshStandardMaterial({ color: 0xf1ccb0, roughness: 0.85 }),
        this.pedestrians.length
      );
      this.pedTorsoMesh = new THREE.InstancedMesh(
        torsoGeo,
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
        this.pedestrians.length
      );
      const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
      this.pedLeftLegMesh = new THREE.InstancedMesh(leftLegGeo, legMat, this.pedestrians.length);
      this.pedRightLegMesh = new THREE.InstancedMesh(rightLegGeo, legMat, this.pedestrians.length);
      this.pedLeftArmMesh = new THREE.InstancedMesh(
        leftArmGeo,
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
        this.pedestrians.length
      );
      this.pedRightArmMesh = new THREE.InstancedMesh(
        rightArmGeo,
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
        this.pedestrians.length
      );
      this.pedHatMesh = new THREE.InstancedMesh(
        hatGeo,
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }),
        this.pedestrians.length
      );
      this.pedPackMesh = new THREE.InstancedMesh(
        packGeo,
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
        this.pedestrians.length
      );
      this.pedUmbrellaMesh = new THREE.InstancedMesh(
        umbGeo,
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }),
        this.pedestrians.length
      );
      this.pedUmbrellaMesh.visible = false;

      const outfitPalette = [
        new THREE.Color(0xeae6df),
        new THREE.Color(0x3b5978),
        new THREE.Color(0xb45244),
        new THREE.Color(0x5d7a5b),
        new THREE.Color(0xcfa86e),
        new THREE.Color(0x4a5568),
        new THREE.Color(0x7c5a7a),
        new THREE.Color(0x9ea8b3)
      ];
      const hatPalette = [
        new THREE.Color(0xd9b98b), // 草帽
        new THREE.Color(0x283545), // 深藍鴨舌帽
        new THREE.Color(0xfacc15), // 黃色頭盔
        new THREE.Color(0xa64b3b), // 磚紅貝雷帽
        new THREE.Color(0xe2e8f0)  // 淺白漁夫帽
      ];
      const umbPalette = [
        new THREE.Color(0xe8c56b),
        new THREE.Color(0x6b9cc4),
        new THREE.Color(0xc96255),
        new THREE.Color(0x7ca382),
        new THREE.Color(0xe6e9ee)
      ];

      for (let i = 0; i < this.pedestrians.length; i++) {
        const col = outfitPalette[i % outfitPalette.length];
        this.pedTorsoMesh.setColorAt(i, col);
        this.pedLeftArmMesh.setColorAt(i, col);
        this.pedRightArmMesh.setColorAt(i, col);
        this.pedHatMesh.setColorAt(i, hatPalette[i % hatPalette.length]);
        this.pedPackMesh.setColorAt(i, hatPalette[(i + 2) % hatPalette.length]);
        this.pedUmbrellaMesh.setColorAt(i, umbPalette[i % umbPalette.length]);
      }
      for (const m of [
        this.pedTorsoMesh,
        this.pedLeftArmMesh,
        this.pedRightArmMesh,
        this.pedHatMesh,
        this.pedPackMesh,
        this.pedUmbrellaMesh
      ]) {
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }

      for (const m of [
        this.pedHeadMesh,
        this.pedTorsoMesh,
        this.pedLeftLegMesh,
        this.pedRightLegMesh,
        this.pedLeftArmMesh,
        this.pedRightArmMesh,
        this.pedHatMesh,
        this.pedPackMesh,
        this.pedUmbrellaMesh
      ]) {
        m.frustumCulled = false;
        this.trafficGroup.add(m);
      }
    }
  }

  public setMetroVisible(visible: boolean): void {
    this.metroGroup.visible = visible;
  }

  public setTrafficVisible(visible: boolean): void {
    this.trafficGroup.visible = visible;
  }

  private updateVehicleGroup(
    agents: CarAgent[],
    dt: number,
    meshes: (THREE.InstancedMesh | null)[]
  ): void {
    for (let i = 0; i < agents.length; i++) {
      const c = agents[i];
      const path = this.roadPaths[c.pathIdx];
      c.dist += c.speed * c.dir * dt;
      if (c.dist > path.totalLen) c.dist -= path.totalLen;
      if (c.dist < 0) c.dist += path.totalLen;

      samplePath(path, c.dist, this.tmpPos, this.tmpTan);
      const dirX = this.tmpTan.x * c.dir;
      const dirZ = this.tmpTan.z * c.dir;

      const rightX = -dirZ;
      const rightZ = dirX;

      const x = this.tmpPos.x + rightX * c.laneOffset;
      const y = this.tmpPos.y;
      const z = this.tmpPos.z + rightZ * c.laneOffset;

      this.lookMatrix.lookAt(new THREE.Vector3(dirX, 0, dirZ), new THREE.Vector3(0, 0, 0), this.upVec);
      this.tmpQuat.setFromRotationMatrix(this.lookMatrix);
      this.tmpMatrix.compose(new THREE.Vector3(x, y, z), this.tmpQuat, this.tmpScale);

      for (const m of meshes) {
        if (m) m.setMatrixAt(i, this.tmpMatrix);
      }
    }
    for (const m of meshes) {
      if (m) m.instanceMatrix.needsUpdate = true;
    }
  }

  public update(dt: number, elapsed: number, atmo: AtmosphereState): void {
    if (this.metroGroup.visible) {
      this.metroGlowMat.opacity = 0.58 + atmo.nightFactor * 0.36;
      const pulse = 1 + Math.sin(elapsed * 2.5) * 0.14;
      for (const ring of this.stationRingMeshes) ring.scale.set(pulse, 1, pulse);

      for (const tr of this.trains) {
        const path = this.metroPaths[tr.pathIdx];
        tr.dist += tr.speed * tr.dir * dt;
        if (tr.dist >= path.totalLen) {
          tr.dist = path.totalLen;
          tr.dir = -1;
        } else if (tr.dist <= 0) {
          tr.dist = 0;
          tr.dir = 1;
        }
        samplePath(path, tr.dist, this.tmpPos, this.tmpTan);
        tr.mesh.position.copy(this.tmpPos).add(new THREE.Vector3(0, 1.1, 0));
        tr.mesh.lookAt(tr.mesh.position.clone().add(this.tmpTan.clone().multiplyScalar(tr.dir)));
      }
    }

    const nightGlow = THREE.MathUtils.clamp((atmo.nightFactor - 0.08) * 1.15 + atmo.duskFactor * 0.55, 0, 1.0);
    this.streetLightMat.opacity = nightGlow * 0.92;
    this.lightPoolMat.opacity = nightGlow * 0.42;

    if (this.trafficGroup.visible) {
      const lightOpacity = 0.35 + atmo.nightFactor * 0.65 + atmo.duskFactor * 0.3;
      this.headLightMat.opacity = Math.min(1, lightOpacity);
      this.tailLightMat.opacity = Math.min(1, lightOpacity);

      // 更新道路流光溢彩絲帶（黃昏與夜晚高亮度奔馳，雨天反光更飽滿）
      this.lightStreamMat.uniforms.uTime.value = elapsed;
      this.lightStreamMat.uniforms.uIntensity.value = nightGlow;
      this.lightStreamMat.uniforms.uRainBoost.value = atmo.rainIntensity;
      if (this.lightStreamMesh) this.lightStreamMesh.visible = nightGlow > 0.01;

      if (this.sedans.length > 0) {
        this.updateVehicleGroup(this.sedans, dt, [
          this.sedanBodyMesh,
          this.sedanCabinMesh,
          this.sedanWheelsMesh,
          this.sedanHeadLights,
          this.sedanTailLights
        ]);
      }
      if (this.buses.length > 0) {
        this.updateVehicleGroup(this.buses, dt, [
          this.busBodyMesh,
          this.busGlassMesh,
          this.busWheelsMesh,
          this.busHeadLights,
          this.busTailLights
        ]);
      }

      // 更新 320 名人行道動態行走行人（貼地穩步行走＋雙腿雙臂交替擺動＋多樣帽飾背包＋雨天撐傘）
      if (
        this.pedestrians.length > 0 &&
        this.pedHeadMesh &&
        this.pedTorsoMesh &&
        this.pedLeftLegMesh &&
        this.pedRightLegMesh &&
        this.pedLeftArmMesh &&
        this.pedRightArmMesh &&
        this.pedHatMesh &&
        this.pedPackMesh &&
        this.pedUmbrellaMesh
      ) {
        const legQuat = new THREE.Quaternion();
        const swingQuat = new THREE.Quaternion();
        const xAxis = new THREE.Vector3(1, 0, 0);
        const zeroScale = new THREE.Vector3(0, 0, 0);
        const isRaining = atmo.rainIntensity > 0.05;
        this.pedUmbrellaMesh.visible = isRaining;

        for (let i = 0; i < this.pedestrians.length; i++) {
          const ped = this.pedestrians[i];
          const path = this.walkPaths[ped.pathIdx];
          ped.dist += ped.speed * ped.dir * dt;
          if (ped.dist > path.totalLen) {
            ped.dist = path.totalLen;
            ped.dir = -1;
          } else if (ped.dist < 0) {
            ped.dist = 0;
            ped.dir = 1;
          }

          samplePath(path, ped.dist, this.tmpPos, this.tmpTan);
          const rx = -this.tmpTan.z;
          const rz = this.tmpTan.x;
          const px = this.tmpPos.x + rx * ped.sidewalkOffset;
          const pz = this.tmpPos.z + rz * ped.sidewalkOffset;
          const groundY = this.tmpPos.y;

          this.lookMatrix.lookAt(
            new THREE.Vector3(this.tmpTan.x * ped.dir, 0, this.tmpTan.z * ped.dir),
            new THREE.Vector3(0, 0, 0),
            this.upVec
          );
          this.tmpQuat.setFromRotationMatrix(this.lookMatrix);

          const stride = Math.sin(elapsed * 5.2 + ped.phase);
          const microBob = Math.abs(stride) * 0.015;
          const bodyPos = new THREE.Vector3(px, groundY + microBob, pz);
          this.tmpMatrix.compose(bodyPos, this.tmpQuat, this.tmpScale);
          this.pedHeadMesh.setMatrixAt(i, this.tmpMatrix);
          this.pedTorsoMesh.setMatrixAt(i, this.tmpMatrix);

          // 約 45% 戴多樣帽飾、35% 背小背包、雨天約 65% 撐彩傘
          this.tmpMatrix.compose(bodyPos, this.tmpQuat, i % 9 < 4 ? this.tmpScale : zeroScale);
          this.pedHatMesh.setMatrixAt(i, this.tmpMatrix);

          this.tmpMatrix.compose(bodyPos, this.tmpQuat, i % 3 === 0 ? this.tmpScale : zeroScale);
          this.pedPackMesh.setMatrixAt(i, this.tmpMatrix);

          if (isRaining) {
            this.tmpMatrix.compose(bodyPos, this.tmpQuat, i % 3 !== 0 ? this.tmpScale : zeroScale);
            this.pedUmbrellaMesh.setMatrixAt(i, this.tmpMatrix);
          }

          // 左右腿繞髖部交替前後邁步
          const swingAngle = stride * 0.48;
          swingQuat.setFromAxisAngle(xAxis, swingAngle);
          legQuat.copy(this.tmpQuat).multiply(swingQuat);
          this.tmpMatrix.compose(new THREE.Vector3(px, groundY + 0.68, pz), legQuat, this.tmpScale);
          this.pedLeftLegMesh.setMatrixAt(i, this.tmpMatrix);

          swingQuat.setFromAxisAngle(xAxis, -swingAngle);
          legQuat.copy(this.tmpQuat).multiply(swingQuat);
          this.tmpMatrix.compose(new THREE.Vector3(px, groundY + 0.68, pz), legQuat, this.tmpScale);
          this.pedRightLegMesh.setMatrixAt(i, this.tmpMatrix);

          // 左右臂反向自然擺動
          swingQuat.setFromAxisAngle(xAxis, -swingAngle * 0.72);
          legQuat.copy(this.tmpQuat).multiply(swingQuat);
          this.tmpMatrix.compose(new THREE.Vector3(px, groundY + 1.32, pz), legQuat, this.tmpScale);
          this.pedLeftArmMesh.setMatrixAt(i, this.tmpMatrix);

          swingQuat.setFromAxisAngle(xAxis, swingAngle * 0.72);
          legQuat.copy(this.tmpQuat).multiply(swingQuat);
          this.tmpMatrix.compose(new THREE.Vector3(px, groundY + 1.32, pz), legQuat, this.tmpScale);
          this.pedRightArmMesh.setMatrixAt(i, this.tmpMatrix);
        }
        this.pedHeadMesh.instanceMatrix.needsUpdate = true;
        this.pedTorsoMesh.instanceMatrix.needsUpdate = true;
        this.pedLeftLegMesh.instanceMatrix.needsUpdate = true;
        this.pedRightLegMesh.instanceMatrix.needsUpdate = true;
        this.pedLeftArmMesh.instanceMatrix.needsUpdate = true;
        this.pedRightArmMesh.instanceMatrix.needsUpdate = true;
        this.pedHatMesh.instanceMatrix.needsUpdate = true;
        this.pedPackMesh.instanceMatrix.needsUpdate = true;
        if (isRaining) this.pedUmbrellaMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
