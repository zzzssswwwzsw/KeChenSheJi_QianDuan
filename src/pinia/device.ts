// pinia/device.ts —— 设备实时状态：WebSocket 连接管理、遥测数据清洗（NaN/突变兜底）与曲线缓存

import { defineStore } from 'pinia'
import { markRaw } from 'vue'
import { RealtimeClient, type ReconnectInfo } from '@/utils/ws'
import { DEFAULT_RANGE, DEFAULT_LIMITS, SENSOR_LABEL } from '@/config'
import { useAlertStore } from './alert'
import { useTaskStore } from './task'
import type { ConnectionStatus, Limits, SensorRange, Sensors, Telemetry, VehicleMode } from '@/types'

const IMU_MAX = 80 // 约 16 秒（5Hz）
const TRACK_MAX = 600 // 约 2 分钟
const ANOMALY_ALARM_INTERVAL = 3000

let client: RealtimeClient | null = null
// 异常字段提示保持展示的截止时间（避免单帧异常一闪而过）
let anomalyHoldUntil = 0

export interface TrackPoint {
  x: number
  y: number
  mode: VehicleMode
  t: number
}

export interface ImuPoint {
  t: number
  ax: number
  ay: number
  az: number
  gx: number
  gy: number
  gz: number
}

export interface RangePoint {
  t: number
  mmwave: number
  ultrasonic: number
}

