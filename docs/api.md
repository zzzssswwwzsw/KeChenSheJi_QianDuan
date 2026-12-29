# 接口文档

> 无人车实时监控与任务控制系统 —— 前端与仿真平台的通信接口说明
> 对应实现：[sim/server.mjs](../sim/server.mjs)（服务端）、[src/api/http.ts](../src/api/http.ts) 与 [src/api/index.ts](../src/api/index.ts)（前端封装）、[src/utils/ws.ts](../src/utils/ws.ts)（WebSocket 客户端）

## 1. 通用约定

| 项目 | 说明 |
| --- | --- |
| REST 基础地址 | `http://127.0.0.1:3001/api`（前端通过环境变量 `VITE_API_BASE` 配置） |
| WebSocket 地址 | `ws://127.0.0.1:3001/ws?token=<登录令牌>`（`VITE_WS_URL`） |
| 数据格式 | 请求体与响应体均为 `application/json; charset=utf-8` |
| 认证方式 | 登录成功后返回 `token`，后续 REST 请求在请求头携带 `Authorization: Bearer <token>`；WebSocket 在握手 URL 中携带 `token` 查询参数 |
| 会话有效期 | 12 小时（服务端内存会话表，重启仿真平台后需重新登录） |
| 时间戳 | 毫秒级 Unix 时间戳（`number`） |
| 跨域 | 仿真平台允许 `*` 来源，支持 `Content-Type`、`Authorization` 请求头 |

### 1.1 统一响应结构

```json
{ "code": 0, "message": "可选提示信息", "data": { } }
```

- `code === 0` 表示业务成功，前端 `request()` 直接返回 `data` 字段。
- `code !== 0` 或 HTTP 状态码非 2xx 时，前端抛出 `Error(message)`，并在 `error.status` 上附带 HTTP 状态码。
- HTTP 状态码约定：

| 状态码 | 含义 | 典型场景 |
| --- | --- | --- |
| 200 | 成功 | 正常业务响应 |
| 400 | 参数或状态错误 | 缺少终点、任务状态不允许暂停、用户名重复、密码过短 |
| 401 | 未登录或登录失效 | 密码错误、Token 过期（前端自动清除登录态并跳转登录页） |
| 403 | 无权限 | 查看员调用控制类接口；账号被禁用 |
| 404 | 资源不存在 | 模板不存在、接口不存在 |
| 500 | 服务器内部错误 | 未捕获异常 |
| 502 | 模拟网络丢包 | 仿真事件 `command_fail` 生效时对下一条指令返回（用于演示自动重试） |

### 1.2 角色与接口权限

| 权限 | 查看员 `viewer` | 操作员 `operator` | 管理员 `admin` |
| --- | :---: | :---: | :---: |
| 登录 / 注销 / 获取当前用户 | ✔ | ✔ | ✔ |
| 车辆状态、地图、告警、操作日志、任务日志、历史数据、任务模板（读）、当前任务（读） | ✔ | ✔ | ✔ |
| 手动控制指令、任务规划 / 下发 / 暂停 / 恢复 / 终止、模板增删改、仿真事件注入 | ✘ | ✔ | ✔ |
| 用户列表、新增用户 | ✘ | ✘ | ✔ |

无权限调用返回 `403 { "code": 403, "message": "当前角色无操作权限（查看员仅可监控）" }`。

---

## 2. REST 接口

### 2.1 认证

#### POST `/api/auth/login` 登录

| 参数 | 位置 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| username | body | string | 是 | 用户名 |
| password | body | string | 是 | 密码（服务端以「盐 + 密码」的 SHA-256 摘要比对） |

响应 `data`：

```json
{
  "token": "48 位十六进制随机串",
  "user": { "username": "admin", "name": "系统管理员", "role": "admin", "enabled": true }
}
```

失败：`401 用户名或密码错误`；`403 账号已被禁用`。

#### POST `/api/auth/logout` 注销

使当前 Token 失效。响应：`{ "code": 0, "message": "已注销" }`。

