// record-demo.mjs —— 演示视频录制脚本：真实浏览器（Edge）按脚本操作并录制 webm 视频
// 前置条件：仿真平台（node sim/server.mjs）与前端（npm run dev 或 npm run preview）已启动
// 输出：docs/video/demo.webm（1440×900，约 3~4 分钟，带字幕条）

import { chromium } from 'playwright'
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const OUT_DIR = 'docs/video'
const TMP_DIR = `${OUT_DIR}/.tmp`
const OUT_FILE = `${OUT_DIR}/demo.webm`
rmSync(TMP_DIR, { recursive: true, force: true })
mkdirSync(TMP_DIR, { recursive: true })
mkdirSync('scripts/.tmp', { recursive: true })

const startedAt = Date.now()
const scenes = []

async function scene(name, fn) {
  const t0 = Date.now()
  try {
    await fn()
    scenes.push({ name, ok: true, ms: Date.now() - t0 })
    console.log(`  ✔ ${name} (${Math.round((Date.now() - t0) / 1000)}s)`)
  } catch (e) {
    scenes.push({ name, ok: false, ms: Date.now() - t0, error: String(e?.message || e).split('\n')[0] })
    console.log(`  ✘ ${name}: ${e?.message || e}`)
  }
}

// ── 页面操作辅助 ──
/** 在页面底部注入字幕条并等待 ms 毫秒（让观众看清该步骤） */
async function cap(page, text, ms) {
  await page.evaluate((t) => {
    let el = document.querySelector('#demo-caption')
    if (!el) {
      el = document.createElement('div')
      el.id = 'demo-caption'
      el.style.cssText =
        'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:99999;max-width:1100px;' +
        'padding:10px 22px;border-radius:8px;background:rgba(12,14,18,.88);color:#fff;font-size:17px;' +
        'line-height:1.5;font-family:"Microsoft YaHei",sans-serif;text-align:center;' +
        'border:1px solid rgba(57,135,229,.6);box-shadow:0 6px 24px rgba(0,0,0,.45);pointer-events:none'
      document.body.appendChild(el)
    }
    el.textContent = t
  }, text)
  await page.waitForTimeout(ms)
}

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

async function logout(page) {
  await page.click('[data-testid="user-menu"]')
  await page.locator('.el-dropdown-menu__item').filter({ hasText: '退出登录' }).click()
  const box = page.locator('.el-message-box')
  await box.waitFor({ state: 'visible' })
  await box.locator('.el-button--primary').click()
  await page.locator('input[placeholder="请输入用户名"]').waitFor({ state: 'visible', timeout: 8000 })
}

// ── 浏览器与录制 ──
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  acceptDownloads: true,
  locale: 'zh-CN',
  recordVideo: { dir: TMP_DIR, size: { width: 1440, height: 900 } },
})
const page = await context.newPage()
page.setDefaultTimeout(12000)

console.log('▶ 演示视频录制开始:', BASE)

// ① 登录页
await scene('登录页与管理员登录', async () => {
  await page.goto(`${BASE}/#/login`, { waitUntil: 'networkidle' })
  await page.locator('input[placeholder="请输入用户名"]').waitFor({ state: 'visible' })
  await cap(page, '① 登录页：系统支持 管理员 / 操作员 / 查看员 三种角色，演示账号见页面下方提示', 7000)
  await page.fill('input[placeholder="请输入用户名"]', 'admin')
  await page.fill('input[placeholder="请输入密码"]', 'admin123')
  await page.waitForTimeout(1200)
  await cap(page, '使用管理员账号登录（密码以加盐 SHA-256 摘要校验，登录后颁发 Token）', 1600)
  await page.click('button:has-text("登录系统")')
  await page.locator('[data-testid="status-panel"]').waitFor({ state: 'visible', timeout: 10000 })
  await waitBadge(page, '实时在线')
})

