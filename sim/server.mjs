// server.mjs —— 无人车仿真平台服务：REST API + WebSocket 实时推送（5Hz）

import http from 'node:http'
import { randomUUID, randomBytes } from 'node:crypto'
import { WebSocketServer } from 'ws'
import {
  PORT,
  TELEMETRY_INTERVAL,
  HISTORY_INTERVAL,
  HISTORY_MAX,
  MAP,
  OBSTACLES,
  LIMITS,
  SENSOR_RANGE,
  USERS,
  DEFAULT_TEMPLATES,
  verifyPassword,
} from './config.mjs'
import { VehicleSim, planPath, round, clamp } from './vehicle.mjs'

// ── 运行时状态 ──
const vehicle = new VehicleSim()
const sessions = new Map() // token -> { username, role, name, exp }
const alarms = [] // 全部告警（新→旧由前端排序）
const opLogs = [] // 手动控制操作日志
const taskLogs = [] // 任务执行日志
const history = [] // 历史采样
let templates = DEFAULT_TEMPLATES.map((t) => ({ ...t, waypoints: t.waypoints.map((p) => ({ ...p })) }))
let lastTaskStatus = ''

const SESSION_TTL = 12 * 3600 * 1000
const MAX_LOGS = 500

// ── 工具 ──
function sendJson(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (c) => {
      raw += c
      if (raw.length > 1e6) reject(new Error('请求体过大'))
    })
    req.on('end', () => {
      if (!raw) return resolve({})
      try {
        resolve(JSON.parse(raw))
      } catch {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

function getAuth(req) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  const session = sessions.get(token)
  if (!session || session.exp < Date.now()) return null
  return { token, ...session }
}

function sanitizeUser(u) {
  return { username: u.username, name: u.name, role: u.role, enabled: u.enabled }
}

function pushLimited(list, item) {
  list.unshift(item)
  if (list.length > MAX_LOGS) list.length = MAX_LOGS
}

function recordAlarm({ type, level, value, message }) {
  const alarm = { id: randomUUID().slice(0, 8), ts: Date.now(), type, level, value, message, source: 'vehicle' }
  pushLimited(alarms, alarm)
  broadcast({ type: 'alarm', data: alarm })
  return alarm
}

function logOp(user, cmd, params, ok, message, extra = {}) {
  const item = { id: randomUUID().slice(0, 8), ts: Date.now(), user: user.name, username: user.username, cmd, params, ok, message, ...extra }
  pushLimited(opLogs, item)
  return item
}

function logTask(action, task, user, message) {
  const item = {
    id: randomUUID().slice(0, 8),
    ts: Date.now(),
    taskId: task?.id || '',
    taskName: task?.name || '',
    action,
    user: user?.name || '系统',
    message,
  }
  pushLimited(taskLogs, item)
  broadcast({ type: 'task_log', data: item })
  return item
}

// ── 历史数据预填充（便于轨迹回放演示） ──
function seedHistory() {
  const now = Date.now()
  const n = 180
  let prev = null
  for (let i = 0; i < n; i++) {
    const t = now - (n - i) * HISTORY_INTERVAL
    const x = round(18 + i * 0.75, 2)
    const y = round(60 + 28 * Math.sin(i / 30), 2)
    const heading = prev ? round((Math.atan2(y - prev.y, x - prev.x) * 180) / Math.PI, 1) : 0
    const manual = i >= 118 && i <= 132
    history.push({
      t,
      x,
      y,
      heading,
      speed: round(4.2 + Math.sin(i / 5) * 0.5, 2),
      battery: round(80 - i * 0.012, 2),
      mode: manual ? 'manual' : 'auto',
      alert: false,
      accel: { x: round(Math.sin(i / 3) * 0.15, 3), y: round(Math.cos(i / 4) * 0.1, 3), z: round(1 + Math.sin(i / 7) * 0.02, 3) },
      gyro: { x: round(Math.sin(i / 9) * 0.8, 2), y: round(Math.cos(i / 11) * 0.6, 2), z: round(Math.sin(i / 13) * 2, 2) },
      mmwave: round(12 + Math.sin(i / 6) * 6 + 6, 2),
      ultrasonic: round(2.6 + Math.sin(i / 4) * 0.3, 2),
      temp: round(24.5 + Math.sin(i / 20) * 0.6, 2),
      humidity: round(48 + Math.sin(i / 25) * 1.5, 1),
      pressure: round(101.3 + Math.sin(i / 30) * 0.2, 2),
    })
    prev = { x, y }
  }
}
seedHistory()

// ── WebSocket ──
const server = http.createServer(handleHttp)
const wss = new WebSocketServer({ noServer: true })

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname !== '/ws') return socket.destroy()
  const token = url.searchParams.get('token') || ''
  const session = sessions.get(token)
  if (!session || session.exp < Date.now()) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
    return socket.destroy()
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.session = session
    wss.emit('connection', ws, req)
  })
})

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'hello', data: { ...vehicle.snapshot(), lidar: vehicle.buildLidar(), limits: LIMITS, range: SENSOR_RANGE } }))
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString())
      if (msg.type === 'ping') ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }))
    } catch {
      // 忽略非法消息
    }
  })
  ws.on('error', () => {})
})

