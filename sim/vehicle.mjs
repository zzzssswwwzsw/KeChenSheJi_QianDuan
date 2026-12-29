// vehicle.mjs —— 无人车仿真模型：运动学、传感器、激光雷达、路径规划与任务执行

import { MAP, OBSTACLES, LIMITS, VEHICLE_START } from './config.mjs'

const DEG = Math.PI / 180
export const round = (v, n = 2) => Number(v.toFixed(n))
export const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

// ── 几何与射线 ──

/** 射线 (x,y,angle) 与障碍物/地图边界的最近交点距离 */
export function raycast(x, y, angleRad, maxDist = 60) {
  const dx = Math.cos(angleRad)
  const dy = Math.sin(angleRad)
  let best = maxDist

  for (const o of OBSTACLES) {
    const ox = o.x - x
    const oy = o.y - y
    const proj = ox * dx + oy * dy
    if (proj < 0) continue
    const perp2 = ox * ox + oy * oy - proj * proj
    const r2 = o.r * o.r
    if (perp2 > r2) continue
    const t = proj - Math.sqrt(r2 - perp2)
    if (t >= 0 && t < best) best = t
  }

  // 地图边界
  if (dx > 1e-6) best = Math.min(best, (MAP.width - x) / dx)
  if (dx < -1e-6) best = Math.min(best, -x / dx)
  if (dy > 1e-6) best = Math.min(best, (MAP.height - y) / dy)
  if (dy < -1e-6) best = Math.min(best, -y / dy)
  return Math.max(0, best)
}

/** 局部坐标点是否位于任一障碍物膨胀范围内 */
export function inObstacle(p, margin = 0) {
  if (p.x < margin || p.y < margin || p.x > MAP.width - margin || p.y > MAP.height - margin) return true
  return OBSTACLES.some((o) => Math.hypot(p.x - o.x, p.y - o.y) < o.r + margin)
}

/** 线段 a→b 是否与膨胀后的障碍物相交 */
function segmentBlocked(a, b, margin) {
  for (const o of OBSTACLES) {
    const abx = b.x - a.x
    const aby = b.y - a.y
    const len2 = abx * abx + aby * aby || 1
    const t = clamp(((o.x - a.x) * abx + (o.y - a.y) * aby) / len2, 0, 1)
    const px = a.x + abx * t
    const py = a.y + aby * t
    if (Math.hypot(o.x - px, o.y - py) < o.r + margin) return true
  }
  return false
}

// ── 路径规划（网格 A* + 视线平滑） ──

const CELL = 5
const CLEARANCE = 3.5 // 车身安全半径（米）

function astar(start, goal) {
  const cols = Math.round(MAP.width / CELL)
  const rows = Math.round(MAP.height / CELL)
  const key = (c, r) => r * cols + c
  const toCell = (p) => ({
    c: clamp(Math.round(p.x / CELL), 0, cols - 1),
    r: clamp(Math.round(p.y / CELL), 0, rows - 1),
  })
  const center = (c, r) => ({ x: c * CELL, y: r * CELL })
  const passable = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !inObstacle(center(c, r), CLEARANCE)

  const s = toCell(start)
  const g = toCell(goal)
  const open = [{ ...s, g: 0, f: 0, parent: null }]
  const best = new Map([[key(s.c, s.r), 0]])
  const closed = new Set()

  while (open.length) {
    // 网格规模小（40×24），线性取最小 f 足够
    let bi = 0
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i
    const cur = open.splice(bi, 1)[0]
    const ck = key(cur.c, cur.r)
    if (closed.has(ck)) continue
    closed.add(ck)
    if (cur.c === g.c && cur.r === g.r) {
      const pts = []
      for (let n = cur; n; n = n.parent) pts.push(center(n.c, n.r))
      pts.reverse()
      pts[0] = { ...start }
      pts[pts.length - 1] = { ...goal }
      return pts
    }
    for (let dc = -1; dc <= 1; dc++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (!dc && !dr) continue
        const nc = cur.c + dc
        const nr = cur.r + dr
        // 斜向移动时禁止穿越障碍物拐角
        if (dc && dr && (!passable(cur.c + dc, cur.r) || !passable(cur.c, cur.r + dr))) continue
        const nk = key(nc, nr)
        const isGoal = nc === g.c && nr === g.r
        const isStart = nc === s.c && nr === s.r
        if (closed.has(nk) || (!isGoal && !isStart && !passable(nc, nr))) continue
        const stepCost = dc && dr ? Math.SQRT2 : 1
        const ng = cur.g + stepCost
        if (best.has(nk) && ng >= best.get(nk)) continue
        best.set(nk, ng)
        const h = Math.hypot(g.c - nc, g.r - nr)
        open.push({ c: nc, r: nr, g: ng, f: ng + h, parent: cur })
      }
    }
  }
  return null
}

