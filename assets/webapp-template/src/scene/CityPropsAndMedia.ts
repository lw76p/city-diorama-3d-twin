import * as THREE from 'three';
import type { WaterData } from '../types';
import type { AtmosphereState } from './Atmosphere';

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

export interface LedScreenInfo {
  id: string;
  title: string;
  subtitle: string;
  position: [number, number, number];
  rotationY: number;
  width: number;
  height: number;
}

export interface ConvenienceStoreInfo {
  id: string;
  name: string;
  brandColor: number;
  accentColor: number;
  position: [number, number, number];
  rotationY: number;
  note: string;
}

// 均經全場景空間淨空檢測（離水體>=6m、離建築>=12m、離機動車道>=2m），絕不穿大樓、絕不落水
const LED_SCREENS: LedScreenInfo[] = [
  {
    id: 'led-jiaxiu',
    title: '甲秀樓 · 爽爽貴陽文化大屏',
    subtitle: '點擊觀看貴陽甲秀樓 360° 晝夜微縮宣傳影片',
    position: [-46.3, 12.5, -53.1],
    rotationY: 0.38,
    width: 18,
    height: 10.5
  },
  {
    id: 'led-dananmen',
    title: '大南門環島 · 裸眼 3D 城市大屏',
    subtitle: '點擊觀看貴陽老城夜景與軌道 1 號線展示影片',
    position: [-321.3, 13.5, 1.9],
    rotationY: -0.65,
    width: 21,
    height: 12
  },
  {
    id: 'led-csg',
    title: '南方電網廣場 · 智慧能源大屏',
    subtitle: '點擊觀看南明河數位孿生即時展示影片',
    position: [-120.5, 13.0, -6.1],
    rotationY: 0.25,
    width: 19,
    height: 11
  }
];

const STORES: ConvenienceStoreInfo[] = [
  {
    id: 'store-jiaxiu-north',
    name: '甲秀 24H 便利店',
    brandColor: 0x2e8b57,
    accentColor: 0xf97316,
    position: [-55.0, 0.55, -77.0],
    rotationY: 0.28,
    note: '位於浮玉橋北岸入口旁，提供貴陽冰粉、刺梨飲品與夜間便民補給。'
  },
  {
    id: 'store-cuiwei',
    name: '翠微茶飲便利屋',
    brandColor: 0x2563eb,
    accentColor: 0x38bdf8,
    position: [42.6, 0.55, 39.9],
    rotationY: -0.35,
    note: '位於翠微園山門側畔，提供現沖貴州綠茶、旅遊文創與輕食。'
  },
  {
    id: 'store-fuyu-west',
    name: '南明河畔文創便利店',
    brandColor: 0xd97706,
    accentColor: 0xfef3c7,
    position: [-98.5, 0.55, 55.4],
    rotationY: 0.52,
    note: '緊鄰南明河南岸濱河步道，供應手繪明信片、雨傘租借與熱飲。'
  }
];

