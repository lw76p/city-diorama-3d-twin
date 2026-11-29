import * as THREE from 'three';
import type { AtmosphereState } from './Atmosphere';

export interface NpcProfile {
  id: string;
  name: string;
  role: string;
  avatarColor: string;
  waypoints: [number, number][];
  y: number;
  speed: number;
  dayLines: string[];
  nightLines: string[];
  rainLines: string[];
}

interface NpcRuntime {
  profile: NpcProfile;
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  umbrella: THREE.Group;
  segIdx: number;
  segT: number;
  forward: boolean;
  bubbleEl: HTMLButtonElement;
  quoteIndex: number;
  quoteTimer: number;
  worldPos: THREE.Vector3;
}

// 所有 NPC 路線均經真實 OSM 水體與橋樑檢核：小黔走浮玉橋石板橋面，其餘 5 位 100% 走陸地步道絕不落水
const NPC_PROFILES: NpcProfile[] = [
  {
    id: 'hanfu-girl',
    name: '小黔',
    role: '漢服旅拍女孩',
    avatarColor: '#e06b74',
    waypoints: [
      [-30.8, -56.5],
      [-15.9, -29.1],
      [-2.0, -13.6]
    ],
    y: 3.55,
    speed: 1.9,
    dayLines: ['浮玉橋配甲秀樓，隨便一拍都是古風大片！', '微風吹過南明河，裙擺飄起來了～'],
    nightLines: ['甲秀樓亮燈了，紅燈籠倒映在河面太美啦！', '晚上在浮玉橋拍漢服夜景超有氛圍！'],
    rainLines: ['撐著油紙傘走過浮玉橋，很有煙雨貴陽的味道。']
  },
  {
    id: 'photographer',
    name: '周師傅',
    role: '老城攝影師',
    avatarColor: '#5b8fb9',
    waypoints: [
      [-117.8, -84.7],
      [-109.9, -83.9],
      [-90.6, -82.1],
      [-54.4, -78.8]
    ],
    y: 0.62,
    speed: 2.1,
    dayLines: ['這個角度剛好把浮玉橋和甲秀樓一起收進鏡頭。', '清透的南明河水配紅頂老城，層次感十足！'],
    nightLines: ['等一下，這條西湖路的車流光軌快門剛剛好！', '長曝光拍出來的流光溢彩真叫人著迷。'],
    rainLines: ['雨天柏油路反光最出片，把相機護好繼續拍！']
  },
  {
    id: 'snack-granny',
    name: '林阿婆',
    role: '絲娃娃攤主',
    avatarColor: '#d49a57',
    waypoints: [
      [28.5, 34.0],
      [38.0, 44.0],
      [48.5, 55.0],
      [35.0, 52.0]
    ],
    y: 0.62,
    speed: 1.5,
    dayLines: ['現捲的貴陽絲娃娃，加點脆哨和折耳根蘸水才地道！', '逛完甲秀樓來碗冰粉解解暑吧～'],
    nightLines: ['夜市人多起來了，豆腐圓子剛炸好還冒熱氣呢！', '老貴陽的煙火氣都在南明河畔這一帶。'],
    rainLines: ['下雨天來碗熱騰騰的腸旺麵最暖胃了。']
  },
  {
    id: 'delivery-rider',
    name: '阿傑',
    role: '黃衣外送小哥',
    avatarColor: '#eab308',
    waypoints: [
      [101.0, -21.0],
      [90.0, -32.0],
      [69.0, -50.0],
      [31.0, -78.0],
      [21.0, -83.0]
    ],
    y: 0.62,
    speed: 3.6,
    dayLines: ['酸湯魚外賣馬上送到，前面路口小心避讓！', '貴陽老城每條巷子我都熟得很！'],
    nightLines: ['晚高峰訂單滿滿，跟著流光車河一路往前衝！', '剛送完一單凱賓斯基附近的宵夜～'],
    rainLines: ['下雨路滑，穿好雨衣穩穩送達！']
  },
  {
    id: 'painter',
    name: '蘇老師',
    role: '建築寫生畫家',
    avatarColor: '#7c6fa8',
    waypoints: [
      [52.0, 62.0],
      [62.0, 70.0],
      [70.0, 62.0],
      [56.0, 52.0]
    ],
    y: 0.62,
    speed: 1.6,
    dayLines: ['這片紅頂老城街屋與現代高樓同框，構圖極佳。', '我正在速寫甲秀樓三層重檐的舉折曲線。'],
    nightLines: ['夜色裡暖黃窗光和紫色地鐵線的冷暖對比真絕！', '畫完這張夜景水彩就收工。'],
    rainLines: ['煙雨朦朧的南明河，正適合水墨暈染。']
  },
  {
    id: 'grandpa-chen',
    name: '陳大爺',
    role: '濱河遛鳥老人',
    avatarColor: '#588b6d',
    waypoints: [
      [-98.0, 58.0],
      [-84.0, 68.0],
      [-66.0, 76.0],
      [-80.0, 62.0]
    ],
    y: 0.62,
    speed: 1.4,
    dayLines: ['我在南明河邊住了五十年，水越來越清澈了！', '聽聽這鳥叫，配著浮玉橋的微風真舒服。'],
    nightLines: ['吃完晚飯沿著河邊散散步，吹吹涼風最舒坦。', '現在甲秀樓晚上燈光修得真氣派！'],
    rainLines: ['小雨淅淅瀝瀝的，撐把傘慢慢走不著急。']
  }
];