/** 视线平滑：跳过可直线到达的中间点 */
function smooth(pts, margin) {
  if (pts.length <= 2) return pts
  const out = [pts[0]]
  let i = 0
  while (i < pts.length - 1) {
    let j = pts.length - 1
    while (j > i + 1 && segmentBlocked(pts[i], pts[j], margin)) j--
    out.push(pts[j])
    i = j
  }
  return out
}

/**
 * 规划从 start 经 waypoints 到 end 的路径
 * @returns {{path: Array<{x:number,y:number}>, distance: number, legs: number}}
 */
export function planPath(start, waypoints, end, avoid = true) {
  const all = [start, ...waypoints, end]
  for (const p of [...waypoints, end]) {
    if (p.x < 2 || p.y < 2 || p.x > MAP.width - 2 || p.y > MAP.height - 2) {
      throw new Error('目标点超出地图范围')
    }
    if (inObstacle(p, 1)) throw new Error('目标点位于障碍物内，请重新选择')
  }
  let path = [all[0]]
  for (let i = 0; i < all.length - 1; i++) {
    let leg
    if (avoid) {
      leg = astar(all[i], all[i + 1])
      if (!leg) throw new Error('未找到可行避障路径，请调整途经点')
      leg = smooth(leg, CLEARANCE)
    } else {
      leg = [all[i], all[i + 1]]
    }
    path = path.concat(leg.slice(1))
  }
  let distance = 0
  for (let i = 1; i < path.length; i++) distance += dist(path[i - 1], path[i])
  return { path: path.map((p) => ({ x: round(p.x, 1), y: round(p.y, 1) })), distance: round(distance, 1), legs: all.length - 1 }
}

// ── 车辆仿真模型 ──

const EVENT_DURATION = { overspeed: 4000, obstacle: 6000, gps_lost: 6000, offline: 6000 }

export class VehicleSim {
  constructor() {
    this.reset()
  }

  reset() {
    this.x = VEHICLE_START.x
    this.y = VEHICLE_START.y
    this.heading = VEHICLE_START.heading
    this.speed = 0 // km/h（带符号前的标量，方向由 drive 决定）
    this.drive = 0 // 1 前进 / -1 后退 / 0 停止
    this.targetSpeed = 0
    this.turnRate = 0 // 原地转向角速度（度/秒）
    this.mode = 'sim' // manual | auto | sim
    this.battery = 78
    this.load = 34
    this.estop = false
    this.gpsLost = false
    this.online = true
    this.photoTaken = false
    this.odometer = 0
    this.events = { overspeed: 0, obstacle: 0, gps_lost: 0, offline: 0 }
    this.failNextCommand = false
    this.anomalyNext = false
    this.task = null
    this.alarmQueue = []
  }

  // ── 告警入队 ──
  emitAlarm(type, level, value, message) {
    this.alarmQueue.push({ type, level, value, message })
  }