const NEON_SIGNS: { text: string; color: string; bg: string; pos: [number, number, number]; rotY: number; w: number; h: number }[] = [
  { text: '爽爽貴陽', color: '#38bdf8', bg: '#0b192c', pos: [-82, 16, -24], rotY: 0.35, w: 12, h: 4.2 },
  { text: '甲秀夜景', color: '#fbbf24', bg: '#1e130c', pos: [42, 18, -18], rotY: -0.5, w: 11, h: 4.0 },
  { text: '酸湯魚', color: '#fb7185', bg: '#230d14', pos: [-110, 14, 48], rotY: 0.15, w: 10, h: 3.8 },
  { text: '絲娃娃', color: '#34d399', bg: '#0c2019', pos: [72, 15, 42], rotY: -0.7, w: 9.5, h: 3.6 },
  { text: '老城夜市', color: '#f97316', bg: '#22120a', pos: [-165, 19, 86], rotY: 0.45, w: 12, h: 4.2 },
  { text: '南明文創', color: '#c084fc', bg: '#1b1029', pos: [95, 22, -62], rotY: -0.35, w: 11.5, h: 4.0 },
  { text: '24H 咖啡', color: '#fde68a', bg: '#1a150e', pos: [-198, 24, -18], rotY: 0.85, w: 10, h: 3.6 },
  { text: '貴陽精釀', color: '#22d3ee', bg: '#0b1d26', pos: [128, 28, 12], rotY: -1.1, w: 11, h: 3.8 },
  { text: '大南門商圈', color: '#f472b6', bg: '#240f1d', pos: [-265, 32, -88], rotY: -0.3, w: 14, h: 4.5 },
  { text: '腸旺麵老店', color: '#fb923c', bg: '#241209', pos: [-42, 15, 92], rotY: 0.2, w: 11, h: 3.8 },
  { text: '濱河茶社', color: '#4ade80', bg: '#0c2214', pos: [148, 19, 84], rotY: -0.6, w: 10.5, h: 3.8 },
  { text: '貴州印象', color: '#60a5fa', bg: '#0c182c', pos: [-135, 36, -185], rotY: 0.1, w: 14, h: 4.6 },
  { text: '青雲市集風', color: '#facc15', bg: '#211909', pos: [65, 26, -155], rotY: -0.4, w: 13, h: 4.2 },
  { text: '山城夜話', color: '#e879f9', bg: '#220f26', pos: [-220, 28, 145], rotY: 0.55, w: 12, h: 4.0 }
];

