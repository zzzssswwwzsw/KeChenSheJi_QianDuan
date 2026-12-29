// e2e.mjs —— 端到端验收脚本：真实浏览器（Edge）执行功能断言并保存真实截图
// 前置条件：仿真平台（node sim/server.mjs）与前端（npm run dev 或 npm run preview）已启动

import { chromium } from 'playwright'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const SHOTS = 'docs/screenshots'
const EXPORTS = 'docs/exports'
const RESULT_FILE = 'docs/e2e-result.json'
mkdirSync(SHOTS, { recursive: true })
mkdirSync(EXPORTS, { recursive: true })

const results = []
const startedAt = Date.now()

async function step(name, fn) {
  const t0 = Date.now()
  try {
    await fn()
    results.push({ name, ok: true, ms: Date.now() - t0 })
    console.log(`  ✔ ${name} (${Date.now() - t0}ms)`)
  } catch (e) {
    results.push({ name, ok: false, ms: Date.now() - t0, error: String(e?.message || e).split('\n')[0] })
    console.log(`  ✘ ${name}: ${e?.message || e}`)
  }
}

function assert(cond, message) {
  if (!cond) throw new Error(message)
}

const shot = (page, name, opts = {}) => page.screenshot({ path: `${SHOTS}/${name}`, ...opts })

async function waitBadge(page, text, timeout = 10000) {
  await page.waitForFunction(
    (t) => document.querySelector('[data-testid="conn-badge"]')?.textContent?.includes(t),
    text,
    { timeout },
  )
}

async function waitMessage(page, text, timeout = 8000) {
  const msg = page.locator('.el-message').filter({ hasText: text }).first()
  await msg.waitFor({ state: 'visible', timeout })
  return msg.innerText()
}

async function pickOption(page, testId, text) {
  await page.locator(`[data-testid="${testId}"]`).click()
  const item = page.locator('.el-select-dropdown__item').filter({ hasText: text }).first()
  await item.waitFor({ state: 'visible', timeout: 5000 })
  await item.click()
}

async function nav(page, label) {
  await page.locator('.nav-item').filter({ hasText: label }).click()
  await page.waitForTimeout(400)
}

async function dismissBanner(page) {
  const banner = page.locator('[data-testid="alert-banner"]')
  if (await banner.isVisible()) {
    await banner.locator('button:has-text("全部确认")').click()
    await banner.waitFor({ state: 'hidden' })
  }
}

async function login(page, username, password) {
  await page.goto(`${BASE}/#/login`)
  await page.locator('input[placeholder="请输入用户名"]').waitFor({ state: 'visible' })
  await page.fill('input[placeholder="请输入用户名"]', username)
  await page.fill('input[placeholder="请输入密码"]', password)
  await page.click('button:has-text("登录系统")')
  await page.locator('[data-testid="status-panel"]').waitFor({ state: 'visible', timeout: 10000 })
  await waitBadge(page, '实时在线')
}

async function logout(page) {
  await page.click('[data-testid="user-menu"]')
  await page.locator('.el-dropdown-menu__item').filter({ hasText: '退出登录' }).click()
  const box = page.locator('.el-message-box')
  await box.waitFor({ state: 'visible' })
  await box.locator('.el-button--primary').click()
  await page.locator('input[placeholder="请输入用户名"]').waitFor({ state: 'visible', timeout: 8000 })
}

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: 'zh-CN' })
const page = await context.newPage()
page.setDefaultTimeout(12000)
const pageErrors = []
const consoleErrors = []
page.on('pageerror', (e) => pageErrors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text())
})

console.log('▶ 端到端验收开始:', BASE)

// ── 登录与鉴权 ──
await step('登录页正常渲染', async () => {
  await page.goto(`${BASE}/#/login`, { waitUntil: 'networkidle' })
  await page.locator('input[placeholder="请输入用户名"]').waitFor({ state: 'visible' })
  const title = await page.locator('h1').innerText()
  assert(title.includes('无人车实时监控'), '登录页标题缺失')
  await shot(page, '01-login.png')
})

await step('错误密码被拒绝并提示', async () => {
  await page.fill('input[placeholder="请输入用户名"]', 'admin')
  await page.fill('input[placeholder="请输入密码"]', 'wrong-pass')
  await page.click('button:has-text("登录系统")')
  const text = await waitMessage(page, '用户名或密码错误')
  assert(text.includes('用户名或密码错误'), '未提示密码错误')
  assert(page.url().includes('/login'), '错误密码不应跳转')
})