  // ── 手动控制指令 ──
  /**
   * @returns {{ok: boolean, message: string}}
   */
  applyCommand(cmd, payload = {}) {
    if (cmd === 'release_estop') {
      if (!this.estop) return { ok: false, message: '当前未处于急停状态' }
      this.estop = false
      return { ok: true, message: '急停已解除，控制已解锁' }
    }
    if (this.estop) return { ok: false, message: '急停锁定中，请先解锁' }

    if (cmd === 'estop' || cmd === 'stop' || cmd === 'brake') {
      this.drive = 0
      this.targetSpeed = 0
      this.turnRate = 0
      if (cmd === 'estop') {
        this.estop = true
        this.speed = 0
        if (this.task && this.task.status === 'running') this.terminateTask('急停触发，任务终止')
      }
      this.mode = this.task && this.task.status === 'running' ? 'auto' : 'manual'
      if (cmd === 'estop') this.mode = 'manual'
      return { ok: true, message: cmd === 'estop' ? '急停指令已执行，车辆已锁止' : cmd === 'brake' ? '已刹车' : '车辆已停止' }
    }

    // 运行中的自动任务不允许手动接管，避免指令冲突
    if (this.task && this.task.status === 'running') return { ok: false, message: '自动任务执行中，请先暂停或终止任务' }

    const speed = clamp(Number(payload.speed ?? 2), 0.5, LIMITS.maxSpeed)
    const angle = clamp(Number(payload.angle ?? 20), 5, LIMITS.maxAngle)

    switch (cmd) {
      case 'forward':
        this.drive = 1
        this.targetSpeed = speed
        this.turnRate = 0
        break
      case 'backward':
        this.drive = -1
        this.targetSpeed = Math.min(speed, 2)
        this.turnRate = 0
        break
      case 'left':
        this.drive = 0
        this.targetSpeed = 0
        this.turnRate = angle * 1.6
        break
      case 'right':
        this.drive = 0
        this.targetSpeed = 0
        this.turnRate = -angle * 1.6
        break
      default:
        return { ok: false, message: `未知指令: ${cmd}` }
    }
    this.mode = 'manual'
    return { ok: true, message: `指令 ${cmd} 已接受` }
  }

  // ── 任务控制 ──
  startTask(task, path) {
    if (this.estop) throw new Error('急停锁定中，无法下发任务')
    if (this.task && this.task.status === 'running') throw new Error('已有任务正在执行')
    // 重新从当前位置拼接完整路径（起点可能已变化）
    const full = [{ x: this.x, y: this.y }, ...path.slice(1)]
    let total = 0
    const cumulative = [0]
    for (let i = 1; i < full.length; i++) {
      total += dist(full[i - 1], full[i])
      cumulative.push(total)
    }
    const targets = [...task.waypoints, task.end].map((p) => ({ x: p.x, y: p.y }))
    // 每个目标点对应的累计里程比例
    const targetProgress = []
    let ti = 0
    for (let i = 1; i < full.length && ti < targets.length; i++) {
      if (dist(full[i], targets[ti]) < 3) {
        targetProgress.push(total ? cumulative[i] / total : 1)
        ti++
      }
    }
    while (targetProgress.length < targets.length) targetProgress.push(1)

    const steps = []
    task.waypoints.forEach((_, i) => steps.push(`前往途经点 ${i + 1}`))
    steps.push('前往终点')
    if (task.endActions?.includes('stop')) steps.push('停车')
    if (task.endActions?.includes('photo')) steps.push('拍照')

    this.task = {
      id: task.id,
      name: task.name,
      waypoints: task.waypoints,
      end: task.end,
      avoid: task.avoid,
      endActions: task.endActions || [],
      path: full,
      totalDist: total,
      targetProgress,
      steps,
      status: 'running',
      progress: 0,
      currentStepIndex: 0,
      currentStep: steps[0],
      covered: 0,
      remainingSec: 0,
      startedAt: Date.now(),
      finishedAt: null,
      failureReason: '',
      pausedAt: 0,
    }
    this.mode = 'auto'
    this.estop = false
    return this.task
  }

  pauseTask() {
    if (!this.task || this.task.status !== 'running') return false
    this.task.status = 'paused'
    this.task.pausedAt = Date.now()
    this.speed = 0
    this.targetSpeed = 0
    return true
  }

  resumeTask() {
    if (!this.task || this.task.status !== 'paused') return false
    this.task.status = 'running'
    return true
  }

  terminateTask(reason = '用户终止任务') {
    if (!this.task || !['running', 'paused'].includes(this.task.status)) return false
    this.task.status = 'terminated'
    this.task.failureReason = reason
    this.task.finishedAt = Date.now()
    this.speed = 0
    this.targetSpeed = 0
    this.drive = 0
    this.mode = 'sim'
    return true
  }

