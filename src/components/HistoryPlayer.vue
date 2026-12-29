<!-- HistoryPlayer.vue —— 历史轨迹回放：按时间范围回放轨迹，同步展示传感器数据并分段着色 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import * as echarts from 'echarts'
import { ElMessage } from 'element-plus'
import { CaretRight, Refresh, VideoPause } from '@element-plus/icons-vue'
import { historyApi } from '@/api'
import { CHART_COLORS as C, MODE_LABEL } from '@/config'
import { createBaseMap, toLatLng, vehicleIcon } from '@/utils/map'
import { fixed, formatTime } from '@/utils/format'
import type { HistorySample, VehicleMode } from '@/types'

const allSamples = ref<HistorySample[]>([])
const rangeSec = ref(180)
const loading = ref(false)
const idx = ref(0)
const playing = ref(false)
const playSpeed = ref(1)

const mapEl = ref<HTMLElement>()
const chartEl = ref<HTMLElement>()

let map: L.Map | null = null
let segmentLayer: L.LayerGroup | null = null
let playedLine: L.Polyline | null = null
let marker: L.Marker | null = null
let chart: echarts.ECharts | null = null
let timer = 0
let acc = 0
let lastFrame = 0

// 按时间范围筛选样本
const samples = computed(() => {
  if (!allSamples.value.length) return []
  const last = allSamples.value[allSamples.value.length - 1].t
  const since = rangeSec.value > 0 ? last - rangeSec.value * 1000 : 0
  return allSamples.value.filter((s) => s.t >= since)
})

const current = computed<HistorySample | null>(() => samples.value[Math.min(idx.value, samples.value.length - 1)] || null)

function colorOf(s: HistorySample): string {
  if (s.alert) return C.critical
  if (s.mode === 'manual') return C.series[1]
  if (s.mode === 'auto') return C.series[0]
  return C.muted
}

async function load() {
  loading.value = true
  try {
    const res = await historyApi.list()
    allSamples.value = res.list
    idx.value = Math.max(0, samples.value.length - 1)
    renderAll()
  } catch (e) {
    ElMessage.error((e as Error).message)
  } finally {
    loading.value = false
  }
}

// ── 地图渲染 ──
function renderSegments() {
  if (!map || !segmentLayer) return
  segmentLayer.clearLayers()
  const list = samples.value
  // 连续同色样本合并为一条折线，减少图层数量
  let run: L.LatLngTuple[] = []
  let runColor = ''
  const flush = () => {
    if (run.length > 1) {
      L.polyline(run, { color: runColor, weight: 3, opacity: 0.5, interactive: false }).addTo(segmentLayer!)
    }
    run = []
  }
  for (let i = 0; i < list.length; i++) {
    const p = toLatLng(list[i])
    const c = colorOf(list[i])
    if (c !== runColor) {
      flush()
      runColor = c
      if (i > 0) run.push(toLatLng(list[i - 1]))
    }
    run.push(p)
  }
  flush()
}

function renderMarker() {
  const s = current.value
  if (!map || !s) return
  const icon = vehicleIcon(s.heading, colorOf(s))
  if (!marker) {
    marker = L.marker(toLatLng(s), { icon, interactive: false, zIndexOffset: 1000 }).addTo(map)
  } else {
    marker.setLatLng(toLatLng(s))
    marker.setIcon(icon)
  }
  playedLine?.setLatLngs(samples.value.slice(0, idx.value + 1).map(toLatLng))
}

