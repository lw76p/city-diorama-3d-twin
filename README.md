# City Diorama 3D Twin / 城市微缩沙盘数字孪生技能

> **一句话说出任意城市地点，自动生成 1–2 平方公里真实 3D 城市微缩沙盘网页。**
> **Name any city location in one sentence, and get a real 3D miniature city sandbox webpage covering 1–2 km².**

真实 OpenStreetMap 向量数据 × 昼夜天气联动 × 流光车河 × 特色 NPC 漫游跟拍，打开浏览器即可 360° 沉浸式逛遍一座城。
Real OpenStreetMap vector data × day-night & weather sync × glowing traffic trails × local NPC follow-cam — explore a whole city in 360° right in your browser.

这是一个可直接安装的 **AI Agent Skill**：安装后不用写一行代码，只要对 AI 说一句「帮我生成杭州西湖断桥周围 1.5 公里的 3D 微缩沙盘网页」，它就会自动定位、抓真实地图数据、建模、生成网页并验收。
This is an installable **AI Agent Skill**. After installation, no coding is needed — just tell your AI "generate a 3D miniature sandbox of the area within 1.5 km of Broken Bridge at West Lake, Hangzhou", and it will geolocate, fetch real map data, model the scene, generate the webpage, and verify it in a browser.

---

## 效果预览 / Preview

| 正午沙盘全景 / Noon | 夜景流光车河 / Night | 地标细节 / Landmark |
| :---: | :---: | :---: |
| ![正午沙盘](screenshots/preview-1.jpg) | ![夜景](screenshots/preview-2.jpg) | ![细节](screenshots/preview-3.jpg) |

示例场景：贵阳甲秀楼 · 南明河 1 平方公里 3D 数字孪生。
Example scene: Jiaxiu Tower & Nanming River, Guiyang — a 1 km² 3D digital twin.

---

## 核心亮点 / Core Highlights

1. **真实地理轮廓 × 方形悬浮沙盘 / Real geography × floating square sandbox**
   精准裁切 1–2 平方公里方形切块，纯净摄影棚渐层背景与立体底盘投影，呈现建筑模型级微缩质感。
   Precisely crops a 1–2 km² square tile with a studio gradient backdrop and 3D base shadow for an architectural-model look.

2. **多元建筑外观 × 写实城市天际线 / Diverse facades × realistic skyline**
   5 款低饱和现代高层立面（青蓝幕墙、香槟暖金、浅米石材、深炭灰钢构、暖陶灰）与写实黛青灰瓦／浅灰平顶老城街屋自然交错，支持核心地标精雕。
   Five low-saturation tower facades blend with realistic dark-grey-tile / flat-roof old-town houses; landmark modelling included.

3. **清透波光水系 × 滨河细节 / Crystal water × riverside details**
   自订有机分形波（FBM）着色器打造清透蔚蓝↔松石碧绿渐变河面，两岸配齐汉白玉防护石栏、石拱桥与桥面灯柱。
   Custom FBM shader creates a clear blue↔turquoise river, with marble railings, stone arch bridges, and bridge lamps.

4. **流光溢彩夜景 × 动态天候昼夜 / Vibrant night × dynamic weather & time**
   黎明／正午／黄昏／夜晚无段滑杆与「▶ 自动演示」循环，联动立体飘移云朵、晴／云／雨／暴雨粒子；入夜后万家窗光、霓虹招牌、紫色地铁线与沿弯道奔驰的双轨流光车河同步点亮。
   Seamless dawn/noon/dusk/night slider plus auto-demo, drifting clouds, sun/cloud/rain/storm particles; at night, window lights, neon signs, purple metro line, and twin glowing traffic trails light up.

5. **活灵活现的街头生态 × NPC 漫游跟拍 / Living streets × NPC follow-cam**
   双侧实体金属路灯、多部件实体小汽车与公交车靠右分道行驶、数百位双腿双臂自然摆动的街头行人（下雨自动撑伞！），内建 NPC 模式可跟拍在地特色角色并观看随日夜天气切换的对话气泡。
   Metal streetlights, detailed right-hand-drive cars & buses, hundreds of animated pedestrians (with umbrellas in rain!), plus a built-in NPC mode that follows local characters with day/night/weather dialogue bubbles.

6. **自由漫游互动 × 一键录制 360° 影片 / Free roam × one-click 360° video**
   鼠标点到哪里镜头就平滑跟随，支持 360° 原地环绕、点击户外 LED 大屏直接剧院播放影片，并附脚本一键输出 360° 白天到黑夜 H.264 MP4。
   Click-to-follow camera, 360° orbit, clickable LED screens with theatre playback, and a script to export a 360° day-to-night H.264 MP4.

---

## 安装 / Installation

### 方式一：skills CLI（推荐）/ Option 1: skills CLI (recommended)

```bash
npx skills add lw76p/city-diorama-3d-twin
```

### 方式二：git clone / Option 2: git clone

```bash
git clone https://github.com/lw76p/city-diorama-3d-twin.git
# 复制到 AI Agent 的 skills 目录 / Copy into your AI Agent's skills directory
cp -R city-diorama-3d-twin ~/.workbuddy/skills/
```

### 方式三：手动下载 / Option 3: manual download

