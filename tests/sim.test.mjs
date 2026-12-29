// sim.test.mjs —— 仿真平台单元测试：射线、避障路径规划、运动控制、急停与任务状态机

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAP, OBSTACLES, LIMITS, USERS, verifyPassword, DEFAULT_TEMPLATES } from '../sim/config.mjs'
import { raycast, inObstacle, planPath, VehicleSim } from '../sim/vehicle.mjs'

// ── 几何与射线 ──
test('raycast: 无障碍方向命中地图边界', () => {
  // 从 (20,60) 朝正东，y=60 上无障碍物，应命中 x=200 边界
  assert.equal(raycast(20, 60, 0, 300), MAP.width - 20)
  // 朝正北命中 y=120 边界
  assert.equal(raycast(20, 60, Math.PI / 2, 300), MAP.height - 60)
  // 默认量程 60 截断
  assert.equal(raycast(20, 60, 0), 60)
})

test('raycast: 命中圆形障碍物近端', () => {
  // obs-1 圆心 (62,38) 半径 8，从 (20,38) 向正东应命中 62-8=54，距离 34
  const d = raycast(20, 38, 0, 100)
  assert.ok(Math.abs(d - 34) < 1e-6, `期望 34，实际 ${d}`)
})

test('inObstacle: 障碍物内、外与地图边界判定', () => {
  const o = OBSTACLES[0]
  assert.equal(inObstacle({ x: o.x, y: o.y }), true)
  assert.equal(inObstacle({ x: o.x, y: o.y + o.r - 0.5 }), true)
  assert.equal(inObstacle({ x: o.x, y: o.y + o.r + 0.5 }), false)
  assert.equal(inObstacle({ x: 20, y: 60 }), false)
  // 安全半径膨胀
  assert.equal(inObstacle({ x: o.x, y: o.y + o.r + 2 }, 3), true)
  // 地图外
  assert.equal(inObstacle({ x: -1, y: 10 }), true)
  assert.equal(inObstacle({ x: MAP.width + 1, y: 10 }), true)
})

// ── 路径规划 ──
test('planPath: 直线可达时无需绕行', () => {
  const r = planPath({ x: 20, y: 60 }, [], { x: 180, y: 60 }, true)
  assert.equal(r.legs, 1)
  assert.equal(r.distance, 160)
  assert.equal(r.path[0].x, 20)
  assert.equal(r.path[r.path.length - 1].x, 180)
})

test('planPath: 关闭避障时直穿障碍物，开启后绕行且路径增长', () => {
  // 起点 (20,38) → 终点 (100,38)，正中间是 obs-1 (62,38,r=8)
  const start = { x: 20, y: 38 }
  const end = { x: 100, y: 38 }
  const raw = planPath(start, [], end, false)
  assert.equal(raw.path.length, 2)
  assert.equal(raw.distance, 80)

  const avoided = planPath(start, [], end, true)
  assert.ok(avoided.distance > 80, '绕行路径应长于直线距离')
  assert.ok(avoided.path.length >= 3, '避障路径应包含中间拐点')
  // 中间拐点与障碍物中心的距离应不小于 半径 + 安全余量
  const o = OBSTACLES[0]
  for (const p of avoided.path.slice(1, -1)) {
    assert.ok(Math.hypot(p.x - o.x, p.y - o.y) >= o.r, `路径点 (${p.x},${p.y}) 与障碍物重叠`)
  }
})

test('planPath: 多个途经点按顺序经过', () => {
  const wps = [{ x: 40, y: 24 }]
  const r = planPath({ x: 20, y: 60 }, wps, { x: 180, y: 60 }, true)
  assert.equal(r.legs, 2)
  assert.ok(r.path.some((p) => p.x === 40 && p.y === 24), '路径应经过途经点')
})

test('planPath: 非法目标点抛出中文错误', () => {
  assert.throws(() => planPath({ x: 20, y: 60 }, [], { x: 250, y: 60 }, true), /目标点超出地图范围/)
  assert.throws(() => planPath({ x: 20, y: 60 }, [], { x: 62, y: 38 }, true), /目标点位于障碍物内/)
  assert.throws(() => planPath({ x: 20, y: 60 }, [{ x: 1, y: 1 }], { x: 100, y: 60 }, true), /目标点超出地图范围/)
})