function createNpcModel(profile: NpcProfile): {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  umbrella: THREE.Group;
} {
  const group = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4cfb4, roughness: 0.8 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x26201e, roughness: 0.85 });
  const outfitMat = new THREE.MeshStandardMaterial({ color: profile.avatarColor, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: profile.id === 'hanfu-girl' ? 0xf5efe6 : 0x334155,
    roughness: 0.88
  });

  // 略微放大至 1.35x 讓特色 NPC 在街區與跟拍視角下更生動討喜
  const bodyRoot = new THREE.Group();
  bodyRoot.scale.setScalar(1.32);
  group.add(bodyRoot);

  // 頭部＋髮型
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 10), skinMat);
  head.position.y = 1.62;
  head.castShadow = true;
  bodyRoot.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.285, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hair.position.y = 1.66;
  bodyRoot.add(hair);

  // 軀幹（漢服女孩採長裙擺造型）
  const torsoGeo =
    profile.id === 'hanfu-girl'
      ? new THREE.CylinderGeometry(0.2, 0.38, 0.96, 8)
      : new THREE.CylinderGeometry(0.24, 0.27, 0.72, 8);
  const torso = new THREE.Mesh(torsoGeo, outfitMat);
  torso.position.y = profile.id === 'hanfu-girl' ? 0.94 : 1.04;
  torso.castShadow = true;
  bodyRoot.add(torso);

  // 左右雙腿（樞軸在髖部）
  const legGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.68, 6);
  legGeo.translate(0, -0.34, 0);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.1, 0.68, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.1, 0.68, 0);
  bodyRoot.add(leftLeg, rightLeg);

  // 左右雙臂（樞軸在肩部）
  const armGeo = new THREE.CylinderGeometry(0.068, 0.06, 0.58, 6);
  armGeo.translate(0, -0.26, 0);
  const leftArm = new THREE.Mesh(armGeo, outfitMat);
  leftArm.position.set(-0.31, 1.32, 0);
  const rightArm = new THREE.Mesh(armGeo, outfitMat);
  rightArm.position.set(0.31, 1.32, 0);
  bodyRoot.add(leftArm, rightArm);

  // 角色專屬標誌性配件
  if (profile.id === 'hanfu-girl') {
    // 古典雙髮髻＋紅絲帶＋手持團扇
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), hairMat);
    bun.position.set(0, 1.92, -0.05);
    const fan = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.04, 12),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 })
    );
    fan.rotation.x = Math.PI / 2;
    fan.position.set(0, -0.45, 0.16);
    rightArm.add(fan);
    bodyRoot.add(bun);
  } else if (profile.id === 'delivery-rider') {
    // 醒目黃色頭盔＋背後保溫外送箱
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.31, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 })
    );
    helmet.position.y = 1.66;
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.48, 0.36),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 })
    );
    pack.position.set(0, 1.12, -0.34);
    bodyRoot.add(helmet, pack);
  } else if (profile.id === 'photographer') {
    // 鴨舌帽＋胸前黑色微縮相機
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.3, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 })
    );
    cap.position.y = 1.84;
    const cam = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.18, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.5 })
    );
    cam.position.set(0, 1.15, 0.3);
    bodyRoot.add(cap, cam);
  } else if (profile.id === 'painter') {
    // 貝雷帽＋側背畫板
    const beret = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.26, 0.12, 10),
      new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.85 })
    );
    beret.position.set(0.04, 1.88, 0);
    beret.rotation.z = -0.2;
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.58, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.9 })
    );
    board.position.set(0, 1.08, -0.3);
    bodyRoot.add(beret, board);
  } else if (profile.id === 'snack-granny') {
    // 淺藍布巾＋手提竹籃
    const scarf = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.3, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.85 })
    );
    scarf.position.y = 1.8;
    const basket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.16, 0.24, 8),
      new THREE.MeshStandardMaterial({ color: 0xc29b61, roughness: 0.9 })
    );
    basket.position.set(0, -0.5, 0.1);
    leftArm.add(basket);
    bodyRoot.add(scarf);
  } else if (profile.id === 'grandpa-chen') {
    // 手提金色小鳥籠
    const cage = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.32, 8),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6, wireframe: true })
    );
    cage.position.set(0, -0.52, 0.12);
    rightArm.add(cage);
  }

  // 雨天自動撐起的小雨傘
  const umbrella = new THREE.Group();
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1.1, 5),
    new THREE.MeshStandardMaterial({ color: 0x334155 })
  );
  stick.position.set(0.28, 1.8, 0.08);
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(0.75, 0.28, 10),
    new THREE.MeshStandardMaterial({ color: profile.avatarColor, roughness: 0.6 })
  );
  canopy.position.set(0.28, 2.38, 0.08);
  umbrella.add(stick, canopy);
  umbrella.visible = false;
  bodyRoot.add(umbrella);

  // 腳下柔和角色光環（開啟 NPC 模式時更明顯）
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.7, 0.95, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: profile.avatarColor, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
  );
  ring.position.y = 0.06;
  group.add(ring);

  // 碰撞點擊代理圓柱
  const hitBox = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 1.4, 3.6, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitBox.position.y = 1.8;
  hitBox.userData = { kind: 'npc', npcId: profile.id };
  group.add(hitBox);

  return { group, leftLeg, rightLeg, leftArm, rightArm, umbrella };
}