  failTask(reason) {
    if (!this.task || this.task.status !== 'running') return
    this.task.status = 'failed'
    this.task.failureReason = reason
    this.task.finishedAt = Date.now()
    this.speed = 0
    this.targetSpeed = 0
    this.drive = 0
    this.mode = 'sim'
  }

  // ── 故障注入 ──
  triggerEvent(type) {
    const now = Date.now()
    switch (type) {
      case 'low_battery':
        this.battery = 12
        // 标记已告警，避免 tick 中阈值穿越检测再次重复告警
        this._lowBatteryAlarmed = true
        this.emitAlarm('low_battery', 'critical', '12%', `剩余电量 12%，低于阈值 ${LIMITS.lowBattery}%`)
        return '已注入低电量事件'
      case 'overspeed':
        this.events.overspeed = now + EVENT_DURATION.overspeed
        this.emitAlarm('overspeed', 'serious', '6.4 km/h', `当前车速 6.4 km/h，超过限速 ${LIMITS.maxSpeed} km/h`)
        return '已注入超速事件'
      case 'obstacle':
        this.events.obstacle = now + EVENT_DURATION.obstacle
        this.emitAlarm('obstacle_near', 'critical', '0.6 m', `前方障碍物距离 0.6 m，低于安全距离 ${LIMITS.obstacleNear} m`)
        if (this.task && this.task.status === 'running') this.failTask('检测到障碍物，任务终止')
        return '已注入障碍物过近事件'
      case 'gps_lost':
        this.events.gps_lost = now + EVENT_DURATION.gps_lost
        this.emitAlarm('gps_lost', 'serious', '无信号', 'GPS 定位信号丢失')
        return '已注入定位丢失事件'
      case 'offline':
        this.events.offline = now + EVENT_DURATION.offline
        this.emitAlarm('offline', 'critical', '离线', '车端连接中断，设备离线')
        return '已注入设备离线事件（持续 6 秒）'
      case 'anomaly':
        this.anomalyNext = true
        this.emitAlarm('sensor_anomaly', 'warning', 'gyro.y=NaN', '陀螺仪 Y 轴出现 NaN 异常值，已使用上一帧有效数据兜底')
        return '已注入传感器数据异常事件'
      case 'command_fail':
        this.failNextCommand = true
        return '下一次控制指令将失败一次（用于演示自动重试）'
      case 'reset':
        this.battery = 78
        this.events = { overspeed: 0, obstacle: 0, gps_lost: 0, offline: 0 }
        this.failNextCommand = false
        if (this.task && ['failed', 'terminated'].includes(this.task.status)) this.task = null
        return '仿真状态已恢复正常'
      default:
        return null
    }
  }

  // ── 状态推进 ──
  tick(dtSec, now = Date.now()) {
    this.updateEvents(now)

    if (this.estop) {
      this.speed = 0
    } else if (this.task && this.task.status === 'running') {
      this.updateAutoTask(dtSec)
    } else {
      // 手动 / 待机
      const target = this.drive === 0 ? 0 : this.targetSpeed
      if (this.speed < target) this.speed = Math.min(target, this.speed + 1.8 * dtSec)
      else if (this.speed > target) this.speed = Math.max(target, this.speed - (this.drive === 0 ? 8 : 2.5) * dtSec)
      if (this.drive !== 0 && this.speed > 0) {
        const v = (this.speed / 3.6) * (this.drive > 0 ? 1 : -1)
        this.moveBy(Math.cos(this.heading * DEG) * v * dtSec, Math.sin(this.heading * DEG) * v * dtSec)
      }
      if (this.turnRate !== 0) {
        this.heading = (this.heading + this.turnRate * dtSec + 360) % 360
      }
      if (this.drive === 0 && this.speed === 0 && this.turnRate === 0 && this.mode === 'manual') {
        this.mode = 'sim'
      }
    }

    // 电量随行驶缓慢消耗
    if (this.speed > 0.1) this.battery = Math.max(5, this.battery - this.speed * 0.0008 * dtSec)
    this.battery = round(this.battery, 2)
    this.load = round(36 + this.speed * 3.2 + Math.sin(now / 900) * 4, 1)

    // 低电量阈值告警（仅在跨过阈值时触发一次）
    if (this.battery < LIMITS.lowBattery && !this._lowBatteryAlarmed) {
      this._lowBatteryAlarmed = true
      this.emitAlarm('low_battery', 'critical', `${this.battery}%`, `剩余电量 ${this.battery}%，低于阈值 ${LIMITS.lowBattery}%`)
    }
    if (this.battery >= LIMITS.lowBattery) this._lowBatteryAlarmed = false
  }

