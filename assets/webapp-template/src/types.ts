export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export type WeatherType = 'sunny' | 'clouds' | 'rain' | 'storm';

export type BuildingCategory =
  | 'landmark'
  | 'shophouse'
  | 'office'
  | 'residential'
  | 'civic'
  | 'heritage';

export interface WaterData {
  id: string;
  name: string;
  ring: Vec2[];
  holes: Vec2[][];
}

export interface ParkData {
  id: string;
  name: string;
  kind: 'park' | 'forest';
  ring: Vec2[];
  holes: Vec2[][];
}

export interface BuildingData {
  id: string;
  osmUrl: string;
  name: string;
  buildingType: string;
  category: BuildingCategory;
  height: number;
  levels: number;
  estimated: boolean;
  /** true = 真實 OSM 建築輪廓；false = 依真實路網街廓補全 */
  isOsm: boolean;
  /** 屋頂類型：平頂 / 陶紅雙坡斜頂 / 重檐飛檐 */
  roofStyle: 'flat' | 'gable' | 'pagoda';
  /** 建築主軸角度（弧度），供斜屋頂與細節對齊 */
  angle: number;
  /** 簡化寬深（公尺）供斜頂與屋頂設備層生成 */
  footprint: [number, number];
  centroid: Vec2;
  area: number;
  ring: Vec2[];
}

export interface RoadData {
  id: string;
  name: string;
  highway: string;
  rank: 'primary' | 'secondary' | 'local' | 'footway' | 'service';
  width: number;
  bridge: boolean;
  points: Vec2[];
}

export interface BridgeData {
  id: string;
  name: string;
  width: number;
  rank: string;
  isHeritage?: boolean;
  points: Vec2[];
}

export interface MetroLineData {
  id: string;
  name: string;
  tunnel: boolean;
  bridge: boolean;
  points: Vec2[];
}

export interface MetroStationData {
  id: string;
  osmUrl: string;
  name: string;
  x: number;
  z: number;
}

export interface LandmarkData {
  id: string;
  name: string;
  subtitle: string;
  kind: 'overview' | 'heritage' | 'landmark' | 'park' | 'station';
  target: Vec3;
  camera: Vec3;
  showPin: boolean;
  buildingId?: string;
}

export interface TwinStats {
  buildings: number;
  shophouses: number;
  highrises: number;
  trees: number;
  stations: number;
  osmBuildings: number;
}

export interface TwinDataset {
  meta: {
    city: string;
    district: string;
    areaLabel: string;
    centerLat: number;
    centerLon: number;
    halfSizeMeters: number;
    generatedAt: string;
    source: string;
  };
  stats: TwinStats;
  landmarks: LandmarkData[];
  waters: WaterData[];
  parks: ParkData[];
  buildings: BuildingData[];
  roads: RoadData[];
  bridges: BridgeData[];
  metroLines: MetroLineData[];
  metroStations: MetroStationData[];
  /** [x, z, scale, kind] */
  trees: [number, number, number, number][];
  /** [x, z] 夜間路燈點位 */
  streetLights: Vec2[];
}

export interface LayerState {
  labels: boolean;
  metro: boolean;
  traffic: boolean;
}
