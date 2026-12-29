<!-- SensorCharts.vue —— 传感器数据可视化：IMU / 测距折线图（含阈值标注）与环境仪表盘 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'
import { useDeviceStore } from '@/pinia/device'
import { CHART_COLORS as C } from '@/config'
import { formatTime } from '@/utils/format'

const device = useDeviceStore()

const accelEl = ref<HTMLElement>()
const gyroEl = ref<HTMLElement>()
const rangeEl = ref<HTMLElement>()
const gaugeEl = ref<HTMLElement>()

let charts: echarts.ECharts[] = []
let resizeObserver: ResizeObserver | null = null

const env = computed(() => device.sensors)
const hasAnomaly = computed(() => device.anomalyFields.length > 0)

const baseGrid = { left: 40, right: 12, top: 28, bottom: 8, containLabel: false }
const axisLabel = { color: C.muted, fontSize: 10 }
const splitLine = { lineStyle: { color: C.grid } }
const axisLine = { lineStyle: { color: C.axis } }
const legend = {
  top: 0,
  right: 0,
  itemWidth: 12,
  itemHeight: 3,
  icon: 'roundRect',
  textStyle: { color: C.text2, fontSize: 11 },
}
const tooltip: echarts.TooltipComponentOption = {
  trigger: 'axis',
  confine: true,
  backgroundColor: C.surface,
  borderColor: 'rgba(255,255,255,0.14)',
  textStyle: { color: C.text, fontSize: 12 },
  axisPointer: { type: 'line', lineStyle: { color: C.axis } },
}

function lineOption(names: string[], unit: string, yMin?: number, yMax?: number): echarts.EChartsOption {
  return {
    animation: false,
    color: C.series,
    tooltip,
    legend: { ...legend, data: names },
    grid: baseGrid,
    xAxis: {
      type: 'category',
      data: [],
      boundaryGap: false,
      axisLabel: { show: false },
      axisTick: { show: false },
      axisLine,
    },
    yAxis: {
      type: 'value',
      name: unit,
      nameTextStyle: { color: C.muted, fontSize: 10, padding: [0, 0, 0, -20] },
      scale: yMin === undefined,
      min: yMin,
      max: yMax,
      axisLabel,
      splitLine,
    },
    series: names.map((n) => ({
      name: n,
      type: 'line' as const,
      data: [],
      smooth: 0.25,
      showSymbol: false,
      lineStyle: { width: 2 },
      emphasis: { disabled: true },
    })),
  }
}

function initCharts() {
  if (!accelEl.value || !gyroEl.value || !rangeEl.value || !gaugeEl.value) return
  const accel = echarts.init(accelEl.value)
  accel.setOption(lineOption(['X 轴', 'Y 轴', 'Z 轴'], 'g', -1.5, 2))

  const gyro = echarts.init(gyroEl.value)
  gyro.setOption(lineOption(['X 轴', 'Y 轴', 'Z 轴'], '°/s', -60, 60))

  const rangeOpt = lineOption(['毫米波 (m)', '超声波 (m)'], 'm', 0, 35)
  // 安全距离阈值标注
  ;(rangeOpt.series as any[])[0].markLine = {
    silent: true,
    symbol: 'none',
    lineStyle: { color: C.warning, type: 'dashed', width: 1 },
    label: { formatter: '安全距离 1.0m', color: C.warning, fontSize: 10, position: 'insideEndTop' },
    data: [{ yAxis: 1.0 }],
  }
  const range = echarts.init(rangeEl.value)
  range.setOption(rangeOpt)

  const gauge = echarts.init(gaugeEl.value)
  gauge.setOption({
    animation: false,
    series: [
      {
        type: 'gauge',
        min: -10,
        max: 60,
        startAngle: 210,
        endAngle: -30,
        radius: '92%',
        center: ['50%', '56%'],
        axisLine: { lineStyle: { width: 8, color: [[1, C.grid]] } },
        progress: { show: false },
        pointer: { width: 4, length: '58%', itemStyle: { color: C.text } },
        axisTick: { show: false },
        splitLine: { length: 8, lineStyle: { color: C.axis } },
        axisLabel: { color: C.muted, fontSize: 9, distance: 10 },
        title: { show: false },
        detail: { valueAnimation: false, formatter: '{value} °C', color: C.text, fontSize: 15, offsetCenter: [0, '70%'] },
        data: [{ value: 0 }],
      },
    ],
  })

  charts = [accel, gyro, range, gauge]
  resizeObserver = new ResizeObserver(() => charts.forEach((c) => c.resize()))
  ;[accelEl, gyroEl, rangeEl, gaugeEl].forEach((el) => resizeObserver?.observe(el.value!))
}

