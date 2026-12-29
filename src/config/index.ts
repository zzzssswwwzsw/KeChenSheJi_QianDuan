// config/index.ts —— 前端全局配置：地图常量、阈值、告警元数据与角色定义

import type { AlarmLevel, AlarmType, Limits, Point, Role, SensorRange, VehicleMode } from '@/types'

// ── 仿真地图（与 sim/config.mjs 保持一致） ──
export const MAP = { width: 200, height: 120 }

export interface Obstacle {
  id: string
  name: string
  x: number
  y: number
  r: number
}

export const OBSTACLES: Obstacle[] = [
  { id: 'obs-1', name: '施工围挡', x: 62, y: 38, r: 8 },
  { id: 'obs-2', name: '停靠车辆', x: 112, y: 84, r: 9 },
  { id: 'obs-3', name: '中心花坛', x: 146, y: 34, r: 7 },
  { id: 'obs-4', name: '路障', x: 84, y: 98, r: 6 },
  { id: 'obs-5', name: '配电箱', x: 170, y: 92, r: 5 },
]

export const DEFAULT_LIMITS: Limits = {
  maxSpeed: 5,
  autoSpeed: 4.5,
  maxAngle: 45,
  lowBattery: 20,
  obstacleNear: 1.0,
}

export const DEFAULT_RANGE: SensorRange = {
  accelMax: 4,
  gyroMax: 120,
  mmwaveMax: 50,
  ultrasonicMax: 5,
  tempMin: -10,
  tempMax: 60,
  humidityMin: 0,
  humidityMax: 100,
  pressureMin: 80,
  pressureMax: 120,
}

// ── 图表配色（深色表面验证通过的分类色与状态色） ──
export const CHART_COLORS = {
  surface: '#1a1a19',
  grid: '#2c2c2a',
  axis: '#383835',
  muted: '#898781',
  text: '#ffffff',
  text2: '#c3c2b7',
  series: ['#3987e5', '#d95926', '#199e70'],
  good: '#0ca30c',
  warning: '#fab219',
  serious: '#ec835a',
  critical: '#d03b3b',
}

// ── 告警类型元数据 ──
export const ALARM_META: Record<AlarmType, { label: string; level: AlarmLevel }> = {
  offline: { label: '设备离线', level: 'critical' },
  low_battery: { label: '电量低', level: 'critical' },
  overspeed: { label: '车速超限', level: 'serious' },
  obstacle_near: { label: '障碍物距离过近', level: 'critical' },
  gps_lost: { label: '定位丢失', level: 'serious' },
  sensor_anomaly: { label: '传感器数据异常', level: 'warning' },
  task_failed: { label: '任务失败', level: 'serious' },
}

export const LEVEL_LABEL: Record<AlarmLevel, string> = {
  warning: '警告',
  serious: '严重',
  critical: '紧急',
}

export const LEVEL_COLOR: Record<AlarmLevel, string> = {
  warning: CHART_COLORS.warning,
  serious: CHART_COLORS.serious,
  critical: CHART_COLORS.critical,
}

export const MODE_LABEL: Record<VehicleMode, string> = {
  manual: '手动',
  auto: '自动',
  sim: '仿真待机',
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: '管理员',
  operator: '操作员',
  viewer: '查看员',
}

export const ROLE_DESC: Record<Role, string> = {
  admin: '全部权限：监控、控制、任务、日志与用户管理',
  operator: '监控 + 控制 + 任务下发 + 日志查看',
  viewer: '仅监控与日志查看，无控制权限',
}

export const CMD_LABEL: Record<string, string> = {
  forward: '前进',
  backward: '后退',
  left: '左转',
  right: '右转',
  stop: '停止',
  brake: '刹车',
  estop: '急停',
  release_estop: '解除急停',
}

export const TASK_ACTION_LABEL: Record<string, string> = {
  dispatched: '下发',
  paused: '暂停',
  resumed: '恢复',
  completed: '完成',
  failed: '失败',
  terminated: '终止',
}

// ── 传感器中文名（异常提示用） ──
export const SENSOR_LABEL: Record<string, string> = {
  'accel.x': '加速度X',
  'accel.y': '加速度Y',
  'accel.z': '加速度Z',
  'gyro.x': '陀螺仪X',
  'gyro.y': '陀螺仪Y',
  'gyro.z': '陀螺仪Z',
  mmwave: '毫米波测距',
  ultrasonic: '超声波测距',
  temp: '温度',
  humidity: '湿度',
  pressure: '气压',
}

// 本地存储键
export const STORAGE_KEY = 'ugv_token'
export const STORAGE_USER_KEY = 'ugv_user'

// 默认任务终点（用于演示）
export const DEFAULT_END: Point = { x: 180, y: 60 }
