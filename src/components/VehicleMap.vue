<!-- VehicleMap.vue —— 实时地图：无人车位置（带航向角）、行驶轨迹与当前任务路径 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import { useDeviceStore } from '@/pinia/device'
import { createBaseMap, pointIcon, toLatLng, vehicleIcon } from '@/utils/map'
import { fixed } from '@/utils/format'

const device = useDeviceStore()
const mapEl = ref<HTMLElement>()

let map: L.Map | null = null
let trailLine: L.Polyline | null = null
let planLine: L.Polyline | null = null
let vehicleMarker: L.Marker | null = null
let pointLayer: L.LayerGroup | null = null
let resizeObserver: ResizeObserver | null = null

const position = computed(() => device.vehicle)
const task = computed(() => device.task)

function renderVehicle() {
  const v = device.vehicle
  if (!map || !v) return
  const offline = !device.isOnline || device.gps?.valid === false
  const color = offline ? '#898781' : v.estop ? '#d03b3b' : v.mode === 'auto' ? '#199e70' : v.mode === 'manual' ? '#d95926' : '#3987e5'
  if (!vehicleMarker) {
    vehicleMarker = L.marker(toLatLng(v), { icon: vehicleIcon(v.heading, color), interactive: false, zIndexOffset: 1000 }).addTo(map)
  } else {
    vehicleMarker.setLatLng(toLatLng(v))
    vehicleMarker.setIcon(vehicleIcon(v.heading, color))
  }
}

function renderTrail() {
  if (!map || !trailLine) return
  trailLine.setLatLngs(device.track.map((p) => toLatLng(p)))
}

function renderPlan() {
  if (!map || !planLine || !pointLayer) return
  const t = task.value
  pointLayer.clearLayers()
  if (!t || ['completed', 'failed', 'terminated'].includes(t.status)) {
    planLine.setLatLngs([])
    return
  }
  planLine.setLatLngs(t.path.map((p) => toLatLng(p)))
  t.waypoints.forEach((p, i) => {
    L.marker(toLatLng(p), { icon: pointIcon(String(i + 1), '#c98500'), interactive: false }).addTo(pointLayer!)
  })
  L.marker(toLatLng(t.end), { icon: pointIcon('终', '#d95926'), interactive: false }).addTo(pointLayer!)
}

onMounted(() => {
  if (!mapEl.value) return
  map = createBaseMap(mapEl.value)
  trailLine = L.polyline([], { color: '#3987e5', weight: 3, opacity: 0.85, interactive: false }).addTo(map)
  planLine = L.polyline([], { color: '#d95926', weight: 2.5, dashArray: '6 6', interactive: false }).addTo(map)
  pointLayer = L.layerGroup().addTo(map)
  renderVehicle()
  renderTrail()
  renderPlan()
  resizeObserver = new ResizeObserver(() => map?.invalidateSize())
  resizeObserver.observe(mapEl.value)
})

watch(() => [device.vehicle?.x, device.vehicle?.y, device.vehicle?.heading, device.status, device.dataStale, device.vehicle?.mode, device.vehicle?.estop], renderVehicle)
watch(() => device.track.length, renderTrail)
watch(() => task.value, renderPlan, { deep: true })

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  map?.remove()
  map = null
})
</script>

<template>
  <div class="map-wrap">
    <div ref="mapEl" class="map" data-testid="vehicle-map" />
    <div class="legend">
      <span><i class="dot blue" />车辆</span>
      <span><i class="line blue" />实时轨迹</span>
      <span><i class="line orange dashed" />任务路径</span>
      <span><i class="dot obstacle" />障碍物</span>
    </div>
    <div v-if="position" class="coord mono">
      x {{ fixed(position.x, 1) }} m · y {{ fixed(position.y, 1) }} m · 航向 {{ fixed(position.heading, 0) }}°
      <span v-if="device.gps?.valid === false" class="gps-lost">定位丢失</span>
    </div>
  </div>
</template>

<style scoped lang="scss">
.map-wrap {
  position: relative;
  height: 360px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--border);
}

.map {
  width: 100%;
  height: 100%;
}

.legend {
  position: absolute;
  left: 10px;
  bottom: 10px;
  z-index: 500;
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(14, 15, 14, 0.82);
  border: 1px solid var(--border);
  font-size: 11px;
  color: var(--text-2);

  span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    display: inline-block;
  }
  .dot.blue { background: #3987e5; }
  .dot.obstacle { background: #ec835a; }
  .line {
    width: 16px;
    height: 0;
    border-top: 2px solid #3987e5;
    display: inline-block;
    &.orange { border-top-color: #d95926; }
    &.dashed { border-top-style: dashed; }
  }
}

.coord {
  position: absolute;
  right: 10px;
  top: 10px;
  z-index: 500;
  padding: 5px 9px;
  border-radius: 6px;
  background: rgba(14, 15, 14, 0.82);
  border: 1px solid var(--border);
  font-size: 11px;
  color: var(--text-2);
}

.gps-lost {
  margin-left: 6px;
  color: #ff7b7b;
  font-weight: 600;
}

@media (max-width: 640px) {
  .map-wrap {
    height: 280px;
  }
  .legend {
    display: none;
  }
}
</style>
