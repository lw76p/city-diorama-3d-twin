import * as THREE from 'three';
import type { WeatherType } from '../types';

export interface AtmosphereState {
  hour: number;
  weather: WeatherType;
  nightFactor: number;
  duskFactor: number;
  rainIntensity: number;
  sunDirection: THREE.Vector3;
  sunColor: THREE.Color;
  skyTopColor: THREE.Color;
  skyHorizonColor: THREE.Color;
  fogColor: THREE.Color;
  lightningFlash: number;
}

interface TimeStop {
  hour: number;
  bgTop: number;
  bgBottom: number;
  sunColor: number;
  sunIntensity: number;
  fillIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  night: number;
  dusk: number;
}

// 對標建築微縮沙盤（Architectural Diorama）純淨攝影棚色調
const TIME_STOPS: TimeStop[] = [
  {
    hour: 5.0,
    bgTop: 0x101827,
    bgBottom: 0x223046,
    sunColor: 0xffab7a,
    sunIntensity: 0.45,
    fillIntensity: 0.25,
    hemiSky: 0x4f668c,
    hemiGround: 0x202733,
    hemiIntensity: 0.55,
    night: 0.85,
    dusk: 0.45
  },
  {
    hour: 6.5,
    bgTop: 0x738ca6,
    bgBottom: 0xdcc5b4,
    sunColor: 0xffc699,
    sunIntensity: 1.65,
    fillIntensity: 0.42,
    hemiSky: 0xdce5f0,
    hemiGround: 0x7d7670,
    hemiIntensity: 0.9,
    night: 0.15,
    dusk: 0.75
  },
  {
    hour: 10.0,
    bgTop: 0x94a9bc,
    bgBottom: 0xc9d5df,
    sunColor: 0xfff8ee,
    sunIntensity: 2.35,
    fillIntensity: 0.55,
    hemiSky: 0xe6eff7,
    hemiGround: 0x8e9396,
    hemiIntensity: 1.05,
    night: 0.0,
    dusk: 0.0
  },
  {
    hour: 13.0,
    bgTop: 0x8ea4b8,
    bgBottom: 0xc4d1dc,
    sunColor: 0xfffaf2,
    sunIntensity: 2.55,
    fillIntensity: 0.58,
    hemiSky: 0xebf2f9,
    hemiGround: 0x909599,
    hemiIntensity: 1.12,
    night: 0.0,
    dusk: 0.0
  },
  {
    hour: 16.5,
    bgTop: 0x8096ab,
    bgBottom: 0xc8ccd0,
    sunColor: 0xffe4c4,
    sunIntensity: 2.1,
    fillIntensity: 0.48,
    hemiSky: 0xdfe7f0,
    hemiGround: 0x7d7e7d,
    hemiIntensity: 0.96,
    night: 0.04,
    dusk: 0.25
  },
  {
    hour: 18.3,
    bgTop: 0x35465f,
    bgBottom: 0x827379,
    sunColor: 0xffa46b,
    sunIntensity: 1.45,
    fillIntensity: 0.44,
    hemiSky: 0x9fb1d1,
    hemiGround: 0x555159,
    hemiIntensity: 0.82,
    night: 0.52,
    dusk: 1.0
  },
  {
    hour: 19.8,
    bgTop: 0x182336,
    bgBottom: 0x2c3c54,
    sunColor: 0x92addb,
    sunIntensity: 0.56,
    fillIntensity: 0.34,
    hemiSky: 0x546c96,
    hemiGround: 0x293242,
    hemiIntensity: 0.68,
    night: 0.94,
    dusk: 0.2
  },
  {
    hour: 23.0,
    bgTop: 0x121c2e,
    bgBottom: 0x223248,
    sunColor: 0x86a3d6,
    sunIntensity: 0.48,
    fillIntensity: 0.3,
    hemiSky: 0x485f8a,
    hemiGround: 0x222c3c,
    hemiIntensity: 0.64,
    night: 1.0,
    dusk: 0.0
  }
];

export class AtmosphereSystem {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly fillLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fog: THREE.FogExp2;
  public readonly skyDome: THREE.Mesh;
  public readonly rainSystem: THREE.LineSegments;
  public readonly state: AtmosphereState;

  private readonly bgUniforms: {
    uTopColor: { value: THREE.Color };
    uBottomColor: { value: THREE.Color };
  };

  private rainPositions: Float32Array;
  private rainSpeeds: Float32Array;
  private readonly rainCount = 3400;
  private lightningCooldown = 3.2;