// ── 手动控制 ──
test('applyCommand: 前进指令驱动车辆移动并限速', () => {
  const v = new VehicleSim()
  assert.equal(v.applyCommand('forward', { speed: 3 }).ok, true)
  assert.equal(v.mode, 'manual')
  const now = Date.now()
  for (let i = 0; i < 20; i++) v.tick(0.2, now)
  assert.ok(v.x > 20, '车辆应向东移动')
  assert.ok(v.speed <= LIMITS.maxSpeed + 1e-6, '车速不应超过限速')

  // 超范围速度被钳制
  v.applyCommand('forward', { speed: 99 })
  assert.equal(v.targetSpeed, LIMITS.maxSpeed)
  v.applyCommand('backward', { speed: 99 })
  assert.equal(v.targetSpeed, 2)
  assert.equal(v.applyCommand('fly').ok, false)
})

test('applyCommand: 转向指令改变航向角', () => {
  const v = new VehicleSim()
  const res = v.applyCommand('left', { angle: 30 })
  assert.equal(res.ok, true)
  v.tick(1, Date.now())
  assert.ok(v.heading > 0, '左转应使航向角增大')
})

test('applyCommand: 急停锁定与解除', () => {
  const v = new VehicleSim()
  v.applyCommand('forward', { speed: 3 })
  v.tick(1, Date.now())
  assert.equal(v.applyCommand('estop').ok, true)
  assert.equal(v.estop, true)
  assert.equal(v.speed, 0)

  const blocked = v.applyCommand('forward', { speed: 2 })
  assert.equal(blocked.ok, false)
  assert.match(blocked.message, /急停锁定/)

  assert.equal(v.applyCommand('release_estop').ok, true)
  assert.equal(v.estop, false)
  assert.equal(v.applyCommand('release_estop').ok, false)
})

// ── 任务状态机 ──
function makeTask() {
  return { name: '测试任务', waypoints: [{ x: 40, y: 24 }], end: { x: 70, y: 60 }, avoid: true, endActions: ['stop', 'photo'] }
}

test('任务：急停会终止运行中的任务', () => {
  const v = new VehicleSim()
  const task = makeTask()
  const plan = planPath({ x: v.x, y: v.y }, task.waypoints, task.end, true)
  v.startTask({ ...task, id: 't-1' }, plan.path)
  assert.equal(v.task.status, 'running')
  assert.equal(v.mode, 'auto')
  // 自动任务执行中禁止手动接管
  assert.equal(v.applyCommand('forward', { speed: 2 }).ok, false)

  v.applyCommand('estop')
  assert.equal(v.task.status, 'terminated')
  assert.match(v.task.failureReason, /急停/)
})

test('任务：按路径推进、暂停与恢复', () => {
  const v = new VehicleSim()
  const task = makeTask()
  const plan = planPath({ x: v.x, y: v.y }, task.waypoints, task.end, true)
  v.startTask({ ...task, id: 't-2' }, plan.path)
  const now = Date.now()
  for (let i = 0; i < 25; i++) v.tick(0.2, now)
  assert.ok(v.task.progress > 0, '任务应有推进进度')
  assert.equal(v.pauseTask(), true)
  assert.equal(v.task.status, 'paused')
  const xPaused = v.x
  v.tick(1, now)
  assert.equal(v.x, xPaused, '暂停后车辆不应移动')
  assert.equal(v.resumeTask(), true)
  assert.equal(v.task.status, 'running')
})

