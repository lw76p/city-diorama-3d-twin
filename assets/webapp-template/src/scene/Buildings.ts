import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildingCategory, BuildingData, Vec2 } from '../types';
import type { AtmosphereState } from './Atmosphere';

interface FacadeTextureSet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

interface FacadeStyleConfig {
  wall: string;
  wallAlt: string;
  glass: string;
  frame: string;
  trim: string;
  cols: number;
  rows: number;
  roughness: number;
  metalness: number;
}

const HIGHRISE_VARIANTS: FacadeStyleConfig[] = [
  // 0: 青藍全玻璃幕牆（現代商務地標感）
  { wall: '#8fa9bd', wallAlt: '#7c98ad', glass: '#3c5d75', frame: '#c2d3e0', trim: '#70899c', cols: 12, rows: 22, roughness: 0.32, metalness: 0.45 },
  // 1: 香檳暖金鋁板商辦（高端酒店／金融大廈）
  { wall: '#d6c6ad', wallAlt: '#c5b296', glass: '#544d46', frame: '#e6dac7', trim: '#b09d82', cols: 10, rows: 20, roughness: 0.48, metalness: 0.28 },
  // 2: 淺米石材現代住宅
  { wall: '#e6dfd4', wallAlt: '#d7cfc2', glass: '#5f6f7d', frame: '#f2ece2', trim: '#c5bcb0', cols: 8, rows: 16, roughness: 0.78, metalness: 0.06 },
  // 3: 深炭灰鋼構商務樓（俐落水平腰線）
  { wall: '#66707a', wallAlt: '#56606a', glass: '#34414d', frame: '#949fa8', trim: '#4b555f', cols: 10, rows: 22, roughness: 0.44, metalness: 0.36 },
  // 4: 莫蘭迪暖陶灰現代公寓
  { wall: '#c9bfb5', wallAlt: '#b8ada3', glass: '#566675', frame: '#ded6ce', trim: '#a69c92', cols: 8, rows: 18, roughness: 0.72, metalness: 0.1 }
];

