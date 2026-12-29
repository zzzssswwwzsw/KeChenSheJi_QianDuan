<!-- StatusPanel.vue —— 无人车核心状态面板：连接、定位、车速、电量、运行模式、系统负载 -->
<script setup lang="ts">
import { computed } from 'vue'
import { useDeviceStore } from '@/pinia/device'
import { DEFAULT_LIMITS, MODE_LABEL } from '@/config'
import { fixed, formatTime, headingText } from '@/utils/format'

const device = useDeviceStore()
const v = computed(() => device.vehicle)
const gps = computed(() => device.gps)
const limits = computed(() => device.limits || DEFAULT_LIMITS)

const batteryLow = computed(() => (v.value?.battery ?? 100) < limits.value.lowBattery)
const overspeed = computed(() => (v.value?.speed ?? 0) > limits.value.maxSpeed)

const tiles = computed(() => {
  const veh = v.value
  const g = gps.value
  return [
    {
      key: 'connection',
      label: '连接状态',
      value: device.isOnline ? '在线' : '离线',
      unit: '',
      sub: device.isOnline ? `数据更新 ${formatTime(device.lastTelemetryAt, 'HH:mm:ss')}` : '未收到车端实时数据',
      tone: device.isOnline ? 'good' : 'critical',
      bar: device.isOnline ? 100 : 0,
    },
    {
      key: 'gps',
      label: 'GPS 定位',
      value: g?.valid && g.lat !== null ? `${g.lat.toFixed(5)}, ${g.lng?.toFixed(5)}` : g?.valid === false ? '定位丢失' : '--',
      unit: '',
      sub: g?.valid && g.altitude !== null ? `海拔 ${fixed(g.altitude, 1)} m · 航向 ${headingText(veh?.heading ?? 0)} ${fixed(veh?.heading, 0)}°` : 'GPS 信号异常',
      tone: g?.valid === false ? 'critical' : 'neutral',
      bar: g?.valid ? 100 : 0,
      small: true,
    },
    {
      key: 'speed',
      label: '当前车速',
      value: fixed(veh?.speed, 1, '0.0'),
      unit: 'km/h',
      sub: `限速 ${limits.value.maxSpeed} km/h${overspeed.value ? ' · 超速' : ''}`,
      tone: overspeed.value ? 'critical' : veh?.speed && veh.speed > 0 ? 'accent' : 'neutral',
      bar: Math.min(100, ((veh?.speed ?? 0) / limits.value.maxSpeed) * 100),
    },
    {
      key: 'battery',
      label: '剩余电量',
      value: fixed(veh?.battery, 1, '--'),
      unit: '%',
      sub: batteryLow.value ? `低于阈值 ${limits.value.lowBattery}%` : `低电量阈值 ${limits.value.lowBattery}%`,
      tone: batteryLow.value ? 'critical' : (veh?.battery ?? 0) < 40 ? 'warning' : 'good',
      bar: veh?.battery ?? 0,
    },
    {
      key: 'mode',
      label: '运行模式',
      value: veh ? (veh.estop ? '急停锁定' : MODE_LABEL[veh.mode]) : '--',
      unit: '',
      sub: veh?.estop ? '需解除急停后才能操作' : `累计里程 ${fixed(veh?.odometer, 1, '0.0')} m`,
      tone: veh?.estop ? 'critical' : veh?.mode === 'auto' ? 'accent' : veh?.mode === 'manual' ? 'serious' : 'neutral',
      bar: veh?.estop ? 100 : 0,
    },
    {
      key: 'load',
      label: '系统负载',
      value: fixed(veh?.load, 1, '--'),
      unit: '%',
      sub: `仿真平台 · 推送周期 ${import.meta.env.VITE_TELEMETRY_INTERVAL || 200} ms`,
      tone: (veh?.load ?? 0) > 85 ? 'warning' : 'neutral',
      bar: veh?.load ?? 0,
    },
  ]
})
</script>

<template>
  <section class="status-panel" data-testid="status-panel">
    <div v-for="t in tiles" :key="t.key" class="tile" :class="[`tone-${t.tone}`, { offline: !device.isOnline && t.key !== 'mode' }]">
      <div class="tile-label">{{ t.label }}</div>
      <div class="tile-value" :class="{ small: t.small }">
        <span class="mono">{{ device.telemetry ? t.value : '--' }}</span>
        <span v-if="t.unit" class="unit">{{ t.unit }}</span>
      </div>
      <div class="tile-sub">{{ t.sub }}</div>
      <div class="tile-bar"><i :style="{ width: `${Math.max(0, Math.min(100, t.bar))}%` }" /></div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.status-panel {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
}

.tile {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  transition: border-color 0.2s ease;

  &.offline {
    opacity: 0.6;
    filter: grayscale(0.4);
  }
}

.tile-label {
  font-size: 12px;
  color: var(--muted);
}

.tile-value {
  display: flex;
  align-items: baseline;
  gap: 4px;
  font-size: 26px;
  font-weight: 700;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  &.small {
    font-size: 16px;
    line-height: 33px;
  }

  .unit {
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
  }
}

.tile-sub {
  font-size: 12px;
  color: var(--text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tile-bar {
  height: 3px;
  background: var(--surface-3);
  border-radius: 2px;
  overflow: hidden;
  margin-top: 4px;

  i {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--muted);
    transition: width 0.25s linear;
  }
}

.tone-good {
  .tile-value { color: #4cd94c; }
  .tile-bar i { background: var(--good); }
}
.tone-accent {
  .tile-value { color: #8fbcff; }
  .tile-bar i { background: var(--accent); }
}
.tone-warning {
  .tile-value { color: var(--warning); }
  .tile-bar i { background: var(--warning); }
}
.tone-serious {
  .tile-value { color: var(--serious); }
  .tile-bar i { background: var(--serious); }
}
.tone-critical {
  border-color: rgba(208, 59, 59, 0.55);
  background: rgba(208, 59, 59, 0.1);
  .tile-value { color: #ff7b7b; }
  .tile-bar i { background: var(--critical); }
}
.tone-neutral {
  .tile-value { color: var(--text); }
}

@media (max-width: 1280px) {
  .status-panel {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .status-panel {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .tile-value {
    font-size: 20px;
    &.small { font-size: 12px; line-height: 25px; }
  }
}
</style>