await step('管理员登录并进入实时监控', async () => {
  await page.fill('input[placeholder="请输入密码"]', 'admin123')
  await page.click('button:has-text("登录系统")')
  await page.locator('[data-testid="status-panel"]').waitFor({ state: 'visible', timeout: 10000 })
  await waitBadge(page, '实时在线')
  await page.waitForTimeout(1500)
  const panel1 = await page.locator('[data-testid="status-panel"]').innerText()
  assert(panel1.includes('在线'), '状态面板未显示在线')
  assert(panel1.includes('GPS'), '状态面板缺少 GPS 信息')
  await page.waitForTimeout(2200)
  const panel2 = await page.locator('[data-testid="status-panel"]').innerText()
  assert(panel1 !== panel2, '2 秒后状态面板数据未刷新，遥测推送异常')
  await shot(page, '02-monitor.png')
})

await step('监控页可视化组件齐全（地图/雷达/图表/摄像头）', async () => {
  assert(await page.locator('[data-testid="vehicle-map"] .leaflet-pane').count() > 0, '实时地图未渲染')
  assert(await page.locator('[data-testid="lidar-canvas"]').isVisible(), '激光雷达画布不可见')
  const lidarBox = await page.locator('[data-testid="lidar-canvas"]').boundingBox()
  assert(lidarBox && lidarBox.width > 100 && lidarBox.height > 100, '激光雷达画布尺寸异常')
  for (const id of ['chart-accel', 'chart-gyro', 'chart-range', 'chart-gauge']) {
    assert(await page.locator(`[data-testid="${id}"] canvas`).count() > 0, `${id} 图表未渲染`)
  }
  for (const id of ['cam-front', 'cam-rear', 'cam-around']) {
    assert(await page.locator(`[data-testid="${id}"]`).isVisible(), `${id} 摄像头窗口不可见`)
  }
  // 摄像头画布确实在绘制
  const painted = await page.evaluate(() => {
    const c = document.querySelector('[data-testid="cam-front"] canvas')
    if (!c) return false
    const ctx = c.getContext('2d')
    const d = ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height * 0.7), 1, 1).data
    return d[3] > 0
  })
  assert(painted, '摄像头模拟画面未绘制')
  await shot(page, '03-monitor-sensors.png', { fullPage: true })
})

// ── 手动控制 ──
await step('进入任务控制页并执行前进/停止指令', async () => {
  await nav(page, '任务控制')
  await page.locator('[data-testid="btn-forward"]').waitFor({ state: 'visible' })
  await page.click('[data-testid="btn-forward"]')
  const msg = await waitMessage(page, '指令已执行')
  assert(msg.includes('回执延迟'), '缺少回执延迟信息')
  await page.waitForTimeout(1500)
  const preview = await page.locator('[data-testid="cmd-preview"]').innerText()
  assert(preview.includes('回执'), '指令回执未显示')
  const rows = await page.locator('.manual .el-table__body tr').allInnerTexts()
  assert(rows.some((r) => r.includes('前进') && r.includes('成功')), '操作日志未记录前进指令')
  await shot(page, '04-manual-control.png')
  await page.click('[data-testid="btn-stop"]')
  await waitMessage(page, '停止 指令已执行')
  await page.waitForTimeout(500)
})

await step('指令失败自动重试并成功', async () => {
  await page.click('[data-testid="sim-command_fail"]')
  await waitMessage(page, '已触发：指令失败')
  await page.click('[data-testid="btn-forward"]')
  const msg = await waitMessage(page, '自动重试', 8000)
  assert(msg.includes('自动重试 1 次成功'), `重试提示异常: ${msg}`)
  await shot(page, '05-command-retry.png')
  await page.click('[data-testid="btn-stop"]')
  await waitMessage(page, '停止 指令已执行')
  await page.waitForTimeout(600)
})

await step('急停锁定控制面板并可解除', async () => {
  await page.click('[data-testid="btn-estop"]')
  await waitMessage(page, '急停 指令已执行')
  await page.locator('[data-testid="estop-lock"]').waitFor({ state: 'visible' })
  assert(await page.locator('[data-testid="btn-forward"]').isDisabled(), '急停后方向键应禁用')
  await page.waitForTimeout(400)
  await shot(page, '06-estop-lock.png')
  await page.click('[data-testid="release-estop-btn"]')
  await waitMessage(page, '解除急停 指令已执行')
  await page.locator('[data-testid="estop-lock"]').waitFor({ state: 'hidden' })
  assert(!(await page.locator('[data-testid="btn-forward"]').isDisabled()), '解除急停后方向键应恢复可用')
  await page.waitForTimeout(400)
})

