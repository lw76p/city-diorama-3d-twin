import * as THREE from 'three';
import './style.css';
import type { BuildingData, MetroStationData, TwinDataset, WeatherType } from './types';
import { AtmosphereSystem } from './scene/Atmosphere';
import { TerrainAndWater } from './scene/TerrainAndWater';
import { BuildingsLayer } from './scene/Buildings';
import { TreesLayer } from './scene/Trees';
import { TransitAndTraffic } from './scene/TransitAndTraffic';
import { NpcSystem } from './scene/NpcSystem';
import { CityPropsAndMedia, type ConvenienceStoreInfo, type LedScreenInfo } from './scene/CityPropsAndMedia';
import { CameraRig } from './scene/CameraRig';
import { HudController } from './ui/HudController';

async function bootstrap(): Promise<void> {
  const loadingOverlay = document.getElementById('loading-overlay')!;
  const loadingStatus = document.getElementById('loading-status')!;
  const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;

  let dataset: TwinDataset;
  try {
    const res = await fetch('./data/jiaxiulou.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    dataset = (await res.json()) as TwinDataset;
  } catch (err) {
    loadingStatus.textContent = `載入甲秀樓 1 km² 空間資料失敗：${String(err)}`;
    return;
  }

  loadingStatus.textContent = '組裝 1 km² 方形微縮沙盤與建築實例…';

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();

  const cameraRig = new CameraRig(canvas, window.innerWidth, window.innerHeight);
  const atmosphere = new AtmosphereSystem(scene);

  const terrainAndWater = new TerrainAndWater(
    dataset.waters,
    dataset.parks,
    dataset.roads,
    dataset.bridges
  );
  scene.add(terrainAndWater.group);

  const buildingsLayer = new BuildingsLayer(dataset.buildings);
  scene.add(buildingsLayer.group);

  const treesLayer = new TreesLayer(dataset.trees);
  scene.add(treesLayer.group);

  const transitAndTraffic = new TransitAndTraffic(
    dataset.metroLines,
    dataset.metroStations,
    dataset.roads,
    dataset.streetLights,
    dataset.waters
  );
  scene.add(transitAndTraffic.metroGroup);
  scene.add(transitAndTraffic.trafficGroup);
  scene.add(transitAndTraffic.streetLightsGroup);

  // 貴陽特色 NPC 系統與跟拍模式
  let npcModeActive = false;
  let activeNpcId: string | null = null;
  const npcBtn = document.getElementById('btn-npc-mode') as HTMLButtonElement | null;
  const npcBar = document.getElementById('npc-bar') as HTMLElement | null;
  const npcListEl = document.getElementById('npc-list') as HTMLElement | null;
  const npcExitBtn = document.getElementById('npc-exit-btn') as HTMLButtonElement | null;
  const npcChips = new Map<string, HTMLButtonElement>();

  const exitNpcMode = () => {
    npcModeActive = false;
    activeNpcId = null;
    npcSystem.setNpcMode(false, null);
    cameraRig.resetFollow();
    if (npcBtn) {
      npcBtn.classList.remove('is-playing');
      npcBtn.textContent = '✦ NPC 模式';
    }
    if (npcBar) npcBar.classList.add('is-hidden');
    npcChips.forEach((chip) => chip.classList.remove('is-active'));
  };

  const focusNpc = (npcId: string) => {
    npcModeActive = true;
    activeNpcId = npcId;
    buildingsLayer.setSelected(null);
    hud.hideInfoCard();
    npcSystem.setNpcMode(true, npcId);
    cameraRig.resetFollow();

    if (npcBtn) {
      npcBtn.classList.add('is-playing');
      npcBtn.textContent = '✦ NPC 中';
    }
    if (npcBar) npcBar.classList.remove('is-hidden');
    npcChips.forEach((chip, id) => chip.classList.toggle('is-active', id === npcId));

    const pos = npcSystem.getNpcPosition(npcId);
    if (pos) {
      cameraRig.flyTo([pos.x + 22, pos.y + 18, pos.z + 24], [pos.x, pos.y, pos.z], 0.85);
    }
  };

  const npcSystem = new NpcSystem((npcId) => focusNpc(npcId));
  scene.add(npcSystem.group);

  // 霓虹燈廣告牌、可點擊播放影片的 LED 顯示屏與景區便利店
  const cityProps = new CityPropsAndMedia(dataset.waters);
  scene.add(cityProps.group);

  // LED 顯示屏影片播放彈窗控制
  const ledModal = document.getElementById('led-modal') as HTMLElement | null;
  const ledModalTitle = document.getElementById('led-modal-title') as HTMLElement | null;
  const ledModalSub = document.getElementById('led-modal-sub') as HTMLElement | null;
  const ledModalClose = document.getElementById('led-modal-close') as HTMLButtonElement | null;
  const ledVideo = document.getElementById('led-video') as HTMLVideoElement | null;
  const ledFallback = document.getElementById('led-video-fallback') as HTMLElement | null;

  const openLedPlayer = (screen: LedScreenInfo) => {
    if (!ledModal) return;
    if (ledModalTitle) ledModalTitle.textContent = screen.title;
    if (ledModalSub) ledModalSub.textContent = screen.subtitle;
    ledModal.classList.remove('is-hidden');
    if (ledVideo) {
      if (ledFallback) ledFallback.classList.add('is-hidden');
      ledVideo.currentTime = 0;
      ledVideo.play().catch(() => {
        if (ledFallback) ledFallback.classList.remove('is-hidden');
      });
    }
  };

  const closeLedPlayer = () => {
    if (!ledModal) return;
    ledModal.classList.add('is-hidden');
    if (ledVideo) ledVideo.pause();
  };

  ledModalClose?.addEventListener('click', closeLedPlayer);
  ledModal?.addEventListener('click', (ev) => {
    if (ev.target === ledModal) closeLedPlayer();
  });

  // 錄影模式（?record=1）支援純淨無 HUD 逐幀 360° 晝夜渲染
  const isRecordMode = new URLSearchParams(window.location.search).get('record') === '1';
  if (isRecordMode) {
    document.body.classList.add('is-recording');
  }

  if (npcListEl) {
    for (const p of npcSystem.profiles) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'npc-chip';
      chip.innerHTML = `<span class="npc-chip-dot" style="background:${p.avatarColor}"></span><span>${p.name}</span><span class="npc-chip-role">${p.role}</span>`;
      chip.addEventListener('click', () => focusNpc(p.id));
      npcListEl.appendChild(chip);
      npcChips.set(p.id, chip);
    }
  }

  if (npcBtn) {
    npcBtn.addEventListener('click', () => {
      if (npcModeActive) exitNpcMode();
      else focusNpc(npcSystem.profiles[0].id);
    });
  }
  if (npcExitBtn) {
    npcExitBtn.addEventListener('click', () => exitNpcMode());
  }

  const buildingById = new Map<string, BuildingData>();
  for (const b of dataset.buildings) {
    buildingById.set(b.id, b);
  }

  let currentHour = 13.0;
  let currentWeather: WeatherType = 'sunny';
  let isDayCyclePlaying = false;

  const hud = new HudController(dataset, {
    onSelectLandmark(lm) {
      if (npcModeActive) exitNpcMode();
      cameraRig.flyTo(lm.camera, lm.target, 1.2);
      if (lm.buildingId && buildingById.has(lm.buildingId)) {
        const b = buildingById.get(lm.buildingId)!;
        buildingsLayer.setSelected(b.id);
        hud.showBuildingInfo(b);
      } else {
        buildingsLayer.setSelected(null);
        hud.hideInfoCard();
      }
    },
    onToggleLayer(layer, enabled) {
      if (layer === 'metro') transitAndTraffic.setMetroVisible(enabled);
      if (layer === 'traffic') transitAndTraffic.setTrafficVisible(enabled);
    },
    onChangeWeather(weather) {
      currentWeather = weather;
      atmosphere.applySettings(currentHour, currentWeather);
    },
    onChangeHour(hour) {
      currentHour = hour;
      atmosphere.applySettings(currentHour, currentWeather);
    },
    onToggleDayCycle(playing) {
      isDayCyclePlaying = playing;
    },
    onCloseInfo() {
      buildingsLayer.setSelected(null);
    }
  });

  // 360° 原地環繞視角按鈕聯動
  const orbitBtn = document.getElementById('btn-orbit-360') as HTMLButtonElement | null;
  if (orbitBtn) {
    orbitBtn.addEventListener('click', () => {
      cameraRig.setOrbit360(!cameraRig.isOrbit360());
    });
    cameraRig.setOnOrbitChange((active) => {
      orbitBtn.classList.toggle('is-playing', active);
      orbitBtn.textContent = active ? '❚❚ 停止' : '↻ 360°';
    });
  }

  // 點擊地面／任意處的柔和漣漪光環反饋（像 xiaodao.ai 的點擊跟隨指示）
  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const rippleMesh = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.2, 32).rotateX(-Math.PI / 2), rippleMat);
  rippleMesh.visible = false;
  scene.add(rippleMesh);
  let rippleAge = 1;

  const triggerClickRipple = (pt: THREE.Vector3) => {
    rippleMesh.position.set(pt.x, Math.max(0.85, pt.y + 0.35), pt.z);
    rippleMesh.scale.set(1, 1, 1);
    rippleMesh.visible = true;
    rippleMat.opacity = 0.85;
    rippleAge = 0;
  };

  // 單擊任意位置視角平滑跟隨（支援短距離點擊與建築／站點資訊卡）
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pickTargets = [
    ...cityProps.pickables,
    ...npcSystem.pickables,
    ...transitAndTraffic.stationPickables,
    ...buildingsLayer.pickables
  ];

  let downX = 0;
  let downY = 0;
  canvas.addEventListener('pointerdown', (ev) => {
    downX = ev.clientX;
    downY = ev.clientY;
  });

  canvas.addEventListener('pointerup', (ev) => {
    if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;

    const rect = canvas.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, cameraRig.camera);
    const hits = raycaster.intersectObjects(pickTargets, false);
    if (hits.length === 0) {
      buildingsLayer.setSelected(null);
      hud.hideInfoCard();
      return;
    }

    const first = hits[0];
    if (first.object.userData.kind === 'led-screen') {
      const screen = first.object.userData.screen as LedScreenInfo;
      openLedPlayer(screen);
      return;
    }

    if (first.object.userData.kind === 'store') {
      if (npcModeActive) exitNpcMode();
      const store = first.object.userData.store as ConvenienceStoreInfo;
      const storePt = new THREE.Vector3(...store.position);
      triggerClickRipple(storePt);
      cameraRig.focusOnPoint(storePt);
      hud.showBuildingInfo({
        id: store.id,
        osmUrl: 'https://www.openstreetmap.org/#map=18/26.5749/106.7160',
        name: store.name,
        buildingType: 'retail',
        category: 'civic',
        height: 4.6,
        levels: 1,
        estimated: false,
        isOsm: false,
        roofStyle: 'flat',
        angle: store.rotationY,
        footprint: [10.5, 7.2],
        centroid: [store.position[0], store.position[2]],
        area: 76,
        ring: []
      });
      return;
    }

    if (first.object.userData.kind === 'npc') {
      focusNpc(first.object.userData.npcId as string);
      return;
    }

    if (first.object.userData.kind === 'station') {
      if (npcModeActive) exitNpcMode();
      const station = first.object.userData.station as MetroStationData;
      buildingsLayer.setSelected(null);
      hud.showStationInfo(station);
      const targetPt = new THREE.Vector3(station.x, 6, station.z);
      triggerClickRipple(targetPt);
      cameraRig.focusOnPoint(targetPt);
      return;
    }

    if (first.object.userData.kind === 'building-picker') {
      if (npcModeActive) exitNpcMode();
      const hitPt = first.point.clone();
      triggerClickRipple(hitPt);

      const found = buildingsLayer.findBuildingAt(hitPt.x, hitPt.z);
      if (found) {
        buildingsLayer.setSelected(found.id);
        hud.showBuildingInfo(found);
        cameraRig.focusOnPoint(new THREE.Vector3(found.centroid[0], Math.min(18, found.height * 0.4), found.centroid[1]));
      } else {
        buildingsLayer.setSelected(null);
        hud.hideInfoCard();
        cameraRig.focusOnPoint(hitPt);
      }
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    cameraRig.resize(w, h);
    renderer.setSize(w, h);
  });

  loadingOverlay.classList.add('is-hidden');

  const clock = new THREE.Clock();
  function animate(): void {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    // 白天到黑夜自動循環演示（完整 5:00→23:00 約 22 秒）
    if (isDayCyclePlaying) {
      currentHour += dt * 0.82;
      if (currentHour > 23.0) currentHour = 5.0;
      atmosphere.applySettings(currentHour, currentWeather);
      hud.setHourDisplay(currentHour);
    }

    // 更新點擊跟隨漣漪光環動畫
    if (rippleMesh.visible) {
      rippleAge += dt * 1.65;
      if (rippleAge >= 1) {
        rippleMesh.visible = false;
      } else {
        const s = 1 + rippleAge * 3.8;
        rippleMesh.scale.set(s, 1, s);
        rippleMat.opacity = (1 - rippleAge) * 0.8;
      }
    }

    if (npcModeActive && activeNpcId) {
      const npcPos = npcSystem.getActiveNpcPosition();
      if (npcPos) cameraRig.followNpc(npcPos);
    }

    cameraRig.update();
    atmosphere.update(dt, cameraRig.controls.target);
    terrainAndWater.update(elapsed, atmosphere.state);
    buildingsLayer.update(atmosphere.state);
    treesLayer.update(atmosphere.state);
    transitAndTraffic.update(dt, elapsed, atmosphere.state);
    cityProps.update(dt, elapsed, atmosphere.state);
    npcSystem.update(dt, elapsed, atmosphere.state, cameraRig.camera, window.innerWidth, window.innerHeight);

    renderer.render(scene, cameraRig.camera);
    hud.updatePins(cameraRig.camera, window.innerWidth, window.innerHeight);
  }

  // 暴露給自動化 MP4 錄製腳本的精準逐幀控制介面
  (window as unknown as Record<string, unknown>).__TWIN_RECORDER__ = {
    setShowcaseFrame(hour: number, angleRad: number, elapsedSec: number) {
      currentHour = hour;
      atmosphere.applySettings(hour, 'sunny');
      const radius = 940;
      const camY = 560 + Math.sin(angleRad * 2) * 35;
      cameraRig.camera.position.set(Math.cos(angleRad) * radius, camY, Math.sin(angleRad) * radius);
      cameraRig.controls.target.set(0, 12, 0);
      cameraRig.camera.lookAt(0, 12, 0);

      atmosphere.update(0.033, cameraRig.controls.target);
      terrainAndWater.update(elapsedSec, atmosphere.state);
      buildingsLayer.update(atmosphere.state);
      treesLayer.update(atmosphere.state);
      transitAndTraffic.update(0.033, elapsedSec, atmosphere.state);
      cityProps.update(0.033, elapsedSec, atmosphere.state);
      npcSystem.update(0.033, elapsedSec, atmosphere.state, cameraRig.camera, window.innerWidth, window.innerHeight);
      renderer.render(scene, cameraRig.camera);
    }
  };

  animate();
}

bootstrap();