// ── 图表渲染 ──
function initChart() {
  if (!chartEl.value) return
  chart = echarts.init(chartEl.value)
  chart.setOption({
    animation: false,
    color: C.series,
    tooltip: {
      trigger: 'axis',
      backgroundColor: C.surface,
      borderColor: 'rgba(255,255,255,0.14)',
      textStyle: { color: C.text, fontSize: 12 },
    },
    legend: { top: 0, right: 0, itemWidth: 12, itemHeight: 3, icon: 'roundRect', textStyle: { color: C.text2, fontSize: 11 } },
    grid: { left: 42, right: 12, top: 30, bottom: 24 },
    xAxis: {
      type: 'category',
      data: [],
      boundaryGap: false,
      axisLabel: { color: C.muted, fontSize: 10 },
      axisTick: { show: false },
      axisLine: { lineStyle: { color: C.axis } },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: C.muted, fontSize: 10 },
      splitLine: { lineStyle: { color: C.grid } },
    },
    series: [
      { name: '车速 (km/h)', type: 'line', data: [], showSymbol: false, smooth: 0.2, lineStyle: { width: 2 } },
      { name: '毫米波距离 (m)', type: 'line', data: [], showSymbol: false, smooth: 0.2, lineStyle: { width: 2 } },
    ],
  })
}

function renderChart() {
  if (!chart) return
  const list = samples.value
  chart.setOption({
    xAxis: { data: list.map((s) => formatTime(s.t, 'HH:mm:ss')) },
    series: [{ data: list.map((s) => s.speed) }, { data: list.map((s) => s.mmwave) }],
  })
}

function renderIndexOnly() {
  renderMarker()
  if (chart) {
    // 用 markLine 标出当前回放位置
    chart.setOption({
      series: [
        { markLine: { silent: true, symbol: 'none', lineStyle: { color: C.warning, type: 'dashed', width: 1 }, label: { show: false }, data: [{ xAxis: String(idx.value) }] } },
        { markLine: { silent: true, symbol: 'none', lineStyle: { color: C.warning, type: 'dashed', width: 1 }, label: { show: false }, data: [{ xAxis: String(idx.value) }] } },
      ],
    })
  }
}

function renderAll() {
  renderSegments()
  renderChart()
  renderIndexOnly()
}

// ── 播放控制 ──
// 以 100ms 为节拍推进：1x 速度下每 1000ms 前进 1 个采样点
function stepFrame(now: number) {
  timer = requestAnimationFrame(stepFrame)
  if (!playing.value) {
    lastFrame = now
    return
  }
  const dt = now - lastFrame
  lastFrame = now
  acc += dt * playSpeed.value
  const interval = 1000
  while (acc >= interval) {
    acc -= interval
    if (idx.value < samples.value.length - 1) {
      idx.value++
      renderIndexOnly()
    } else {
      playing.value = false
      break
    }
  }
}

function togglePlay() {
  if (!samples.value.length) return
  if (!playing.value && idx.value >= samples.value.length - 1) idx.value = 0
  playing.value = !playing.value
  acc = 0
  lastFrame = performance.now()
}

function onSlider(val: number | number[]) {
  idx.value = Array.isArray(val) ? val[0] : val
  renderIndexOnly()
}

watch(rangeSec, () => {
  idx.value = Math.max(0, samples.value.length - 1)
  playing.value = false
  renderAll()
})

onMounted(() => {
  if (mapEl.value) {
    map = createBaseMap(mapEl.value)
    segmentLayer = L.layerGroup().addTo(map)
    playedLine = L.polyline([], { color: '#ffffff', weight: 2, opacity: 0.7, interactive: false }).addTo(map)
  }
  initChart()
  load()
  timer = requestAnimationFrame(stepFrame)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(timer)
  chart?.dispose()
  chart = null
  map?.remove()
  map = null
})
</script>