// ② 实时监控总览
await scene('实时监控总览', async () => {
  await cap(page, '② 实时监控：连接状态 / GPS / 车速 / 电量 / 运行模式 / 系统负载，数据经 WebSocket 每 200ms 推送', 6500)
  await page.mouse.wheel(0, 520)
  await cap(page, '传感器曲线：IMU 加速度、角速度、毫米波与超声波测距、环境仪表盘（ECharts 实时刷新）', 6500)
  await page.mouse.wheel(0, 520)
  await cap(page, '三路摄像头窗口：前视 / 后视 / 环视（仿真平台 Canvas 合成画面；配置 VITE_HLS_URL 可接入 hls.js 视频流）', 6500)
  await page.mouse.wheel(0, -1400)
  await page.waitForTimeout(1200)
})

// ③ 手动控制与急停
await scene('手动控制与急停锁定', async () => {
  await nav(page, '任务控制')
  await cap(page, '③ 手动控制：方向按键 + 速度/转向角调节，每条指令带序号、回执状态与操作日志', 3500)
  await page.click('[data-testid="btn-forward"]')
  await waitMessage(page, '前进 指令已执行')
  await cap(page, '前进指令已执行：车辆按设定速度与转向角运动，地图上箭头实时更新', 3800)
  await page.click('[data-testid="btn-stop"]')
  await waitMessage(page, '停止 指令已执行')
  await page.waitForTimeout(1500)
  await page.click('[data-testid="btn-estop"]')
  await waitMessage(page, '急停 指令已执行')
  await page.locator('[data-testid="estop-lock"]').waitFor({ state: 'visible' })
  await cap(page, '急停 E-STOP：控制面板锁定，方向按键禁用，必须显式解除急停后才能继续操作', 4500)
  await page.click('[data-testid="release-estop-btn"]')
  await waitMessage(page, '解除急停 指令已执行')
  await page.locator('[data-testid="estop-lock"]').waitFor({ state: 'hidden' })
  await cap(page, '解除急停：控制面板恢复可用', 2000)
})

// ④ 指令失败自动重试
await scene('指令失败自动重试', async () => {
  await page.click('[data-testid="sim-command_fail"]')
  await waitMessage(page, '已触发：指令失败')
  await cap(page, '仿真事件“指令失败”：模拟平台对下一条指令返回 502', 1500)
  await page.click('[data-testid="btn-forward"]')
  const text = await waitMessage(page, '自动重试')
  await cap(page, `前端自动重试（最多 3 次，退避 300/600/900ms）：${text}`, 2000)
  await page.click('[data-testid="btn-stop"]')
  await waitMessage(page, '停止 指令已执行')
  await page.waitForTimeout(1200)
})

// ⑤ AI 任务：模板 → 规划 → 下发 → 暂停/恢复
await scene('任务模板规划与下发', async () => {
  await pickOption(page, 'tpl-select', 'A 点')
  await page.locator('button:has-text("应用")').click()
  await waitMessage(page, '已应用模板')
  await cap(page, '④ AI 任务控制：应用任务模板（A 点→避障→B 点→停车→拍照），地图设置终点与途经点', 3000)
  await page.click('[data-testid="btn-plan"]')
  await page.locator('[data-testid="plan-summary"]').waitFor({ state: 'visible' })
  const summary = (await page.locator('[data-testid="plan-summary"]').innerText()).replace(/\s+/g, ' ')
  await cap(page, `A* 避障路径规划完成：${summary}`, 4500)
  await page.click('[data-testid="btn-dispatch"]')
  await waitMessage(page, '任务已下发')
  await page.locator('[data-testid="active-task"]').waitFor({ state: 'visible' })
  await cap(page, '任务已下发：车辆进入自动模式，按任务序列“前往途经点 → 前往终点 → 停车 → 拍照”执行', 4800)
  await page.click('[data-testid="btn-pause"]')
  await waitMessage(page, '任务已暂停')
  await cap(page, '暂停任务：车辆减速停车，任务进度保留', 3200)
  await page.click('[data-testid="btn-resume"]')
  await waitMessage(page, '任务已恢复执行')
  await cap(page, '恢复任务：从暂停处继续沿规划路径行驶', 4000)
  await page.mouse.wheel(0, 400)
  await page.waitForTimeout(2500)
  await page.mouse.wheel(0, -400)
})