#### GET `/api/auth/me` 当前登录用户

响应 `data`：`{ "username", "name", "role" }`。

### 2.2 车辆与监控

#### GET `/api/vehicle/status` 车辆实时快照

用于页面首次加载或断线重连后的状态补齐。响应 `data` 与 WebSocket `telemetry` 消息体一致，结构见 3.3 节。

#### GET `/api/sim/map` 地图与阈值配置

响应 `data`：

```json
{
  "map": { "width": 200, "height": 120, "originLat": 30.5298, "originLng": 114.3661, "metersPerLat": 111320, "metersPerLng": 96400, "altitudeBase": 28.5 },
  "obstacles": [ { "id": "obs-1", "name": "施工围挡", "x": 62, "y": 38, "r": 8 } ],
  "limits": { "maxSpeed": 5, "autoSpeed": 4.5, "maxAngle": 45, "lowBattery": 20, "obstacleNear": 1.0 },
  "range": { "accelMax": 4, "gyroMax": 120, "mmwaveMax": 50, "ultrasonicMax": 5, "tempMin": -10, "tempMax": 60, "humidityMin": 0, "humidityMax": 100, "pressureMin": 80, "pressureMax": 120 }
}
```

地图坐标系：以米为单位的平面直角坐标，原点在左下角，`x ∈ [0, 200]`，`y ∈ [0, 120]`。

#### POST `/api/vehicle/command` 下发手动控制指令（操作员 / 管理员）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| cmd | string | 是 | `forward` 前进 / `backward` 后退 / `left` 左转 / `right` 右转 / `stop` 停止 / `brake` 刹车 / `estop` 急停 / `release_estop` 解除急停 |
| params | object | 否 | `{ speed?: number, angle?: number }`，速度单位 km/h、角度单位 ° |
| seq | number | 否 | 前端指令序号，用于回执关联 |
| ts | number | 否 | 前端发送时间戳，用于计算回执延迟 |

响应 `data`：

```json
{ "ackId": "a1b2c3d4", "seq": 5, "clientTs": 1767000000000, "ackTs": 1767000000003 }
```

说明：

- 服务端对成功执行的指令返回 `200 code 0`，并写入操作日志（含 `seq`、`clientTs`）。
- 业务拒绝（例如未解除急停时发送前进指令）返回 `200 code 400`，`message` 说明原因。
- `command_fail` 仿真事件生效时，下一条指令返回 `502`，前端 `sendCommand()` 自动重试最多 3 次（退避 300/600/900 ms），4xx 不重试。

### 2.3 告警与日志

#### GET `/api/alarms` 告警记录

| 查询参数 | 类型 | 说明 |
| --- | --- | --- |
| type | string | 告警类型筛选：`offline` / `low_battery` / `overspeed` / `obstacle_near` / `gps_lost` / `sensor_anomaly` / `task_failed` |
| level | string | 级别筛选：`warning` / `serious` / `critical` |
| from / to | number | 时间范围（毫秒时间戳） |

响应 `data`：告警数组（新→旧，最多保留 500 条）：

```json
{ "id": "e3f1a2b4", "ts": 1767000000000, "type": "low_battery", "level": "critical", "value": "20", "message": "电量低于阈值 20%", "source": "vehicle" }
```

#### GET `/api/logs/operations` 手动控制操作日志

响应 `data`：`OpLog[]`，字段：`id`、`ts`、`user`（显示名）、`username`、`cmd`、`params`、`ok`、`message`、`seq?`。

#### GET `/api/logs/tasks` 任务日志

响应 `data`：`TaskLog[]`，字段：`id`、`ts`、`taskId`、`taskName`、`action`（`dispatched` / `paused` / `resumed` / `completed` / `failed` / `terminated`）、`user`、`message`。

### 2.4 历史数据

#### GET `/api/history` 历史采样

| 查询参数 | 类型 | 说明 |
| --- | --- | --- |
| from | number | 起始时间（毫秒），缺省表示不限 |
| to | number | 结束时间（毫秒），缺省表示不限 |