从 [Releases](../../releases) 下载 ZIP 包，解压后把 `city-diorama-3d-twin` 整个目录放进 AI Agent 的 skills 目录即可。
Download the ZIP from [Releases](../../releases) and place the extracted `city-diorama-3d-twin` folder into your AI Agent's skills directory.

---

## 使用方法 / Usage

安装后**不需要记技能名称**，直接用自然语言对 AI 说：
After installation, **no need to remember the skill name** — just talk to your AI naturally:

- 「帮我生成杭州西湖断桥周围 1.5 公里的 3D 微缩沙盘网页」 / "Generate a 3D miniature sandbox within 1.5 km of Broken Bridge, West Lake, Hangzhou"
- 「把上海外滩周围 2 公里做成 3D 数字孪生沙盘」 / "Make a 3D digital-twin sandbox of the area within 2 km of the Bund, Shanghai"
- 「用真实地图建一个台北 101 周围 1 公里的 3D 城市微缩模型」 / "Build a 3D miniature model within 1 km of Taipei 101 using real map data"

AI 会自动完成：地理定位 → 真实 OSM 数据抓取与裁切 → 程序化建筑与 GLSL 着色器渲染 → 浏览器实测验收 →（可选）360° 昼夜 MP4 录制。
The AI automatically handles: geolocation → OSM data fetch & crop → procedural buildings & GLSL shaders → browser verification → (optional) 360° day-night MP4 recording.

### 手动运行脚本 / Manual script usage

```bash
# 按地名抓取 / Fetch by place name
node scripts/fetch-city-osm.mjs --query "杭州西湖断桥" --city "杭州" --district "西湖断桥" --size 1200 --out public/data/city.json

# 按经纬度抓取 / Fetch by coordinates
node scripts/fetch-city-osm.mjs --lat 30.2591 --lon 120.1510 --city "杭州" --district "西湖断桥" --size 1500 --out public/data/city.json

# 复制网页模板并运行 / Copy template and run
cp -R assets/webapp-template/* <your-project>/
cd <your-project> && npm install && npm run dev
```

---

## 技术栈 / Tech Stack

- **Vite + TypeScript + 原生 Three.js / vanilla Three.js**
- **OpenStreetMap Nominatim**（地理编码 / geocoding）与 **Overpass API**（向量数据 / vector data）
- **GLSL 自定义着色器**（FBM 水体、霓虹车轨、大气云层 / FBM water, neon trails, atmospheric clouds）
- 浏览器实测 + Chrome CDP 录制 360° 影片 / Browser verification + Chrome CDP 360° recording

技能把「真实城市空间数据抓取 → 方形沙盘裁切与空间碰撞校验 → 程序化建筑与着色器渲染 → 浏览器验收 → 360° 录制」完整沉淀为可复用标准工作流。
It distils the full workflow — real city data fetch → square sandbox crop & spatial collision checks → procedural buildings & shader rendering → browser QA → 360° recording — into a reusable standard pipeline.

---

## 目录结构 / Project Structure

```
city-diorama-3d-twin/
├── SKILL.md                     # 技能定义与 6 步工作流 / Skill definition & 6-step workflow
├── scripts/
│   ├── fetch-city-osm.mjs       # 地理编码 / OSM 抓取与裁切 / Geocoding & OSM fetch/crop
│   └── record-360-video.mjs     # 360° 昼夜 MP4 录制 / 360° day-night MP4 recording
├── assets/
│   └── webapp-template/         # 完整 Three.js 网页模板 / Full Three.js web template
│       ├── index.html
│       ├── package.json
│       ├── vite.config.ts
│       ├── tsconfig.json
│       ├── scripts/
│       └── src/
│           ├── main.ts
│           ├── style.css
│           ├── types.ts
│           ├── ui/HudController.ts
│           └── scene/
│               ├── Atmosphere.ts
│               ├── TerrainAndWater.ts
│               ├── Buildings.ts
│               ├── Trees.ts
│               ├── TransitAndTraffic.ts
│               ├── NpcSystem.ts
│               ├── CityPropsAndMedia.ts
│               └── CameraRig.ts
└── screenshots/                  # README 效果预览图 / Preview images for README
```

---

## 品质红线 / Quality Guardrails

- 禁止全红单一屋顶或单一灰楼；平顶建筑必须铺设纯净混凝土顶盖。 / No uniform red roofs or single grey towers; flat roofs must use clean concrete caps.
- 水面必须使用有机 FBM 噪声，禁止产生规则白色虚线。 / Water must use organic FBM noise; no regular white dashed patterns.
- 车辆靠右分道；路灯与行人必须通过全路网碰撞检测。 / Right-hand lanes; streetlights and pedestrians must pass full road-network collision checks.
- LED 大屏、便利店与 NPC 路线必须经过水体／建筑／道路空间碰撞检测。 / LED screens, shops, and NPC routes must pass water/building/road collision checks.

---

## 许可 / License

[MIT](LICENSE) — 免费开源，可自由使用、修改与商用。欢迎 Star 与反馈！
[MIT](LICENSE) — free to use, modify, and commercially redistribute. Stars and feedback are welcome!

---

## 致谢 / Credits

示例场景基于贵阳甲秀楼 · 南明河真实 OpenStreetMap 数据构建。
The example scene is built from real OpenStreetMap data of Jiaxiu Tower & Nanming River, Guiyang.
