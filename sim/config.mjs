// config.mjs —— 仿真平台配置：地图、障碍物、阈值、账号与默认任务模板

import { createHash } from 'node:crypto'

// ── 服务配置 ──
export const PORT = Number(process.env.SIM_PORT || 3001)
export const TELEMETRY_INTERVAL = 200 // 实时推送周期（ms），满足 ≤500ms 要求
export const HISTORY_INTERVAL = 1000 // 历史采样周期（ms）
export const HISTORY_MAX = 1800 // 历史缓存上限（约 30 分钟）

// ── 仿真地图（单位：米） ──
export const MAP = {
  width: 200,
  height: 120,
  // 本地坐标 → 经纬度换算基准（用于 GPS 展示）
  originLat: 30.5298,
  originLng: 114.3661,
  metersPerLat: 111320,
  metersPerLng: 96400,
  altitudeBase: 28.5,
}

export const OBSTACLES = [
  { id: 'obs-1', name: '施工围挡', x: 62, y: 38, r: 8 },
  { id: 'obs-2', name: '停靠车辆', x: 112, y: 84, r: 9 },
  { id: 'obs-3', name: '中心花坛', x: 146, y: 34, r: 7 },
  { id: 'obs-4', name: '路障', x: 84, y: 98, r: 6 },
  { id: 'obs-5', name: '配电箱', x: 170, y: 92, r: 5 },
]

export const VEHICLE_START = { x: 20, y: 60, heading: 0 }

// ── 控制与告警阈值 ──
export const LIMITS = {
  maxSpeed: 5, // km/h，车速上限
  autoSpeed: 4.5, // 自动任务巡航速度 km/h
  maxAngle: 45, // 转向角度上限（度）
  lowBattery: 20, // 低电量阈值 %
  obstacleNear: 1.0, // 障碍物过近阈值 m
}

// ── 传感器量程（用于前端异常突变判定） ──
export const SENSOR_RANGE = {
  accelMax: 4, // g
  gyroMax: 120, // °/s
  mmwaveMax: 50, // m
  ultrasonicMax: 5, // m
  tempMin: -10,
  tempMax: 60,
  humidityMin: 0,
  humidityMax: 100,
  pressureMin: 80,
  pressureMax: 120,
}

// ── 账号（密码仅存 SHA-256 摘要，不存明文） ──
const hash = (password, salt) => createHash('sha256').update(`${salt}:${password}`).digest('hex')

export const USERS = [
  {
    username: 'admin',
    name: '系统管理员',
    role: 'admin',
    salt: 'ugv-admin',
    passwordHash: hash('admin123', 'ugv-admin'),
    enabled: true,
  },
  {
    username: 'operator',
    name: '操作员',
    role: 'operator',
    salt: 'ugv-operator',
    passwordHash: hash('operator123', 'ugv-operator'),
    enabled: true,
  },
  {
    username: 'viewer',
    name: '查看员',
    role: 'viewer',
    salt: 'ugv-viewer',
    passwordHash: hash('viewer123', 'ugv-viewer'),
    enabled: true,
  },
]

export function verifyPassword(user, password) {
  return hash(password, user.salt) === user.passwordHash
}

// ── 默认 AI 任务模板 ──
export const DEFAULT_TEMPLATES = [
  {
    id: 'tpl-1',
    name: 'A 点→避障→B 点→停车→拍照',
    waypoints: [{ x: 40, y: 24 }],
    end: { x: 180, y: 60 },
    avoid: true,
    endActions: ['stop', 'photo'],
  },
  {
    id: 'tpl-2',
    name: '园区巡检环线',
    waypoints: [
      { x: 100, y: 20 },
      { x: 182, y: 22 },
      { x: 186, y: 70 },
    ],
    end: { x: 150, y: 104 },
    avoid: true,
    endActions: ['stop', 'photo'],
  },
]