// ── AI 任务控制 ──
await step('应用任务模板并规划避障路径', async () => {
  await pickOption(page, 'tpl-select', 'A 点')
  await page.locator('button:has-text("应用")').click()
  await waitMessage(page, '已应用模板')
  const nameVal = await page.locator('[data-testid="task-name"]').evaluate((el) =>
    el.tagName === 'INPUT' ? el.value : (el.querySelector('input')?.value ?? ''),
  )
  assert(nameVal.includes('A 点'), `任务名称未同步模板: ${nameVal}`)
  await page.click('[data-testid="btn-plan"]')
  await page.locator('[data-testid="plan-summary"]').waitFor({ state: 'visible' })
  const summary = await page.locator('[data-testid="plan-summary"]').innerText()
  assert(/路径长度\s*\d+(\.\d+)?\s*m/.test(summary) && summary.includes('避障'), `规划摘要异常: ${summary}`)
  await page.waitForTimeout(500)
  await shot(page, '07-task-plan.png')
})

await step('下发任务并暂停/恢复', async () => {
  await page.click('[data-testid="btn-dispatch"]')
  await page.locator('[data-testid="active-task"]').waitFor({ state: 'visible' })
  await waitMessage(page, '任务已下发')
  await page.waitForTimeout(2600)
  const active = await page.locator('[data-testid="active-task"]').innerText()
  assert(active.includes('执行中'), '任务未进入执行中状态')
  await shot(page, '08-task-running.png')
  await page.click('[data-testid="btn-pause"]')
  await waitMessage(page, '任务已暂停')
  await page.waitForTimeout(500)
  assert((await page.locator('[data-testid="active-task"]').innerText()).includes('已暂停'), '暂停状态未反映')
  await page.click('[data-testid="btn-resume"]')
  await waitMessage(page, '任务已恢复执行')
  await page.waitForTimeout(400)
  assert((await page.locator('[data-testid="active-task"]').innerText()).includes('执行中'), '恢复后未回到执行中')
})

await step('自动任务执行时监控页显示自动模式与任务路径', async () => {
  await nav(page, '实时监控')
  await page.waitForTimeout(2200)
  const panel = await page.locator('[data-testid="status-panel"]').innerText()
  assert(panel.includes('自动'), '运行模式未显示自动')
  await shot(page, '09-monitor-auto.png')
  await nav(page, '任务控制')
  await page.locator('[data-testid="active-task"]').waitFor({ state: 'visible' })
})

await step('障碍物过近事件导致任务失败并弹窗提示', async () => {
  await page.click('[data-testid="sim-obstacle"]')
  const box = page.locator('.el-message-box')
  await box.waitFor({ state: 'visible', timeout: 8000 })
  const text = await box.innerText()
  assert(text.includes('任务执行失败'), `失败弹窗标题异常: ${text}`)
  assert(text.includes('障碍物'), '失败原因未说明障碍物')
  await page.waitForTimeout(300)
  await shot(page, '10-task-failed.png')
  await box.locator('.el-button--primary').click()
  await box.waitFor({ state: 'hidden' })
  const banner = page.locator('[data-testid="alert-banner"]')
  await banner.waitFor({ state: 'visible' })
  assert((await banner.innerText()).includes('障碍物'), '告警横幅未出现障碍物告警')
  await shot(page, '10b-alert-banner.png')
  await dismissBanner(page)
  await page.click('[data-testid="sim-reset"]')
  await waitMessage(page, '已触发：恢复正常')
  await page.waitForTimeout(400)
})

await step('低电量与超速告警横幅及通知', async () => {
  await page.click('[data-testid="sim-low_battery"]')
  await waitMessage(page, '已触发：低电量')
  await page.click('[data-testid="sim-overspeed"]')
  await waitMessage(page, '已触发：超速')
  await nav(page, '实时监控')
  await page.waitForTimeout(600)
  const banner = page.locator('[data-testid="alert-banner"]')
  await banner.waitFor({ state: 'visible' })
  const text = await banner.innerText()
  assert(text.includes('电量低') && text.includes('车速超限'), `告警横幅内容异常: ${text}`)
  await shot(page, '11-alarm-banner.png')
  await dismissBanner(page)
})

await step('GPS 定位丢失状态展示与恢复', async () => {
  await nav(page, '任务控制')
  await page.click('[data-testid="sim-gps_lost"]')
  await waitMessage(page, '已触发：定位丢失')
  await nav(page, '实时监控')
  await page.waitForTimeout(700)
  const panel = await page.locator('[data-testid="status-panel"]').innerText()
  assert(panel.includes('定位丢失'), 'GPS 丢失未在状态面板体现')
  await shot(page, '12-gps-lost.png')
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="status-panel"]')?.textContent?.includes('定位丢失'),
    null,
    { timeout: 10000 },
  )
  await page.waitForTimeout(300)
  await dismissBanner(page)
})

