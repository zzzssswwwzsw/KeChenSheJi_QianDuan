<!-- LidarCanvas.vue —— 激光雷达 2D 点云可视化：Canvas 渲染、点云密度调节与障碍物标注 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useDeviceStore } from '@/pinia/device'
import { OBSTACLES } from '@/config'

const device = useDeviceStore()
const canvasEl = ref<HTMLCanvasElement>()
const wrapEl = ref<HTMLElement>()
const density = ref(100)
const showObstacles = ref(true)

const RANGE_M = 30 // 绘制半径（米）
let resizeObserver: ResizeObserver | null = null

const visibleCount = computed(() => Math.round((device.lidar.length * density.value) / 100))
const nearest = computed(() => {
  let min = Infinity
  for (const [, d] of device.lidar) if (d < min) min = d
  return Number.isFinite(min) ? min : null
})

function draw() {
  const canvas = canvasEl.value
  const wrap = wrapEl.value
  if (!canvas || !wrap) return
  const dpr = window.devicePixelRatio || 1
  const w = wrap.clientWidth
  const h = wrap.clientHeight
  if (w === 0 || h === 0) return
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)

  const cx = w / 2
  const cy = h / 2 + 6
  const scale = Math.min(w, h) / (2 * RANGE_M) * 0.94

  // 距离环
  ctx.strokeStyle = '#2c2c2a'
  ctx.fillStyle = '#898781'
  ctx.font = '10px system-ui, sans-serif'
  ctx.lineWidth = 1
  for (let r = 10; r <= RANGE_M; r += 10) {
    ctx.beginPath()
    ctx.arc(cx, cy, r * scale, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillText(`${r}m`, cx + 4, cy - r * scale + 12)
  }
  // 十字坐标线
  ctx.beginPath()
  ctx.moveTo(cx - RANGE_M * scale, cy)
  ctx.lineTo(cx + RANGE_M * scale, cy)
  ctx.moveTo(cx, cy - RANGE_M * scale)
  ctx.lineTo(cx, cy + RANGE_M * scale)
  ctx.stroke()

  // 点云（角度为相对车头，0° 为前方，逆时针为正）
  const step = Math.max(1, Math.round(100 / density.value))
  const v = device.vehicle
  for (let i = 0; i < device.lidar.length; i += step) {
    const [angle, dist] = device.lidar[i]
    if (dist >= 27.8) continue // 未命中障碍物的射线不绘制
    const a = (angle * Math.PI) / 180
    const px = cx + Math.sin(a) * dist * scale
    const py = cy - Math.cos(a) * dist * scale
    const near = dist < device.limits.obstacleNear
    ctx.fillStyle = near ? '#d03b3b' : '#3987e5'
    ctx.globalAlpha = 0.45 + 0.55 * (1 - dist / RANGE_M)
    ctx.beginPath()
    ctx.arc(px, py, near ? 2.6 : 1.7, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // 障碍物标注（世界坐标转换到车辆局部坐标）
  if (showObstacles.value && v) {
    const rad = (v.heading * Math.PI) / 180
    ctx.font = '11px system-ui, sans-serif'
    for (const o of OBSTACLES) {
      const dx = o.x - v.x
      const dy = o.y - v.y
      const forward = dx * Math.cos(rad) + dy * Math.sin(rad)
      const left = -dx * Math.sin(rad) + dy * Math.cos(rad)
      const px = cx + left * scale
      const py = cy - forward * scale
      ctx.strokeStyle = 'rgba(236, 131, 90, 0.75)'
      ctx.lineWidth = 1
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.arc(px, py, o.r * scale, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = '#ec835a'
      ctx.fillText(o.name, px + o.r * scale + 4, py + 3)
    }
  }

  // 车辆标记（位于中心，车头朝上）
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.moveTo(cx, cy - 9)
  ctx.lineTo(cx + 6, cy + 7)
  ctx.lineTo(cx, cy + 3)
  ctx.lineTo(cx - 6, cy + 7)
  ctx.closePath()
  ctx.fill()
}

onMounted(() => {
  draw()
  if (wrapEl.value) {
    resizeObserver = new ResizeObserver(() => draw())
    resizeObserver.observe(wrapEl.value)
  }
})

onBeforeUnmount(() => resizeObserver?.disconnect())

watch(() => device.telemetry?.ts, draw)
watch([density, showObstacles], draw)
</script>

<template>
  <div class="lidar">
    <div class="toolbar">
      <div class="density">
        <span class="muted">点云密度</span>
        <el-radio-group v-model="density" size="small">
          <el-radio-button :value="25">25%</el-radio-button>
          <el-radio-button :value="50">50%</el-radio-button>
          <el-radio-button :value="100">100%</el-radio-button>
        </el-radio-group>
      </div>
      <label class="switch">
        <span class="muted">障碍物标注</span>
        <el-switch v-model="showObstacles" size="small" />
      </label>
    </div>
    <div ref="wrapEl" class="canvas-wrap">
      <canvas ref="canvasEl" data-testid="lidar-canvas" />
      <div class="hud mono">
        <span>点数 {{ visibleCount }}/{{ device.lidar.length }}</span>
        <span>扫描 5Hz · 量程 28m</span>
        <span v-if="nearest !== null">最近障碍 {{ nearest.toFixed(2) }} m</span>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.lidar {
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 10px;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
}

.density,
.switch {
  display: flex;
  align-items: center;
  gap: 8px;
}

.canvas-wrap {
  position: relative;
  height: 300px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: #141413;
  overflow: hidden;
}

canvas {
  width: 100%;
  height: 100%;
  display: block;
}

.hud {
  position: absolute;
  left: 10px;
  bottom: 8px;
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--text-2);
  pointer-events: none;
}

@media (max-width: 640px) {
  .canvas-wrap {
    height: 240px;
  }
}
</style>