function updateCharts() {
  if (charts.length !== 4) return
  const [accel, gyro, range, gauge] = charts
  const times = device.imuBuf.map((p) => formatTime(p.t, 'HH:mm:ss'))
  const imu = device.imuBuf
  accel.setOption({
    xAxis: { data: times },
    series: [
      { data: imu.map((p) => p.ax) },
      { data: imu.map((p) => p.ay) },
      { data: imu.map((p) => p.az) },
    ],
  })
  gyro.setOption({
    xAxis: { data: times },
    series: [
      { data: imu.map((p) => p.gx) },
      { data: imu.map((p) => p.gy) },
      { data: imu.map((p) => p.gz) },
    ],
  })
  range.setOption({
    xAxis: { data: device.rangeBuf.map((p) => formatTime(p.t, 'HH:mm:ss')) },
    series: [{ data: device.rangeBuf.map((p) => p.mmwave) }, { data: device.rangeBuf.map((p) => p.ultrasonic) }],
  })
  gauge.setOption({ series: [{ data: [{ value: Number(env.value?.temp ?? 0) }] }] })
}

onMounted(() => {
  initCharts()
  updateCharts()
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  charts.forEach((c) => c.dispose())
  charts = []
})

watch(
  () => device.telemetry?.ts,
  () => updateCharts(),
)
</script>

<template>
  <div class="sensors">
    <div v-if="hasAnomaly" class="anomaly-note" role="status">检测到异常值（{{ device.anomalyFields.join('、') }}），已使用上一帧有效数据兜底，累计异常 {{ device.anomalyCount }} 次</div>
    <div class="charts">
      <div class="chart-cell">
        <div ref="accelEl" class="chart" data-testid="chart-accel" />
      </div>
      <div class="chart-cell">
        <div ref="gyroEl" class="chart" data-testid="chart-gyro" />
      </div>
      <div class="chart-cell">
        <div ref="rangeEl" class="chart" data-testid="chart-range" />
      </div>
      <div class="chart-cell env-cell">
        <div ref="gaugeEl" class="chart gauge" data-testid="chart-gauge" />
        <div class="env-stats">
          <div class="env-item">
            <span class="muted">湿度</span>
            <b class="mono">{{ env?.humidity ?? '--' }} <small>%RH</small></b>
          </div>
          <div class="env-item">
            <span class="muted">气压</span>
            <b class="mono">{{ env?.pressure ?? '--' }} <small>kPa</small></b>
          </div>
          <div class="env-item">
            <span class="muted">温度</span>
            <b class="mono">{{ env?.temp ?? '--' }} <small>°C</small></b>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.sensors {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.anomaly-note {
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--warning);
  background: rgba(250, 178, 25, 0.12);
  border: 1px solid rgba(250, 178, 25, 0.35);
}

.charts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.chart-cell {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #141413;
  padding: 8px 8px 4px;
  min-width: 0;
}

.chart {
  width: 100%;
  height: 176px;
}

.env-cell {
  display: flex;
  align-items: center;
  gap: 6px;
}

.gauge {
  flex: 0 0 52%;
  height: 176px;
}

.env-stats {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-right: 8px;
  min-width: 0;
}

.env-item {
  display: flex;
  flex-direction: column;
  gap: 1px;
  font-size: 12px;

  b {
    font-size: 16px;
    color: var(--text);
  }
  small {
    font-size: 11px;
    color: var(--muted);
    font-weight: 400;
  }
}

@media (max-width: 760px) {
  .charts {
    grid-template-columns: 1fr;
  }
}
</style>
