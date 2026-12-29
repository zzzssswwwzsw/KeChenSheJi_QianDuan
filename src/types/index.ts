// types/index.ts —— 全局 TypeScript 类型定义

export type Role = 'admin' | 'operator' | 'viewer'

export interface User {
  username: string
  name: string
  role: Role
  enabled?: boolean
}

export type VehicleMode = 'manual' | 'auto' | 'sim'

export interface VehicleState {
  x: number
  y: number
  heading: number
  speed: number
  battery: number
  mode: VehicleMode
  estop: boolean
  online: boolean
  load: number
  odometer: number
}

export interface GpsInfo {
  valid: boolean
  lat: number | null
  lng: number | null
  altitude: number | null
}

export interface Sensors {
  accel: { x: number | null; y: number | null; z: number | null }
  gyro: { x: number | null; y: number | null; z: number | null }
  mmwave: number | null
  ultrasonic: number | null
  temp: number | null
  humidity: number | null
  pressure: number | null
}

export type TaskStatus = 'running' | 'paused' | 'completed' | 'failed' | 'terminated'

export interface Point {
  x: number
  y: number
}

export interface TaskState {
  id: string
  name: string
  status: TaskStatus
  progress: number
  currentStep: string
  currentStepIndex: number
  steps: string[]
  remainingSec: number
  failureReason: string
  path: Point[]
  waypoints: Point[]
  end: Point
  photoTaken: boolean
}

export interface SensorRange {
  accelMax: number
  gyroMax: number
  mmwaveMax: number
  ultrasonicMax: number
  tempMin: number
  tempMax: number
  humidityMin: number
  humidityMax: number
  pressureMin: number
  pressureMax: number
}

export interface Limits {
  maxSpeed: number
  autoSpeed: number
  maxAngle: number
  lowBattery: number
  obstacleNear: number
}

export interface Telemetry {
  ts: number
  vehicle: VehicleState
  gps: GpsInfo
  sensors: Sensors
  task: TaskState | null
  lidar?: Array<[number, number]>
  limits?: Limits
  range?: SensorRange
}

export type AlarmType =
  | 'offline'
  | 'low_battery'
  | 'overspeed'
  | 'obstacle_near'
  | 'gps_lost'
  | 'sensor_anomaly'
  | 'task_failed'

export type AlarmLevel = 'warning' | 'serious' | 'critical'

export interface Alarm {
  id: string
  ts: number
  type: AlarmType
  level: AlarmLevel
  value: string
  message: string
  source: 'vehicle' | 'local'
  dismissed?: boolean
}

export interface OpLog {
  id: string
  ts: number
  user: string
  username: string
  cmd: string
  params: Record<string, number | string | undefined>
  ok: boolean
  message: string
  seq?: number
  retryCount?: number
}

export interface TaskLog {
  id: string
  ts: number
  taskId: string
  taskName: string
  action: string
  user: string
  message: string
}

export interface TaskTemplate {
  id: string
  name: string
  waypoints: Point[]
  end?: Point
  avoid: boolean
  endActions: string[]
}

export interface PlanResult {
  path: Point[]
  distance: number
  legs: number
  start: Point
  waypoints: Point[]
  end: Point
  avoid: boolean
}

export interface HistorySample {
  t: number
  x: number
  y: number
  heading: number
  speed: number
  battery: number
  mode: VehicleMode | string
  alert: boolean
  accel: { x: number; y: number; z: number }
  gyro: { x: number; y: number; z: number }
  mmwave: number
  ultrasonic: number
  temp: number
  humidity: number
  pressure: number
}

export interface HistoryResult {
  list: HistorySample[]
  from: number
  to: number
}

export type SimEventType =
  | 'low_battery'
  | 'overspeed'
  | 'obstacle'
  | 'gps_lost'
  | 'anomaly'
  | 'command_fail'
  | 'offline'
  | 'ws_drop'
  | 'reset'

export type ConnectionStatus = 'connected' | 'connecting' | 'reconnecting' | 'failed'
