<!-- CameraPanel.vue —— 多路摄像头面板：前视 / 后视 / 环视，支持分辨率切换、暂停与全屏（默认模拟视频流，支持 HLS 接入） -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive } from 'vue'
import { FullScreen, VideoPause, VideoPlay } from '@element-plus/icons-vue'
import { useDeviceStore } from '@/pinia/device'
import { formatTime } from '@/utils/format'

interface CamConfig {
  key: string
  title: string
  code: string
}

const cams: CamConfig[] = [
  { key: 'front', title: '前视摄像头', code: 'CAM-01' },
  { key: 'rear', title: '后视摄像头', code: 'CAM-02' },
  { key: 'around', title: '环视摄像头', code: 'CAM-03' },
]

const device = useDeviceStore()
const hlsUrl = import.meta.env.VITE_HLS_URL || ''
const canvasRefs: Record<string, HTMLCanvasElement | null> = reactive({})
const paused = reactive<Record<string, boolean>>({ front: false, rear: false, around: false })
const quality = reactive<Record<string, 'hd' | 'sd'>>({ front: 'hd', rear: 'hd', around: 'hd' })

let rafId = 0
let lastDraw = 0

const RES = { hd: { w: 960, h: 540, label: '720P 高清' }, sd: { w: 480, h: 270, label: '480P 流畅' } }

function drawFront(canvas: HTMLCanvasElement, t: number, rear: boolean) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { width: w, height: h } = canvas
  const horizon = h * 0.42
  const speed = device.vehicle?.speed ?? 0
  const scroll = (t * (12 + speed * 14)) % 120

  // 天空与路面
  const sky = ctx.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, '#16202e')
  sky.addColorStop(1, '#2a3340')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, horizon)
  ctx.fillStyle = '#1c1c1b'
  ctx.fillRect(0, horizon, w, h - horizon)

  // 透视道路
  ctx.fillStyle = '#262624'
  ctx.beginPath()
  ctx.moveTo(w * 0.5 - w * 0.05, horizon)
  ctx.lineTo(w * 0.5 + w * 0.05, horizon)
  ctx.lineTo(w * 1.05, h)
  ctx.lineTo(-w * 0.05, h)
  ctx.closePath()
  ctx.fill()

  // 车道虚线（由远及近滚动）
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.lineWidth = Math.max(2, w * 0.004)
  for (let i = 0; i < 6; i++) {
    const p = ((i * 120 + scroll) % 720) / 720 // 0 远 → 1 近
    const depth = p * p
    const y1 = horizon + depth * (h - horizon)
    const y2 = horizon + Math.min(1, p + 0.06) ** 2 * (h - horizon)
    const cx = w / 2
    ctx.beginPath()
    ctx.moveTo(cx, y1)
    ctx.lineTo(cx, y2)
    ctx.stroke()
  }

  // 两侧路沿
  ctx.strokeStyle = '#3d3d39'
  ctx.lineWidth = Math.max(2, w * 0.005)
  ctx.beginPath()
  ctx.moveTo(w * 0.5 - w * 0.05, horizon)
  ctx.lineTo(-w * 0.05, h)
  ctx.moveTo(w * 0.5 + w * 0.05, horizon)
  ctx.lineTo(w * 1.05, h)
  ctx.stroke()

  // 路侧障碍物（根据毫米波距离显示前方目标）
  const dist = device.sensors?.mmwave ?? 30
  if (!rear && dist < 20) {
    const prox = 1 - dist / 20
    const size = w * (0.05 + prox * 0.2)
    ctx.fillStyle = dist < device.limits.obstacleNear ? '#d03b3b' : '#ec835a'
    ctx.fillRect(w * 0.5 - size / 2, horizon + (h - horizon) * (0.25 - prox * 0.2), size, size * 0.75)
  }

  // 本车引擎盖
  ctx.fillStyle = '#111110'
  ctx.beginPath()
  ctx.moveTo(w * 0.18, h)
  ctx.lineTo(w * 0.3, h * 0.88)
  ctx.lineTo(w * 0.7, h * 0.88)
  ctx.lineTo(w * 0.82, h)
  ctx.closePath()
  ctx.fill()
}