function createNeonTexture(text: string, color: string, bg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 180;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 180);

  // 霓虹外框
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.strokeRect(14, 14, 484, 152);

  // 霓虹發光文字
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = color;
  ctx.shadowBlur = 22;
  ctx.font = 'bold 74px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 94);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStoreFrontTexture(name: string, brandHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const hexStr = '#' + brandHex.toString(16).padStart(6, '0');

  // 白牆底
  ctx.fillStyle = '#f1ede6';
  ctx.fillRect(0, 0, 512, 256);

  // 上方品牌燈箱招牌帶
  ctx.fillStyle = hexStr;
  ctx.fillRect(0, 0, 512, 74);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 74, 512, 8);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(0, 82, 512, 6);

  // 招牌文字
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 256, 38);

  // 大片落地玻璃櫥窗與室內貨架剪影
  ctx.fillStyle = '#2c3d4f';
  ctx.fillRect(24, 106, 320, 136);
  ctx.fillStyle = '#fde68a';
  ctx.globalAlpha = 0.32;
  ctx.fillRect(30, 112, 308, 124);
  ctx.globalAlpha = 1;
  // 貨架層線
  ctx.fillStyle = '#64748b';
  ctx.fillRect(34, 148, 300, 5);
  ctx.fillRect(34, 184, 300, 5);
  ctx.fillRect(34, 218, 300, 5);

  // 自動感應玻璃門
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(366, 106, 118, 150);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(368, 108, 114, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CityPropsAndMedia {
  public readonly group = new THREE.Group();
  public readonly pickables: THREE.Object3D[] = [];

  private readonly neonMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly storeWindowMats: THREE.MeshStandardMaterial[] = [];
  private readonly ledCanvas: HTMLCanvasElement;
  private readonly ledCtx: CanvasRenderingContext2D;
  private readonly ledTexture: THREE.CanvasTexture;
  private readonly ledMat: THREE.MeshBasicMaterial;
  private ledFrameAccum = 0;

  constructor(waters: WaterData[] = []) {
    // 1. 建立即時動態 LED 顯示屏畫布紋理（可點擊播放完整影片）
    this.ledCanvas = document.createElement('canvas');
    this.ledCanvas.width = 512;
    this.ledCanvas.height = 288;
    this.ledCtx = this.ledCanvas.getContext('2d')!;
    this.ledTexture = new THREE.CanvasTexture(this.ledCanvas);
    this.ledTexture.colorSpace = THREE.SRGBColorSpace;
    this.ledMat = new THREE.MeshBasicMaterial({ map: this.ledTexture });

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e252e, roughness: 0.5, metalness: 0.65 });
    const standMat = new THREE.MeshStandardMaterial({ color: 0x333c47, roughness: 0.6, metalness: 0.5 });

    for (const screen of LED_SCREENS) {
      const grp = new THREE.Group();
      grp.position.set(...screen.position);
      grp.rotation.y = screen.rotationY;

      // 金屬邊框外殼
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(screen.width + 1.2, screen.height + 1.2, 1.1), frameMat);
      bezel.castShadow = true;
      grp.add(bezel);

      // 雙柱支撐架（接地）
      const legH = Math.max(4, screen.position[1] - screen.height * 0.5);
      for (const sx of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, legH, 8), standMat);
        leg.position.set(sx * (screen.width * 0.34), -screen.height * 0.5 - legH * 0.5, 0);
        grp.add(leg);
      }

      // 前後 LED 發光螢幕面（點擊可播放影片）
      const front = new THREE.Mesh(new THREE.PlaneGeometry(screen.width, screen.height), this.ledMat);
      front.position.z = 0.62;
      front.userData = { kind: 'led-screen', screen };
      grp.add(front);
      this.pickables.push(front);

      const back = new THREE.Mesh(new THREE.PlaneGeometry(screen.width, screen.height), this.ledMat);
      back.rotation.y = Math.PI;
      back.position.z = -0.62;
      back.userData = { kind: 'led-screen', screen };
      grp.add(back);
      this.pickables.push(back);

      this.group.add(grp);
    }

    // 2. 城市夜景霓虹燈廣告牌（白天低調招牌，黃昏／夜晚霓虹亮起；自動跳過落入河面的點位）
    for (const sign of NEON_SIGNS) {
      if (isPointInWaters(sign.pos[0], sign.pos[2], waters)) continue;
      const tex = createNeonTexture(sign.text, sign.color, sign.bg);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: new THREE.Color(sign.color),
        emissiveMap: tex,
        emissiveIntensity: 0.15,
        roughness: 0.45,
        metalness: 0.2
      });
      this.neonMaterials.push(mat);

      const grp = new THREE.Group();
      grp.position.set(...sign.pos);
      grp.rotation.y = sign.rotY;

      const box = new THREE.Mesh(new THREE.BoxGeometry(sign.w, sign.h, 0.6), [
        frameMat,
        frameMat,
        frameMat,
        frameMat,
        mat,
        mat
      ]);
      box.castShadow = true;
      grp.add(box);

      // 底部金屬支架
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.2, 6), standMat);
      pole.position.y = -sign.h * 0.5 - 1.5;
      grp.add(pole);

      this.group.add(grp);
    }

    // 3. 景區周邊 3 間精緻便利店／文創小店建築
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78 });
    const awningMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 });

    for (const store of STORES) {
      const grp = new THREE.Group();
      grp.position.set(...store.position);
      grp.rotation.y = store.rotationY;

      const frontTex = createStoreFrontTexture(store.name, store.brandColor);
      const frontMat = new THREE.MeshStandardMaterial({
        map: frontTex,
        emissive: new THREE.Color(0xffe4a8),
        emissiveMap: frontTex,
        emissiveIntensity: 0.08,
        roughness: 0.55
      });
      this.storeWindowMats.push(frontMat);

      const sideWallMat = new THREE.MeshStandardMaterial({ color: 0xebe7df, roughness: 0.85 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.6, 7.2), [
        sideWallMat,
        sideWallMat,
        roofMat,
        roofMat,
        frontMat,
        sideWallMat
      ]);
      body.position.y = 2.3;
      body.castShadow = true;
      body.receiveShadow = true;
      body.userData = { kind: 'store', store };
      grp.add(body);
      this.pickables.push(body);

      // 店前遮雨棚
      const awning = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.25, 1.6), awningMat);
      awning.position.set(0, 3.15, 4.25);
      awning.rotation.x = 0.22;
      grp.add(awning);

      // 屋頂空調外機與發光立式小燈箱
      const ac = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.1, 1.3), standMat);
      ac.position.set(-2.8, 5.15, -1.2);
      grp.add(ac);

      const signBanner = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 2.2, 1.1),
        new THREE.MeshBasicMaterial({ color: store.brandColor })
      );
      signBanner.position.set(5.6, 3.4, 2.2);
      grp.add(signBanner);

      this.group.add(grp);
    }

    this.drawLedFrame(0);
  }

  private drawLedFrame(t: number): void {
    const ctx = this.ledCtx;
    const w = this.ledCanvas.width;
    const h = this.ledCanvas.height;

    // 動態漸變背景（貴陽山水藍紫→暮霞金流動）
    const shift = Math.sin(t * 0.6) * 0.5 + 0.5;
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, shift > 0.5 ? '#0f294a' : '#1b1d45');
    grad.addColorStop(0.55, '#1d5b79');
    grad.addColorStop(1, '#c96f46');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 動態波光水紋曲線
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.42)';
    ctx.lineWidth = 3;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const y = 210 + k * 18 + Math.sin(x * 0.02 + t * (2.2 + k * 0.5) + k) * 9;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 輪播宣傳主標題
    const slides = [
      { tag: 'GUIYANG · 貴陽數位孿生', title: '爽爽貴陽 · 甲秀樓', sub: '點擊螢幕觀看 360° 晝夜全景宣傳影片 ▶' },
      { tag: 'NANMING RIVER · 1 KM²', title: '流光溢彩 · 南明河畔', sub: '點擊螢幕開啟大屏劇院模式 ▶' }
    ];
    const slide = slides[Math.floor(t / 4.5) % slides.length];

    ctx.fillStyle = 'rgba(125, 211, 252, 0.95)';
    ctx.font = 'bold 20px "JetBrains Mono", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(slide.tag, w * 0.5, 72);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px "PingFang TC", "Noto Sans TC", sans-serif';
    ctx.fillText(slide.title, w * 0.5, 134);

    // 播放膠囊提示
    ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
    ctx.fillRect(w * 0.5 - 190, 166, 380, 38);
    ctx.fillStyle = '#fde68a';
    ctx.font = '600 18px "PingFang TC", sans-serif';
    ctx.fillText(slide.sub, w * 0.5, 191);

    // 底部進度條
    const prog = (t % 9) / 9;
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(36, h - 22, w - 72, 5);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(36, h - 22, (w - 72) * prog, 5);

    this.ledTexture.needsUpdate = true;
  }

  public update(dt: number, elapsed: number, atmo: AtmosphereState): void {
    // 霓虹廣告牌與便利店櫥窗在黃昏／夜晚自動增強發光
    const neonPower = THREE.MathUtils.clamp(0.18 + atmo.nightFactor * 1.45 + atmo.duskFactor * 0.65, 0.18, 1.65);
    for (const mat of this.neonMaterials) {
      mat.emissiveIntensity = neonPower;
    }

    const storeGlow = THREE.MathUtils.clamp(0.08 + atmo.nightFactor * 0.85 + atmo.duskFactor * 0.35, 0.08, 0.95);
    for (const mat of this.storeWindowMats) {
      mat.emissiveIntensity = storeGlow;
    }

    // 約 15 fps 更新 LED 顯示屏動態宣傳畫面，節省 CPU 同時流暢生動
    this.ledFrameAccum += dt;
    if (this.ledFrameAccum >= 0.066) {
      this.ledFrameAccum = 0;
      this.drawLedFrame(elapsed);
    }
  }
}
