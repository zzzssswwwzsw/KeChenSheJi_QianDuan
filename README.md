# 无人车实时监控与任务控制前端系统

> 前端开发技术课程设计 · Vue 3 + TypeScript + Vite + ECharts + Leaflet + Node.js 仿真平台

一个面向无人车（UGV）的 Web 监控与控制前端：实时展示车辆状态、地图轨迹、激光雷达点云、传感器曲线与摄像头画面；支持手动控制、急停、AI 任务规划（A* 避障）与下发；提供告警管理、日志导出、历史回放与基于角色的用户管理。项目自带 Node.js 仿真平台（REST + WebSocket），**不依赖任何真实硬件或外部网络服务**，克隆后即可完整运行与验收。

| 登录页 | 实时监控 |
| --- | --- |
| ![登录页](docs/screenshots/01-login.png) | ![实时监控](docs/screenshots/02-monitor.png) |

| 任务控制 | 历史回放 |
| --- | --- |
| ![任务控制](docs/screenshots/08-task-running.png) | ![历史回放](docs/screenshots/19-history.png) |

更多真实运行截图见 [docs/screenshots/](docs/screenshots/)，演示视频见 [docs/video/demo.webm](docs/video/demo.webm)（约 3 分 18 秒），完整课程设计报告见 [docs/report/前端开发课程设计报告.docx](docs/report/前端开发课程设计报告.docx)。

---

## 一、功能清单

| 模块 | 功能 |
| --- | --- |
| 登录与权限 | 三种角色（管理员 / 操作员 / 查看员）登录、Token 鉴权、路由守卫、401 自动回登录页、退出登录 |
| 实时监控 | 6 项状态卡片；Leaflet 离线地图（车辆箭头、实时轨迹、任务路径、障碍物）；Canvas 激光雷达点云（180 射线，5 Hz）；4 张 ECharts 曲线/仪表盘；3 路摄像头（仿真画面，可配置 hls.js）；传感器异常值兜底（NaN / 越界 / IMU 突变） |
| 手动控制 | 前进 / 后退 / 左转 / 右转 / 停止，速度与转向角调节；急停 E-STOP 锁定与解除；指令序号与回执延迟；失败自动重试（最多 3 次，退避 300/600/900 ms）；操作日志 |
| AI 任务 | 地图点选终点与途经点、A* 避障路径规划、任务模板增删改与应用、任务下发 / 暂停 / 恢复 / 终止、进度与步骤展示、任务失败弹窗、任务日志 |
| 告警与日志 | 顶部告警横幅（按级别排序、逐条/全部确认）；告警记录、操作日志、任务日志三标签页查询与筛选；CSV 导出（UTF-8 BOM） |
| 历史回放 | 按最近 30s / 60s / 180s / 全部筛选；轨迹按运行模式着色；播放 / 暂停 / 倍速 / 拖动进度；快照与折线图联动 |
| 用户管理 | 角色权限说明卡片；用户列表；新增用户（表单校验，密码以加盐 SHA-256 摘要保存） |
| 实时通信 | WebSocket 5 Hz 推送、心跳 ping/pong、1.5 s 数据超时检测、指数退避自动重连（1/2/4/8 s，最多 6 次）、重连失败弹窗重试 |
| 仿真事件 | 低电量、超速、障碍物、定位丢失、传感器异常、指令失败、设备离线、WebSocket 断连、恢复正常 |
| 适配 | 桌面端为主，宽度 ≤ 760px 时导航收起为抽屉、单列排布、无横向滚动 |

---

## 二、项目架构

### 2.1 总体架构