function drawAround(canvas: HTMLCanvasElement, t: number) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { width: w, height: h } = canvas
  ctx.fillStyle = '#141413'
  ctx.fillRect(0, 0, w, h)

  const cx = w / 2
  const cy = h / 2
  const maxR = Math.min(w, h) * 0.42

  // 距离环（0.5 / 1 / 2 / 5 米）
  ctx.strokeStyle = '#2c2c2a'
  ctx.lineWidth = 1
  ;[0.25, 0.5, 0.75, 1].forEach((r, i) => {
    ctx.beginPath()
    ctx.arc(cx, cy, maxR * r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#5d5b56'
    ctx.font = `${Math.round(h * 0.035)}px system-ui`
    ctx.fillText(`${[5, 2, 1, 0.5][i]}m`, cx + 4, cy - maxR * r + 14)
  })

  // 扫描线
  const sweep = (t * 1.2) % (Math.PI * 2)
  const grad = ctx.createConicGradient ? ctx.createConicGradient(sweep, cx, cy) : null
  if (grad) {
    grad.addColorStop(0, 'rgba(57,135,229,0.35)')
    grad.addColorStop(0.12, 'rgba(57,135,229,0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(cx, cy, maxR, 0, Math.PI * 2)
    ctx.fill()
  }

  // 四向测距（超声波 / 毫米波）
  const mm = device.sensors?.mmwave ?? 30
  const us = device.sensors?.ultrasonic ?? 2.6
  const front = Math.min(1, mm / 10)
  const side = Math.min(1, us / 5)
  const near = mm < device.limits.obstacleNear
  ctx.fillStyle = near ? '#d03b3b' : '#199e70'
  ctx.fillRect(cx - w * 0.07, cy - maxR * front - h * 0.045, w * 0.14, h * 0.09)
  ctx.fillRect(cx - maxR * side - w * 0.035, cy - h * 0.03, w * 0.07, h * 0.06)
  ctx.fillRect(cx + maxR * side - w * 0.035, cy - h * 0.03, w * 0.07, h * 0.06)

  // 车辆
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.ellipse(cx, cy, w * 0.045, h * 0.075, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#141413'
  ctx.beginPath()
  ctx.arc(cx, cy, Math.min(w, h) * 0.012, 0, Math.PI * 2)
  ctx.fill()
}

function drawOverlay(canvas: HTMLCanvasElement, cam: CamConfig, t: number) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { width: w, height: h } = canvas
  const pad = w * 0.018
  const f = Math.max(12, Math.round(w * 0.022))
  ctx.font = `600 ${f}px system-ui, sans-serif`
  ctx.fillStyle = 'rgba(0,0,0,0.45)'
  ctx.fillRect(pad, pad, w * 0.3, f * 1.7)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(`${cam.code} · ${cam.title}`, pad + 8, pad + f * 1.2)

  // 录制指示
  ctx.fillStyle = Math.floor(t * 2) % 2 === 0 ? '#d03b3b' : '#7a2626'
  ctx.beginPath()
  ctx.arc(w - pad - w * 0.095, pad + f * 0.8, f * 0.3, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = `${f * 0.85}px system-ui, sans-serif`
  ctx.fillText('REC', w - pad - w * 0.072, pad + f * 1.1)
  ctx.fillText(formatTime(Date.now(), 'YYYY-MM-DD HH:mm:ss'), w - pad - w * 0.3, h - pad)

  ctx.fillStyle = '#c3c2b7'
  ctx.font = `${f * 0.8}px system-ui, sans-serif`
  ctx.fillText(`SIM 模拟流 · ${quality[cam.key] === 'hd' ? '720P' : '480P'} · ${(device.vehicle?.speed ?? 0).toFixed(1)} km/h`, pad + 2, h - pad)
}

function loop(now: number) {
  rafId = requestAnimationFrame(loop)
  if (hlsUrl) return
  if (now - lastDraw < 80) return // 约 12fps，降低绘制开销
  lastDraw = now
  const t = now / 1000
  for (const cam of cams) {
    const canvas = canvasRefs[cam.key]
    if (!canvas || paused[cam.key]) continue
    const res = RES[quality[cam.key]]
    if (canvas.width !== res.w || canvas.height !== res.h) {
      canvas.width = res.w
      canvas.height = res.h
    }
    if (cam.key === 'front') drawFront(canvas, t, false)
    else if (cam.key === 'rear') drawFront(canvas, t, true)
    else drawAround(canvas, t)
    drawOverlay(canvas, cam, t)
  }
}

function toggleFullscreen(e: Event) {
  const win = (e.currentTarget as HTMLElement).closest('.cam-window') as HTMLElement | null
  if (!win) return
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  else win.requestFullscreen?.().catch(() => {})
}

async function setupHls() {
  const { default: Hls } = await import('hls.js')
  for (const cam of cams) {
    const video = document.getElementById(`hls-${cam.key}`) as HTMLVideoElement | null
    if (!video) continue
    if (Hls.isSupported()) {
      const hls = new Hls()
      hls.loadSource(hlsUrl)
      hls.attachMedia(video)
    } else {
      video.src = hlsUrl
    }
  }
}

onMounted(() => {
  rafId = requestAnimationFrame(loop)
  if (hlsUrl) setupHls().catch(() => {})
})

onBeforeUnmount(() => cancelAnimationFrame(rafId))
</script>

<template>
  <div class="cams" :class="{ 'hls-mode': !!hlsUrl }">
    <div v-for="cam in cams" :key="cam.key" class="cam-window" :data-testid="`cam-${cam.key}`">
      <video v-if="hlsUrl" :id="`hls-${cam.key}`" class="cam-video" muted autoplay playsinline />
      <canvas v-else :ref="(el) => (canvasRefs[cam.key] = el as HTMLCanvasElement | null)" class="cam-canvas" />
      <div class="cam-bar">
        <span class="cam-name">{{ cam.title }}</span>
        <span v-if="paused[cam.key]" class="paused-tip">已暂停</span>
        <div class="cam-actions">
          <button :title="paused[cam.key] ? '继续播放' : '暂停'" :aria-label="paused[cam.key] ? '继续播放' : '暂停'" @click="paused[cam.key] = !paused[cam.key]">
            <el-icon :size="14"><VideoPlay v-if="paused[cam.key]" /><VideoPause v-else /></el-icon>
          </button>
          <button :title="quality[cam.key] === 'hd' ? '切换为 480P 流畅' : '切换为 720P 高清'" aria-label="切换分辨率" @click="quality[cam.key] = quality[cam.key] === 'hd' ? 'sd' : 'hd'">
            {{ quality[cam.key] === 'hd' ? '720P' : '480P' }}
          </button>
          <button title="全屏" aria-label="全屏" @click="toggleFullscreen">
            <el-icon :size="14"><FullScreen /></el-icon>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.cams {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.cam-window {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--border);
  background: #000;

  &:fullscreen {
    border-radius: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
}

.cam-canvas,
.cam-video {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}

.cam-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.78));
  font-size: 11px;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.cam-window:hover .cam-bar,
.cam-window:focus-within .cam-bar {
  opacity: 1;
}

.cam-name {
  color: #fff;
  font-weight: 600;
}

.paused-tip {
  color: var(--warning);
}

.cam-actions {
  margin-left: auto;
  display: flex;
  gap: 4px;

  button {
    height: 22px;
    min-width: 24px;
    padding: 0 6px;
    border-radius: 4px;
    border: 1px solid rgba(255, 255, 255, 0.25);
    background: rgba(20, 20, 19, 0.75);
    color: #fff;
    font-size: 11px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;

    &:hover {
      background: rgba(57, 135, 229, 0.5);
    }
  }
}

@media (max-width: 640px) {
  .cams {
    grid-template-columns: 1fr;
  }
  .cam-bar {
    opacity: 1;
  }
}
</style>