await step('传感器异常值兜底与本地告警', async () => {
  await nav(page, '任务控制')
  await page.click('[data-testid="sim-anomaly"]')
  await waitMessage(page, '已触发：传感器异常')
  await nav(page, '实时监控')
  const note = page.locator('.anomaly-note')
  await note.waitFor({ state: 'visible', timeout: 4000 })
  const text = await note.innerText()
  assert(text.includes('异常值') && text.includes('兜底'), `异常提示异常: ${text}`)
  const banner = await page.locator('[data-testid="alert-banner"]').innerText()
  assert(banner.includes('传感器数据异常'), `告警横幅未出现传感器异常: ${banner}`)
  await page.waitForTimeout(300)
  await shot(page, '13-sensor-anomaly.png')
  await dismissBanner(page)
})

await step('设备离线提示与自动恢复', async () => {
  await nav(page, '任务控制')
  await page.click('[data-testid="sim-offline"]')
  await waitMessage(page, '已触发：设备离线')
  await nav(page, '实时监控')
  await waitBadge(page, '设备离线', 4000)
  await page.waitForTimeout(400)
  await shot(page, '14-device-offline.png')
  await waitBadge(page, '实时在线', 10000)
})

await step('WebSocket 断连后自动重连恢复', async () => {
  await nav(page, '任务控制')
  await page.click('[data-testid="sim-ws_drop"]')
  await waitBadge(page, '重连中', 4000)
  await shot(page, '15-reconnecting.png')
  await waitBadge(page, '实时在线', 10000)
  await waitMessage(page, '实时连接已恢复', 5000)
  await page.waitForTimeout(300)
  await shot(page, '15b-reconnected.png')
  await page.click('[data-testid="sim-reset"]')
  await page.waitForTimeout(300)
})

await step('确认告警清除', async () => {
  await nav(page, '实时监控')
  await dismissBanner(page)
})

// ── 日志与导出 ──
await step('告警记录查询与导出 CSV', async () => {
  await nav(page, '告警与日志')
  const table = page.locator('#pane-alarms .el-table__body tr')
  await table.first().waitFor({ state: 'visible' })
  const count = await table.count()
  assert(count >= 5, `告警记录数量过少: ${count}`)
  const text = await page.locator('#pane-alarms').innerText()
  for (const label of ['电量低', '车速超限', '定位丢失', '传感器数据异常', '障碍物距离过近']) {
    assert(text.includes(label), `告警记录缺少类型: ${label}`)
  }
  await shot(page, '16-logs-alarms.png')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="export-alarms"]')])
  await download.saveAs(`${EXPORTS}/alarms.csv`)
  const csv = readFileSync(`${EXPORTS}/alarms.csv`, 'utf8')
  assert(csv.charCodeAt(0) === 0xfeff, 'CSV 缺少 UTF-8 BOM')
  assert(csv.includes('告警类型') && csv.includes('传感器数据异常') && csv.includes('障碍物距离过近'), 'CSV 内容异常')
})

await step('操作日志与任务日志查询及导出', async () => {
  await page.click('#tab-operations')
  await page.locator('#pane-operations .el-table__body tr').first().waitFor({ state: 'visible' })
  const opsText = await page.locator('#pane-operations').innerText()
  assert(opsText.includes('前进') && opsText.includes('急停'), '操作日志缺少手动指令记录')
  await page.waitForTimeout(300)
  await shot(page, '17-logs-ops.png')
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="export-ops"]')])
  await d1.saveAs(`${EXPORTS}/operations.csv`)

  await page.click('#tab-tasks')
  await page.locator('#pane-tasks .el-table__body tr').first().waitFor({ state: 'visible' })
  const tasksText = await page.locator('#pane-tasks').innerText()
  assert(tasksText.includes('下发') && tasksText.includes('失败'), '任务日志缺少下发/失败记录')
  await page.waitForTimeout(300)
  await shot(page, '18-logs-tasks.png')
  const [d2] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="export-tasks"]')])
  await d2.saveAs(`${EXPORTS}/tasks.csv`)
})

// ── 历史回放 ──
await step('历史轨迹回放与图表联动', async () => {
  await nav(page, '历史回放')
  await page.locator('[data-testid="history-map"].leaflet-container').waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="history-map"] path').length > 0, null, { timeout: 8000 })
  await page.waitForTimeout(600)
  assert(await page.locator('[data-testid="history-chart"] canvas').count() > 0, '历史图表未渲染')
  const timeEl = page.locator('.time')
  const before = await timeEl.innerText()
  await page.click('[data-testid="history-play"]')
  await page.waitForTimeout(2800)
  const during = await timeEl.innerText()
  assert(before !== during, `回放未推进: ${before} -> ${during}`)
  await shot(page, '19-history.png')
  await page.click('[data-testid="history-play"]')
  await page.waitForTimeout(300)
})