```text
┌──────────────────────────── 浏览器（Vue 3 单页应用） ────────────────────────────┐
│                                                                                  │
│  views/ 页面层      LoginView  MonitorView  ControlView  LogsView  HistoryView   │
│                          │          │            │           │        UsersView   │
│  components/ 组件层  StatusPanel  VehicleMap  LidarCanvas  SensorCharts          │
│                      CameraPanel  AlertBanner  ManualControl  TaskPanel          │
│                      HistoryPlayer                                               │
│                          │                                                       │
│  pinia/ 状态层       user（登录态） device（遥测/清洗/曲线） alert（告警） task（任务）│
│                          │                                                       │
│  utils/ 工具层       ws（重连客户端） command（指令重试） map（坐标/地图）           │
│                      format（格式化） export（CSV 导出）                            │
│  api/ 接口层         http（Axios 拦截器：Token、401、统一错误） index（业务接口）     │
└───────────────┬──────────────────────────────────────┬───────────────────────────┘
                │ HTTP REST（Axios，Bearer Token）      │ WebSocket（?token=，5 Hz 推送）
                ▼                                      ▼
┌──────────────────────────── 仿真平台 sim/（Node.js，端口 3001） ──────────────────┐
│  server.mjs   HTTP 路由 / 登录鉴权 / WebSocket 广播 / 日志与历史缓存               │
│  vehicle.mjs  车辆运动学、指令处理、任务执行、A* 避障规划、传感器/雷达生成、事件注入  │
│  config.mjs   地图、障碍物、阈值、量程、账号（SHA-256 加盐摘要）、默认任务模板       │
└──────────────────────────────────────────────────────────────────────────────────┘
```

### 2.2 目录结构

```text
.
├── src/                        # 前端源码（Vue 3 + TypeScript）
│   ├── api/                    # Axios 封装与业务接口
│   ├── assets/styles/          # 全局深色主题样式（SCSS）
│   ├── components/             # 监控与控制组件
│   ├── config/                 # 地图、阈值、告警元数据、角色与指令文案
│   ├── layouts/                # MainLayout（顶栏 + 侧边导航 + 告警横幅）
│   ├── pinia/                  # user / device / alert / task 四个 store
│   ├── router/                 # 路由与登录/角色守卫（hash 模式）
│   ├── types/                  # 全局 TypeScript 类型
│   ├── utils/                  # ws / command / map / format / export 工具
│   └── views/                  # 6 个页面：Login / Monitor / Control / Logs / History / Users
├── sim/                        # Node.js 仿真平台（零框架依赖：原生 http + ws）
├── tests/sim.test.mjs          # 仿真平台与算法单元测试（node:test，19 项）
├── scripts/
│   ├── e2e.mjs                 # Playwright 端到端验收（24 步，产出真实截图与 e2e-result.json）
│   ├── record-demo.mjs         # Playwright 演示视频录制（docs/video/demo.webm）
│   └── build-report.py         # 课程设计报告生成脚本（python-docx）
├── docs/
│   ├── report/                 # 课程设计报告（docx）
│   ├── screenshots/            # 端到端脚本与 prototype.html 生成的真实截图
│   ├── exports/                # 端到端脚本导出的 CSV 样例
│   ├── video/demo.webm         # 演示视频
│   ├── prototype.html          # 低保真原型设计图
│   ├── api.md                  # 接口文档
│   ├── manual.md               # 操作手册
│   └── e2e-result.json         # 最近一次端到端验收结果
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── .env.development / .env.production
└── .gitignore / .gitattributes
```

### 2.3 关键设计说明

- **实时链路**：`utils/ws.ts` 的 `RealtimeClient` 负责连接、5 秒心跳、1.5 秒超时检测与 1/2/4/8 秒指数退避重连；`pinia/device.ts` 在收到 `telemetry` 后先做传感器清洗（NaN、越界、IMU 帧间突变 → 上一帧有效值兜底并产生本地告警），再写入状态、轨迹（最多 600 点）与 IMU / 测距缓存（约 16 秒）。
- **指令可靠性**：`utils/command.ts` 的 `sendCommand()` 对网络错误和 5xx 最多重试 3 次（300/600/900 ms 退避），4xx 参数/权限错误不重试；每条指令携带 `seq` 与时间戳，界面展示回执延迟。
- **告警分级**：车端告警经 WebSocket `alarm` 推送、前端本地告警（离线、传感器异常）经 `alert` store 合并，横幅按 `critical → serious → warning` 排序展示前 3 条，30 秒自动消隐。
- **地图**：Leaflet 使用 `L.CRS.Simple` 将 200 m × 120 m 的米制坐标直接映射为平面，离线可用；车辆用 `divIcon` 箭头按 `90 - heading` 旋转。
- **路径规划**：仿真平台内 5 m 栅格 A*（障碍物半径外扩 3.5 m 净空）+ 视线检测平滑，关闭避障时走直线。
- **安全**：账号密码只保存 `SHA-256(salt + ":" + password)` 摘要；REST 需 Bearer Token，WebSocket 握手校验 Token；查看员调用控制类接口返回 403；前端路由按 `meta.roles` 拦截。
- **构建产物**：`dist/` 不进入版本库（`.gitignore`），需要在本地执行 `npm run build` 生成。