export class NpcSystem {
  public readonly group = new THREE.Group();
  public readonly pickables: THREE.Object3D[] = [];
  public readonly profiles: NpcProfile[] = NPC_PROFILES;

  private readonly npcs: NpcRuntime[] = [];
  private readonly bubbleLayer: HTMLElement;
  private activeNpcId: string | null = null;
  private npcModeActive = false;
  private readonly tmpProj = new THREE.Vector3();

  constructor(onSelectNpc: (npcId: string) => void) {
    this.bubbleLayer = document.getElementById('npc-bubbles-layer')!;

    for (let i = 0; i < NPC_PROFILES.length; i++) {
      const profile = NPC_PROFILES[i];
      const model = createNpcModel(profile);
      const [sx, sz] = profile.waypoints[0];
      model.group.position.set(sx, profile.y, sz);
      this.group.add(model.group);

      // 收集點擊代理
      model.group.traverse((obj) => {
        if (obj.userData?.kind === 'npc') this.pickables.push(obj);
      });

      const bubbleEl = document.createElement('button');
      bubbleEl.type = 'button';
      bubbleEl.className = 'npc-bubble';
      bubbleEl.innerHTML = `<span class="npc-bubble-tag" style="background:${profile.avatarColor}"></span><span class="npc-bubble-name">${profile.name}</span><span class="npc-bubble-text"></span>`;
      bubbleEl.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectNpc(profile.id);
      });
      this.bubbleLayer.appendChild(bubbleEl);