function broadcast(msg) {
  const text = JSON.stringify(msg)
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(text)
  }
}

// ── 仿真主循环 ──
let lastTick = Date.now()
let lastHistoryAt = 0
let prevOnline = true
let prevEstop = false

setInterval(() => {
  const now = Date.now()
  const dt = Math.min(0.5, (now - lastTick) / 1000)
  lastTick = now

  vehicle.tick(dt, now)

  while (vehicle.alarmQueue.length) recordAlarm(vehicle.alarmQueue.shift())

  // 设备离线 / 恢复通知
  if (vehicle.online !== prevOnline) {
    prevOnline = vehicle.online
    broadcast({ type: 'status', data: { online: vehicle.online, ts: now } })
  }
  // 急停状态变化即时通知
  if (vehicle.estop !== prevEstop) {
    prevEstop = vehicle.estop
    broadcast({ type: 'estop', data: { estop: vehicle.estop, ts: now } })
  }

  // 任务状态变化 → 任务日志与结果通知
  const task = vehicle.task
  const status = task ? task.status : ''
  if (status !== lastTaskStatus) {
    if (lastTaskStatus === 'running' && status === 'paused') logTask('paused', task, null, `任务「${task.name}」已暂停`)
    if (lastTaskStatus === 'paused' && status === 'running') logTask('resumed', task, null, `任务「${task.name}」已恢复执行`)
    if (status === 'completed') {
      logTask('completed', task, null, `任务「${task.name}」执行完成（进度 100%）`)
      broadcast({ type: 'task_result', data: { status, name: task.name, id: task.id, message: '任务执行完成', progress: 100 } })
    }
    if (status === 'failed') {
      logTask('failed', task, null, `任务「${task.name}」执行失败：${task.failureReason}`)
      broadcast({ type: 'task_result', data: { status, name: task.name, id: task.id, message: task.failureReason, progress: task.progress } })
    }
    if (status === 'terminated') {
      logTask('terminated', task, null, `任务「${task.name}」已终止：${task.failureReason}`)
      broadcast({ type: 'task_result', data: { status, name: task.name, id: task.id, message: task.failureReason, progress: task.progress } })
    }
    lastTaskStatus = status
  }

  if (vehicle.online) {
    const snap = vehicle.snapshot(now)
    const payload = { ...snap, lidar: vehicle.buildLidar(), limits: LIMITS, range: SENSOR_RANGE }
    broadcast({ type: 'telemetry', data: payload })

    if (now - lastHistoryAt >= HISTORY_INTERVAL) {
      lastHistoryAt = now
      history.push({
        t: now,
        x: snap.vehicle.x,
        y: snap.vehicle.y,
        heading: snap.vehicle.heading,
        speed: snap.vehicle.speed,
        battery: snap.vehicle.battery,
        mode: snap.vehicle.mode,
        alert: false,
        ...snap.sensors,
      })
      while (history.length > HISTORY_MAX) history.shift()
    }
  }
}, TELEMETRY_INTERVAL)