---

## 三、使用的方法与工具

| 类别 | 选型 | 用途 |
| --- | --- | --- |
| 前端框架 | Vue 3（`<script setup>`）+ TypeScript（strict，`noUnusedLocals`） | 组件化开发与类型约束 |
| 构建工具 | Vite 6、`vue-tsc` | 开发服务器、类型检查、生产构建 |
| 状态管理 | Pinia（option store） | 登录态、设备遥测、告警、任务状态 |
| 路由 | Vue Router 4（hash 模式） | 页面路由、登录与角色权限守卫 |
| UI 组件 | Element Plus（深色主题、zh-cn）+ @element-plus/icons-vue | 表格、表单、对话框、通知与整体布局 |
| 可视化 | ECharts 5 | 传感器曲线、仪表盘、历史回放联动图 |
| 地图 | Leaflet 1.9（`L.CRS.Simple` 离线地图） | 实时轨迹地图、任务路径编辑、历史轨迹回放 |
| 视频 | hls.js（可选，`VITE_HLS_URL`）+ Canvas 2D 仿真画面 | 摄像头窗口 |
| 网络 | Axios（请求/响应拦截器）、原生 WebSocket | REST 与实时推送、Token 注入、401 跳转、错误统一 |
| 时间/样式 | dayjs、Sass（SCSS） | 时间格式化、深色主题变量与布局样式 |
| 仿真平台 | Node.js 原生 `http` + `ws` + `node:crypto` | REST API、WebSocket 推送、A* 规划、车辆运动学、事件注入 |
| 单元测试 | Node 内置 `node:test` + `node:assert` | 19 项算法与业务单元测试 |
| 端到端测试 | Playwright 1.49（真实 Edge 浏览器，无头模式） | 24 步验收流程、真实截图、CSV 下载校验、移动端视口检查 |
| 视频录制 | Playwright `recordVideo`（内置 ffmpeg 封装） | 自动录制带字幕条的演示视频 |
| 报告生成 | Python 3.8 + python-docx | 由脚本生成课程设计报告 docx（嵌入真实截图与测试结果） |
| 版本控制 | Git（Conventional Commits）、`.gitattributes` 锁定 LF | 代码管理、推送 GitHub |

---

## 四、小组成员分工