<template>
  <div class="player">
    <div class="toolbar">
      <div class="left">
        <span class="muted">时间范围</span>
        <el-select v-model="rangeSec" size="small" style="width: 130px" data-testid="history-range">
          <el-option label="最近 30 秒" :value="30" />
          <el-option label="最近 60 秒" :value="60" />
          <el-option label="最近 3 分钟" :value="180" />
          <el-option label="全部" :value="0" />
        </el-select>
        <el-button size="small" :icon="Refresh" :loading="loading" @click="load">刷新数据</el-button>
      </div>
      <div class="legend">
        <span><i style="background: #3987e5" />自动行驶</span>
        <span><i style="background: #d95926" />手动控制</span>
        <span><i style="background: #d03b3b" />告警区间</span>
        <span><i style="background: #898781" />待机</span>
      </div>
    </div>

    <div class="grid-12">
      <section class="panel col-7">
        <div class="panel-head">
          <h3 class="panel-title">轨迹回放</h3>
          <div class="panel-extra"><span>共 {{ samples.length }} 个采样点 · 1 秒/点</span></div>
        </div>
        <div class="panel-body">
          <div class="map-box">
            <div ref="mapEl" class="map" data-testid="history-map" />
          </div>

          <div class="controls">
            <el-button type="primary" circle :icon="playing ? VideoPause : CaretRight" :aria-label="playing ? '暂停' : '播放'" data-testid="history-play" @click="togglePlay" />
            <el-slider class="slider" :model-value="idx" :min="0" :max="Math.max(0, samples.length - 1)" :disabled="!samples.length" :show-tooltip="false" @update:model-value="onSlider" />
            <span class="time mono">{{ current ? formatTime(current.t, 'HH:mm:ss') : '--:--:--' }} / {{ samples.length ? formatTime(samples[samples.length - 1].t, 'HH:mm:ss') : '--:--:--' }}</span>
            <el-select v-model="playSpeed" size="small" style="width: 84px">
              <el-option label="1x" :value="1" />
              <el-option label="2x" :value="2" />
              <el-option label="4x" :value="4" />
            </el-select>
          </div>
        </div>
      </section>

      <section class="panel col-5">
        <div class="panel-head">
          <h3 class="panel-title">同步传感器数据</h3>
          <div class="panel-extra"><span>与回放位置联动</span></div>
        </div>
        <div class="panel-body sync-body">
          <div v-if="current" class="snap-grid">
            <div class="snap"><span class="muted">时间</span><b class="mono">{{ formatTime(current.t, 'HH:mm:ss') }}</b></div>
            <div class="snap"><span class="muted">运行模式</span><b>{{ MODE_LABEL[current.mode as VehicleMode] || current.mode }}</b></div>
            <div class="snap"><span class="muted">车速</span><b class="mono">{{ fixed(current.speed, 1) }} km/h</b></div>
            <div class="snap"><span class="muted">位置</span><b class="mono">({{ fixed(current.x, 1) }}, {{ fixed(current.y, 1) }})</b></div>
            <div class="snap"><span class="muted">电量</span><b class="mono">{{ fixed(current.battery, 1) }} %</b></div>
            <div class="snap"><span class="muted">毫米波</span><b class="mono">{{ fixed(current.mmwave, 2) }} m</b></div>
            <div class="snap"><span class="muted">温度</span><b class="mono">{{ fixed(current.temp, 1) }} °C</b></div>
            <div class="snap"><span class="muted">加速度 Z</span><b class="mono">{{ fixed(current.accel?.z, 2) }} g</b></div>
          </div>
          <div ref="chartEl" class="chart" data-testid="history-chart" />
          <div class="video-placeholder">
            <b>历史视频片段</b>
            <span class="muted">仿真平台未录制视频流，本面板保留视频回放位；接入真实车端录像后可按时间戳同步播放。</span>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
.player {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 12px;

  .left {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
}

.legend {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  color: var(--text-2);
  font-size: 12px;

  span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  i {
    width: 14px;
    height: 3px;
    border-radius: 2px;
    display: inline-block;
  }
}

.map-box {
  height: 340px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--border);
}

.map {
  width: 100%;
  height: 100%;
}

.controls {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
  flex-wrap: wrap;
}

.slider {
  flex: 1;
  min-width: 140px;
}

.time {
  font-size: 12px;
  color: var(--text-2);
  white-space: nowrap;
}

.sync-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.snap-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

.snap {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 9px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  font-size: 11px;
  min-width: 0;

  b {
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.chart {
  width: 100%;
  height: 220px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: #141413;
}

.video-placeholder {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px dashed var(--border-strong);
  border-radius: 8px;
  font-size: 12px;

  b {
    font-size: 12px;
    color: var(--text-2);
  }
}

@media (max-width: 760px) {
  .snap-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