// ⑥ 自动任务执行中的监控页
await scene('自动任务执行中的监控页', async () => {
  await nav(page, '实时监控')
  await cap(page, '回到实时监控：运行模式为“自动”，地图叠加任务路径与实时轨迹，激光雷达点云同步旋转', 7500)
  await nav(page, '任务控制')
})

// ⑦ 障碍物事件：任务失败弹窗 + 告警横幅
await scene('障碍物事件导致任务失败', async () => {
  await page.click('[data-testid="sim-obstacle"]')
  await waitMessage(page, '已触发：障碍物')
  const box = page.locator('.el-message-box')
  await box.waitFor({ state: 'visible' })
  await cap(page, '仿真事件“障碍物过近”：自动任务立即终止，弹窗提示任务执行失败原因', 3500)
  await box.locator('.el-button--primary').click()
  await box.waitFor({ state: 'hidden' })
  await page.locator('[data-testid="alert-banner"]').waitFor({ state: 'visible' })
  await cap(page, '顶部告警横幅：按严重程度排序展示未确认告警，可“全部确认”清除', 4000)
  await dismissBanner(page)
  await page.click('[data-testid="sim-reset"]')
  await waitMessage(page, '已触发：恢复正常')
  await page.waitForTimeout(1500)
})

// ⑧ 低电量与超速告警
await scene('低电量与超速告警', async () => {
  await page.click('[data-testid="sim-low_battery"]')
  await waitMessage(page, '已触发：低电量')
  await page.waitForTimeout(800)
  await page.click('[data-testid="sim-overspeed"]')
  await waitMessage(page, '已触发：超速')
  await nav(page, '实时监控')
  await cap(page, '低电量与超速告警：状态卡片同步高亮，告警横幅 + 右上角通知弹出', 6000)
  await dismissBanner(page)
  await nav(page, '任务控制')
})

// ⑨ GPS 定位丢失
await scene('GPS 定位丢失', async () => {
  await page.click('[data-testid="sim-gps_lost"]')
  await waitMessage(page, '已触发：定位丢失')
  await nav(page, '实时监控')
  await page.waitForTimeout(800)
  await cap(page, 'GPS 定位丢失：定位卡片显示“定位丢失”，一段时间后自动恢复', 6000)
  await dismissBanner(page)
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="status-panel"]')?.textContent?.includes('定位丢失'),
    null,
    { timeout: 12000 },
  )
  await page.waitForTimeout(800)
  await nav(page, '任务控制')
})

// ⑩ 传感器异常值兜底
await scene('传感器异常值兜底', async () => {
  await page.click('[data-testid="sim-anomaly"]')
  await waitMessage(page, '已触发：传感器异常')
  await nav(page, '实时监控')
  await page.waitForTimeout(1500)
  await cap(page, '传感器数据异常（NaN / 越界 / 突变）：前端用上一帧有效值兜底，曲线不中断并提示异常字段', 6500)
  await dismissBanner(page)
  await nav(page, '任务控制')
})

// ⑪ WebSocket 断线重连
await scene('WebSocket 断线自动重连', async () => {
  await page.click('[data-testid="sim-ws_drop"]')
  await waitBadge(page, '重连中', 4000)
  await cap(page, '仿真事件“连接断开”：顶部连接徽标变为“重连中”，前端按 1s/2s/4s/8s 指数退避自动重连', 5000)
  await waitBadge(page, '实时在线', 10000)
  // 重连成功通知可能在字幕停留期间已自动消失，仅作尽力校验，不作为录制失败条件
  await waitMessage(page, '实时连接已恢复', 2500).catch(() => {})
  await cap(page, '连接恢复：自动重新拉取遥测，通知“实时连接已恢复”', 2500)
  await page.click('[data-testid="sim-reset"]')
  await waitMessage(page, '已触发：恢复正常')
  await dismissBanner(page)
})