响应 `data`：

```json
{ "list": [ { "t": 1767000000000, "x": 20, "y": 60, "heading": 0, "speed": 0, "battery": 78, "mode": "sim", "alert": false, "accel": { "x": 0, "y": 0, "z": 1 }, "gyro": { "x": 0, "y": 0, "z": 0 }, "mmwave": 20, "ultrasonic": 2.5, "temp": 24.5, "humidity": 48, "pressure": 101.3 } ], "from": 1766999820000, "to": 1767000000000 }
```

- 采样周期 1 秒，缓存上限 1800 条（约 30 分钟）。
- 服务启动时会预填充 180 条历史样本（含一段手动模式），便于直接演示回放。

### 2.5 AI 任务

#### GET `/api/tasks/templates` 任务模板列表

```json
[ { "id": "tpl-1", "name": "A 点→避障→B 点→停车→拍照", "waypoints": [{ "x": 40, "y": 24 }], "end": { "x": 180, "y": 60 }, "avoid": true, "endActions": ["stop", "photo"] } ]
```

#### POST `/api/tasks/templates` 新建模板（操作员 / 管理员）

body：`{ name, waypoints, end?, avoid, endActions }`。响应 `data` 为新建的模板对象。

#### PUT `/api/tasks/templates/:id` 更新模板（操作员 / 管理员）

body 字段均可选：`name`、`waypoints`、`avoid`、`endActions`、`end`（传 `null` 表示清除终点）。模板不存在返回 `404`。

#### DELETE `/api/tasks/templates/:id` 删除模板（操作员 / 管理员）

响应：`{ "code": 0, "message": "模板已删除" }`。

#### POST `/api/tasks/plan` 路径规划（操作员 / 管理员）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| waypoints | Point[] | 否 | 途经点列表（按顺序经过） |
| end | Point | 是 | 终点坐标，缺失返回 `400 缺少终点坐标` |
| avoid | boolean | 否 | 是否启用避障，默认 `true` |

算法：5 m 栅格 A* 搜索（障碍物半径外扩 3.5 m 安全距离）+ 视线检测（LOS）路径平滑 + 碰撞折线简化。

响应 `data`：

```json
{ "path": [{ "x": 20, "y": 60 }, "..."], "distance": 187.9, "legs": 5, "start": { "x": 20, "y": 60 }, "end": { "x": 180, "y": 60 }, "waypoints": [{ "x": 40, "y": 24 }], "avoid": true }
```

错误：`400` 带中文原因（终点越界、位于障碍物内、路径不可达等）。

#### POST `/api/tasks/dispatch` 下发任务（操作员 / 管理员）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| name | string | 否 | 任务名称，默认「未命名任务」 |
| waypoints | Point[] | 否 | 途经点 |
| end | Point | 是 | 终点 |
| avoid | boolean | 否 | 是否避障，默认 `true` |
| endActions | string[] | 否 | 终点动作，默认 `["stop", "photo"]`（停车、拍照） |

服务端以车辆当前位置为起点重新规划路径并启动任务。响应 `data`：

```json
{ "id": "task-1767000000000", "path": [...], "totalDist": 187.9, "steps": ["前往途经点 1", "前往终点", "停车", "拍照"] }
```

错误：`400`，如急停锁定中、已有任务执行中、路径规划失败。

#### POST `/api/tasks/control` 任务控制（操作员 / 管理员）

body：`{ "action": "pause" | "resume" | "terminate" }`。

- 成功：`200`，`message` 分别为「任务已暂停」「任务已恢复」「任务已终止」。
- 状态不允许或无任务：`400 当前任务状态不允许该操作` / `当前没有可操作的任务`。

#### GET `/api/tasks/active` 当前任务

响应 `data`：任务状态对象或 `null`（字段见 3.3 节 `task`）。

### 2.6 用户管理（仅管理员）

#### GET `/api/users` 用户列表

响应 `data`：`[{ "username", "name", "role", "enabled" }]`（不返回盐与密码摘要）。

