import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BridgeData, ParkData, RoadData, Vec2, WaterData } from '../types';
import type { AtmosphereState } from './Atmosphere';

function ringToShape(ring: Vec2[], holes: Vec2[][] = []): THREE.Shape | null {
  if (ring.length < 3) return null;
  const shape = new THREE.Shape();
  shape.moveTo(ring[0][0], -ring[0][1]);
  for (let i = 1; i < ring.length; i++) {
    shape.lineTo(ring[i][0], -ring[i][1]);
  }
  shape.closePath();

  for (const h of holes) {
    if (h.length < 3) continue;
    const path = new THREE.Path();
    path.moveTo(h[0][0], -h[0][1]);
    for (let i = 1; i < h.length; i++) {
      path.lineTo(h[i][0], -h[i][1]);
    }
    path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

function buildRibbonGeometry(points: Vec2[], width: number, y: number): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const halfW = width * 0.5;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < points.length; i++) {
    const curr = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nx = -dz;
    const nz = dx;

    positions.push(curr[0] + nx * halfW, y, curr[1] + nz * halfW);
    positions.push(curr[0] - nx * halfW, y, curr[1] - nz * halfW);
    normals.push(0, 1, 0, 0, 1, 0);

    if (i < points.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1);
      indices.push(base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

interface ResampledPoint {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  dx: number;
  dz: number;
  dist: number;
}

/** 依固定間距重新取樣折線，確保拱橋曲面與欄杆平滑連續 */
function resampleBridge(points: Vec2[], stepLen: number, baseY: number, archHeight: number): ResampledPoint[] {
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    cum.push(total);
  }
  if (total < 1) return [];

  const count = Math.max(4, Math.ceil(total / stepLen));
  const out: ResampledPoint[] = [];

  for (let s = 0; s <= count; s++) {
    const d = (s / count) * total;
    let idx = 0;
    for (let i = 0; i < cum.length - 1; i++) {
      if (d <= cum[i + 1]) {
        idx = i;
        break;
      }
    }
    const segLen = Math.max(0.001, cum[idx + 1] - cum[idx]);
    const t = (d - cum[idx]) / segLen;
    const x = THREE.MathUtils.lerp(points[idx][0], points[idx + 1][0], t);
    const z = THREE.MathUtils.lerp(points[idx][1], points[idx + 1][1], t);

    let dx = points[idx + 1][0] - points[idx][0];
    let dz = points[idx + 1][1] - points[idx][1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;

    const u = d / total;
    const y = baseY + Math.sin(u * Math.PI) * archHeight;
    out.push({ x, y, z, nx: -dz, nz: dx, dx, dz, dist: d });
  }
  return out;
}

/** 建立帶厚度的立體橋梁箱體（頂面＋左右側腹壁） */
function buildExtrudedBridgeSpan(
  samples: ResampledPoint[],
  width: number,
  thickness: number
): { deck: THREE.BufferGeometry; fascia: THREE.BufferGeometry } {
  const hw = width * 0.5;
  const deckVerts: number[] = [];
  const fasciaVerts: number[] = [];

  const pushQuad = (arr: number[], a: number[], b: number[], c: number[], d: number[]) => {
    arr.push(...a, ...b, ...c, ...a, ...c, ...d);
  };

  for (let i = 0; i < samples.length - 1; i++) {
    const p0 = samples[i];
    const p1 = samples[i + 1];

    const l0t = [p0.x + p0.nx * hw, p0.y, p0.z + p0.nz * hw];
    const r0t = [p0.x - p0.nx * hw, p0.y, p0.z - p0.nz * hw];
    const l1t = [p1.x + p1.nx * hw, p1.y, p1.z + p1.nz * hw];
    const r1t = [p1.x - p1.nx * hw, p1.y, p1.z - p1.nz * hw];

    const l0b = [l0t[0], l0t[1] - thickness, l0t[2]];
    const r0b = [r0t[0], r0t[1] - thickness, r0t[2]];
    const l1b = [l1t[0], l1t[1] - thickness, l1t[2]];
    const r1b = [r1t[0], r1t[1] - thickness, r1t[2]];

    // 橋頂面
    pushQuad(deckVerts, l0t, l1t, r1t, r0t);
    // 左側橋腹
    pushQuad(fasciaVerts, l0b, l1b, l1t, l0t);
    // 右側橋腹
    pushQuad(fasciaVerts, r0t, r1t, r1b, r0b);
    // 橋底面
    pushQuad(fasciaVerts, r0b, r1b, l1b, l0b);
  }

  const deck = new THREE.BufferGeometry();
  deck.setAttribute('position', new THREE.Float32BufferAttribute(deckVerts, 3));
  deck.computeVertexNormals();

  const fascia = new THREE.BufferGeometry();
  fascia.setAttribute('position', new THREE.Float32BufferAttribute(fasciaVerts, 3));
  fascia.computeVertexNormals();

  return { deck, fascia };
}

/** 沿橋緣建構連續細長扶手橫樑 */
function buildRailBeam(samples: ResampledPoint[], lateralOffset: number, yOffset: number, size: number): THREE.BufferGeometry {
  const verts: number[] = [];
  const hs = size * 0.5;
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    verts.push(...a, ...b, ...c, ...a, ...c, ...d);
  };

  for (let i = 0; i < samples.length - 1; i++) {
    const p0 = samples[i];
    const p1 = samples[i + 1];
    const cx0 = p0.x + p0.nx * lateralOffset;
    const cz0 = p0.z + p0.nz * lateralOffset;
    const cy0 = p0.y + yOffset;
    const cx1 = p1.x + p1.nx * lateralOffset;
    const cz1 = p1.z + p1.nz * lateralOffset;
    const cy1 = p1.y + yOffset;

    const a0 = [cx0 + p0.nx * hs, cy0 + hs, cz0 + p0.nz * hs];
    const b0 = [cx0 - p0.nx * hs, cy0 + hs, cz0 - p0.nz * hs];
    const c0 = [cx0 - p0.nx * hs, cy0 - hs, cz0 - p0.nz * hs];
    const d0 = [cx0 + p0.nx * hs, cy0 - hs, cz0 + p0.nz * hs];

    const a1 = [cx1 + p1.nx * hs, cy1 + hs, cz1 + p1.nz * hs];
    const b1 = [cx1 - p1.nx * hs, cy1 + hs, cz1 - p1.nz * hs];
    const c1 = [cx1 - p1.nx * hs, cy1 - hs, cz1 - p1.nz * hs];
    const d1 = [cx1 + p1.nx * hs, cy1 - hs, cz1 + p1.nz * hs];

    pushQuad(a0, a1, b1, b0); // 頂
    pushQuad(d0, d1, a1, a0); // 外側
    pushQuad(b0, b1, c1, c0); // 內側
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(15, 23, 36, 0.34)');
  grad.addColorStop(0.65, 'rgba(15, 23, 36, 0.14)');
  grad.addColorStop(1, 'rgba(15, 23, 36, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export class TerrainAndWater {
  public readonly group = new THREE.Group();
  private readonly waterUniforms: {
    uTime: { value: number };
    uSkyColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uNightFactor: { value: number };
    uRainIntensity: { value: number };
  };
  private readonly bridgeLightMat: THREE.MeshBasicMaterial;
  private readonly bridgeLampGlowMat: THREE.MeshBasicMaterial;
  private readonly topGroundMat: THREE.MeshStandardMaterial;
  private readonly roadMatPrimary: THREE.MeshStandardMaterial;

  constructor(waters: WaterData[], parks: ParkData[], roads: RoadData[], bridges: BridgeData[]) {
    this.waterUniforms = {
      uTime: { value: 0 },
      uSkyColor: { value: new THREE.Color(0x8ea4b8) },
      uHorizonColor: { value: new THREE.Color(0xc4d1dc) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.82, 0.35).normalize() },
      uSunColor: { value: new THREE.Color(0xfffaf2) },
      uNightFactor: { value: 0 },
      uRainIntensity: { value: 0 }
    };

    // 1. 1 km² 正方形懸浮立體沙盤底座
    const slabW = 1000;
    const slabH = 38;
    const slabGeo = new THREE.BoxGeometry(slabW, slabH, slabW);
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x333b45, roughness: 0.9, metalness: 0.08 });
    const bottomMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.95 });
    this.topGroundMat = new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.94, metalness: 0.02 });

    const slabMesh = new THREE.Mesh(slabGeo, [
      sideMat,
      sideMat,
      this.topGroundMat,
      bottomMat,
      sideMat,
      sideMat
    ]);
    slabMesh.position.y = -slabH * 0.5;
    slabMesh.receiveShadow = true;
    this.group.add(slabMesh);

    const dropShadowGeo = new THREE.PlaneGeometry(1320, 1320);
    dropShadowGeo.rotateX(-Math.PI / 2);
    const dropShadow = new THREE.Mesh(
      dropShadowGeo,
      new THREE.MeshBasicMaterial({ map: createSoftShadowTexture(), transparent: true, depthWrite: false })
    );
    dropShadow.position.y = -slabH - 12;
    this.group.add(dropShadow);

    // 2. 公園綠地與濱河草坪
    const parkGeos: THREE.BufferGeometry[] = [];
    const forestGeos: THREE.BufferGeometry[] = [];
    for (const p of parks) {
      const shape = ringToShape(p.ring, p.holes);
      if (!shape) continue;
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      if (p.kind === 'forest') {
        geo.translate(0, 0.24, 0);
        forestGeos.push(geo);
      } else {
        geo.translate(0, 0.16, 0);
        parkGeos.push(geo);
      }
    }

    if (parkGeos.length > 0) {
      const m = mergeGeometries(parkGeos, false);
      if (m) {
        const mesh = new THREE.Mesh(m, new THREE.MeshStandardMaterial({ color: 0x8da67c, roughness: 0.95 }));
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      parkGeos.forEach((g) => g.dispose());
    }

    if (forestGeos.length > 0) {
      const m = mergeGeometries(forestGeos, false);
      if (m) {
        const mesh = new THREE.Mesh(m, new THREE.MeshStandardMaterial({ color: 0x769168, roughness: 0.96 }));
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      forestGeos.forEach((g) => g.dispose());
    }

    // 3. 南明河著色器水體（對標 xiaodao.ai：清透蔚藍↔松石碧綠漸變、焦散網紋、細密波光閃爍微粒與岸邊浪花條帶）
    const waterGeos: THREE.BufferGeometry[] = [];
    const shoreFoamGeos: THREE.BufferGeometry[] = [];
    for (const w of waters) {
      const shape = ringToShape(w.ring, w.holes);
      if (!shape) continue;
      const geo = new THREE.ShapeGeometry(shape, 1);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0.36, 0);
      waterGeos.push(geo);

      // 沿真實河岸邊緣建立風格化淺灘與淡白浪花過渡帶
      if (w.ring.length >= 3) {
        const closedRing = [...w.ring, w.ring[0]];
        const foam = buildRibbonGeometry(closedRing, 3.6, 0.39);
        if (foam) shoreFoamGeos.push(foam);
      }
    }

    if (waterGeos.length > 0) {
      const mergedWater = mergeGeometries(waterGeos, false);
      if (mergedWater) {
        const waterMat = new THREE.ShaderMaterial({
          uniforms: this.waterUniforms,
          vertexShader: /* glsl */ `
            varying vec3 vWorldPos;
            void main() {
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWorldPos = wp.xyz;
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uTime;
            uniform vec3 uSkyColor;
            uniform vec3 uHorizonColor;
            uniform vec3 uSunDir;
            uniform vec3 uSunColor;
            uniform float uNightFactor;
            uniform float uRainIntensity;
            varying vec3 vWorldPos;

            // 有機 2D 值雜訊（徹底消除規則網格與白色虛線）
            float hash21(vec2 p) {
              p = fract(p * vec2(123.34, 456.21));
              p += dot(p, p + 45.32);
              return fract(p.x * p.y);
            }

            float vnoise(vec2 p) {
              vec2 i = floor(p);
              vec2 f = fract(p);
              vec2 u = f * f * (3.0 - 2.0 * f);
              float a = hash21(i);
              float b = hash21(i + vec2(1.0, 0.0));
              float c = hash21(i + vec2(0.0, 1.0));
              float d = hash21(i + vec2(1.0, 1.0));
              return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
            }

            float fbm(vec2 p) {
              float v = 0.0;
              float amp = 0.5;
              mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
              for (int i = 0; i < 3; i++) {
                v += amp * vnoise(p);
                p = rot * p * 2.02;
                amp *= 0.5;
              }
              return v;
            }

            float wave(vec2 p, float t) {
              float n1 = fbm(p * 0.045 + vec2(t * 0.24, -t * 0.18));
              float n2 = fbm(p * 0.095 + vec2(-t * 0.19, t * 0.28));
              float rain = vnoise(p * 0.22 + vec2(t * 1.4, -t * 1.1)) * uRainIntensity * 0.35;
              return (n1 * 0.65 + n2 * 0.35) + rain;
            }

            void main() {
              vec2 p = vWorldPos.xz;
              float e = 0.85;
              float h0 = wave(p, uTime);
              float hx = wave(p + vec2(e, 0.0), uTime);
              float hz = wave(p + vec2(0.0, e), uTime);
              vec3 n = normalize(vec3((h0 - hx) * 0.32, 1.0, (h0 - hz) * 0.32));

              vec3 viewDir = normalize(cameraPosition - vWorldPos);
              float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);

              // xiaodao.ai 清透深蔚藍 ↔ 松石碧綠有機漸變（無規則圓斑與白色虛線）
              float depthNoise = fbm(p * 0.012 + vec2(uTime * 0.015, -uTime * 0.01));
              vec3 dayDeep = vec3(0.09, 0.40, 0.65);
              vec3 dayShallow = vec3(0.16, 0.68, 0.66);
              vec3 nightDeep = vec3(0.04, 0.11, 0.22);
              vec3 nightShallow = vec3(0.08, 0.24, 0.35);

              vec3 dayCol = mix(dayDeep, dayShallow, smoothstep(0.28, 0.76, depthNoise));
              vec3 nightCol = mix(nightDeep, nightShallow, smoothstep(0.28, 0.76, depthNoise));
              vec3 baseCol = mix(dayCol, nightCol, uNightFactor);

              // 極柔和的有機水底透光層次
              float softCaustic = smoothstep(0.56, 0.82, fbm(p * 0.065 + vec2(uTime * 0.16, -uTime * 0.13)));
              baseCol += vec3(0.18, 0.56, 0.58) * softCaustic * (0.14 - uNightFactor * 0.1);

              // 菲涅爾天光反射＋夜間甲秀樓暖金倒影
              vec3 refl = mix(uHorizonColor, uSkyColor, 0.48);
              float lanternGlow = exp(-length(p) * 0.012) * uNightFactor * 0.58;
              refl += vec3(1.0, 0.74, 0.36) * lanternGlow;

              vec3 col = mix(baseCol, refl, clamp(0.16 + fresnel * 0.58, 0.0, 0.84));

              // 柔和自然的陽光／月光水面反光（由有機法線自然切碎，絕無虛線感）
              vec3 halfV = normalize(normalize(uSunDir) + viewDir);
              float specBroad = pow(max(dot(n, halfV), 0.0), 42.0) * 0.28;
              float specSharp = pow(max(dot(n, halfV), 0.0), 140.0) * 0.62;
              col += uSunColor * (specBroad + specSharp) * (1.0 - uRainIntensity * 0.65);

              gl_FragColor = vec4(col, 0.94);
            }
          `,
          transparent: true
        });
        const waterMesh = new THREE.Mesh(mergedWater, waterMat);
        waterMesh.receiveShadow = true;
        this.group.add(waterMesh);
      }
      waterGeos.forEach((g) => g.dispose());
    }

    // 河岸柔和風格化淡青白浪花過渡帶＋兩岸連續漢白玉濱河防護石欄
    if (shoreFoamGeos.length > 0) {
      const mergedFoam = mergeGeometries(shoreFoamGeos, false);
      if (mergedFoam) {
        const foamMat = new THREE.MeshBasicMaterial({
          color: 0xdff8f6,
          transparent: true,
          opacity: 0.36,
          depthWrite: false
        });
        this.group.add(new THREE.Mesh(mergedFoam, foamMat));
      }
      shoreFoamGeos.forEach((g) => g.dispose());
    }

    // 沿南明河兩岸建構連續青白石防護欄杆（避開 1 km² 切塊外框邊與橋樑路口）
    const bankCurbGeos: THREE.BufferGeometry[] = [];
    const bankRailGeos: THREE.BufferGeometry[] = [];
    const bankPostMatrices: THREE.Matrix4[] = [];

    const isNearBridge = (x: number, z: number) => {
      for (const b of bridges) {
        for (const [bx, bz] of b.points) {
          if (Math.hypot(x - bx, z - bz) < b.width * 0.65 + 4) return true;
        }
      }
      // 避開甲秀樓台基處
      if (Math.hypot(x + 3.46, z - 0.75) < 16) return true;
      return false;
    };

    for (const w of waters) {
      const ring = w.ring;
      if (ring.length < 3) continue;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        // 跳過貼在 1 km² 沙盤最外切邊的封口線段
        if (
          (Math.abs(a[0]) > 490 && Math.abs(b[0]) > 490) ||
          (Math.abs(a[1]) > 490 && Math.abs(b[1]) > 490)
        ) {
          continue;
        }
        const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (segLen < 4) continue;
        const steps = Math.max(1, Math.floor(segLen / 5.2));
        const dx = (b[0] - a[0]) / segLen;
        const dz = (b[1] - a[1]) / segLen;
        const nx = -dz;
        const nz = dx;

        const segSamples: ResampledPoint[] = [];
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const px = THREE.MathUtils.lerp(a[0], b[0], t);
          const pz = THREE.MathUtils.lerp(a[1], b[1], t);
          if (isNearBridge(px, pz)) {
            if (segSamples.length >= 2) {
              bankCurbGeos.push(buildRailBeam(segSamples, 0, 0.25, 0.44));
              bankRailGeos.push(buildRailBeam(segSamples, 0, 1.05, 0.22));
            }
            segSamples.length = 0;
            continue;
          }
          segSamples.push({ x: px, y: 0.48, z: pz, nx, nz, dx, dz, dist: t * segLen });
          if (s < steps && bankPostMatrices.length < 1800) {
            bankPostMatrices.push(new THREE.Matrix4().makeTranslation(px, 1.08, pz));
          }
        }
        if (segSamples.length >= 2) {
          bankCurbGeos.push(buildRailBeam(segSamples, 0, 0.25, 0.44));
          bankRailGeos.push(buildRailBeam(segSamples, 0, 1.05, 0.22));
        }
      }
    }

    if (bankCurbGeos.length > 0) {
      const m = mergeGeometries(bankCurbGeos, false);
      if (m) {
        const mesh = new THREE.Mesh(m, new THREE.MeshStandardMaterial({ color: 0xc9c2b6, roughness: 0.88 }));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      bankCurbGeos.forEach((g) => g.dispose());
    }

    if (bankRailGeos.length > 0) {
      const m = mergeGeometries(bankRailGeos, false);
      if (m) {
        const mesh = new THREE.Mesh(m, new THREE.MeshStandardMaterial({ color: 0xe6e1d7, roughness: 0.78 }));
        mesh.castShadow = true;
        this.group.add(mesh);
      }
      bankRailGeos.forEach((g) => g.dispose());
    }

    if (bankPostMatrices.length > 0) {
      const pShaft = new THREE.BoxGeometry(0.28, 1.22, 0.28);
      const pCap = new THREE.SphereGeometry(0.19, 6, 6);
      pCap.translate(0, 0.7, 0);
      const pGeo = mergeGeometries([pShaft.toNonIndexed(), pCap.toNonIndexed()], false)!;
      pShaft.dispose();
      pCap.dispose();
      const bankPosts = new THREE.InstancedMesh(
        pGeo,
        new THREE.MeshStandardMaterial({ color: 0xede8df, roughness: 0.76 }),
        bankPostMatrices.length
      );
      bankPostMatrices.forEach((mat, i) => bankPosts.setMatrixAt(i, mat));
      bankPosts.instanceMatrix.needsUpdate = true;
      bankPosts.castShadow = true;
      this.group.add(bankPosts);
    }

    // 4. 道路網＋白色虛線車道標線
    this.roadMatPrimary = new THREE.MeshStandardMaterial({ color: 0x454c55, roughness: 0.86, metalness: 0.04 });

    const roadBuckets: Record<string, THREE.BufferGeometry[]> = {
      primary: [],
      secondary: [],
      local: [],
      footway: []
    };
    const dashLinePositions: number[] = [];

    for (const r of roads) {
      if (r.bridge) continue;
      const bucket = r.rank === 'service' ? 'local' : r.rank;
      const y = bucket === 'primary' ? 0.56 : bucket === 'secondary' ? 0.52 : bucket === 'local' ? 0.48 : 0.44;
      const geo = buildRibbonGeometry(r.points, r.width, y);
      if (geo) roadBuckets[bucket].push(geo);

      if (bucket === 'primary' || bucket === 'secondary') {
        for (let i = 0; i < r.points.length - 1; i++) {
          const a = r.points[i];
          const b = r.points[i + 1];
          const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (segLen < 8) continue;
          const dashStep = 10;
          const count = Math.floor(segLen / dashStep);
          const dx = (b[0] - a[0]) / segLen;
          const dz = (b[1] - a[1]) / segLen;
          for (let k = 0; k < count; k++) {
            const s0 = k * dashStep + 2;
            const s1 = Math.min(segLen - 1, s0 + 4.8);
            if (s1 <= s0) continue;
            dashLinePositions.push(
              a[0] + dx * s0,
              y + 0.08,
              a[1] + dz * s0,
              a[0] + dx * s1,
              y + 0.08,
              a[1] + dz * s1
            );
          }
        }
      }
    }

    const roadMaterials: Record<string, THREE.MeshStandardMaterial> = {
      primary: this.roadMatPrimary,
      secondary: new THREE.MeshStandardMaterial({ color: 0x575f69, roughness: 0.88 }),
      local: new THREE.MeshStandardMaterial({ color: 0x737b85, roughness: 0.9 }),
      footway: new THREE.MeshStandardMaterial({ color: 0xbcb5a6, roughness: 0.94 })
    };

    for (const [key, geos] of Object.entries(roadBuckets)) {
      if (geos.length === 0) continue;
      const m = mergeGeometries(geos, false);
      if (m) {
        const mesh = new THREE.Mesh(m, roadMaterials[key]);
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      geos.forEach((g) => g.dispose());
    }

    if (dashLinePositions.length > 0) {
      const dashGeo = new THREE.BufferGeometry();
      dashGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashLinePositions, 3));
      this.group.add(
        new THREE.LineSegments(
          dashGeo,
          new THREE.LineBasicMaterial({ color: 0xe8edf2, transparent: true, opacity: 0.72 })
        )
      );
    }

    // 5. 魔鬼精雕跨河橋樑（浮玉橋九孔石拱＋白石望柱欄杆＋現代箱梁大橋＋橋面古燈柱）
    this.bridgeLightMat = new THREE.MeshBasicMaterial({
      color: 0xffd280,
      transparent: true,
      opacity: 0.0
    });
    this.bridgeLampGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffe4a3,
      transparent: true,
      opacity: 0.35
    });

    const heritageDeckGeos: THREE.BufferGeometry[] = [];
    const heritageFasciaGeos: THREE.BufferGeometry[] = [];
    const modernDeckGeos: THREE.BufferGeometry[] = [];
    const modernFasciaGeos: THREE.BufferGeometry[] = [];
    const railBeamGeos: THREE.BufferGeometry[] = [];
    const glowStripGeos: THREE.BufferGeometry[] = [];

    const postMatrices: THREE.Matrix4[] = [];
    const lampPoleMatrices: THREE.Matrix4[] = [];
    const lampOrbMatrices: THREE.Matrix4[] = [];
    const pierMatrices: THREE.Matrix4[] = [];
    const archMatrices: THREE.Matrix4[] = [];

    const tmpMat = new THREE.Matrix4();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    for (const b of bridges) {
      const midPt = b.points[Math.floor(b.points.length / 2)];
      const nearJiaxiu = Math.hypot(midPt[0], midPt[1]) < 95;
      const isHeritageBridge = Boolean(b.isHeritage || (b.rank === 'footway' && nearJiaxiu));

      const baseY = isHeritageBridge ? 2.6 : b.rank === 'primary' ? 4.4 : 3.4;
      const archH = isHeritageBridge ? 1.55 : b.rank === 'primary' ? 2.6 : 2.1;
      const thickness = isHeritageBridge ? 1.05 : 1.35;
      const samples = resampleBridge(b.points, 3.6, baseY, archH);
      if (samples.length < 2) continue;

      // 立體箱型橋面與側壁
      const { deck, fascia } = buildExtrudedBridgeSpan(samples, b.width, thickness);
      if (isHeritageBridge) {
        heritageDeckGeos.push(deck);
        heritageFasciaGeos.push(fascia);
      } else {
        modernDeckGeos.push(deck);
        modernFasciaGeos.push(fascia);
      }

      // 兩側雙層白石／金屬扶手橫樑 + 夜間橋腹暖金光帶
      const railLat = b.width * 0.5 - 0.25;
      for (const side of [-1, 1]) {
        railBeamGeos.push(buildRailBeam(samples, side * railLat, 1.05, 0.22));
        railBeamGeos.push(buildRailBeam(samples, side * railLat, 0.52, 0.16));
        glowStripGeos.push(buildRailBeam(samples, side * (b.width * 0.5 + 0.08), -0.35, 0.24));
      }

      // 沿橋兩側放置白石望柱與橋燈柱
      const totalLen = samples[samples.length - 1].dist;
      const pierSpacing = isHeritageBridge ? 8.5 : 18;
      let nextPier = pierSpacing * 0.6;
      let nextLamp = 7;

      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];

        // 望柱（每點一對，約每 3.6m）
        for (const side of [-1, 1]) {
          const px = s.x + s.nx * side * railLat;
          const pz = s.z + s.nz * side * railLat;
          postMatrices.push(new THREE.Matrix4().makeTranslation(px, s.y + 0.68, pz));
        }

        // 典雅橋燈柱（每 16m 一對）
        if (s.dist >= nextLamp && s.dist <= totalLen - 4) {
          nextLamp += isHeritageBridge ? 13 : 20;
          for (const side of [-1, 1]) {
            const lx = s.x + s.nx * side * (railLat + 0.1);
            const lz = s.z + s.nz * side * (railLat + 0.1);
            lampPoleMatrices.push(new THREE.Matrix4().makeTranslation(lx, s.y + 2.1, lz));
            lampOrbMatrices.push(new THREE.Matrix4().makeTranslation(lx, s.y + 3.45, lz));
          }
        }

        // 石砌分水尖橋墩與跨孔半圓拱肋
        if (s.dist >= nextPier && s.dist <= totalLen - 4) {
          const prevPierDist = nextPier - pierSpacing;
          nextPier += pierSpacing;

          const angle = Math.atan2(s.dx, s.dz);
          tmpQuat.setFromAxisAngle(up, angle);
          const pierH = s.y - thickness + 0.5;
          tmpScale.set(b.width * 0.92, Math.max(1.2, pierH), isHeritageBridge ? 1.5 : 2.1);
          tmpMat.compose(new THREE.Vector3(s.x, pierH * 0.5, s.z), tmpQuat, tmpScale);
          pierMatrices.push(tmpMat.clone());

          // 在橋墩與前一墩中點放置石拱圈（浮玉橋九孔拱橋視覺！）
          if (isHeritageBridge && prevPierDist > 0) {
            const midIdx = Math.max(1, i - 1);
            const ms = samples[midIdx];
            const archSpan = Math.min(4.2, pierSpacing * 0.45);
            tmpQuat.setFromAxisAngle(up, Math.atan2(ms.nx, ms.nz));
            tmpScale.set(archSpan, archSpan * 0.65, b.width * 0.88);
            tmpMat.compose(new THREE.Vector3(ms.x, 0.55, ms.z), tmpQuat, tmpScale);
            archMatrices.push(tmpMat.clone());
          }
        }
      }
    }

    // 合併橋面與側腹
    const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material, cast = true) => {
      if (geos.length === 0) return;
      const m = mergeGeometries(geos, false);
      if (m) {
        const mesh = new THREE.Mesh(m, mat);
        mesh.castShadow = cast;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      geos.forEach((g) => g.dispose());
    };

    addMerged(heritageDeckGeos, new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.85 }));
    addMerged(heritageFasciaGeos, new THREE.MeshStandardMaterial({ color: 0xbfb7a8, roughness: 0.88 }));
    addMerged(modernDeckGeos, new THREE.MeshStandardMaterial({ color: 0x525962, roughness: 0.82 }));
    addMerged(modernFasciaGeos, new THREE.MeshStandardMaterial({ color: 0x9aa2aa, roughness: 0.84 }));
    addMerged(railBeamGeos, new THREE.MeshStandardMaterial({ color: 0xe6e1d7, roughness: 0.78 }));
    addMerged(glowStripGeos, this.bridgeLightMat, false);

    // 合併望柱（方柱＋圓球柱頭 InstancedMesh）
    if (postMatrices.length > 0) {
      const shaft = new THREE.BoxGeometry(0.28, 1.25, 0.28);
      const knob = new THREE.SphereGeometry(0.2, 6, 6);
      knob.translate(0, 0.72, 0);
      const postGeo = mergeGeometries([shaft.toNonIndexed(), knob.toNonIndexed()], false)!;
      shaft.dispose();
      knob.dispose();
      const posts = new THREE.InstancedMesh(
        postGeo,
        new THREE.MeshStandardMaterial({ color: 0xece7de, roughness: 0.76 }),
        postMatrices.length
      );
      postMatrices.forEach((m, i) => posts.setMatrixAt(i, m));
      posts.instanceMatrix.needsUpdate = true;
      posts.castShadow = true;
      this.group.add(posts);
    }

    // 分水尖橋墩 InstancedMesh
    if (pierMatrices.length > 0) {
      const pierGeo = new THREE.CylinderGeometry(0.46, 0.56, 1.0, 6);
      const piers = new THREE.InstancedMesh(
        pierGeo,
        new THREE.MeshStandardMaterial({ color: 0x8e8b84, roughness: 0.88 }),
        pierMatrices.length
      );
      pierMatrices.forEach((m, i) => piers.setMatrixAt(i, m));
      piers.instanceMatrix.needsUpdate = true;
      piers.castShadow = true;
      this.group.add(piers);
    }

    // 浮玉橋半圓石拱肋 InstancedMesh
    if (archMatrices.length > 0) {
      const archGeo = new THREE.TorusGeometry(1.0, 0.16, 6, 14, Math.PI);
      const arches = new THREE.InstancedMesh(
        archGeo,
        new THREE.MeshStandardMaterial({ color: 0xcbc3b4, roughness: 0.85 }),
        archMatrices.length
      );
      archMatrices.forEach((m, i) => arches.setMatrixAt(i, m));
      arches.instanceMatrix.needsUpdate = true;
      this.group.add(arches);
    }

    // 橋面古燈柱與發光球形燈罩
    if (lampPoleMatrices.length > 0) {
      const poleMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.08, 0.13, 2.6, 6),
        new THREE.MeshStandardMaterial({ color: 0x3b424a, roughness: 0.65, metalness: 0.35 }),
        lampPoleMatrices.length
      );
      const orbMesh = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        this.bridgeLampGlowMat,
        lampOrbMatrices.length
      );
      lampPoleMatrices.forEach((m, i) => poleMesh.setMatrixAt(i, m));
      lampOrbMatrices.forEach((m, i) => orbMesh.setMatrixAt(i, m));
      poleMesh.instanceMatrix.needsUpdate = true;
      orbMesh.instanceMatrix.needsUpdate = true;
      this.group.add(poleMesh, orbMesh);
    }
  }

  public update(elapsed: number, atmo: AtmosphereState): void {
    this.waterUniforms.uTime.value = elapsed;
    this.waterUniforms.uSkyColor.value.copy(atmo.skyTopColor);
    this.waterUniforms.uHorizonColor.value.copy(atmo.skyHorizonColor);
    this.waterUniforms.uSunDir.value.copy(atmo.sunDirection);
    this.waterUniforms.uSunColor.value.copy(atmo.sunColor);
    this.waterUniforms.uNightFactor.value = atmo.nightFactor;
    this.waterUniforms.uRainIntensity.value = atmo.rainIntensity;

    this.topGroundMat.color.setHex(0xd0d4d8).lerp(new THREE.Color(0x232b38), atmo.nightFactor * 0.78);
    this.roadMatPrimary.roughness = THREE.MathUtils.lerp(0.86, 0.34, atmo.rainIntensity);
    this.roadMatPrimary.metalness = THREE.MathUtils.lerp(0.04, 0.28, atmo.rainIntensity);

    this.bridgeLightMat.opacity = THREE.MathUtils.clamp((atmo.nightFactor - 0.1) * 0.95 + atmo.duskFactor * 0.35, 0, 0.85);
    this.bridgeLampGlowMat.opacity = THREE.MathUtils.clamp(0.3 + atmo.nightFactor * 0.7 + atmo.duskFactor * 0.35, 0.3, 1.0);
  }
}