  updateEvents(now) {
    const wasOffline = !this.online
    this.online = !(this.events.offline > now)
    if (wasOffline && this.online) this._wasOffline = true
    this.gpsLost = this.events.gps_lost > now
  }

  updateAutoTask(dt) {
    const task = this.task
    const v = LIMITS.autoSpeed / 3.6 // m/s
    this.speed = Math.min(LIMITS.autoSpeed, this.speed + 2.5 * dt)
    let remain = v * dt
    const path = task.path

    // 沿路径推进，逐段消耗剩余位移
    while (remain > 0 && task.covered < task.totalDist) {
      // 找到当前所在路径段
      let segEnd = 1
      let acc = 0
      for (let i = 1; i < path.length; i++) {
        const seg = dist(path[i - 1], path[i])
        if (acc + seg > task.covered) {
          segEnd = i
          break
        }
        acc += seg
        segEnd = i + 1
      }
      if (segEnd >= path.length) break
      const a = path[segEnd - 1]
      const b = path[segEnd]
      const segLen = dist(a, b) || 1e-6
      const step = Math.min(remain, segLen - (task.covered - acc))
      task.covered = Math.min(task.totalDist, task.covered + step)
      remain -= step
      const ratio = clamp((task.covered - acc) / segLen, 0, 1)
      const nx = a.x + (b.x - a.x) * ratio
      const ny = a.y + (b.y - a.y) * ratio
      const heading = (Math.atan2(b.y - a.y, b.x - a.x) / DEG + 360) % 360
      this.moveBy(nx - this.x, ny - this.y)
      this.heading = heading
    }

    task.progress = round(clamp(task.covered / (task.totalDist || 1), 0, 1) * 100, 1)
    task.remainingSec = Math.max(0, Math.round((task.totalDist - task.covered) / v))

    // 计算当前步骤
    let idx = task.targetProgress.findIndex((p) => task.progress < p * 100 - 0.01)
    if (idx === -1) idx = task.targetProgress.length // 到达终点后进入停车/拍照步骤

    if (task.covered >= task.totalDist - 0.01) {
      // 到达终点
      const stopIdx = task.targetProgress.length
      const actions = task.endActions || []
      if (actions.includes('stop') && idx === stopIdx) {
        this.speed = 0
        idx = stopIdx + 1
      }
      const photoIdx = stopIdx + (actions.includes('stop') ? 1 : 0)
      if (actions.includes('photo') && idx >= photoIdx) {
        this.photoTaken = true
        idx = photoIdx + 1
      }
      task.status = 'completed'
      task.progress = 100
      task.remainingSec = 0
      task.currentStepIndex = task.steps.length - 1
      task.currentStep = task.steps[task.currentStepIndex] + '（已完成）'
      task.finishedAt = Date.now()
      this.speed = 0
      this.mode = 'sim'
      return
    }
    task.currentStepIndex = Math.min(idx, task.steps.length - 1)
    task.currentStep = task.steps[task.currentStepIndex]
  }

  moveBy(dx, dy) {
    const nx = clamp(this.x + dx, 2, MAP.width - 2)
    const ny = clamp(this.y + dy, 2, MAP.height - 2)
    this.odometer += Math.hypot(nx - this.x, ny - this.y)
    this.x = nx
    this.y = ny
  }