#### POST `/api/users` 新增用户

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| username | string | 是 | 正则 `^[a-zA-Z0-9_]{3,16}$`，不可重复 |
| name | string | 否 | 显示名称，缺省取用户名 |
| role | string | 否 | `admin` / `operator` / `viewer`，非法值回退为 `viewer` |
| password | string | 是 | 长度 ≥ 6 |

服务端生成随机盐 `salt`，保存 `passwordHash = sha256(salt + ":" + password)`，不保存明文。响应 `data`：脱敏后的用户对象。

错误：`400 用户名需为 3-16 位字母数字下划线` / `密码长度至少 6 位` / `用户名已存在`。

### 2.7 仿真事件注入（操作员 / 管理员）

#### POST `/api/sim/event` 触发仿真事件

body：`{ "type": "<事件类型>" }`。响应 `data` 为空，`message` 为事件说明。

| type | 效果 |
| --- | --- |
| `low_battery` | 电量降至阈值 20%，产生 `low_battery` 紧急告警 |
| `overspeed` | 触发超速，产生 `overspeed` 严重告警 |
| `obstacle` | 车前方出现障碍物：距离低于阈值时产生 `obstacle_near` 紧急告警并终止运行中的自动任务（任务状态 `failed`） |
| `gps_lost` | GPS 无效 6 秒后自动恢复，期间 `gps.valid=false`，产生 `gps_lost` 告警 |
| `anomaly` | 下一批传感器数据注入 `null`（NaN）与越界温度值，由前端清洗兜底并产生本地 `sensor_anomaly` 告警 |
| `command_fail` | 下一条手动指令返回 502（模拟网络丢包），用于演示自动重试 |
| `offline` | 车端离线 5 秒后恢复，期间不推送遥测，产生 `offline` 告警 |
| `ws_drop` | 强制断开所有 WebSocket 连接，前端自动重连 |
| `reset` | 恢复正常：电量回满、清除障碍物、GPS 恢复有效、清除异常注入 |

未知类型返回 `400 未知的仿真事件类型`。

---

## 3. WebSocket 实时通道

### 3.1 连接与认证

- 地址：`ws://127.0.0.1:3001/ws?token=<token>`。
- 握手阶段校验 Token：无效或过期返回 `HTTP/1.1 401 Unauthorized` 并关闭连接。
- 心跳：客户端每 5 秒发送 `{"type":"ping"}`，服务端回复 `{"type":"pong","ts":<ms>}`。
- 数据超时：客户端超过 1.5 秒未收到任何消息判定链路异常（`dataStale=true`），提示「设备可能离线」。
- 断线重连：非主动关闭时按 1s → 2s → 4s → 8s 指数退避重连，最多 6 次；全部失败进入 `failed` 状态并弹窗提示，可点击「重试」立即重连。

### 3.2 消息格式

所有服务端推送均为 JSON：`{ "type": "<消息类型>", "data": <负载> }`。

| type | 推送时机 | data 说明 |
| --- | --- | --- |
| `hello` | 连接建立后立即发送 | 车辆快照 + `lidar` + `limits` + `range`（结构同 `telemetry`） |
| `telemetry` | 每 200 ms（5 Hz），设备在线时 | 见 3.3 节 |
| `alarm` | 产生新告警时 | `Alarm` 对象 |
| `status` | 设备在线 / 离线切换时 | `{ "online": boolean, "ts": number }` |
| `estop` | 急停状态变化时 | `{ "estop": boolean, "ts": number }` |
| `task_result` | 任务完成 / 失败 / 终止时 | `{ "status": "completed" \| "failed" \| "terminated", "name", "id", "message", "progress" }` |
| `task_log` | 任务日志产生时 | `TaskLog` 对象 |
| `pong` | 收到 `ping` 后 | `{ "ts": number }` |

### 3.3 `telemetry` 负载结构