/** 512×512 高精細程序化建築立面貼圖（支援多款高層風格變體） */
function createFacadeTextures(category: BuildingCategory, variantCfg?: FacadeStyleConfig): FacadeTextureSet {
  const w = 512;
  const h = 512;
  const dayCanvas = document.createElement('canvas');
  dayCanvas.width = w;
  dayCanvas.height = h;
  const dCtx = dayCanvas.getContext('2d')!;

  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = w;
  nightCanvas.height = h;
  const nCtx = nightCanvas.getContext('2d')!;

  const palette: Record<
    BuildingCategory,
    { wall: string; wallAlt: string; glass: string; frame: string; trim: string; cols: number; rows: number }
  > = {
    shophouse: { wall: '#ebe3d5', wallAlt: '#dfd4c2', glass: '#4c5863', frame: '#f5efe4', trim: '#c7b8a1', cols: 6, rows: 8 },
    heritage: { wall: '#8f2922', wallAlt: '#6e1e18', glass: '#381e18', frame: '#cfa55b', trim: '#b88c44', cols: 6, rows: 6 },
    office: { wall: '#d2d7dc', wallAlt: '#bfc7cf', glass: '#5d7182', frame: '#e1e6ea', trim: '#a6b0ba', cols: 10, rows: 20 },
    residential: { wall: '#e2dcd2', wallAlt: '#d4cdc2', glass: '#64727e', frame: '#ede8df', trim: '#c2bab0', cols: 8, rows: 14 },
    civic: { wall: '#dbdddc', wallAlt: '#cacfcf', glass: '#5e707d', frame: '#eceeed', trim: '#b6bcc0', cols: 8, rows: 12 },
    landmark: { wall: '#c9d1d9', wallAlt: '#b7c2cc', glass: '#51677a', frame: '#dce3ea', trim: '#9faab5', cols: 10, rows: 22 }
  };

  const cfg = variantCfg || palette[category];
  dCtx.fillStyle = cfg.wall;
  dCtx.fillRect(0, 0, w, h);

  nCtx.fillStyle = '#000000';
  nCtx.fillRect(0, 0, w, h);

  let seed = category.charCodeAt(0) * 251 + cfg.wall.charCodeAt(1) * 73 + cfg.cols * 19;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 細微立面豎向肌理
  for (let i = 0; i < cfg.cols; i++) {
    if (i % 2 === 1) {
      dCtx.fillStyle = cfg.wallAlt;
      dCtx.globalAlpha = 0.22;
      dCtx.fillRect((i * w) / cfg.cols, 0, w / cfg.cols, h);
      dCtx.globalAlpha = 1;
    }
  }

  const cellW = w / cfg.cols;
  const cellH = h / cfg.rows;
  const padX = category === 'office' || category === 'landmark' ? 5 : 9;
  const padY = category === 'office' || category === 'landmark' ? 5 : 10;

  for (let r = 0; r < cfg.rows; r++) {
    const isGroundFloor = r === cfg.rows - 1;
    // 樓層結構線與陰影線腳
    dCtx.fillStyle = cfg.trim;
    dCtx.fillRect(0, r * cellH, w, 4);
    dCtx.fillStyle = 'rgba(20, 26, 34, 0.16)';
    dCtx.fillRect(0, r * cellH + 4, w, 2);

    const floorBias =
      category === 'heritage'
        ? 0.85
        : category === 'shophouse'
          ? isGroundFloor
            ? 0.72
            : 0.42
          : category === 'office'
            ? rand() < 0.56
              ? 0.68
              : 0.22
            : 0.38;

    for (let c = 0; c < cfg.cols; c++) {
      const x = c * cellW + padX;
      const y = r * cellH + padY;
      const ww = cellW - padX * 2;
      const wh = cellH - padY * 2;

      // 騎樓底層深影拱券與商鋪櫥窗
      if (category === 'shophouse' && isGroundFloor) {
        dCtx.fillStyle = '#3c3631';
        dCtx.fillRect(x - 3, y - 2, ww + 6, wh + padY);
        dCtx.fillStyle = '#8b5e3c';
        dCtx.fillRect(x - 4, y - 5, ww + 8, 5); // 店鋪小雨棚
        if (rand() < floorBias) {
          nCtx.fillStyle = '#ffcf7d';
          nCtx.globalAlpha = 0.78;
          nCtx.fillRect(x, y + 4, ww, wh);
          nCtx.globalAlpha = 1;
        }
        continue;
      }

      // 窗框外邊
      dCtx.fillStyle = cfg.frame;
      dCtx.fillRect(x - 2, y - 2, ww + 4, wh + 4);

      // 玻璃與上半部深影
      dCtx.fillStyle = cfg.glass;
      dCtx.globalAlpha = 0.85 + rand() * 0.15;
      dCtx.fillRect(x, y, ww, wh);
      dCtx.globalAlpha = 1;

      // 窗格十字細分條
      dCtx.fillStyle = cfg.frame;
      dCtx.globalAlpha = 0.55;
      dCtx.fillRect(x + ww * 0.5 - 1, y, 2, wh);
      dCtx.fillRect(x, y + wh * 0.52 - 1, ww, 2);
      dCtx.globalAlpha = 1;

      // 夜間窗光
      if (rand() < floorBias) {
        nCtx.fillStyle =
          category === 'heritage'
            ? '#ffca6b'
            : category === 'shophouse'
              ? '#ffd285'
              : rand() > 0.35
                ? '#ffdba3'
                : '#e2eeff';
        nCtx.globalAlpha = 0.55 + rand() * 0.45;
        nCtx.fillRect(x + 2, y + 2, Math.max(2, ww - 4), Math.max(2, wh - 4));
        nCtx.globalAlpha = 1;
      }
    }
  }

  // 底部建築接觸 AO 漸層
  const aoGrad = dCtx.createLinearGradient(0, h * 0.84, 0, h);
  aoGrad.addColorStop(0, 'rgba(18, 24, 32, 0)');
  aoGrad.addColorStop(1, 'rgba(18, 24, 32, 0.32)');
  dCtx.fillStyle = aoGrad;
  dCtx.fillRect(0, h * 0.84, w, h * 0.16);

  const map = new THREE.CanvasTexture(dayCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(nightCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;

  return { map, emissiveMap };
}

/** 繪製「甲秀樓」黑底金框金字牌匾貼圖 */
function createPlaqueTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1b1412';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#e5bd67';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 84);
  ctx.fillStyle = '#f5d27a';
  ctx.font = 'bold 46px "Songti SC", "PingFang TC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('甲秀樓', 128, 52);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 魔鬼精雕：真實中式曲線舉折＋四角上翹飛檐屋頂幾何
 * 透過徑向分段曲面與翼角抬升公式，呈現道地明清古建飛檐輪廓
 */
function createCurvedChineseRoofGeometry(
  baseW: number,
  baseD: number,
  height: number,
  topRatio = 0.08,
  cornerLift = 1.25
): THREE.BufferGeometry {
  const rings = 7;
  const segsPerSide = 6;
  const ringVerts = segsPerSide * 4;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rings; r++) {
    const u = r / rings; // 0 = 最外檐口，1 = 屋頂最高處
    const scale = THREE.MathUtils.lerp(1.0, topRatio, u);
    // 舉折下凹曲線：越靠檐口越平緩、越靠屋脊越陡
    const baseY = height * Math.pow(u, 1.38);

    const hw = baseW * 0.5 * scale;
    const hd = baseD * 0.5 * scale;

    for (let s = 0; s < ringVerts; s++) {
      const side = Math.floor(s / segsPerSide);
      const frac = (s % segsPerSide) / segsPerSide; // 0..1 沿邊走
      let x = 0;
      let z = 0;
      if (side === 0) {
        x = THREE.MathUtils.lerp(-hw, hw, frac);
        z = hd;
      } else if (side === 1) {
        x = hw;
        z = THREE.MathUtils.lerp(hd, -hd, frac);
      } else if (side === 2) {
        x = THREE.MathUtils.lerp(hw, -hw, frac);
        z = -hd;
      } else {
        x = -hw;
        z = THREE.MathUtils.lerp(-hd, hd, frac);
      }

      // 四角翹起飛檐（翼角越靠邊角、越靠外檐，上翹越多）
      const cornerDist = Math.abs(frac - 0.5) * 2; // 0 = 邊中點, 1 = 四角
      const eaveWeight = Math.pow(1 - u, 2.2);
      const lift = Math.pow(cornerDist, 2.4) * cornerLift * eaveWeight;
      // 翼角稍微向外挑出
      const flare = 1 + Math.pow(cornerDist, 2.2) * 0.09 * eaveWeight;

      positions.push(x * flare, baseY + lift, z * flare);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < ringVerts; s++) {
      const nextS = (s + 1) % ringVerts;
      const a = r * ringVerts + s;
      const b = r * ringVerts + nextS;
      const c = (r + 1) * ringVerts + nextS;
      const d = (r + 1) * ringVerts + s;
      indices.push(a, b, c, a, c, d);
    }
  }

  // 頂部收口中心點
  const apexIdx = positions.length / 3;
  positions.push(0, height + 0.15, 0);
  const topRingStart = rings * ringVerts;
  for (let s = 0; s < ringVerts; s++) {
    const nextS = (s + 1) % ringVerts;
    indices.push(topRingStart + s, topRingStart + nextS, apexIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function ringToShape(ring: Vec2[]): THREE.Shape | null {
  if (ring.length < 3) return null;
  const shape = new THREE.Shape();
  shape.moveTo(ring[0][0], -ring[0][1]);
  for (let i = 1; i < ring.length; i++) {
    shape.lineTo(ring[i][0], -ring[i][1]);
  }
  shape.closePath();
  return shape;
}

function normalizeExtrudeUV(geo: THREE.BufferGeometry, height: number): void {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  if (!pos || !norm || !uv) return;
  for (let i = 0; i < pos.count; i++) {
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.7) {
      uv.setXY(i, pos.getX(i) * 0.015, pos.getZ(i) * 0.015);
    } else {
      const nx = Math.abs(norm.getX(i));
      const horiz = nx > 0.5 ? pos.getZ(i) : pos.getX(i);
      uv.setXY(i, horiz * 0.042, pos.getY(i) / Math.max(8, height));
    }
  }
  uv.needsUpdate = true;
}

/** 精細紅頂雙坡斜屋頂（含屋檐挑出與屋脊線） */
function createGableRoofGeometry(w: number, d: number, ridgeH: number): THREE.BufferGeometry {
  const hw = w * 0.53;
  const hd = d * 0.54;
  const verts = new Float32Array([
    -hw, 0, hd,  hw, 0, hd,  hw, ridgeH, 0,
    -hw, 0, hd,  hw, ridgeH, 0, -hw, ridgeH, 0,
    hw, 0, -hd, -hw, 0, -hd, -hw, ridgeH, 0,
    hw, 0, -hd, -hw, ridgeH, 0,  hw, ridgeH, 0,
    -hw, 0, -hd, -hw, 0, hd, -hw, ridgeH, 0,
    hw, 0, hd,  hw, 0, -hd,  hw, ridgeH, 0
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

export class BuildingsLayer {
  public readonly group = new THREE.Group();
  public readonly pickables: THREE.Object3D[] = [];

  private readonly facadeMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly crownGlowMat: THREE.MeshBasicMaterial;
  private readonly lanternGlowMat: THREE.MeshBasicMaterial;
  private readonly heritageWallMat: THREE.MeshStandardMaterial;
  private readonly buildingList: BuildingData[];
  private selectionOutline: THREE.LineSegments | null = null;

  constructor(buildings: BuildingData[]) {
    this.buildingList = buildings;

    const categories: BuildingCategory[] = ['shophouse', 'heritage', 'office', 'residential', 'civic', 'landmark'];
    for (const cat of categories) {
      const tex = createFacadeTextures(cat);
      this.facadeMaterials.set(
        cat,
        new THREE.MeshStandardMaterial({
          map: tex.map,
          emissive: new THREE.Color(0xffd796),
          emissiveMap: tex.emissiveMap,
          emissiveIntensity: 0,
          roughness: cat === 'office' || cat === 'landmark' ? 0.58 : 0.88,
          metalness: cat === 'office' || cat === 'landmark' ? 0.16 : 0.03
        })
      );
    }

    // 為中高層商辦與住宅建立 5 種多元外觀與色調材質
    HIGHRISE_VARIANTS.forEach((v, vi) => {
      const tex = createFacadeTextures('office', v);
      this.facadeMaterials.set(
        `highrise-${vi}`,
        new THREE.MeshStandardMaterial({
          map: tex.map,
          emissive: new THREE.Color(vi === 0 || vi === 3 ? 0xdbeeff : 0xffd796),
          emissiveMap: tex.emissiveMap,
          emissiveIntensity: 0,
          roughness: v.roughness,
          metalness: v.metalness
        })
      );
    });

    this.heritageWallMat = this.facadeMaterials.get('heritage')!;
    this.crownGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffdf99,
      transparent: true,
      opacity: 0
    });
    this.lanternGlowMat = new THREE.MeshBasicMaterial({
      color: 0xff5a36,
      transparent: true,
      opacity: 0.85
    });

    const wallBuckets = new Map<string, THREE.BufferGeometry[]>();
    const flatRoofGeos: THREE.BufferGeometry[] = [];
    const gableRoofsA: THREE.BufferGeometry[] = [];
    const gableRoofsB: THREE.BufferGeometry[] = [];
    const gableRoofsC: THREE.BufferGeometry[] = [];
    const ridgeBeams: THREE.BufferGeometry[] = [];
    const hvacGeos: THREE.BufferGeometry[] = [];
    const parapetGeos: THREE.BufferGeometry[] = [];
    const aoGeos: THREE.BufferGeometry[] = [];

    for (const key of this.facadeMaterials.keys()) wallBuckets.set(key, []);

    for (let idx = 0; idx < buildings.length; idx++) {
      const b = buildings[idx];

      // 1) 魔鬼精雕核心地標：甲秀樓
      if (b.name.includes('甲秀楼') || b.name.includes('甲秀樓') || b.id === 'landmark/jiaxiulou') {
        this.buildJiaxiuPavilion(b);
        continue;
      }

      // 2) 魔鬼精雕翠微園古建群與涵碧亭（翠微閣、拱南閣、龍門書院、山門、涵碧亭）
      if (b.category === 'heritage') {
        this.buildHeritagePavilion(b);
        continue;
      }

      const shape = ringToShape(b.ring);
      if (!shape) continue;

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: b.height,
        bevelEnabled: false,
        curveSegments: 1
      });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0.45, 0);
      geo.computeVertexNormals();
      normalizeExtrudeUV(geo, b.height);

      const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
      // 中高層商辦與住宅分配至 5 種不同風格外觀（青藍玻璃幕牆、香檳金、淺米石材、深炭灰、暖陶灰）
      const useVariant = (b.category === 'office' || b.category === 'residential' || b.category === 'landmark') && b.height >= 22;
      const bucketKey = useVariant ? `highrise-${idx % HIGHRISE_VARIANTS.length}` : b.category;
      wallBuckets.get(bucketKey)!.push(nonIndexed);

      const [fw, fd] = b.footprint;
      // 建築底部接觸 AO
      const aoPlane = new THREE.PlaneGeometry(fw + 2.4, fd + 2.4);
      aoPlane.rotateX(-Math.PI / 2);
      aoPlane.rotateY(-b.angle);
      aoPlane.translate(b.centroid[0], 0.47, b.centroid[1]);
      aoGeos.push(aoPlane.toNonIndexed());

      if (b.roofStyle === 'gable') {
        // 貼近貴陽真實城市風貌：約 40% 改為現代淺灰平頂＋女兒牆，其餘為黛青灰瓦／暖灰褐瓦斜頂，僅少量暗陶點綴
        if (idx % 10 < 4) {
          const cap = new THREE.ShapeGeometry(shape);
          cap.rotateX(-Math.PI / 2);
          cap.translate(0, b.height + 0.52, 0);
          flatRoofGeos.push(cap.toNonIndexed());

          const pH = 0.85;
          const pGeo = new THREE.BoxGeometry(fw * 0.96, pH, fd * 0.96);
          pGeo.rotateY(-b.angle);
          pGeo.translate(b.centroid[0], b.height + pH * 0.5 + 0.42, b.centroid[1]);
          parapetGeos.push(pGeo.toNonIndexed());
        } else {
          const ridgeH = Math.min(3.8, Math.max(2.0, fd * 0.26));
          const roofGeo = createGableRoofGeometry(fw, fd, ridgeH);
          roofGeo.rotateY(-b.angle);
          roofGeo.translate(b.centroid[0], b.height + 0.42, b.centroid[1]);
          const bucket = idx % 10;
          if (bucket === 9) gableRoofsC.push(roofGeo); // 約 10% 低飽和暗陶瓦點綴
          else if (bucket >= 7) gableRoofsB.push(roofGeo); // 約 20% 暖灰褐瓦
          else gableRoofsA.push(roofGeo); // 約 30% 貴陽黔中黛青灰瓦

          const ridge = new THREE.BoxGeometry(fw * 1.04, 0.4, 0.5);
          ridge.rotateY(-b.angle);
          ridge.translate(b.centroid[0], b.height + ridgeH + 0.46, b.centroid[1]);
          ridgeBeams.push(ridge.toNonIndexed());
        }
      } else {
        // 所有非斜頂建築（不論高度與多邊形輪廓）皆鋪設真實淺灰混凝土平屋頂蓋板，徹底杜絕房頂出現窗戶貼圖
        const cap = new THREE.ShapeGeometry(shape);
        cap.rotateX(-Math.PI / 2);
        cap.translate(0, b.height + 0.52, 0);
        flatRoofGeos.push(cap.toNonIndexed());

        if (b.height >= 24) {
          // 現代樓宇屋頂女兒牆與雙層設備機房
          const pH = 1.4;
          const pGeo = new THREE.BoxGeometry(fw * 0.96, pH, fd * 0.96);
          pGeo.rotateY(-b.angle);
          pGeo.translate(b.centroid[0], b.height + pH * 0.5 + 0.4, b.centroid[1]);
          parapetGeos.push(pGeo.toNonIndexed());

          const boxW = Math.max(4, fw * 0.44);
          const boxD = Math.max(4, fd * 0.4);
          const boxH = Math.min(6, b.height * 0.065);
          const hvac = new THREE.BoxGeometry(boxW, boxH, boxD);
          hvac.rotateY(-b.angle);
          hvac.translate(b.centroid[0], b.height + pH + boxH * 0.5 + 0.35, b.centroid[1]);
          hvacGeos.push(hvac.toNonIndexed());
        }
      }
    }

    for (const [cat, geos] of wallBuckets.entries()) {
      if (geos.length === 0) continue;
      const merged = mergeGeometries(geos, false);
      if (merged) {
        const mesh = new THREE.Mesh(merged, this.facadeMaterials.get(cat)!);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      geos.forEach((g) => g.dispose());
    }

    // 合併所有平屋頂純淨混凝土蓋板（無窗戶貼圖）
    if (flatRoofGeos.length > 0) {
      const m = mergeGeometries(flatRoofGeos, false);
      if (m) {
        const mesh = new THREE.Mesh(
          m,
          new THREE.MeshStandardMaterial({ color: 0xbcc3ca, roughness: 0.9, metalness: 0.04 })
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      flatRoofGeos.forEach((g) => g.dispose());
    }

    // 貼合貴陽老城真實屋頂色調：黔中黛青灰瓦、暖灰褐瓦與極少量低飽和暗陶點綴
    const roofSets: [THREE.BufferGeometry[], number][] = [
      [gableRoofsA, 0x4b555f], // 黛青灰瓦（主調）
      [gableRoofsB, 0x766c63], // 暖灰褐瓦
      [gableRoofsC, 0x8f594c]  // 低飽和暗陶瓦（少量點綴）
    ];
    for (const [geos, color] of roofSets) {
      if (geos.length === 0) continue;
      const m = mergeGeometries(geos, false);
      if (m) {
        const mesh = new THREE.Mesh(m, new THREE.MeshStandardMaterial({ color, roughness: 0.87, metalness: 0.03 }));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      geos.forEach((g) => g.dispose());
    }

    if (ridgeBeams.length > 0) {
      const m = mergeGeometries(ridgeBeams, false);
      if (m) this.group.add(new THREE.Mesh(m, new THREE.MeshStandardMaterial({ color: 0xd9d2c7, roughness: 0.9 })));
      ridgeBeams.forEach((g) => g.dispose());
    }

    if (parapetGeos.length > 0) {
      const m = mergeGeometries(parapetGeos, false);
      if (m) {
        const mesh = new THREE.Mesh(m, new THREE.MeshStandardMaterial({ color: 0xb4bcc4, roughness: 0.82 }));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      parapetGeos.forEach((g) => g.dispose());
    }

    if (hvacGeos.length > 0) {
      const m = mergeGeometries(hvacGeos, false);
      if (m) {
        const mesh = new THREE.Mesh(m, new THREE.MeshStandardMaterial({ color: 0x959ea6, roughness: 0.85 }));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      hvacGeos.forEach((g) => g.dispose());
    }

    if (aoGeos.length > 0) {
      const m = mergeGeometries(aoGeos, false);
      if (m) {
        const aoMat = new THREE.MeshBasicMaterial({
          color: 0x161d26,
          transparent: true,
          opacity: 0.25,
          depthWrite: false
        });
        this.group.add(new THREE.Mesh(m, aoMat));
      }
      aoGeos.forEach((g) => g.dispose());
    }

    const groundPicker = new THREE.Mesh(
      new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    groundPicker.position.y = 1;
    groundPicker.userData = { kind: 'building-picker' };
    this.group.add(groundPicker);
    this.pickables.push(groundPicker);
  }

  /**
   * 魔鬼精雕：貴陽甲秀樓（三層三檐四角攢尖曲線飛檐古樓）
   * 含天然鰲磯巨石、雙層漢白玉望柱欄杆石台、三層 36 根朱紅圓柱廊、
   * 彩繪斗拱層、曲線翹角黛青飛檐、檐角紅燈籠、「甲秀樓」金字匾額與鎏金寶頂
   */
  private buildJiaxiuPavilion(b: BuildingData): void {
    const [cx, cz] = b.centroid;
    const pavilion = new THREE.Group();
    pavilion.position.set(cx, 0.4, cz);
    pavilion.rotation.y = -b.angle;

    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b7073, roughness: 0.95 });
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.82 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xa62a22, roughness: 0.62 });
    const woodRailMat = new THREE.MeshStandardMaterial({ color: 0x7d231c, roughness: 0.72 });
    const dougongMat = new THREE.MeshStandardMaterial({ color: 0x2d5952, roughness: 0.75 });
    const roofTileMat = new THREE.MeshStandardMaterial({
      color: 0x2f3b44,
      roughness: 0.68,
      metalness: 0.14
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe8c166,
      emissive: new THREE.Color(0xffca66),
      emissiveIntensity: 0.3,
      roughness: 0.32,
      metalness: 0.72
    });

    // 1. 水中天然鰲磯巨石簇
    const rockSpecs: [number, number, number, number][] = [
      [0, 1.0, 0, 13.5],
      [-8, 0.7, 5, 7.5],
      [9, 0.8, -4, 8.0],
      [-5, 0.6, -8, 6.8],
      [7, 0.6, 7, 6.4]
    ];
    for (const [rx, ry, rz, rad] of rockSpecs) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), rockMat);
      rock.scale.set(1.25, 0.32, 1.05);
      rock.position.set(rx, ry, rz);
      rock.castShadow = true;
      rock.receiveShadow = true;
      pavilion.add(rock);
    }

    // 2. 雙層漢白玉石台與四面望柱雕欄
    const plinth1 = new THREE.Mesh(new THREE.BoxGeometry(22, 2.2, 18), marbleMat);
    plinth1.position.y = 2.6;
    plinth1.castShadow = true;
    plinth1.receiveShadow = true;
    pavilion.add(plinth1);

    const plinth2 = new THREE.Mesh(new THREE.BoxGeometry(18.5, 1.4, 15), marbleMat);
    plinth2.position.y = 4.4;
    plinth2.castShadow = true;
    plinth2.receiveShadow = true;
    pavilion.add(plinth2);

    // 漢白玉望柱欄杆（沿第一層石台四邊）
    const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 1.35, 6);
    const railH = 4.35;
    for (let x = -10.2; x <= 10.2; x += 2.55) {
      for (const z of [-8.4, 8.4]) {
        const post = new THREE.Mesh(postGeo, marbleMat);
        post.position.set(x, railH, z);
        pavilion.add(post);
      }
    }
    for (let z = -6.0; z <= 6.0; z += 2.4) {
      for (const x of [-10.4, 10.4]) {
        const post = new THREE.Mesh(postGeo, marbleMat);
        post.position.set(x, railH, z);
        pavilion.add(post);
      }
    }
    // 四邊白石扶手橫梁
    const railFB = new THREE.BoxGeometry(21.0, 0.24, 0.26);
    const railLR = new THREE.BoxGeometry(0.26, 0.24, 17.0);
    for (const z of [-8.4, 8.4]) {
      const bar = new THREE.Mesh(railFB, marbleMat);
      bar.position.set(0, 4.75, z);
      pavilion.add(bar);
    }
    for (const x of [-10.4, 10.4]) {
      const bar = new THREE.Mesh(railLR, marbleMat);
      bar.position.set(x, 4.75, 0);
      pavilion.add(bar);
    }

    // 3. 三層三檐朱紅柱廊＋斗拱＋曲線翹角飛檐＋紅燈籠
    const tiers = [
      { y: 5.1, coreW: 13.6, coreD: 11.2, colW: 15.8, colD: 13.2, h: 5.2, roofW: 22.8, roofD: 19.6, roofH: 3.4, lift: 1.55 },
      { y: 12.2, coreW: 10.4, coreD: 8.6, colW: 12.4, colD: 10.4, h: 4.5, roofW: 18.6, roofD: 16.0, roofH: 3.1, lift: 1.45 },
      { y: 18.5, coreW: 7.4, coreD: 6.2, colW: 9.2, colD: 7.8, h: 3.8, roofW: 14.8, roofD: 12.8, roofH: 4.2, lift: 1.65 }
    ];

    const lanternGeo = new THREE.SphereGeometry(0.42, 8, 8);
    lanternGeo.scale(0.85, 1.25, 0.85);

    tiers.forEach((t, ti) => {
      // 內退雕花格柵主體核心（夜間透出暖黃燈火）
      const core = new THREE.Mesh(new THREE.BoxGeometry(t.coreW, t.h, t.coreD), this.heritageWallMat);
      core.position.y = t.y + t.h * 0.5;
      core.castShadow = true;
      core.receiveShadow = true;
      pavilion.add(core);

      // 每層 12 根朱紅圓柱
      const colGeo = new THREE.CylinderGeometry(0.28, 0.32, t.h, 8);
      const hx = t.colW * 0.5;
      const hz = t.colD * 0.5;
      const colPts: [number, number][] = [
        [-hx, -hz], [-hx * 0.35, -hz], [hx * 0.35, -hz], [hx, -hz],
        [-hx, hz], [-hx * 0.35, hz], [hx * 0.35, hz], [hx, hz],
        [-hx, -hz * 0.35], [-hx, hz * 0.35],
        [hx, -hz * 0.35], [hx, hz * 0.35]
      ];
      for (const [px, pz] of colPts) {
        const col = new THREE.Mesh(colGeo, pillarMat);
        col.position.set(px, t.y + t.h * 0.5, pz);
        col.castShadow = true;
        pavilion.add(col);
      }

      // 二三層回廊紅漆木欄杆
      if (ti > 0) {
        const balcony = new THREE.Mesh(new THREE.BoxGeometry(t.colW + 0.6, 0.85, t.colD + 0.6), woodRailMat);
        balcony.position.y = t.y + 0.45;
        pavilion.add(balcony);
      }

      // 青綠彩繪斗拱托層
      const dougong = new THREE.Mesh(new THREE.BoxGeometry(t.colW + 0.9, 0.72, t.colD + 0.9), dougongMat);
      dougong.position.y = t.y + t.h + 0.25;
      pavilion.add(dougong);

      // 夜間檐下暖金洗牆光帶
      const glow = new THREE.Mesh(new THREE.BoxGeometry(t.colW + 0.5, 0.38, t.colD + 0.5), this.crownGlowMat);
      glow.position.y = t.y + t.h - 0.12;
      pavilion.add(glow);

      // 曲線舉折四角翹角飛檐
      const roofGeo = createCurvedChineseRoofGeometry(
        t.roofW,
        t.roofD,
        t.roofH,
        ti === 2 ? 0.04 : 0.42,
        t.lift
      );
      const roof = new THREE.Mesh(roofGeo, roofTileMat);
      roof.position.y = t.y + t.h + 0.45;
      roof.castShadow = true;
      roof.receiveShadow = true;
      pavilion.add(roof);

      // 四角檐下懸掛微縮紅燈籠
      const lx = t.roofW * 0.48;
      const lz = t.roofD * 0.48;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const lantern = new THREE.Mesh(lanternGeo, this.lanternGlowMat);
          lantern.position.set(sx * lx, t.y + t.h + 0.45, sz * lz);
          pavilion.add(lantern);
        }
      }
    });

    // 4. 一層正南面懸掛「甲秀樓」黑底金字匾額
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 1.65),
      new THREE.MeshBasicMaterial({ map: createPlaqueTexture() })
    );
    plaque.position.set(0, 9.5, 7.15);
    pavilion.add(plaque);
    const plaqueBack = plaque.clone();
    plaqueBack.rotation.y = Math.PI;
    plaqueBack.position.set(0, 9.5, -7.15);
    pavilion.add(plaqueBack);

    // 5. 攢尖鎏金葫蘆寶頂
    const finialBase = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.9, 0.9, 8), goldMat);
    finialBase.position.y = 26.9;
    const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 10), goldMat);
    finialOrb.position.y = 27.8;
    const finialSpire = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.8, 8), goldMat);
    finialSpire.position.y = 29.1;
    pavilion.add(finialBase, finialOrb, finialSpire);

    this.group.add(pavilion);
  }

  /** 翠微園古建群（翠微閣、拱南閣、龍門書院、山門、涵碧亭）精細曲線飛檐古建 */
  private buildHeritagePavilion(b: BuildingData): void {
    const [cx, cz] = b.centroid;
    const [fw, fd] = b.footprint;
    const isSmallPavilion = b.name.includes('亭') || b.area < 75;

    const grp = new THREE.Group();
    grp.position.set(cx, 0.45, cz);
    grp.rotation.y = -b.angle;

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xded9ce, roughness: 0.86 });
    const whiteWallMat = new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.88 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x992a22, roughness: 0.65 });
    const tileMat = new THREE.MeshStandardMaterial({ color: 0x35404a, roughness: 0.72, metalness: 0.1 });

    // 白石台基
    const baseH = isSmallPavilion ? 1.4 : 1.8;
    const base = new THREE.Mesh(new THREE.BoxGeometry(fw + 2.2, baseH, fd + 2.2), stoneMat);
    base.position.y = baseH * 0.5;
    base.castShadow = true;
    base.receiveShadow = true;
    grp.add(base);

    const levels = isSmallPavilion ? 1 : Math.min(2, Math.max(1, b.levels - 1));
    let currY = baseH;
    for (let lv = 0; lv < levels; lv++) {
      const shrink = 1 - lv * 0.22;
      const w = fw * shrink;
      const d = fd * shrink;
      const h = isSmallPavilion ? 4.2 : 4.4;

      if (!isSmallPavilion) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, h, d * 0.88), lv === 0 ? whiteWallMat : this.heritageWallMat);
        body.position.y = currY + h * 0.5;
        body.castShadow = true;
        body.receiveShadow = true;
        grp.add(body);
      }

      // 四角朱紅柱
      const colGeo = new THREE.CylinderGeometry(0.24, 0.28, h, 6);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const col = new THREE.Mesh(colGeo, pillarMat);
          col.position.set(sx * w * 0.46, currY + h * 0.5, sz * d * 0.46);
          grp.add(col);
        }
      }

      // 曲線飛檐屋頂
      const roofH = isSmallPavilion ? 3.2 : lv === levels - 1 ? 3.4 : 2.1;
      const roofGeo = createCurvedChineseRoofGeometry(
        w * 1.32,
        d * 1.32,
        roofH,
        lv === levels - 1 ? 0.08 : 0.45,
        1.15
      );
      const roof = new THREE.Mesh(roofGeo, tileMat);
      roof.position.y = currY + h;
      roof.castShadow = true;
      roof.receiveShadow = true;
      grp.add(roof);

      currY += h + (lv < levels - 1 ? 1.5 : 0);
    }

    this.group.add(grp);
  }

  public findBuildingAt(x: number, z: number): BuildingData | null {
    let best: BuildingData | null = null;
    let bestDist = 26;
    for (const b of this.buildingList) {
      const d = Math.hypot(b.centroid[0] - x, b.centroid[1] - z);
      const hitRadius = Math.max(10, Math.sqrt(b.area) * 0.72);
      if (d < hitRadius && d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  public setSelected(buildingId: string | null): void {
    if (this.selectionOutline) {
      this.group.remove(this.selectionOutline);
      this.selectionOutline.geometry.dispose();
      (this.selectionOutline.material as THREE.Material).dispose();
      this.selectionOutline = null;
    }

    if (!buildingId) return;
    const b = this.buildingList.find((item) => item.id === buildingId);
    if (!b) return;

    const isJiaxiu = b.name.includes('甲秀楼') || b.name.includes('甲秀樓');
    const [fw, fd] = isJiaxiu ? [24, 20] : b.footprint;
    const boxH = isJiaxiu ? 30 : b.height + 2.5;
    const box = new THREE.BoxGeometry(fw + 1.6, boxH, fd + 1.6);
    const edges = new THREE.EdgesGeometry(box);
    const mat = new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9 });
    const outline = new THREE.LineSegments(edges, mat);
    outline.position.set(b.centroid[0], boxH * 0.5 + 0.6, b.centroid[1]);
    outline.rotation.y = -b.angle;
    this.selectionOutline = outline;
    this.group.add(outline);
  }

  public update(atmo: AtmosphereState): void {
    const lit = THREE.MathUtils.clamp(atmo.nightFactor * 1.15 + atmo.duskFactor * 0.35, 0, 1.25);
    this.facadeMaterials.forEach((mat, cat) => {
      const mult = cat === 'heritage' ? 1.15 : cat === 'shophouse' ? 0.95 : 1.1;
      mat.emissiveIntensity = lit * mult;
    });
    this.crownGlowMat.opacity = THREE.MathUtils.clamp(atmo.nightFactor * 0.92 + atmo.duskFactor * 0.4, 0, 0.95);
    this.lanternGlowMat.color.setHex(atmo.nightFactor > 0.3 ? 0xff6b3d : 0xc93524);
  }
}