// 允许的帧间突变阈值（仅对 IMU 做突变检测，测距变化快不参与突变判定）
const JUMP_LIMIT: Record<string, number> = { 'accel.x': 2, 'accel.y': 2, 'accel.z': 2, 'gyro.x': 60, 'gyro.y': 60, 'gyro.z': 60 }

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export const useDeviceStore = defineStore('device', {
  state: () => ({
    status: 'connecting' as ConnectionStatus,
    reconnectInfo: null as ReconnectInfo | null,
    dataStale: false,
    lastTelemetryAt: 0,
    telemetry: null as Telemetry | null,
    lidar: [] as Array<[number, number]>,
    limits: { ...DEFAULT_LIMITS } as Limits,
    range: { ...DEFAULT_RANGE } as SensorRange,
    track: [] as TrackPoint[],
    imuBuf: [] as ImuPoint[],
    rangeBuf: [] as RangePoint[],
    lastValid: {} as Record<string, number>,
    anomalyFields: [] as string[],
    anomalyCount: 0,
    lastRawSensors: null as Sensors | null,
    // 非响应式辅助状态
    offlineAlarmPushed: false,
    lastAnomalyAlarmAt: {} as Record<string, number>,
  }),
  getters: {
    /** 车端是否在线（WebSocket 正常、有数据且车端未上报离线） */
    isOnline(state): boolean {
      return state.status === 'connected' && !state.dataStale && state.telemetry?.vehicle.online === true
    },
    vehicle: (s) => s.telemetry?.vehicle ?? null,
    gps: (s) => s.telemetry?.gps ?? null,
    sensors: (s) => s.telemetry?.sensors ?? null,
    task: (s) => s.telemetry?.task ?? null,
  },
  actions: {
    // ── 实时连接生命周期 ──
    startRealtime(token: string) {
      this.stopRealtime()
      const url = import.meta.env.VITE_WS_URL || 'ws://127.0.0.1:3001/ws'
      const c = new RealtimeClient(url, token)
      client = markRaw(c)
      this.status = 'connecting'
      this.dataStale = false

      c.onStatus = (status, info) => {
        this.status = status
        this.reconnectInfo = info || null
        if (status === 'connected') {
          this.offlineAlarmPushed = false
        } else if (status === 'reconnecting' || status === 'failed') {
          this.pushOfflineAlarm(status === 'failed' ? '实时连接重连失败，请检查仿真平台服务或网络' : '与车端的实时连接中断，正在自动重连…')
        }
      }
      c.onStale = () => {
        if (this.status === 'connected') {
          this.dataStale = true
          this.pushOfflineAlarm('超过 1.5 秒未收到车端数据，设备可能离线')
        }
      }
      c.on('hello', (data) => this.applyTelemetry(data))
      c.on('telemetry', (data) => this.applyTelemetry(data))
      c.on('alarm', (alarm) => useAlertStore().fromServer(alarm))
      c.on('status', (data) => {
        if (data.online) {
          this.dataStale = false
          this.offlineAlarmPushed = false
        }
      })
      c.on('task_result', (data) => useTaskStore().handleResult(data))
      c.connect()
      c.startStaleWatch()
    },
    stopRealtime() {
      if (client) {
        client.close()
        client = null
      }
      this.status = 'connecting'
      this.dataStale = false
      this.reconnectInfo = null
    },
    retryRealtime() {
      client?.retryNow()
    },
    pushOfflineAlarm(message: string) {
      if (this.offlineAlarmPushed) return
      this.offlineAlarmPushed = true
      useAlertStore().fromLocal('offline', 'critical', '离线', message)
    },

    // ── 遥测数据清洗：NaN / 越界 / 突变 → 使用上一帧有效值兜底 ──
    sanitizeSensors(raw: Sensors, anomalies: string[]): Sensors {
      const prev = this.lastValid
      const range = this.range
      const check = (key: string, rawValue: unknown, min: number, max: number): number | null => {
        const v = numOrNull(rawValue)
        const last = prev[key]
        if (v === null) {
          anomalies.push(`${key}=NaN`)
          return last ?? null
        }
        if (v < min || v > max) {
          anomalies.push(`${key}=${v}`)
          return last ?? null
        }
        const jump = JUMP_LIMIT[key]
        if (jump !== undefined && last !== undefined && Math.abs(v - last) > jump) {
          anomalies.push(`${key}=突变(${v})`)
          return last
        }
        prev[key] = v
        return v
      }
      return {
        accel: {
          x: check('accel.x', raw.accel?.x, -range.accelMax, range.accelMax),
          y: check('accel.y', raw.accel?.y, -range.accelMax, range.accelMax),
          z: check('accel.z', raw.accel?.z, -range.accelMax, range.accelMax),
        },
        gyro: {
          x: check('gyro.x', raw.gyro?.x, -range.gyroMax, range.gyroMax),
          y: check('gyro.y', raw.gyro?.y, -range.gyroMax, range.gyroMax),
          z: check('gyro.z', raw.gyro?.z, -range.gyroMax, range.gyroMax),
        },
        mmwave: check('mmwave', raw.mmwave, 0, range.mmwaveMax),
        ultrasonic: check('ultrasonic', raw.ultrasonic, 0, range.ultrasonicMax),
        temp: check('temp', raw.temp, range.tempMin, range.tempMax),
        humidity: check('humidity', raw.humidity, range.humidityMin, range.humidityMax),
        pressure: check('pressure', raw.pressure, range.pressureMin, range.pressureMax),
      }
    },

    applyTelemetry(payload: Telemetry) {
      const rawSensors = payload.sensors
      const anomalies: string[] = []
      const cleanSensors = this.sanitizeSensors(rawSensors, anomalies)
      this.lastRawSensors = rawSensors

      if (anomalies.length) {
        this.anomalyFields = anomalies.map((a) => a.split('=')[0])
        anomalyHoldUntil = Date.now() + 4000
        this.anomalyCount += anomalies.length
        const now = Date.now()
        const store = useAlertStore()
        for (const item of anomalies) {
          const [key, rawText] = item.split('=')
          if (now - (this.lastAnomalyAlarmAt[key] || 0) < ANOMALY_ALARM_INTERVAL) continue
          this.lastAnomalyAlarmAt[key] = now
          const label = SENSOR_LABEL[key] || key
          store.fromLocal('sensor_anomaly', 'warning', item.replace('=', ': '), `${label} 数据异常（${rawText}），已使用上一帧有效数据兜底`)
        }
      } else if (Date.now() > anomalyHoldUntil) {
        this.anomalyFields = []
      }

      if (payload.lidar) this.lidar = payload.lidar
      if (payload.limits) this.limits = payload.limits
      if (payload.range) this.range = payload.range

      this.telemetry = { ...payload, sensors: cleanSensors }
      this.lastTelemetryAt = payload.ts || Date.now()
      this.dataStale = false
      this.offlineAlarmPushed = false

      const v = payload.vehicle
      const t = payload.ts
      const last = this.track[this.track.length - 1]
      if (!last || Math.hypot(v.x - last.x, v.y - last.y) > 0.02) {
        this.track.push({ x: v.x, y: v.y, mode: v.mode, t })
        if (this.track.length > TRACK_MAX) this.track.shift()
      }

      const s = cleanSensors
      this.imuBuf.push({
        t,
        ax: s.accel.x ?? 0,
        ay: s.accel.y ?? 0,
        az: s.accel.z ?? 0,
        gx: s.gyro.x ?? 0,
        gy: s.gyro.y ?? 0,
        gz: s.gyro.z ?? 0,
      })
      if (this.imuBuf.length > IMU_MAX) this.imuBuf.shift()

      this.rangeBuf.push({ t, mmwave: s.mmwave ?? 0, ultrasonic: s.ultrasonic ?? 0 })
      if (this.rangeBuf.length > IMU_MAX) this.rangeBuf.shift()
    },

    reset() {
      this.stopRealtime()
      this.telemetry = null
      this.lidar = []
      this.track = []
      this.imuBuf = []
      this.rangeBuf = []
      this.lastValid = {}
      this.anomalyFields = []
      this.anomalyCount = 0
      anomalyHoldUntil = 0
    },
  },
})