// ── HTTP 路由 ──
async function handleHttp(req, res) {
  if (req.method === 'OPTIONS') return sendJson(res, 204, {})
  const url = new URL(req.url, 'http://localhost')
  const path = url.pathname
  const method = req.method

  try {
    // ---- 认证 ----
    if (method === 'POST' && path === '/api/auth/login') {
      const { username, password } = await readBody(req)
      const user = USERS.find((u) => u.username === username)
      if (!user || !verifyPassword(user, String(password || ''))) {
        return sendJson(res, 401, { code: 401, message: '用户名或密码错误' })
      }
      if (!user.enabled) return sendJson(res, 403, { code: 403, message: '账号已被禁用' })
      const token = randomBytes(24).toString('hex')
      sessions.set(token, { username: user.username, role: user.role, name: user.name, exp: Date.now() + SESSION_TTL })
      return sendJson(res, 200, { code: 0, data: { token, user: sanitizeUser(user) } })
    }

    // 以下接口均需登录
    const auth = getAuth(req)
    if (!auth) return sendJson(res, 401, { code: 401, message: '登录已失效，请重新登录' })

    if (method === 'POST' && path === '/api/auth/logout') {
      sessions.delete(auth.token)
      return sendJson(res, 200, { code: 0, message: '已注销' })
    }
    if (method === 'GET' && path === '/api/auth/me') {
      return sendJson(res, 200, { code: 0, data: { username: auth.username, name: auth.name, role: auth.role } })
    }

    // ---- 车辆与监控（全部角色可读） ----
    if (method === 'GET' && path === '/api/vehicle/status') {
      return sendJson(res, 200, { code: 0, data: { ...vehicle.snapshot(), lidar: vehicle.buildLidar(), limits: LIMITS, range: SENSOR_RANGE } })
    }
    if (method === 'GET' && path === '/api/sim/map') {
      return sendJson(res, 200, { code: 0, data: { map: MAP, obstacles: OBSTACLES, limits: LIMITS, range: SENSOR_RANGE } })
    }
    if (method === 'GET' && path === '/api/alarms') {
      const type = url.searchParams.get('type')
      const level = url.searchParams.get('level')
      const from = Number(url.searchParams.get('from') || 0)
      const to = Number(url.searchParams.get('to') || 0)
      const list = alarms.filter((a) => (!type || a.type === type) && (!level || a.level === level) && (!from || a.ts >= from) && (!to || a.ts <= to))
      return sendJson(res, 200, { code: 0, data: list })
    }
    if (method === 'GET' && path === '/api/logs/operations') {
      return sendJson(res, 200, { code: 0, data: opLogs })
    }
    if (method === 'GET' && path === '/api/logs/tasks') {
      return sendJson(res, 200, { code: 0, data: taskLogs })
    }
    if (method === 'GET' && path === '/api/history') {
      const from = Number(url.searchParams.get('from') || 0)
      const to = Number(url.searchParams.get('to') || 0)
      const list = history.filter((h) => (!from || h.t >= from) && (!to || h.t <= to))
      return sendJson(res, 200, { code: 0, data: { list, from: history[0]?.t || 0, to: history[history.length - 1]?.t || 0 } })
    }
    if (method === 'GET' && path === '/api/tasks/templates') {
      return sendJson(res, 200, { code: 0, data: templates })
    }
    if (method === 'GET' && path === '/api/tasks/active') {
      const t = vehicle.task
      return sendJson(res, 200, { code: 0, data: t ? vehicle.snapshot().task : null })
    }

    // ---- 需要操作权限（operator / admin） ----
    const canOperate = ['operator', 'admin'].includes(auth.role)
    const deny = () => sendJson(res, 403, { code: 403, message: '当前角色无操作权限（查看员仅可监控）' })

    if (method === 'POST' && path === '/api/vehicle/command') {
      if (!canOperate) return deny()
      const body = await readBody(req)
      if (vehicle.failNextCommand) {
        vehicle.failNextCommand = false
        logOp(auth, body.cmd, body.params || {}, false, '指令发送失败（模拟网络丢包）', { seq: body.seq })
        return sendJson(res, 502, { code: 502, message: '指令发送失败（模拟网络丢包）', seq: body.seq })
      }
      const result = vehicle.applyCommand(body.cmd, body.params || {})
      const log = logOp(auth, body.cmd, body.params || {}, result.ok, result.message, { seq: body.seq, clientTs: body.ts })
      return sendJson(res, 200, {
        code: result.ok ? 0 : 400,
        message: result.message,
        data: { ackId: log.id, seq: body.seq, clientTs: body.ts, ackTs: Date.now() },
      })
    }

    if (method === 'POST' && path === '/api/tasks/plan') {
      if (!canOperate) return deny()
      const body = await readBody(req)
      const start = { x: vehicle.x, y: vehicle.y }
      const waypoints = (body.waypoints || []).map((p) => ({ x: Number(p.x), y: Number(p.y) }))
      if (!body.end) return sendJson(res, 400, { code: 400, message: '缺少终点坐标' })
      const end = { x: Number(body.end.x), y: Number(body.end.y) }
      try {
        const result = planPath(start, waypoints, end, body.avoid !== false)
        // 标记路径中是否经过障碍物（未开启避障时用于提示）
        return sendJson(res, 200, { code: 0, data: { ...result, start, waypoints, end, avoid: body.avoid !== false } })
      } catch (e) {
        return sendJson(res, 400, { code: 400, message: e.message })
      }
    }

    if (method === 'POST' && path === '/api/tasks/dispatch') {
      if (!canOperate) return deny()
      const body = await readBody(req)
      const task = {
        id: `task-${Date.now()}`,
        name: body.name || '未命名任务',
        waypoints: (body.waypoints || []).map((p) => ({ x: Number(p.x), y: Number(p.y) })),
        end: { x: Number(body.end?.x), y: Number(body.end?.y) },
        avoid: body.avoid !== false,
        endActions: body.endActions || ['stop', 'photo'],
      }
      // 重新规划，确保路径与车辆当前位置一致
      let plan
      try {
        plan = planPath({ x: vehicle.x, y: vehicle.y }, task.waypoints, task.end, task.avoid)
      } catch (e) {
        return sendJson(res, 400, { code: 400, message: e.message })
      }
      try {
        const started = vehicle.startTask(task, plan.path)
        logTask('dispatched', started, auth, `下发任务「${started.name}」：${started.steps.join(' → ')}`)
        return sendJson(res, 200, { code: 0, data: { id: started.id, path: started.path, totalDist: round(started.totalDist, 1), steps: started.steps } })
      } catch (e) {
        return sendJson(res, 400, { code: 400, message: e.message })
      }
    }

    if (method === 'POST' && path === '/api/tasks/control') {
      if (!canOperate) return deny()
      const { action } = await readBody(req)
      const task = vehicle.task
      if (!task) return sendJson(res, 400, { code: 400, message: '当前没有可操作的任务' })
      if (action === 'pause' && vehicle.pauseTask()) return sendJson(res, 200, { code: 0, message: '任务已暂停' })
      if (action === 'resume' && vehicle.resumeTask()) return sendJson(res, 200, { code: 0, message: '任务已恢复' })
      if (action === 'terminate' && vehicle.terminateTask('用户终止任务')) {
        return sendJson(res, 200, { code: 0, message: '任务已终止' })
      }
      return sendJson(res, 400, { code: 400, message: '当前任务状态不允许该操作' })
    }

    if (path.startsWith('/api/tasks/templates')) {
      if (!canOperate) return deny()
      const id = path.split('/')[4]
      if (method === 'POST' && path === '/api/tasks/templates') {
        const body = await readBody(req)
        const item = {
          id: `tpl-${Date.now()}`,
          name: String(body.name || '').trim() || '未命名模板',
          waypoints: (body.waypoints || []).map((p) => ({ x: Number(p.x), y: Number(p.y) })),
          avoid: body.avoid !== false,
          endActions: body.endActions || ['stop', 'photo'],
        }
        if (body.end && Number.isFinite(Number(body.end.x)) && Number.isFinite(Number(body.end.y))) {
          item.end = { x: Number(body.end.x), y: Number(body.end.y) }
        }
        templates.push(item)
        return sendJson(res, 200, { code: 0, data: item })
      }
      if (method === 'PUT' && id) {
        const body = await readBody(req)
        const item = templates.find((t) => t.id === id)
        if (!item) return sendJson(res, 404, { code: 404, message: '模板不存在' })
        item.name = String(body.name ?? item.name).trim() || item.name
        if (Array.isArray(body.waypoints)) item.waypoints = body.waypoints.map((p) => ({ x: Number(p.x), y: Number(p.y) }))
        if (typeof body.avoid === 'boolean') item.avoid = body.avoid
        if (Array.isArray(body.endActions)) item.endActions = body.endActions
        if (body.end && Number.isFinite(Number(body.end.x)) && Number.isFinite(Number(body.end.y))) {
          item.end = { x: Number(body.end.x), y: Number(body.end.y) }
        } else if (body.end === null) {
          delete item.end
        }
        return sendJson(res, 200, { code: 0, data: item })
      }
      if (method === 'DELETE' && id) {
        const idx = templates.findIndex((t) => t.id === id)
        if (idx < 0) return sendJson(res, 404, { code: 404, message: '模板不存在' })
        templates.splice(idx, 1)
        return sendJson(res, 200, { code: 0, message: '模板已删除' })
      }
    }

    // ---- 仅管理员 ----
    if (path === '/api/users') {
      if (auth.role !== 'admin') return deny()
      if (method === 'GET') return sendJson(res, 200, { code: 0, data: USERS.map(sanitizeUser) })
      if (method === 'POST') {
        const body = await readBody(req)
        const username = String(body.username || '').trim()
        const password = String(body.password || '')
        const role = ['admin', 'operator', 'viewer'].includes(body.role) ? body.role : 'viewer'
        if (!/^[a-zA-Z0-9_]{3,16}$/.test(username)) return sendJson(res, 400, { code: 400, message: '用户名需为 3-16 位字母数字下划线' })
        if (password.length < 6) return sendJson(res, 400, { code: 400, message: '密码长度至少 6 位' })
        if (USERS.some((u) => u.username === username)) return sendJson(res, 400, { code: 400, message: '用户名已存在' })
        const salt = randomUUID()
        const { createHash } = await import('node:crypto')
        const user = {
          username,
          name: String(body.name || username).trim(),
          role,
          salt,
          passwordHash: createHash('sha256').update(`${salt}:${password}`).digest('hex'),
          enabled: true,
        }
        USERS.push(user)
        return sendJson(res, 200, { code: 0, data: sanitizeUser(user) })
      }
    }

    // ---- 仿真事件注入（便于演示告警与异常处理） ----
    if (method === 'POST' && path === '/api/sim/event') {
      if (!canOperate) return deny()
      const { type } = await readBody(req)
      if (type === 'ws_drop') {
        for (const client of wss.clients) client.terminate()
        return sendJson(res, 200, { code: 0, message: '已强制断开 WebSocket 连接（前端将自动重连）' })
      }
      const msg = vehicle.triggerEvent(type)
      if (!msg) return sendJson(res, 400, { code: 400, message: '未知的仿真事件类型' })
      return sendJson(res, 200, { code: 0, message: msg })
    }

    return sendJson(res, 404, { code: 404, message: `接口不存在: ${method} ${path}` })
  } catch (e) {
    console.error('[sim] 请求处理异常:', req.method, req.url, e)
    return sendJson(res, 500, { code: 500, message: e.message || '服务器内部错误' })
  }
}

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[sim] 无人车仿真平台已启动: http://127.0.0.1:${PORT}`)
  console.log(`[sim] WebSocket: ws://127.0.0.1:${PORT}/ws  推送周期: ${TELEMETRY_INTERVAL}ms`)
  console.log('[sim] 演示账号: admin/admin123  operator/operator123  viewer/viewer123')
})

export { server, vehicle, planPath, clamp }