      this.npcs.push({
        profile,
        ...model,
        segIdx: 0,
        segT: 0,
        forward: true,
        bubbleEl,
        quoteIndex: i % 2,
        quoteTimer: 4 + i * 1.5,
        worldPos: new THREE.Vector3(sx, profile.y, sz)
      });
    }
  }

  public setNpcMode(active: boolean, npcId: string | null): void {
    this.npcModeActive = active;
    this.activeNpcId = active ? npcId : null;
    for (const npc of this.npcs) {
      npc.bubbleEl.classList.toggle('is-focused', npc.profile.id === this.activeNpcId);
    }
  }

  public getActiveNpcPosition(): THREE.Vector3 | null {
    if (!this.activeNpcId) return null;
    const found = this.npcs.find((n) => n.profile.id === this.activeNpcId);
    return found ? found.worldPos.clone() : null;
  }

  public getNpcPosition(npcId: string): THREE.Vector3 | null {
    const found = this.npcs.find((n) => n.profile.id === npcId);
    return found ? found.worldPos.clone() : null;
  }

  public update(dt: number, elapsed: number, atmo: AtmosphereState, camera: THREE.Camera, width: number, height: number): void {
    const isRaining = atmo.rainIntensity > 0.05;
    const isNight = atmo.nightFactor > 0.45;

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      const pts = npc.profile.waypoints;
      const a = pts[npc.segIdx];
      const nextIdx = npc.forward ? npc.segIdx + 1 : npc.segIdx - 1;
      const b = pts[nextIdx];

      const segLen = Math.max(0.1, Math.hypot(b[0] - a[0], b[1] - a[1]));
      npc.segT += (npc.profile.speed * dt) / segLen;

      if (npc.segT >= 1) {
        npc.segT = 0;
        npc.segIdx = nextIdx;
        if (npc.segIdx >= pts.length - 1) npc.forward = false;
        else if (npc.segIdx <= 0) npc.forward = true;
      }

      const currA = pts[npc.segIdx];
      const currNext = npc.forward ? npc.segIdx + 1 : npc.segIdx - 1;
      const currB = pts[currNext];
      const x = THREE.MathUtils.lerp(currA[0], currB[0], npc.segT);
      const z = THREE.MathUtils.lerp(currA[1], currB[1], npc.segT);
      const angle = Math.atan2(currB[0] - currA[0], currB[1] - currA[1]);

      npc.group.position.set(x, npc.profile.y, z);
      npc.group.rotation.y = angle;
      npc.worldPos.set(x, npc.profile.y + 1.8, z);

      // 雙腿與雙臂自然交替擺動（貼地不跳躍）
      const swing = Math.sin(elapsed * (npc.profile.speed * 2.6) + i * 1.4) * 0.52;
      npc.leftLeg.rotation.x = swing;
      npc.rightLeg.rotation.x = -swing;
      npc.leftArm.rotation.x = -swing * 0.75;
      npc.rightArm.rotation.x = swing * 0.75;
      npc.umbrella.visible = isRaining;

      // 定期切換情境台詞
      npc.quoteTimer -= dt;
      if (npc.quoteTimer <= 0) {
        npc.quoteIndex++;
        npc.quoteTimer = 7.5 + (i % 3) * 1.5;
      }

      const lines = isRaining
        ? npc.profile.rainLines
        : isNight
          ? npc.profile.nightLines
          : npc.profile.dayLines;
      const text = lines[npc.quoteIndex % lines.length];
      const textSpan = npc.bubbleEl.querySelector('.npc-bubble-text') as HTMLElement;
      const isFocused = npc.profile.id === this.activeNpcId;

      // 一般模式顯示精巧名字膠囊（近距離才顯示），NPC 跟拍焦點則展開完整台詞氣泡
      const distToCam = camera.position.distanceTo(npc.worldPos);
      const shouldShow = isFocused || this.npcModeActive || distToCam < 240;

      if (!shouldShow) {
        npc.bubbleEl.style.display = 'none';
        continue;
      }

      textSpan.textContent = isFocused ? `：${text}` : '';

      this.tmpProj.set(x, npc.profile.y + (isRaining ? 4.1 : 3.3), z).project(camera);
      const inView =
        this.tmpProj.z > -1 &&
        this.tmpProj.z < 1 &&
        this.tmpProj.x > -1.04 &&
        this.tmpProj.x < 1.04 &&
        this.tmpProj.y > -1.04 &&
        this.tmpProj.y < 1.04;

      if (!inView) {
        npc.bubbleEl.style.display = 'none';
        continue;
      }

      const sx = (this.tmpProj.x * 0.5 + 0.5) * width;
      const sy = (-this.tmpProj.y * 0.5 + 0.5) * height;
      npc.bubbleEl.style.display = 'inline-flex';
      npc.bubbleEl.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
}
