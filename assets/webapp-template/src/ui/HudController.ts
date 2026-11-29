import * as THREE from 'three';
import type {
  BuildingData,
  LandmarkData,
  LayerState,
  MetroStationData,
  TwinDataset,
  WeatherType
} from '../types';

export interface HudCallbacks {
  onSelectLandmark: (landmark: LandmarkData) => void;
  onToggleLayer: (layer: keyof LayerState, enabled: boolean) => void;
  onChangeWeather: (weather: WeatherType) => void;
  onChangeHour: (hour: number) => void;
  onToggleDayCycle: (playing: boolean) => void;
  onCloseInfo: () => void;
}

interface PinEntry {
  landmark: LandmarkData;
  el: HTMLButtonElement;
  worldPos: THREE.Vector3;
}

const CATEGORY_LABELS: Record<BuildingData['category'], string> = {
  heritage: '古建重檐地標',
  shophouse: '紅頂老城街屋',
  office: '現代商辦高層',
  residential: '濱河街區住宅',
  civic: '公共建築',
  landmark: '城市地標'
};

function formatHourLabel(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60) % 60;
  const hh = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  let phase = '白天';
  if (hour < 7.2) phase = '黎明';
  else if (hour < 11.5) phase = '上午';
  else if (hour < 14.5) phase = '正午';
  else if (hour < 17.5) phase = '午後';
  else if (hour < 19.3) phase = '黃昏';
  else phase = '夜晚';
  return `${hh}:${mm} · ${phase}`;
}

export class HudController {
  private readonly pins: PinEntry[] = [];
  private readonly gotoButtons = new Map<string, HTMLButtonElement>();
  private readonly labelsLayer: HTMLElement;
  private readonly infoCard: HTMLElement;
  private readonly infoBadge: HTMLElement;
  private readonly infoName: HTMLElement;
  private readonly infoHeight: HTMLElement;
  private readonly infoLevels: HTMLElement;
  private readonly infoType: HTMLElement;
  private readonly infoNote: HTMLElement;
  private readonly infoOsmLink: HTMLAnchorElement;
  private readonly timeSlider: HTMLInputElement;
  private readonly timeReadout: HTMLElement;
  private readonly timeButtons: NodeListOf<HTMLButtonElement>;
  private readonly cycleBtn: HTMLButtonElement;
  private readonly tmpProj = new THREE.Vector3();

  private labelsVisible = true;
  private cyclePlaying = false;
  private readonly onToggleDayCycle: (playing: boolean) => void;

