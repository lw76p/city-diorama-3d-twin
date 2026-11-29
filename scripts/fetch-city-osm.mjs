#!/usr/bin/env node
/**
 * 任意城市 1 km–2 km 方形 3D 微縮沙盤通用 OSM 數據抓取與預處理腳本
 *
 * 用法範例：
 *   node scripts/fetch-city-osm.mjs --query "杭州西湖斷橋" --city "杭州" --district "西湖斷橋" --size 1200
 *   node scripts/fetch-city-osm.mjs --lat 26.5749 --lon 106.7160 --city "貴陽" --district "甲秀樓" --size 1000
 */
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      args[key] = val;
    }
  }
  return args;
}

const args = parseArgs(process.argv);
const SIZE_METERS = Math.max(800, Math.min(2200, Number(args.size || 1000)));
const HALF_SIZE = SIZE_METERS * 0.5;
const CLIP_LIMIT = HALF_SIZE - 4;
const CITY_NAME = args.city || '目標城市';
const DISTRICT_NAME = args.district || args.query || '核心街區';
const OUT_FILE = args.out || 'public/data/city.json';

let rngState = 20261128;
function rand() {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
}

async function geocodeQuery(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
  console.log(`正在定位地理座標：${query}`);
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'CityDiorama3DTwin/1.0 (+https://www.openstreetmap.org)'
    }
  });
  if (!res.ok) throw new Error(`Nominatim 地理編碼失敗：HTTP ${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`找不到地點「${query}」，請改用 --lat 與 --lon 直接指定座標`);
  }
  return {
    lat: parseFloat(list[0].lat),
    lon: parseFloat(list[0].lon),
    displayName: list[0].display_name
  };
}

function clipPolygonToBox(ring, limit = CLIP_LIMIT) {
  if (!ring || ring.length < 3) return [];
  const edges = [
    (p) => p[0] >= -limit,
    (p) => p[0] <= limit,
    (p) => p[1] >= -limit,
    (p) => p[1] <= limit
  ];
  const intersect = [
    (a, b) => {
      const t = (-limit - a[0]) / (b[0] - a[0] || 1e-9);
      return [-limit, a[1] + t * (b[1] - a[1])];
    },
    (a, b) => {
      const t = (limit - a[0]) / (b[0] - a[0] || 1e-9);
      return [limit, a[1] + t * (b[1] - a[1])];
    },
    (a, b) => {
      const t = (-limit - a[1]) / (b[1] - a[1] || 1e-9);
      return [a[0] + t * (b[0] - a[0]), -limit];
    },
    (a, b) => {
      const t = (limit - a[1]) / (b[1] - a[1] || 1e-9);
      return [a[0] + t * (b[0] - a[0]), limit];
    }
  ];

  let output = ring.slice();
  if (
    output.length > 1 &&
    Math.hypot(output[0][0] - output[output.length - 1][0], output[0][1] - output[output.length - 1][1]) < 0.01
  ) {
    output.pop();
  }

  for (let e = 0; e < 4; e++) {
    const input = output;
    output = [];
    if (input.length === 0) break;
    for (let i = 0; i < input.length; i++) {
      const curr = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      const currIn = edges[e](curr);
      const prevIn = edges[e](prev);
      if (currIn) {
        if (!prevIn) output.push(intersect[e](prev, curr));
        output.push(curr);
      } else if (prevIn) {
        output.push(intersect[e](prev, curr));
      }
    }
  }
  if (output.length < 3) return [];
  return output.map(([x, z]) => [Number(x.toFixed(2)), Number(z.toFixed(2))]);
}

function clipPolylineToBox(points, limit = CLIP_LIMIT) {
  const segments = [];
  let current = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    let t0 = 0;
    let t1 = 1;
    const checks = [
      [-dx, x0 + limit],
      [dx, limit - x0],
      [-dy, y0 + limit],
      [dy, limit - y0]
    ];
    let ok = true;
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-9) {
        if (q < 0) { ok = false; break; }
      } else {
        const r = q / p;
        if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; }
        else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
      }
    }
    if (ok && t1 > t0) {
      const ax = Number((x0 + t0 * dx).toFixed(2));
      const ay = Number((y0 + t0 * dy).toFixed(2));
      const bx = Number((x0 + t1 * dx).toFixed(2));
      const by = Number((y0 + t1 * dy).toFixed(2));
      if (current.length === 0 || Math.hypot(current[current.length - 1][0] - ax, current[current.length - 1][1] - ay) > 0.5) {
        if (current.length >= 2) segments.push(current);
        current = [[ax, ay], [bx, by]];
      } else {
        current.push([bx, by]);
      }
    } else if (current.length >= 2) {
      segments.push(current);
      current = [];
    } else {
      current = [];
    }
  }
  if (current.length >= 2) segments.push(current);
  return segments;
}

function polygonAreaAndCentroid(ring) {
  let area = 0, cx = 0, cz = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % ring.length];
    const cross = x0 * z1 - x1 * z0;
    area += cross;
    cx += (x0 + x1) * cross;
    cz += (z0 + z1) * cross;
  }
  area *= 0.5;
  if (Math.abs(area) < 1e-4) return { area: 0, centroid: [ring[0][0], ring[0][1]] };
  return {
    area: Math.abs(area),
    centroid: [Number((cx / (6 * area)).toFixed(2)), Number((cz / (6 * area)).toFixed(2))]
  };
}

function pointInRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}

function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, lenSq = dx * dx + dz * dz;
  const t = lenSq < 1e-6 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function distToPolyline(px, pz, pts) {
  let minD = Infinity, bestAngle = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegment(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < minD) {
      minD = d;
      bestAngle = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
    }
  }
  return { dist: minD, angle: bestAngle };
}

function estimateFootprintAndAngle(ring) {
  let bestLen = 0, angle = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > bestLen) { bestLen = len; angle = Math.atan2(b[1] - a[1], b[0] - a[0]); }
  }
  const cos = Math.cos(-angle), sin = Math.sin(-angle);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) {
    const rx = x * cos - z * sin, rz = x * sin + z * cos;
    if (rx < minX) minX = rx; if (rx > maxX) maxX = rx;
    if (rz < minZ) minZ = rz; if (rz > maxZ) maxZ = rz;
  }
  return {
    angle: Number(angle.toFixed(4)),
    footprint: [Number(Math.max(4, maxX - minX).toFixed(1)), Number(Math.max(4, maxZ - minZ).toFixed(1))]
  };
}

function createRectRing(cx, cz, w, d, angle) {
  const hw = w * 0.5, hd = d * 0.5, cos = Math.cos(angle), sin = Math.sin(angle);
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => [
    Number((cx + lx * cos - lz * sin).toFixed(2)),
    Number((cz + lx * sin + lz * cos).toFixed(2))
  ]);
}

function bufferRiverPolyline(pts, halfWidth) {
  const left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next[0] - prev[0], dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const nx = -dz, nz = dx;
    left.push([pts[i][0] + nx * halfWidth, pts[i][1] + nz * halfWidth]);
    right.unshift([pts[i][0] - nx * halfWidth, pts[i][1] - nz * halfWidth]);
  }
  return [...left, ...right];
}

async function fetchOverpass(centerLat, centerLon, padMeters) {
  const mLat = 110850;
  const mLon = 111320 * Math.cos((centerLat * Math.PI) / 180);
  const dLat = padMeters / mLat;
  const dLon = padMeters / mLon;
  const bbox = `${(centerLat - dLat).toFixed(6)},${(centerLon - dLon).toFixed(6)},${(centerLat + dLat).toFixed(6)},${(centerLon + dLon).toFixed(6)}`;

  const query = `
[out:json][timeout:40];
(
  way["building"](${bbox});
  way["natural"="water"](${bbox});
  way["waterway"~"river|riverbank|canal"](${bbox});
  way["leisure"~"park|garden"](${bbox});
  way["landuse"~"grass|forest|recreation_ground|meadow"](${bbox});
  way["natural"~"wood|scrub"](${bbox});
  way["highway"~"primary|secondary|tertiary|residential|unclassified|service|footway|pedestrian|path"](${bbox});
  way["railway"~"subway|light_rail"](${bbox});
  node["railway"~"station|subway_entrance"](${bbox});
);
out body;
>;
out skel qt;
`;

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter',
    'https://z.overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter'
  ];

  for (const url of endpoints) {
    try {
      console.log(`正在向 Overpass 抓取 ${SIZE_METERS}m 方形沙盤數據：${url}`);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json',
          'User-Agent': 'CityDiorama3DTwin/1.0 (+https://www.openstreetmap.org)'
        },
        body: `data=${encodeURIComponent(query)}`
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (data && Array.isArray(data.elements) && data.elements.length > 0) {
        console.log(`成功取得 ${data.elements.length} 筆 OSM 原始圖徵`);
        return data;
      }
    } catch {
      // switch fallback endpoint
    }
  }
  throw new Error('所有 Overpass API 端點皆無法連線');
}

async function main() {
  let centerLat = parseFloat(args.lat || '');
  let centerLon = parseFloat(args.lon || '');
  if (!Number.isFinite(centerLat) || !Number.isFinite(centerLon)) {
    if (!args.query) {
      throw new Error('請提供 --query "城市地點" 或 --lat 與 --lon 座標');
    }
    const geo = await geocodeQuery(args.query);
    centerLat = geo.lat;
    centerLon = geo.lon;
    console.log(`已定位：${geo.displayName} (${centerLat.toFixed(5)}, ${centerLon.toFixed(5)})`);
  }

  const mLat = 110850;
  const mLon = 111320 * Math.cos((centerLat * Math.PI) / 180);
  const project = (lat, lon) => [
    Number(((lon - centerLon) * mLon).toFixed(2)),
    Number((-(lat - centerLat) * mLat).toFixed(2))
  ];

  const raw = await fetchOverpass(centerLat, centerLon, HALF_SIZE + 180);
  const nodeMap = new Map();
  for (const el of raw.elements) if (el.type === 'node') nodeMap.set(el.id, el);

  const wayToPoints = (way) => (way.nodes || []).map((id) => nodeMap.get(id)).filter(Boolean).map((n) => project(n.lat, n.lon));

  const waters = [], riverCenterlines = [], parks = [], rawRoads = [], bridges = [], metroLines = [], metroStations = [], osmBuildings = [];

  for (const el of raw.elements) {
    if (el.type === 'node') {
      const t = el.tags || {};
      if (t.railway === 'station' && (t.station === 'subway' || t.subway === 'yes' || (t.name && t.name.includes('站')))) {
        const [x, z] = project(el.lat, el.lon);
        if (Math.abs(x) <= CLIP_LIMIT && Math.abs(z) <= CLIP_LIMIT) {
          metroStations.push({ id: `node/${el.id}`, osmUrl: `https://www.openstreetmap.org/node/${el.id}`, name: t.name || '軌道站點', x, z });
        }
      }
      continue;
    }
    if (el.type !== 'way') continue;
    const t = el.tags || {};
    const pts = wayToPoints(el);
    if (pts.length < 2) continue;

    if (t.natural === 'water' || t.waterway === 'riverbank') {
      const c = clipPolygonToBox(pts, CLIP_LIMIT);
      if (c.length >= 3 && polygonAreaAndCentroid(c).area > 40) waters.push({ id: `way/${el.id}`, name: t.name || '水體', ring: c, holes: [] });
      continue;
    }
    if (t.waterway === 'river' || t.waterway === 'canal') {
      for (const seg of clipPolylineToBox(pts, CLIP_LIMIT)) {
        riverCenterlines.push(seg);
        const buf = clipPolygonToBox(bufferRiverPolyline(seg, 20), CLIP_LIMIT);
        if (buf.length >= 3) waters.push({ id: `way/${el.id}-buf`, name: t.name || '河道', ring: buf, holes: [] });
      }
      continue;
    }
    if (t.leisure === 'park' || t.leisure === 'garden' || t.landuse === 'grass' || t.landuse === 'forest' || t.natural === 'wood') {
      const c = clipPolygonToBox(pts, CLIP_LIMIT);
      if (c.length >= 3 && polygonAreaAndCentroid(c).area > 80) {
        parks.push({ id: `way/${el.id}`, name: t.name || '公園綠地', kind: t.natural === 'wood' || t.landuse === 'forest' ? 'forest' : 'park', ring: c, holes: [] });
      }
      continue;
    }
    if (t.railway === 'subway' || t.railway === 'light_rail') {
      clipPolylineToBox(pts, CLIP_LIMIT).forEach((seg, idx) => {
        metroLines.push({ id: `way/${el.id}-${idx}`, name: t.name || '軌道交通線', tunnel: t.tunnel === 'yes', bridge: t.bridge === 'yes', points: seg });
      });
      continue;
    }
    if (t.highway) {
      const hw = t.highway;
      let rank = 'local', width = 7.5;
      if (hw === 'primary' || hw === 'primary_link' || hw === 'trunk') { rank = 'primary'; width = 16; }
      else if (hw === 'secondary' || hw === 'secondary_link') { rank = 'secondary'; width = 12; }
      else if (hw === 'footway' || hw === 'pedestrian' || hw === 'path') { rank = 'footway'; width = 3.8; }
      else if (hw === 'service') { rank = 'service'; width = 5.5; }
      const isBridge = t.bridge === 'yes' || Boolean(t.name && t.name.includes('桥'));
      clipPolylineToBox(pts, CLIP_LIMIT).forEach((seg, idx) => {
        rawRoads.push({ id: `way/${el.id}-${idx}`, name: t.name || '', highway: hw, rank, width, bridge: isBridge, points: seg });
        if (isBridge) bridges.push({ id: `bridge-${el.id}-${idx}`, name: t.name || '跨河橋梁', width: Math.max(width, 6), rank, points: seg });
      });
      continue;
    }
    if (t.building) {
      const c = clipPolygonToBox(pts, CLIP_LIMIT - 4);
      if (c.length < 3) continue;
      const { area, centroid } = polygonAreaAndCentroid(c);
      if (area < 20) continue;
      const name = t.name || t['name:zh'] || '';
      const rawH = parseFloat(t.height || ''), rawL = parseInt(t['building:levels'] || '', 10);
      let category = 'residential', roofStyle = 'flat';
      if (t.historic || /楼|閣|阁|亭|寺|庙|宮|宫|塔/.test(name)) { category = 'heritage'; roofStyle = 'pagoda'; }
      else if (t.building === 'commercial' || t.building === 'office' || /大厦|中心|广场|酒店|银行/.test(name)) category = 'office';
      else if (area < 520 && Math.hypot(centroid[0], centroid[1]) < HALF_SIZE * 0.65) { category = 'shophouse'; roofStyle = 'gable'; }
      let levels = Number.isFinite(rawL) && rawL > 0 ? rawL : 0;
      let height = Number.isFinite(rawH) && rawH > 0 ? rawH : 0;
      let estimated = false;
      if (!height && levels) height = levels * 3.3;
      else if (height && !levels) levels = Math.max(1, Math.round(height / 3.3));
      else if (!height && !levels) {
        estimated = true;
        levels = category === 'heritage' ? 3 : category === 'shophouse' ? 3 + Math.floor(rand() * 3) : category === 'office' ? 14 + Math.floor(rand() * 18) : 6 + Math.floor(rand() * 8);
        height = levels * 3.2;
      }
      const { angle, footprint } = estimateFootprintAndAngle(c);
      osmBuildings.push({
        id: `way/${el.id}`, osmUrl: `https://www.openstreetmap.org/way/${el.id}`,
        name: name || (category === 'office' ? '現代商辦樓宇' : '街區建築'),
        buildingType: t.building, category, height: Number(height.toFixed(1)), levels,
        estimated, isOsm: true, roofStyle, angle, footprint, centroid, area: Math.round(area), ring: c
      });
    }
  }

  const isInWater = (x, z, pad = 0) => {
    for (const w of waters) {
      if (pointInRing(x, z, w.ring)) return true;
      if (pad > 0 && distToPolyline(x, z, [...w.ring, w.ring[0]]).dist < pad) return true;
    }
    return false;
  };

  // 清除落入水體的非橋樑道路線段（避免親水步道跑到防護石欄外側水面中）
  const roads = [];
  for (const r of rawRoads) {
    if (r.bridge) { roads.push(r); continue; }
    let seg = [], sub = 0;
    for (const pt of r.points) {
      if (!isInWater(pt[0], pt[1], r.rank === 'footway' ? 2.0 : 1.0)) seg.push(pt);
      else { if (seg.length >= 2) roads.push({ ...r, id: `${r.id}-c${sub++}`, points: seg }); seg = []; }
    }
    if (seg.length >= 2) roads.push({ ...r, id: `${r.id}-c${sub++}`, points: seg });
  }

  // 街廓高密建築補全（避開水體、公園、道路與既有建築）
  const allBuildings = osmBuildings.filter((b) => b.category === 'heritage' || !isInWater(b.centroid[0], b.centroid[1], 1));
  const isInPark = (x, z) => parks.some((p) => pointInRing(x, z, p.ring));
  const nearestRoad = (x, z) => {
    let dist = Infinity, angle = 0, width = 8;
    for (const r of roads) {
      if (r.rank === 'footway') continue;
      const res = distToPolyline(x, z, r.points);
      if (res.dist < dist) { dist = res.dist; angle = res.angle; width = r.width; }
    }
    return { dist, angle, width };
  };

  const cellMap = new Map();
  const reg = (cx, cz, r) => {
    const gx = Math.floor(cx / 32), gz = Math.floor(cz / 32);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const k = `${gx + dx},${gz + dz}`;
      if (!cellMap.has(k)) cellMap.set(k, []);
      cellMap.get(k).push([cx, cz, r]);
    }
  };
  const overlaps = (cx, cz, r) => (cellMap.get(`${Math.floor(cx / 32)},${Math.floor(cz / 32)}`) || []).some(([bx, bz, br]) => Math.hypot(cx - bx, cz - bz) < r + br);
  for (const b of allBuildings) reg(b.centroid[0], b.centroid[1], Math.max(8, Math.sqrt(b.area) * 0.62));

  let synthIdx = 1;
  const gridStep = SIZE_METERS > 1400 ? 28 : 22;
  for (let gx = -CLIP_LIMIT + 26; gx <= CLIP_LIMIT - 26; gx += gridStep) {
    for (let gz = -CLIP_LIMIT + 26; gz <= CLIP_LIMIT - 26; gz += gridStep) {
      if (allBuildings.length >= 900) break;
      const cx = gx + (rand() - 0.5) * 5, cz = gz + (rand() - 0.5) * 5;
      if (isInWater(cx, cz, 8) || isInPark(cx, cz)) continue;
      const nr = nearestRoad(cx, cz);
      if (nr.dist < nr.width * 0.5 + 6.5) continue;
      const distC = Math.hypot(cx, cz);
      const isLow = distC < HALF_SIZE * 0.65 && rand() < 0.72;
      const w = isLow ? 11 + rand() * 7 : 15 + rand() * 11;
      const d = isLow ? 8 + rand() * 5 : 12 + rand() * 8;
      const rad = Math.hypot(w, d) * 0.52;
      if (overlaps(cx, cz, rad)) continue;
      const angle = nr.dist < 90 ? nr.angle : 0;
      const ring = clipPolygonToBox(createRectRing(cx, cz, w, d, angle), CLIP_LIMIT - 6);
      if (ring.length < 3) continue;
      const category = isLow ? 'shophouse' : distC > HALF_SIZE * 0.7 && rand() < 0.45 ? 'office' : 'residential';
      const levels = category === 'shophouse' ? 2 + Math.floor(rand() * 3) : category === 'office' ? 14 + Math.floor(rand() * 18) : 6 + Math.floor(rand() * 7);
      allBuildings.push({
        id: `synth/b-${synthIdx++}`, osmUrl: `https://www.openstreetmap.org/#map=17/${(centerLat - cz / mLat).toFixed(5)}/${(centerLon + cx / mLon).toFixed(5)}`,
        name: category === 'shophouse' ? '老城街區建築' : category === 'office' ? '現代商辦高層' : '街區住宅',
        buildingType: category, category, height: Number((levels * 3.25).toFixed(1)), levels,
        estimated: true, isOsm: false, roofStyle: category === 'shophouse' ? 'gable' : 'flat',
        angle: Number(angle.toFixed(4)), footprint: [Number(w.toFixed(1)), Number(d.toFixed(1))],
        centroid: [Number(cx.toFixed(2)), Number(cz.toFixed(2))], area: Math.round(w * d), ring
      });
      reg(cx, cz, rad * 0.94);
    }
  }

  // 生成 2,000+ 棵樹木
  const trees = [];
  let tries = 0;
  while (trees.length < 2200 && tries < 24000) {
    tries++;
    const x = (rand() - 0.5) * (SIZE_METERS - 28), z = (rand() - 0.5) * (SIZE_METERS - 28);
    if (isInWater(x, z, 2.5) || overlaps(x, z, 3.5)) continue;
    const nr = nearestRoad(x, z);
    if (nr.dist < nr.width * 0.5 + 2.5) continue;
    trees.push([Number(x.toFixed(1)), Number(z.toFixed(1)), Number((0.75 + rand() * 0.55).toFixed(2)), rand() < 0.25 ? 1 : 0]);
  }

  // 自動挑選最多 9 個有名真實 OSM 地標作為「視角導覽」
  const landmarks = [
    {
      id: 'overview', name: '全景總覽', subtitle: `${(SIZE_METERS / 1000).toFixed(1)} 公里方形沙盤全景`,
      kind: 'overview', target: [0, 0, 0], camera: [HALF_SIZE * 1.52, HALF_SIZE * 1.22, HALF_SIZE * 1.52], showPin: false
    }
  ];
  const named = osmBuildings
    .filter((b) => b.name && !/街區|樓宇|建築/.test(b.name))
    .sort((a, b) => (b.category === 'heritage' ? 1 : 0) - (a.category === 'heritage' ? 1 : 0) || b.area - a.area)
    .slice(0, 9);

  for (const b of named) {
    const [bx, bz] = b.centroid;
    landmarks.push({
      id: b.id, name: b.name, subtitle: `${Math.round(b.height)} 公尺 · ${b.levels} 層`,
      kind: b.category === 'heritage' ? 'heritage' : 'landmark',
      target: [bx, Math.min(45, b.height * 0.5), bz],
      camera: [bx + 110, Math.max(70, b.height + 55), bz + 120],
      showPin: true, buildingId: b.id
    });
  }

  const dataset = {
    meta: {
      city: CITY_NAME, district: DISTRICT_NAME, areaLabel: `${((SIZE_METERS * SIZE_METERS) / 1e6).toFixed(1)} 平方公里`,
      centerLat, centerLon, halfSizeMeters: HALF_SIZE, generatedAt: new Date().toISOString(), source: 'OpenStreetMap Overpass API'
    },
    stats: {
      buildings: allBuildings.length,
      shophouses: allBuildings.filter((b) => b.category === 'shophouse').length,
      highrises: allBuildings.filter((b) => b.height >= 55).length,
      trees: trees.length,
      stations: metroStations.length,
      osmBuildings: osmBuildings.length
    },
    landmarks, waters, parks, buildings: allBuildings, roads, bridges, metroLines, metroStations, trees, streetLights: []
  };

  const outPath = path.resolve(process.cwd(), OUT_FILE);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(dataset));
  console.log(`完成輸出：${outPath}（建築 ${dataset.stats.buildings} 棟，樹木 ${dataset.stats.trees} 棵，地標 ${landmarks.length} 處）`);
}

main().catch((err) => { console.error(err); process.exit(1); });