| 成员 | 负责方向 | 负责的代码文件 | 主要工作内容 |
| --- | --- | --- | --- |
| **甘英** | 实时监控 + 数据可视化 | `src/views/MonitorView.vue`<br>`src/components/StatusPanel.vue`<br>`src/components/VehicleMap.vue`<br>`src/components/LidarCanvas.vue`<br>`src/components/SensorCharts.vue`<br>`src/components/CameraPanel.vue`<br>`src/components/AlertBanner.vue`<br>`src/pinia/device.ts`<br>`src/pinia/alert.ts`<br>`src/utils/map.ts`<br>`src/utils/format.ts`<br>`src/config/index.ts`<br>`src/types/index.ts` | 监控页整体布局；状态卡片；Leaflet 离线地图、车辆箭头与轨迹；激光雷达点云 Canvas；IMU / 测距 / 环境 ECharts 图表；三路摄像头窗口；告警横幅；遥测数据清洗（NaN / 越界 / 突变兜底）、曲线缓存；告警合并与分级排序；地图坐标与格式化工具；全局配置、告警元数据与类型定义 |
| **朱森蔚** | 任务控制 + 通信与仿真平台 | `sim/config.mjs`<br>`sim/vehicle.mjs`<br>`sim/server.mjs`<br>`src/api/http.ts`<br>`src/api/index.ts`<br>`src/utils/ws.ts`<br>`src/utils/command.ts`<br>`src/router/index.ts`<br>`src/pinia/user.ts`<br>`src/pinia/task.ts`<br>`src/components/ManualControl.vue`<br>`src/components/TaskPanel.vue`<br>`src/views/ControlView.vue`<br>`src/views/LoginView.vue`<br>`src/layouts/MainLayout.vue`<br>`src/main.ts`、`src/App.vue`、`src/env.d.ts`<br>`src/assets/styles/main.scss`<br>`index.html`、`vite.config.ts`、`tsconfig*.json`<br>`package.json`、`.env.development`、`.env.production`、`.gitignore`、`.gitattributes` | Node.js 仿真平台（REST 路由、登录鉴权、SHA-256 加盐密码、WebSocket 5 Hz 推送、车辆运动学、A* 避障规划、传感器 / 雷达生成、任务执行、仿真事件注入）；Axios 拦截器与接口封装；WebSocket 自动重连客户端；指令重试；路由与角色守卫；登录态与任务 store；手动控制面板（急停锁定、指令回执）；任务面板（地图选点、规划、模板、下发、暂停 / 恢复 / 终止、失败弹窗）；登录页、主布局、全局样式与工程配置 |
| **杨镇宇** | 测试 + 文档 + 辅助页面 | `src/views/LogsView.vue`<br>`src/views/HistoryView.vue`<br>`src/views/UsersView.vue`<br>`src/components/HistoryPlayer.vue`<br>`src/utils/export.ts`<br>`tests/sim.test.mjs`<br>`scripts/e2e.mjs`<br>`scripts/record-demo.mjs`<br>`scripts/build-report.py`<br>`docs/**`（原型、接口文档、操作手册、截图、导出样例、演示视频、课程设计报告）<br>`README.md` | 告警与日志页（三标签页、筛选、CSV 导出）；历史回放页与回放组件（轨迹着色、播放控制、快照与曲线联动）；用户管理页（角色说明、用户列表、新增用户表单）；CSV 导出工具；仿真平台与算法单元测试；Playwright 端到端验收脚本；演示视频录制脚本；报告生成脚本；原型设计、接口文档、操作手册、README 与课程设计报告撰写 |

> 说明：`src/config/index.ts`、`src/types/index.ts` 由甘英维护初版，朱森蔚在任务与用户模块中按需追加字段（如 `TaskTemplate.end`）；`src/layouts/MainLayout.vue` 中的告警横幅插槽由朱森蔚预留、甘英实现 `AlertBanner.vue`。

---

## 五、快速开始

```bash
# 1. 安装依赖
npm install

# 2. 一条命令同时启动仿真平台（3001）与前端开发服务器（5173）
npm start

# 或者分终端启动
npm run sim      # 仿真平台 http://127.0.0.1:3001
npm run dev      # 前端     http://localhost:5173
```

打开 `http://localhost:5173`，使用演示账号登录：

| 角色 | 用户名 | 密码 |
| --- | --- | --- |
| 管理员 | `admin` | `admin123` |
| 操作员 | `operator` | `operator123` |
| 查看员 | `viewer` | `viewer123` |

### 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run sim` | 启动仿真平台（REST + WebSocket，端口 3001） |
| `npm run dev` | 启动前端开发服务器 |
| `npm start` | 同时启动仿真平台与前端（concurrently） |
| `npm run build` | `vue-tsc --noEmit` 类型检查 + `vite build` 生产构建，输出到 `dist/` |
| `npm run preview` | 预览生产构建（端口 4173） |
| `npm run typecheck` | 仅执行 TypeScript 类型检查 |
| `npm test` | 运行 19 项单元测试（node:test） |
| `npm run e2e` | 运行 24 步端到端验收（需先启动仿真平台与前端） |

> 端到端测试与视频录制默认使用本机 Edge（Playwright `channel: 'msedge'`）。未安装 Edge 时可执行 `npx playwright install chromium` 并把脚本中的 `channel` 改为默认值；录制视频前需执行 `npx playwright install ffmpeg`。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `VITE_API_BASE` | `http://127.0.0.1:3001/api` | REST 基础地址 |
| `VITE_WS_URL` | `ws://127.0.0.1:3001/ws` | WebSocket 地址 |
| `VITE_TELEMETRY_INTERVAL` | `200` | 遥测刷新间隔（ms） |
| `VITE_HLS_URL` | 未设置 | 可选，配置后摄像头窗口改用 hls.js 播放视频流 |
| `SIM_PORT` | `3001` | 仿真平台监听端口 |

Personal overrides 可写入 `.env.local`（已在 `.gitignore` 中忽略）。