```json
{
  "ts": 1767000000123,
  "vehicle": { "x": 24.6, "y": 52.3, "heading": 298.1, "speed": 2.0, "battery": 78.4, "mode": "auto", "estop": false, "online": true, "load": 33.0, "odometer": 12.8 },
  "gps": { "valid": true, "lat": 30.53034, "lng": 114.36602, "altitude": 29.9 },
  "sensors": {
    "accel": { "x": 0.02, "y": -0.01, "z": 1.0 },
    "gyro": { "x": 0.3, "y": -0.2, "z": 1.5 },
    "mmwave": 12.6, "ultrasonic": 2.6, "temp": 24.5, "humidity": 48.2, "pressure": 101.3
  },
  "task": {
    "id": "task-1767000000000", "name": "A 点→避障→B 点→停车→拍照", "status": "running", "progress": 42.1,
    "currentStep": "前往终点", "currentStepIndex": 1, "steps": ["前往途经点 1", "前往终点", "停车", "拍照"],
    "remainingSec": 80, "failureReason": "", "path": [{ "x": 20, "y": 60 }], "waypoints": [{ "x": 40, "y": 24 }],
    "end": { "x": 180, "y": 60 }, "photoTaken": false
  },
  "lidar": [[30.0, -4.2], [28.5, -3.1]],
  "limits": { "maxSpeed": 5, "autoSpeed": 4.5, "maxAngle": 45, "lowBattery": 20, "obstacleNear": 1.0 },
  "range": { "accelMax": 4, "gyroMax": 120, "mmwaveMax": 50, "ultrasonicMax": 5, "tempMin": -10, "tempMax": 60, "humidityMin": 0, "humidityMax": 100, "pressureMin": 80, "pressureMax": 120 }
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `vehicle.mode` | string | `manual` 手动 / `auto` 自动 / `sim` 仿真待机 |
| `vehicle.estop` | boolean | 是否处于急停锁定状态 |
| `vehicle.load` | number | 系统负载（%） |
| `vehicle.odometer` | number | 累计里程（m） |
| `gps.valid=false` 时 | — | `lat` / `lng` / `altitude` 为 `null` |
| `sensors.*` | number \| null | 异常注入时可能出现 `null`，前端按上一帧有效值兜底 |
| `task` | object \| null | 无进行中任务时为 `null`；`status` 取值 `running` / `paused` / `completed` / `failed` / `terminated` |
| `lidar` | `[角度°, 距离 m][]` | 180 条射线点云，相对车体航向的角度与障碍物距离 |
| `photoTaken` | boolean | 终点拍照动作是否已执行 |

### 3.4 前端对遥测数据的清洗规则

实现见 [src/pinia/device.ts](../src/pinia/device.ts) 的 `sanitizeSensors`：

1. **NaN / 缺失**：无法转为有限数值时，使用上一帧有效值兜底并记录异常字段。
2. **越界**：超出 `range` 配置的量程（例如温度 999）时，使用上一帧有效值兜底。
3. **突变**：仅对 IMU 六轴做帧间跳变检测（加速度阈值 2 g、角速度阈值 60 °/s），超限视为异常并用上一帧值替代；测距类数据变化较快，不做突变判定。
4. 异常字段在前端生成 `sensor_anomaly` 本地告警（同字段 3 秒内去重），页面提示保持约 4 秒。

---

## 4. 前端调用封装对照

| 前端 API 对象 | 方法 | 对应接口 |
| --- | --- | --- |
| `authApi` | `login` / `logout` / `me` | `POST /auth/login`、`POST /auth/logout`、`GET /auth/me` |
| `vehicleApi` | `status` / `command` | `GET /vehicle/status`、`POST /vehicle/command` |
| `alarmApi` | `list` | `GET /alarms` |
| `logApi` | `operations` / `tasks` | `GET /logs/operations`、`GET /logs/tasks` |
| `historyApi` | `list` | `GET /history` |
| `taskApi` | `templates` / `createTemplate` / `updateTemplate` / `removeTemplate` / `plan` / `dispatch` / `control` / `active` | `/tasks/*` |
| `userApi` | `list` / `create` | `GET /users`、`POST /users` |
| `simApi` | `event` | `POST /sim/event` |