  // 天空立體飄移雲朵群
  private readonly cloudGroup = new THREE.Group();
  private readonly clouds: { mesh: THREE.Group; speed: number; baseY: number; isExtra: boolean }[] = [];
  private readonly cloudMat: THREE.MeshStandardMaterial;

  private readonly tmpA = new THREE.Color();
  private readonly tmpB = new THREE.Color();
  private readonly cloudTint = new THREE.Color(0x7c8a98);
  private readonly stormTint = new THREE.Color(0x232d3a);

  constructor(scene: THREE.Scene) {
    this.state = {
      hour: 13.0,
      weather: 'sunny',
      nightFactor: 0,
      duskFactor: 0,
      rainIntensity: 0,
      sunDirection: new THREE.Vector3(0.45, 0.82, 0.35).normalize(),
      sunColor: new THREE.Color(0xfffaf2),
      skyTopColor: new THREE.Color(0x8ea4b8),
      skyHorizonColor: new THREE.Color(0xc4d1dc),
      fogColor: new THREE.Color(0xb6c5d2),
      lightningFlash: 0
    };

    // 主太陽平行光（緊縮陰影視錐至 1 km² 沙盤，陰影銳利紮實）
    this.sunLight = new THREE.DirectionalLight(0xfffaf2, 2.55);
    this.sunLight.position.set(480, 860, 420);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 150;
    this.sunLight.shadow.camera.far = 2600;
    const d = 660;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.035;
    scene.add(this.sunLight);

    // 柔冷背光補光（強化微縮模型立體層次）
    this.fillLight = new THREE.DirectionalLight(0xcfe0f5, 0.55);
    this.fillLight.position.set(-520, 420, -480);
    scene.add(this.fillLight);

    // 環境半球光
    this.hemiLight = new THREE.HemisphereLight(0xebf2f9, 0x909599, 1.1);
    scene.add(this.hemiLight);

    // 極輕微大氣霧（保持攝影棚通透感，暴雨時加重）
    this.fog = new THREE.FogExp2(0xb6c5d2, 0.00014);
    scene.fog = this.fog;

    // 純淨平滑漸層攝影棚背景球（無地平線雜訊）
    this.bgUniforms = {
      uTopColor: { value: this.state.skyTopColor.clone() },
      uBottomColor: { value: this.state.skyHorizonColor.clone() }
    };
    const skyGeo = new THREE.SphereGeometry(5200, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.bgUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uBottomColor;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 0.55 + 0.45, 0.0, 1.0);
          vec3 col = mix(uBottomColor, uTopColor, smoothstep(0.0, 1.0, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(this.skyDome);

    // 細密斜向雨絲粒子系統（集中於 1 km² 沙盤範圍）
    this.rainPositions = new Float32Array(this.rainCount * 6);
    this.rainSpeeds = new Float32Array(this.rainCount);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 1160;
      const ry = Math.random() * 440;
      const rz = (Math.random() - 0.5) * 1160;
      const len = 12 + Math.random() * 14;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx + 2.4;
      this.rainPositions[idx + 4] = ry + len;
      this.rainPositions[idx + 5] = rz + 1.0;
      this.rainSpeeds[i] = 280 + Math.random() * 190;
    }

    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xd9e4f0,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    this.rainSystem = new THREE.LineSegments(rainGeo, rainMat);
    this.rainSystem.frustumCulled = false;
    this.rainSystem.visible = false;
    scene.add(this.rainSystem);

    // 立體蓬鬆飄移雲朵群（22 朵，隨天氣與晝夜變色、增減密度）
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.62,
      depthWrite: false
    });
    const puffGeo = new THREE.IcosahedronGeometry(1, 2);
    for (let i = 0; i < 22; i++) {
      const c = new THREE.Group();
      const puffs = 4 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const m = new THREE.Mesh(puffGeo, this.cloudMat);
        const rx = (p - (puffs - 1) * 0.5) * 24 + Math.sin(i * 1.7 + p) * 7;
        const ry = Math.cos(p * 1.3 + i) * 5;
        const rz = Math.sin(p * 2.1 + i) * 14;
        const s = 18 + ((i * 7 + p * 5) % 16);
        m.position.set(rx, ry, rz);
        m.scale.set(s * 1.35, s * 0.52, s * 0.95);
        c.add(m);
      }
      const x = ((i * 193) % 1800) - 900;
      const baseY = 300 + ((i * 47) % 140);
      const z = ((i * 317) % 1700) - 850;
      c.position.set(x, baseY, z);
      this.cloudGroup.add(c);
      this.clouds.push({
        mesh: c,
        speed: 4.5 + (i % 5) * 1.8,
        baseY,
        isExtra: i >= 10
      });
    }
    scene.add(this.cloudGroup);

    this.applySettings(this.state.hour, this.state.weather);
  }

  public applySettings(hour: number, weather: WeatherType): void {
    this.state.hour = THREE.MathUtils.clamp(hour, 5, 23);
    this.state.weather = weather;

    let a = TIME_STOPS[0];
    let b = TIME_STOPS[TIME_STOPS.length - 1];
    for (let i = 0; i < TIME_STOPS.length - 1; i++) {
      if (this.state.hour >= TIME_STOPS[i].hour && this.state.hour <= TIME_STOPS[i + 1].hour) {
        a = TIME_STOPS[i];
        b = TIME_STOPS[i + 1];
        break;
      }
    }
    const span = Math.max(0.001, b.hour - a.hour);
    const t = THREE.MathUtils.smoothstep((this.state.hour - a.hour) / span, 0, 1);

    this.state.skyTopColor.copy(this.tmpA.setHex(a.bgTop)).lerp(this.tmpB.setHex(b.bgTop), t);
    this.state.skyHorizonColor.copy(this.tmpA.setHex(a.bgBottom)).lerp(this.tmpB.setHex(b.bgBottom), t);
    this.state.fogColor.copy(this.state.skyHorizonColor).lerp(this.state.skyTopColor, 0.35);
    this.state.sunColor.copy(this.tmpA.setHex(a.sunColor)).lerp(this.tmpB.setHex(b.sunColor), t);

    let sunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
    let fillIntensity = THREE.MathUtils.lerp(a.fillIntensity, b.fillIntensity, t);
    let hemiIntensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);
    const hemiSky = this.tmpA.setHex(a.hemiSky).lerp(this.tmpB.setHex(b.hemiSky), t).clone();
    const hemiGround = this.tmpA.setHex(a.hemiGround).lerp(this.tmpB.setHex(b.hemiGround), t).clone();

    this.state.nightFactor = THREE.MathUtils.lerp(a.night, b.night, t);
    this.state.duskFactor = THREE.MathUtils.lerp(a.dusk, b.dusk, t);

    // 太陽方位與高度角
    const dayProgress = THREE.MathUtils.clamp((this.state.hour - 5.8) / 13.0, 0, 1);
    const azimuth = THREE.MathUtils.lerp(-Math.PI * 0.38, Math.PI * 0.42, dayProgress);
    const elevation =
      this.state.nightFactor > 0.78 ? 0.62 : Math.max(0.24, Math.sin(dayProgress * Math.PI) * 1.12);

    this.state.sunDirection
      .set(
        Math.sin(azimuth) * Math.cos(elevation),
        Math.sin(elevation),
        Math.cos(azimuth) * Math.cos(elevation) * 0.8 + 0.18
      )
      .normalize();
    this.sunLight.position.copy(this.state.sunDirection).multiplyScalar(1150);

    // 天氣調整
    let fogDensity = 0.00011;
    let rainIntensity = 0.0;

    if (weather === 'clouds') {
      fogDensity = 0.00024;
      sunIntensity *= 0.65;
      hemiIntensity *= 0.94;
      const tint = this.cloudTint.clone().lerp(this.stormTint, this.state.nightFactor * 0.7);
      this.state.skyTopColor.lerp(tint, 0.42);
      this.state.skyHorizonColor.lerp(tint, 0.38);
      this.state.fogColor.lerp(tint, 0.4);
    } else if (weather === 'rain') {
      rainIntensity = 0.6;
      fogDensity = 0.00038;
      sunIntensity *= 0.38;
      fillIntensity *= 0.75;
      hemiIntensity *= 0.82;
      const tint = this.cloudTint.clone().lerp(this.stormTint, 0.42 + this.state.nightFactor * 0.45);
      this.state.skyTopColor.lerp(tint, 0.64);
      this.state.skyHorizonColor.lerp(tint, 0.58);
      this.state.fogColor.lerp(tint, 0.62);
    } else if (weather === 'storm') {
      rainIntensity = 1.0;
      fogDensity = 0.00058;
      sunIntensity *= 0.22;
      fillIntensity *= 0.55;
      hemiIntensity *= 0.62;
      this.state.skyTopColor.lerp(this.stormTint, 0.8);
      this.state.skyHorizonColor.lerp(this.stormTint, 0.74);
      this.state.fogColor.lerp(this.stormTint, 0.78);
    }

    this.state.rainIntensity = rainIntensity;

    this.sunLight.color.copy(this.state.sunColor);
    this.sunLight.intensity = sunIntensity;
    this.fillLight.intensity = fillIntensity;
    this.hemiLight.color.copy(hemiSky);
    this.hemiLight.groundColor.copy(hemiGround);
    this.hemiLight.intensity = hemiIntensity;

    this.fog.color.copy(this.state.fogColor);
    this.fog.density = fogDensity;

    this.bgUniforms.uTopColor.value.copy(this.state.skyTopColor);
    this.bgUniforms.uBottomColor.value.copy(this.state.skyHorizonColor);

    const rainMat = this.rainSystem.material as THREE.LineBasicMaterial;
    rainMat.opacity = rainIntensity * (0.52 - this.state.nightFactor * 0.1);
    this.rainSystem.visible = rainIntensity > 0.01;

    // 雲朵顏色、透明度與覆蓋量隨晝夜與天氣聯動
    const dayCloud = new THREE.Color(0xf8fbff);
    const duskCloud = new THREE.Color(0xf2b596);
    const nightCloud = new THREE.Color(0x2d3c52);
    const stormCloud = new THREE.Color(0x3a4654);

    const cloudCol = dayCloud.clone().lerp(duskCloud, this.state.duskFactor * 0.72).lerp(nightCloud, this.state.nightFactor * 0.85);
    if (weather === 'clouds') cloudCol.lerp(new THREE.Color(0xd5dee8), 0.35);
    else if (weather === 'rain') cloudCol.lerp(stormCloud, 0.58);
    else if (weather === 'storm') cloudCol.lerp(stormCloud, 0.82);

    this.cloudMat.color.copy(cloudCol);
    this.cloudMat.opacity =
      weather === 'sunny'
        ? 0.52 - this.state.nightFactor * 0.22
        : weather === 'clouds'
          ? 0.76 - this.state.nightFactor * 0.2
          : 0.86 - this.state.nightFactor * 0.18;

    const showAll = weather !== 'sunny';
    for (const c of this.clouds) {
      c.mesh.visible = showAll || !c.isExtra;
      c.mesh.position.y = weather === 'storm' ? c.baseY - 45 : weather === 'rain' ? c.baseY - 25 : c.baseY;
    }
  }

  public update(dt: number, cameraTarget: THREE.Vector3): void {
    this.skyDome.position.set(cameraTarget.x, 0, cameraTarget.z);

    // 雲朵緩慢向東飄移並無縫循環
    const windMult = this.state.weather === 'storm' ? 2.4 : this.state.weather === 'rain' ? 1.5 : 1.0;
    for (const c of this.clouds) {
      if (!c.mesh.visible) continue;
      c.mesh.position.x += c.speed * windMult * dt;
      if (c.mesh.position.x > 950) c.mesh.position.x = -950;
    }

    if (this.state.weather === 'storm') {
      this.lightningCooldown -= dt;
      if (this.lightningCooldown <= 0) {
        this.state.lightningFlash = 0.75 + Math.random() * 0.5;
        this.lightningCooldown = 3.8 + Math.random() * 5.8;
      }
      if (this.state.lightningFlash > 0) {
        this.state.lightningFlash = Math.max(0, this.state.lightningFlash - dt * 4.0);
        this.hemiLight.intensity = 0.62 + this.state.lightningFlash * 1.45;
      }
    } else {
      this.state.lightningFlash = 0;
    }

    if (this.rainSystem.visible) {
      const windX = this.state.weather === 'storm' ? -42 : -15;
      const speedMult = this.state.weather === 'storm' ? 1.55 : 1.0;
      const pos = this.rainPositions;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        const vy = this.rainSpeeds[i] * speedMult * dt;
        const vx = windX * dt;
        pos[idx] += vx;
        pos[idx + 1] -= vy;
        pos[idx + 3] += vx;
        pos[idx + 4] -= vy;

        if (pos[idx + 1] < 0) {
          const rx = (Math.random() - 0.5) * 1120;
          const ry = 360 + Math.random() * 120;
          const rz = (Math.random() - 0.5) * 1120;
          const len = this.state.weather === 'storm' ? 22 : 14;
          pos[idx] = rx;
          pos[idx + 1] = ry;
          pos[idx + 2] = rz;
          pos[idx + 3] = rx - windX * 0.055;
          pos[idx + 4] = ry + len;
          pos[idx + 5] = rz + 0.8;
        }
      }
      (this.rainSystem.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }
}