---

## 六、测试

### 6.1 单元测试（19 项，全部通过）

```bash
npm test
```

覆盖：雷达射线与障碍物判定、地图边界；A* 避障规划（直线可达 / 关闭避障直穿 / 开启避障绕行 / 多途经点顺序 / 非法目标报错）；手动指令（前进限速、转向、急停锁定与解除）；任务执行（急停终止、暂停恢复、完成与终点动作、障碍物过近失败与告警）；仿真事件（低电量、超速、GPS 丢失、离线与恢复）；传感器异常注入；雷达与快照结构；密码摘要校验；默认任务模板。

### 6.2 端到端验收（24 步，全部通过）

```bash
# 终端 1
npm run sim
# 终端 2
npm run dev
# 终端 3（首次运行前可重启仿真平台以获得干净状态）
npm run e2e
```

脚本使用真实 Edge 浏览器逐步操作并断言，覆盖：登录页、错误密码、管理员登录与遥测刷新、监控可视化组件（地图 / 雷达 / 图表 / 摄像头画布）、前进停止指令、指令失败自动重试、急停锁定与解除、任务模板应用与避障规划、下发与暂停恢复、自动任务中的监控页、障碍物导致任务失败弹窗与告警横幅、低电量与超速、GPS 丢失与恢复、传感器异常兜底、设备离线与恢复、WebSocket 断连重连、告警确认、告警记录导出 CSV（校验 BOM 与内容）、操作日志与任务日志导出、历史回放与图表联动、管理员新增用户、退出登录、查看员权限受限与路由重定向、移动端 375×667 布局与抽屉菜单。

- 最近一次结果：[docs/e2e-result.json](docs/e2e-result.json)（24/24 通过，耗时约 60 秒；控制台仅有预期的 401 与 502 两条资源错误，无页面脚本错误）
- 真实截图：[docs/screenshots/](docs/screenshots/)（01 登录页 … 25 移动端抽屉）
- 导出样例：[docs/exports/](docs/exports/)（`alarms.csv`、`operations.csv`、`tasks.csv`）

### 6.3 演示视频

```bash
node scripts/record-demo.mjs
```

自动完成 15 个场景并录制为 `docs/video/demo.webm`（1440×900，约 3 分 18 秒，底部带字幕条）：登录 → 实时监控总览 → 手动控制与急停 → 指令失败自动重试 → 任务模板规划与下发 → 自动任务中的监控页 → 障碍物导致任务失败 → 低电量与超速 → GPS 丢失 → 传感器异常兜底 → WebSocket 断线重连 → 告警与日志导出 → 历史轨迹回放 → 新增用户 → 退出登录与查看员权限。

---

## 七、交付物

| 交付物 | 位置 |
| --- | --- |
| 前端源码（Vue 3 + TypeScript） | `src/` |
| 仿真平台源码（Node.js） | `sim/` |
| 本地构建产物 | `dist/`（本地 `npm run build` 生成，不提交到仓库） |
| 课程设计报告（≥3000 字，含真实截图） | [docs/report/前端开发课程设计报告.docx](docs/report/前端开发课程设计报告.docx) |
| 演示视频（3–5 分钟） | [docs/video/demo.webm](docs/video/demo.webm) |
| 真实运行截图（27 张） | [docs/screenshots/](docs/screenshots/) |
| 原型设计图 | [docs/prototype.html](docs/prototype.html) · [docs/screenshots/00-prototype.png](docs/screenshots/00-prototype.png) |
| 接口文档 | [docs/api.md](docs/api.md) |
| 操作手册 | [docs/manual.md](docs/manual.md) |
| 端到端验收结果与导出样例 | [docs/e2e-result.json](docs/e2e-result.json) · [docs/exports/](docs/exports/) |
| Git 提交历史 | `git log`（Conventional Commits） |

---

## 八、说明

- 本项目为课程设计用途，仿真平台数据保存在内存中，重启后恢复初始状态；不支持把真实车辆数据接入生产环境。
- 摄像头窗口默认展示仿真平台生成的模拟画面；接入真实视频流需自行提供 HLS 地址（`VITE_HLS_URL`）。
- 仓库中不包含任何密钥、令牌或本地私有配置；`.env.local` 与 `*.local` 文件均被 `.gitignore` 忽略。