// ── 用户管理 ──
await step('管理员新增用户', async () => {
  await nav(page, '用户管理')
  await page.locator('.el-table__body tr').first().waitFor({ state: 'visible' })
  assert((await page.locator('.el-table__body tr').count()) >= 3, '用户列表数量异常')
  await page.click('[data-testid="btn-add-user"]')
  const dialog = page.locator('.el-dialog')
  await dialog.waitFor({ state: 'visible' })
  await dialog.locator('input[placeholder="3-16 位字母数字下划线"]').fill('e2e_tester')
  await dialog.locator('input[placeholder="例如：张三"]').fill('端到端测试员')
  await dialog.locator('.el-radio').filter({ hasText: '操作员' }).click()
  await dialog.locator('input[placeholder="至少 6 位"]').fill('test1234')
  await page.waitForTimeout(300)
  await shot(page, '20-user-dialog.png')
  await page.click('[data-testid="btn-submit-user"]')
  await waitMessage(page, '用户 e2e_tester 已创建')
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForTimeout(600)
  const body = await page.locator('.el-table__body').innerText()
  assert(body.includes('e2e_tester') && body.includes('端到端测试员'), '新增用户未出现在列表')
  await shot(page, '21-users.png')
})

// ── 退出与查看员权限 ──
await step('退出登录', async () => {
  await logout(page)
})

await step('查看员仅可监控与查看日志，无法进入控制页', async () => {
  await login(page, 'viewer', 'viewer123')
  const navTexts = await page.locator('.nav-item').allInnerTexts()
  const joined = navTexts.join('|')
  assert(joined.includes('实时监控') && joined.includes('告警与日志') && joined.includes('历史回放'), '查看员导航缺少基础页面')
  assert(!joined.includes('任务控制') && !joined.includes('用户管理'), `查看员不应看到控制/用户管理: ${joined}`)
  await page.waitForTimeout(1200)
  await page.goto(`${BASE}/#/control`)
  await page.waitForTimeout(900)
  assert(page.url().includes('/monitor'), `查看员访问 /control 未被拦截: ${page.url()}`)
  await shot(page, '22-viewer-restricted.png')
  await logout(page)
})

// ── 移动端适配 ──
await step('移动端 375×667 布局与抽屉菜单', async () => {
  const mctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-CN' })
  const mp = await mctx.newPage()
  try {
    await mp.goto(`${BASE}/#/login`)
    await mp.locator('input[placeholder="请输入用户名"]').waitFor({ state: 'visible' })
    await mp.waitForTimeout(400)
    await shot(mp, '23-mobile-login.png')
    await mp.fill('input[placeholder="请输入用户名"]', 'admin')
    await mp.fill('input[placeholder="请输入密码"]', 'admin123')
    await mp.click('button:has-text("登录系统")')
    await mp.locator('[data-testid="status-panel"]').waitFor({ state: 'visible', timeout: 10000 })
    await mp.waitForTimeout(1500)
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert(overflow <= 2, `移动端存在横向溢出 ${overflow}px`)
    await shot(mp, '24-mobile-monitor.png')
    await mp.click('.menu-btn')
    await mp.waitForTimeout(500)
    await shot(mp, '25-mobile-drawer.png')
  } finally {
    await mctx.close()
  }
})

await context.close()
await browser.close()

const unexpectedConsole = consoleErrors.filter((e) => !/Failed to load resource/.test(e))
const allOk = results.every((r) => r.ok) && pageErrors.length === 0 && unexpectedConsole.length === 0
const summary = {
  base: BASE,
  ranAt: new Date(startedAt).toISOString(),
  durationMs: Date.now() - startedAt,
  total: results.length,
  passed: results.filter((r) => r.ok).length,
  failed: results.filter((r) => !r.ok).length,
  pageErrors,
  consoleErrors,
  results,
}
writeFileSync(RESULT_FILE, JSON.stringify(summary, null, 2))
console.log(`\n结果: ${summary.passed}/${summary.total} 通过, 耗时 ${(summary.durationMs / 1000).toFixed(1)}s`)
if (pageErrors.length) console.log('页面异常:', pageErrors)
if (consoleErrors.length) console.log('控制台错误(供参考):', consoleErrors)
process.exit(allOk ? 0 : 1)