test('任务：运行足够时长后完成并执行终点动作', () => {
  const v = new VehicleSim()
  const task = { name: '短途任务', waypoints: [], end: { x: 30, y: 60 }, avoid: true, endActions: ['stop', 'photo'] }
  const plan = planPath({ x: v.x, y: v.y }, task.waypoints, task.end, true)
  v.startTask({ ...task, id: 't-3' }, plan.path)
  const now = Date.now()
  for (let i = 0; i < 60; i++) v.tick(0.2, now)
  assert.equal(v.task.status, 'completed')
  assert.equal(v.task.progress, 100)
  assert.equal(v.photoTaken, true)
  assert.equal(v.mode, 'sim')
})

test('任务：障碍物过近事件导致任务失败并产生紧急告警', () => {
  const v = new VehicleSim()
  const task = makeTask()
  const plan = planPath({ x: v.x, y: v.y }, task.waypoints, task.end, true)
  v.startTask({ ...task, id: 't-4' }, plan.path)
  v.triggerEvent('obstacle')
  assert.equal(v.task.status, 'failed')
  assert.match(v.task.failureReason, /障碍物/)
  const alarm = v.alarmQueue.find((a) => a.type === 'obstacle_near')
  assert.ok(alarm)
  assert.equal(alarm.level, 'critical')
})

// ── 故障注入与传感器 ──
test('triggerEvent: 低电量、超速、GPS 丢失、离线与恢复', () => {
  const v = new VehicleSim()
  assert.equal(v.triggerEvent('unknown'), null)

  v.triggerEvent('low_battery')
  assert.equal(v.battery, 12)
  assert.ok(v.alarmQueue.some((a) => a.type === 'low_battery' && a.level === 'critical'))

  const now = Date.now()
  v.triggerEvent('overspeed')
  assert.equal(v.reportedSpeed(now), 6.4)
  assert.ok(v.reportedSpeed(now) > LIMITS.maxSpeed)

  v.triggerEvent('gps_lost')
  v.tick(0.2, now)
  assert.equal(v.gps(now).valid, false)
  assert.equal(v.gps(now).lat, null)

  v.triggerEvent('offline')
  v.tick(0.2, now)
  assert.equal(v.online, false)

  v.triggerEvent('reset')
  v.tick(0.2, now)
  assert.equal(v.online, true)
  assert.equal(v.gps(now).valid, true)
  assert.equal(v.battery, 78)
  assert.equal(v.reportedSpeed(now), 0)
})

test('buildSensors: 异常注入输出 null 与越界温度', () => {
  const v = new VehicleSim()
  v.triggerEvent('anomaly')
  const s = v.buildSensors(Date.now())
  assert.equal(s.gyro.y, null)
  assert.equal(s.temp, 999)
  // 仅注入一帧
  const s2 = v.buildSensors(Date.now())
  assert.equal(typeof s2.gyro.y, 'number')
  assert.ok(s2.temp < 60)
})

test('buildLidar 与 snapshot: 输出结构完整', () => {
  const v = new VehicleSim()
  const lidar = v.buildLidar()
  assert.equal(lidar.length, 180)
  for (const [angle, d] of lidar) {
    assert.ok(angle >= 0 && angle < 360)
    assert.ok(d >= 0 && d <= 28)
  }
  const snap = v.snapshot(Date.now())
  assert.equal(snap.vehicle.x, 20)
  assert.equal(snap.vehicle.mode, 'sim')
  assert.equal(snap.task, null)
  assert.equal(snap.gps.valid, true)
})

// ── 账号与模板配置 ──
test('verifyPassword: 正确密码通过，错误密码拒绝', () => {
  const admin = USERS.find((u) => u.username === 'admin')
  assert.ok(admin)
  assert.equal(verifyPassword(admin, 'admin123'), true)
  assert.equal(verifyPassword(admin, 'wrong'), false)
  assert.notEqual(admin.passwordHash, 'admin123', '不得保存明文密码')
})

test('DEFAULT_TEMPLATES: 内置任务模板可用', () => {
  assert.ok(DEFAULT_TEMPLATES.length >= 2)
  for (const tpl of DEFAULT_TEMPLATES) {
    assert.ok(tpl.name && tpl.end)
    const r = planPath({ x: 20, y: 60 }, tpl.waypoints || [], tpl.end, true)
    assert.ok(r.distance > 0)
  }
})