  // ── 传感器仿真 ──
  buildSensors(now) {
    const t = now / 1000
    const speed = this.reportedSpeed(now)
    const turning = this.turnRate !== 0 || this.heading
    const sensors = {
      accel: {
        x: round(Math.sin(t * 1.7) * 0.12 + (this.drive !== 0 ? this.drive * 0.25 : 0) + Math.sin(t * 5.3) * 0.03, 3),
        y: round(Math.cos(t * 1.3) * 0.1 + this.turnRate * 0.004, 3),
        z: round(1 + Math.sin(t * 2.1) * 0.02 + Math.sin(t * 7.7) * 0.01, 3),
      },
      gyro: {
        x: round(Math.sin(t * 0.9) * 0.8, 2),
        y: round(Math.cos(t * 1.1) * 0.6, 2),
        z: round(this.turnRate * 0.9 + Math.sin(t * 2.3) * 0.5 + (speed > 0 ? Math.sin(t * 0.6) * 2 : 0), 2),
      },
      mmwave: 0,
      ultrasonic: 0,
      temp: round(24.6 + Math.sin(t * 0.15) * 0.7 + Math.random() * 0.1, 2),
      humidity: round(48.2 + Math.sin(t * 0.1) * 1.6 + Math.random() * 0.2, 1),
      pressure: round(101.3 + Math.sin(t * 0.07) * 0.25, 2),
    }
    void turning

    // 毫米波：车头 ±15° 扇区最近障碍距离
    let front = 30
    for (let a = -15; a <= 15; a += 5) {
      front = Math.min(front, raycast(this.x, this.y, (this.heading + a) * DEG, 30))
    }
    const obstacleActive = this.events.obstacle > now
    sensors.mmwave = round(obstacleActive ? 0.6 : clamp(front + Math.sin(t * 3) * 0.05, 0.3, 30), 2)
    sensors.ultrasonic = round(obstacleActive ? 0.6 : clamp(sensors.mmwave > 3 ? 2.6 + Math.sin(t * 1.9) * 0.35 + Math.random() * 0.05 : sensors.mmwave, 0.2, 5), 2)

    // 异常注入：用 null 表达 NaN（JSON 不支持 NaN）
    if (this.anomalyNext) {
      sensors.gyro.y = null
      sensors.temp = 999
      this.anomalyNext = false
    }
    return sensors
  }

  reportedSpeed(now) {
    const raw = clamp(this.speed, 0, LIMITS.maxSpeed)
    if (this.events.overspeed > now) return 6.4
    return round(raw, 2)
  }

  buildLidar() {
    const points = []
    for (let a = 0; a < 360; a += 2) {
      const d = raycast(this.x, this.y, (this.heading + a) * DEG, 28)
      points.push([a, round(d, 2)])
    }
    return points
  }

  gps(now) {
    const valid = !this.gpsLost
    return {
      valid,
      lat: valid ? round(MAP.originLat + this.y / MAP.metersPerLat, 6) : null,
      lng: valid ? round(MAP.originLng + this.x / MAP.metersPerLng, 6) : null,
      altitude: valid ? round(MAP.altitudeBase + Math.sin(this.x / 28) * 1.1 + this.y / 90, 2) : null,
    }
  }

  /** 完整遥测快照（WebSocket 推送与历史采样共用） */
  snapshot(now = Date.now()) {
    const task = this.task
    return {
      ts: now,
      vehicle: {
        x: round(this.x, 2),
        y: round(this.y, 2),
        heading: round(this.heading, 1),
        speed: this.reportedSpeed(now),
        battery: this.battery,
        mode: this.mode,
        estop: this.estop,
        online: this.online,
        load: this.load,
        odometer: round(this.odometer, 1),
      },
      gps: this.gps(now),
      sensors: this.buildSensors(now),
      task: task
        ? {
            id: task.id,
            name: task.name,
            status: task.status,
            progress: task.progress,
            currentStep: task.currentStep,
            currentStepIndex: task.currentStepIndex,
            steps: task.steps,
            remainingSec: task.remainingSec,
            failureReason: task.failureReason,
            path: task.path,
            waypoints: task.waypoints,
            end: task.end,
            photoTaken: this.photoTaken,
          }
        : null,
    }
  }
}