  constructor(dataset: TwinDataset, callbacks: HudCallbacks) {
    this.labelsLayer = document.getElementById('labels-layer')!;
    this.infoCard = document.getElementById('info-card')!;
    this.infoBadge = document.getElementById('info-badge')!;
    this.infoName = document.getElementById('info-name')!;
    this.infoHeight = document.getElementById('info-height')!;
    this.infoLevels = document.getElementById('info-levels')!;
    this.infoType = document.getElementById('info-type')!;
    this.infoNote = document.getElementById('info-note')!;
    this.infoOsmLink = document.getElementById('info-osm-link') as HTMLAnchorElement;
    this.timeSlider = document.getElementById('time-slider') as HTMLInputElement;
    this.timeReadout = document.getElementById('time-readout')!;
    this.timeButtons = document.querySelectorAll<HTMLButtonElement>('.time-btn');
    this.cycleBtn = document.getElementById('btn-day-cycle') as HTMLButtonElement;
    this.onToggleDayCycle = callbacks.onToggleDayCycle;

    // 1. 填入左上精簡統計
    document.getElementById('stat-buildings')!.textContent = dataset.stats.buildings.toLocaleString();
    document.getElementById('stat-shophouses')!.textContent = dataset.stats.shophouses.toLocaleString();
    document.getElementById('stat-trees')!.textContent = dataset.stats.trees.toLocaleString();

    // 2. 渲染右上 Go to 膠囊與 3D 懸浮標籤
    const gotoList = document.getElementById('goto-list')!;
    gotoList.innerHTML = '';

    for (const lm of dataset.landmarks) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = lm.id === 'overview' ? 'goto-btn is-active' : 'goto-btn';
      btn.textContent = lm.name;
      btn.addEventListener('click', () => {
        this.setActiveLandmark(lm.id);
        callbacks.onSelectLandmark(lm);
      });
      gotoList.appendChild(btn);
      this.gotoButtons.set(lm.id, btn);

      if (lm.showPin) {
        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = `map-pin map-pin--${lm.kind}`;
        pin.innerHTML = `<span class="map-pin-dot"></span><span>${lm.name}</span>`;
        pin.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.setActiveLandmark(lm.id);
          callbacks.onSelectLandmark(lm);
        });
        this.labelsLayer.appendChild(pin);
        this.pins.push({
          landmark: lm,
          el: pin,
          worldPos: new THREE.Vector3(lm.target[0], lm.target[1] + 20, lm.target[2])
        });
      }
    }

    // 3. Layers 撥桿開關
    const bindSwitch = (id: string, key: keyof LayerState) => {
      const input = document.getElementById(id) as HTMLInputElement;
      input.addEventListener('change', () => {
        const enabled = input.checked;
        if (key === 'labels') {
          this.labelsVisible = enabled;
          this.labelsLayer.style.display = enabled ? 'block' : 'none';
        }
        callbacks.onToggleLayer(key, enabled);
      });
    };
    bindSwitch('toggle-labels', 'labels');
    bindSwitch('toggle-metro', 'metro');
    bindSwitch('toggle-traffic', 'traffic');

    // 4. Weather 膠囊按鈕
    const weatherBtns = document.querySelectorAll<HTMLButtonElement>('.weather-btn');
    weatherBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const weather = btn.dataset.weather as WeatherType;
        weatherBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        callbacks.onChangeWeather(weather);
      });
    });

    // 5. Time-of-day 滑桿、四時段按鈕與自動演示開關
    const syncHour = (hour: number, fromUser = true) => {
      if (fromUser && this.cyclePlaying) {
        this.setCyclePlaying(false);
        this.onToggleDayCycle(false);
      }
      this.setHourDisplay(hour);
      callbacks.onChangeHour(hour);
    };

    this.timeSlider.addEventListener('input', () => syncHour(Number(this.timeSlider.value), true));
    this.timeButtons.forEach((btn) => {
      btn.addEventListener('click', () => syncHour(Number(btn.dataset.hour), true));
    });

    this.cycleBtn.addEventListener('click', () => {
      const next = !this.cyclePlaying;
      this.setCyclePlaying(next);
      this.onToggleDayCycle(next);
    });

    syncHour(Number(this.timeSlider.value), false);

    // 6. 關閉資訊卡
    document.getElementById('info-close')!.addEventListener('click', () => {
      this.hideInfoCard();
      callbacks.onCloseInfo();
    });
  }

  public setHourDisplay(hour: number): void {
    this.timeSlider.value = hour.toFixed(2);
    this.timeReadout.textContent = formatHourLabel(hour);
    this.timeButtons.forEach((b) => {
      const presetHour = Number(b.dataset.hour);
      b.classList.toggle('is-active', Math.abs(presetHour - hour) < 0.75);
    });
  }

  public setCyclePlaying(playing: boolean): void {
    this.cyclePlaying = playing;
    this.cycleBtn.classList.toggle('is-playing', playing);
    this.cycleBtn.textContent = playing ? '❚❚ 暫停演示' : '▶ 自動演示';
  }

  public setActiveLandmark(landmarkId: string): void {
    this.gotoButtons.forEach((btn, id) => {
      btn.classList.toggle('is-active', id === landmarkId);
    });
  }

  public showBuildingInfo(building: BuildingData): void {
    this.infoBadge.textContent = building.isOsm ? '開放街圖實測建築' : '街廓微縮建築';
    this.infoName.textContent = building.name || '街區建築';
    this.infoHeight.textContent = `${Math.round(building.height)} 公尺`;
    this.infoLevels.textContent = `${building.levels} 層`;
    this.infoType.textContent = CATEGORY_LABELS[building.category];
    this.infoNote.textContent = building.isOsm
      ? `真實開放街圖實測輪廓（佔地約 ${building.area.toLocaleString()} 平方公尺）。`
      : `依真實路網街廓補全之微縮建築量體（佔地約 ${building.area.toLocaleString()} 平方公尺）。`;
    this.infoOsmLink.href = building.osmUrl;
    this.infoCard.classList.remove('is-hidden');
  }

  public showStationInfo(station: MetroStationData): void {
    this.infoBadge.textContent = '貴陽軌道交通 1 號線';
    this.infoName.textContent = station.name;
    this.infoHeight.textContent = '軌道站點';
    this.infoLevels.textContent = '1 號線';
    this.infoType.textContent = '貴陽地鐵';
    this.infoNote.textContent = '貴陽軌道交通 1 號線南明河走廊站點。';
    this.infoOsmLink.href = station.osmUrl;
    this.infoCard.classList.remove('is-hidden');
  }

  public hideInfoCard(): void {
    this.infoCard.classList.add('is-hidden');
  }

  public updatePins(camera: THREE.Camera, width: number, height: number): void {
    if (!this.labelsVisible) return;
    for (const pin of this.pins) {
      this.tmpProj.copy(pin.worldPos).project(camera);
      const visible =
        this.tmpProj.z > -1 &&
        this.tmpProj.z < 1 &&
        this.tmpProj.x > -1.04 &&
        this.tmpProj.x < 1.04 &&
        this.tmpProj.y > -1.04 &&
        this.tmpProj.y < 1.04;

      if (!visible) {
        pin.el.style.display = 'none';
        continue;
      }

      const sx = (this.tmpProj.x * 0.5 + 0.5) * width;
      const sy = (-this.tmpProj.y * 0.5 + 0.5) * height;
      pin.el.style.display = 'inline-flex';
      pin.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
}