// ⑫ 告警与日志查询、导出
await scene('告警与日志查询导出', async () => {
  await nav(page, '告警与日志')
  await cap(page, '⑤ 告警与日志：告警记录按类型/级别/时间筛选，支持关键词搜索', 3500)
  const [dl1] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-testid="export-alarms"]'),
  ])
  await dl1.saveAs('scripts/.tmp/demo-alarms.csv')
  await cap(page, '导出告警记录 CSV（UTF-8 带 BOM，Excel 打开中文不乱码）', 2000)
  await page.click('#tab-operations')
  await page.waitForTimeout(500)
  await cap(page, '操作日志：记录每条手动控制指令的操作人、参数、回执延迟与结果', 4000)
  await page.click('#tab-tasks')
  await page.waitForTimeout(500)
  await cap(page, '任务日志：记录任务下发、暂停、恢复、失败、终止等全生命周期动作', 4000)
})

// ⑬ 历史轨迹回放
await scene('历史轨迹回放', async () => {
  await nav(page, '历史回放')
  await page.locator('[data-testid="history-map"].leaflet-container').waitFor({ state: 'visible' })
  await page.waitForTimeout(1500)
  await cap(page, '⑥ 历史回放：按最近 30s / 60s / 180s 筛选历史样本，轨迹按运行模式着色（自动/手动/告警）', 4500)
  await page.click('[data-testid="history-play"]')
  await cap(page, '点击播放：车辆沿历史轨迹逐步回放，右侧快照与下方曲线随播放进度联动', 7500)
  await page.locator('[data-testid="history-play"]').click()
  await page.waitForTimeout(1200)
})

// ⑭ 用户管理：新增用户
await scene('新增用户', async () => {
  await nav(page, '用户管理')
  await cap(page, '⑦ 用户管理（仅管理员）：查看用户列表与三种角色权限说明', 2500)
  await page.click('[data-testid="btn-add-user"]')
  const dialog = page.locator('.el-dialog')
  await dialog.waitFor({ state: 'visible' })
  await dialog.locator('input[placeholder="3-16 位字母数字下划线"]').fill('demo_operator')
  await dialog.locator('input[placeholder="例如：张三"]').fill('演示操作员')
  await dialog.locator('.el-radio').filter({ hasText: '操作员' }).click()
  await dialog.locator('input[placeholder="至少 6 位"]').fill('demo123456')
  await cap(page, '新增操作员用户：表单校验用户名格式、显示名称与密码长度', 2500)
  await page.click('[data-testid="btn-submit-user"]')
  await waitMessage(page, '用户 demo_operator 已创建')
  await dialog.waitFor({ state: 'hidden' })
  await cap(page, '创建成功：密码仅以加盐 SHA-256 摘要保存，新用户立即出现在列表中', 4000)
})

// ⑮ 退出登录与查看员权限
await scene('退出登录与查看员权限', async () => {
  await logout(page)
  await page.waitForTimeout(800)
  await page.fill('input[placeholder="请输入用户名"]', 'viewer')
  await page.fill('input[placeholder="请输入密码"]', 'viewer123')
  await cap(page, '⑧ 角色权限：使用查看员账号登录', 1500)
  await page.click('button:has-text("登录系统")')
  await page.locator('[data-testid="status-panel"]').waitFor({ state: 'visible', timeout: 10000 })
  await waitBadge(page, '实时在线')
  await cap(page, '查看员仅可访问 实时监控 / 告警与日志 / 历史回放，无“任务控制”和“用户管理”菜单', 4500)
  await page.goto(`${BASE}/#/control`)
  await page.waitForTimeout(1200)
  await cap(page, '直接访问 #/control 被路由守卫重定向回实时监控页', 4000)
  await cap(page, '演示结束，谢谢观看', 3500)
})

// ── 收尾：保存视频 ──
// 视频在 context 关闭时封装完成，需在关闭浏览器前另存
const video = page.video()
await context.close()
await video.saveAs(OUT_FILE)
await browser.close()
rmSync(TMP_DIR, { recursive: true, force: true })

const elapsed = Math.round((Date.now() - startedAt) / 1000)
const ok = scenes.filter((s) => s.ok).length
console.log(`\n录制完成：${ok}/${scenes.length} 个场景成功，耗时 ${elapsed}s`)
console.log(`视频文件：${OUT_FILE}${existsSync(OUT_FILE) ? ` (${Math.round(statSync(OUT_FILE).size / 1024)} KB)` : ' 未生成'}`)
if (ok !== scenes.length) process.exit(1)
