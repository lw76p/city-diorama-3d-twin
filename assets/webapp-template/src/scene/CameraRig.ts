import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Vec3 } from '../types';

interface FlightAnim {
  startTime: number;
  duration: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
}

export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;
  private flight: FlightAnim | null = null;
  private orbit360 = false;
  private onOrbitChange?: (active: boolean) => void;
  private readonly followDelta = new THREE.Vector3();
  private lastFollowPos: THREE.Vector3 | null = null;

  constructor(canvas: HTMLCanvasElement, width: number, height: number) {
    this.camera = new THREE.PerspectiveCamera(36, width / Math.max(1, height), 1.2, 8000);
    this.camera.position.set(760, 610, 760);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.maxPolarAngle = Math.PI * 0.485; // 支援貼近街景平視與 360° 原地環視
    this.controls.minPolarAngle = 0.12;
    this.controls.minDistance = 22; // 支援超近距離短距探索
    this.controls.maxDistance = 1850;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 1.4;
    this.controls.target.set(0, 0, 0);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.flight = null;
      if (this.orbit360) {
        this.setOrbit360(false);
      }
    });
  }

  public setOnOrbitChange(cb: (active: boolean) => void): void {
    this.onOrbitChange = cb;
  }

  public setOrbit360(active: boolean): void {
    this.orbit360 = active;
    this.controls.autoRotate = active;
    this.onOrbitChange?.(active);
  }

  public isOrbit360(): boolean {
    return this.orbit360;
  }

  /** 飛向指定鏡頭與目標座標 */
  public flyTo(cameraPos: Vec3, targetPos: Vec3, duration = 1.15): void {
    this.flight = {
      startTime: performance.now(),
      duration: duration * 1000,
      fromPos: this.camera.position.clone(),
      toPos: new THREE.Vector3(...cameraPos),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(...targetPos)
    };
  }

  /**
   * 像 xiaodao.ai 一樣：滑鼠點擊任意世界座標，視角平滑跟隨過去
   * 支援短距離漫步點擊（保持目前縮放距離與視角方向）以及遠距離自動適度拉近
   */
  public focusOnPoint(worldPoint: THREE.Vector3): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const currentDist = offset.length();
    const moveDist = worldPoint.distanceTo(this.controls.target);

    // 若在高空全景點擊某處，自動平滑拉近到舒適的中近景距離（155m）；若已在近景短距點擊則維持現有距離
    const desiredDist = currentDist > 260 ? 155 : currentDist;
    if (currentDist > 0.001) {
      offset.multiplyScalar(desiredDist / currentDist);
    }

    const nextTarget = worldPoint.clone();
    nextTarget.y = Math.max(1.5, nextTarget.y);
    const nextPos = nextTarget.clone().add(offset);
    nextPos.y = Math.max(14, nextPos.y);

    // 短距離點擊飛行更輕快（0.45s~0.95s）
    const duration = THREE.MathUtils.clamp(0.42 + moveDist * 0.0022, 0.45, 0.95);
    this.flyTo([nextPos.x, nextPos.y, nextPos.z], [nextTarget.x, nextTarget.y, nextTarget.z], duration);
  }

  public resetFollow(): void {
    this.lastFollowPos = null;
  }

  /**
   * NPC 模式即時跟拍：將鏡頭與焦點同步平滑跟隨 NPC 位移，同時保有完整 360° 旋轉與縮放自由度
   */
  public followNpc(npcWorldPos: THREE.Vector3): void {
    if (this.flight) return;
    if (!this.lastFollowPos) {
      this.lastFollowPos = npcWorldPos.clone();
      return;
    }
    this.followDelta.subVectors(npcWorldPos, this.lastFollowPos);
    this.camera.position.add(this.followDelta);
    this.controls.target.lerp(npcWorldPos, 0.14);
    this.lastFollowPos.copy(npcWorldPos);
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  public update(): void {
    if (this.flight) {
      const now = performance.now();
      const rawT = Math.min(1, (now - this.flight.startTime) / this.flight.duration);
      const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

      this.camera.position.lerpVectors(this.flight.fromPos, this.flight.toPos, t);
      this.controls.target.lerpVectors(this.flight.fromTarget, this.flight.toTarget, t);

      if (rawT >= 1) this.flight = null;
    }
    this.controls.update();
  }
}
