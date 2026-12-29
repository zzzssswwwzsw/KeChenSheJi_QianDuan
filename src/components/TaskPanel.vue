<!-- TaskPanel.vue —— AI 任务面板：地图选点路径规划、任务模板管理、下发/暂停/终止与执行进度反馈 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useDeviceStore } from '@/pinia/device'
import { useTaskStore } from '@/pinia/task'
import { createBaseMap, pointIcon, toLatLng, vehicleIcon } from '@/utils/map'
import { MAP, TASK_ACTION_LABEL } from '@/config'
import { formatDuration, formatTime } from '@/utils/format'
import type { TaskStatus } from '@/types'

const device = useDeviceStore()
const taskStore = useTaskStore()

const mapEl = ref<HTMLElement>()
const pickMode = ref<'waypoint' | 'end'>('waypoint')
const selectedTpl = ref('')
const taskName = ref('自定义任务')
const controlBusy = ref(false)

const STATUS_META: Record<TaskStatus, { label: string; cls: string; color: string }> = {
  running: { label: '执行中', cls: 'is-good', color: '#3987e5' },
  paused: { label: '已暂停', cls: 'is-warning', color: '#fab219' },
  completed: { label: '已完成', cls: 'is-good', color: '#0ca30c' },
  failed: { label: '执行失败', cls: 'is-critical', color: '#d03b3b' },
  terminated: { label: '已终止', cls: 'is-muted', color: '#898781' },
}

let map: L.Map | null = null
let planLine: L.Polyline | null = null
let activeLine: L.Polyline | null = null
let markerLayer: L.LayerGroup | null = null
let vehicleMarker: L.Marker | null = null
let resizeObserver: ResizeObserver | null = null

const activeTask = computed(() => device.task || taskStore.activeTask)
const planEta = computed(() => (taskStore.plan ? formatDuration(taskStore.plan.distance / ((device.limits.autoSpeed || 4.5) / 3.6) + 2) : '--'))

function renderLayers() {
  if (!map || !markerLayer || !planLine || !activeLine) return
  markerLayer.clearLayers()

  // 规划中的点与路径
  taskStore.waypoints.forEach((p, i) => {
    L.marker(toLatLng(p), { icon: pointIcon(String(i + 1), '#c98500'), interactive: false }).addTo(markerLayer!)
  })
  if (taskStore.end) {
    L.marker(toLatLng(taskStore.end), { icon: pointIcon('终', '#d95926'), interactive: false }).addTo(markerLayer!)
  }
  planLine.setLatLngs(taskStore.plan ? taskStore.plan.path.map(toLatLng) : [])

  // 执行中的任务路径
  const t = activeTask.value
  if (t && ['running', 'paused'].includes(t.status)) {
    activeLine.setLatLngs(t.path.map(toLatLng))
  } else {
    activeLine.setLatLngs([])
  }

  // 车辆位置
  const v = device.vehicle
  if (v) {
    const icon = vehicleIcon(v.heading, '#3987e5')
    if (!vehicleMarker) vehicleMarker = L.marker(toLatLng(v), { icon, interactive: false, zIndexOffset: 1000 }).addTo(map)
    else {
      vehicleMarker.setLatLng(toLatLng(v))
      vehicleMarker.setIcon(icon)
    }
  }
}

async function handlePlan() {
  try {
    const plan = await taskStore.planRoute()
    ElMessage.success(`路径规划完成：${plan.path.length} 个路径点，全程 ${plan.distance} m，预计 ${planEta.value}`)
  } catch (e) {
    ElMessage.error((e as Error).message)
  }
}

async function handleDispatch() {
  if (!taskStore.canDispatch) {
    ElMessage.warning('请先在地图上设置终点')
    return
  }
  try {
    await taskStore.dispatch(taskName.value || '自定义任务', taskStore.waypoints, taskStore.endPoint)
    ElMessage.success('任务已下发，车辆开始执行')
    await taskStore.fetchLogs()
  } catch (e) {
    ElMessage.error((e as Error).message)
  }
}

async function handleControl(action: 'pause' | 'resume' | 'terminate') {
  if (controlBusy.value) return
  if (action === 'terminate') {
    try {
      await ElMessageBox.confirm('确定终止当前任务吗？', '终止任务', { type: 'warning', confirmButtonText: '终止', cancelButtonText: '取消' })
    } catch {
      return
    }
  }
  controlBusy.value = true
  try {
    await taskStore.control(action)
    const text = action === 'pause' ? '任务已暂停' : action === 'resume' ? '任务已恢复执行' : '任务已终止'
    ElMessage.success(text)
    await taskStore.fetchLogs()
  } catch (e) {
    ElMessage.error((e as Error).message)
  } finally {
    controlBusy.value = false
  }
}

function applySelectedTemplate() {
  const tpl = taskStore.templates.find((t) => t.id === selectedTpl.value)
  if (!tpl) return
  taskStore.applyTemplate(tpl)
  taskName.value = tpl.name
  ElMessage.success(`已应用模板「${tpl.name}」，点击“规划路径”预览后再下发`)
}

async function saveAsTemplate() {
  try {
    const { value } = await ElMessageBox.prompt('请输入模板名称', '保存为任务模板', {
      confirmButtonText: '保存',
      cancelButtonText: '取消',
      inputValue: taskName.value === '自定义任务' ? '' : taskName.value,
      inputPlaceholder: '例如：A 点→避障→B 点→停车→拍照',
      inputValidator: (v: string) => (v && v.trim().length >= 2 ? true : '名称至少 2 个字符'),
    })
    await taskStore.saveTemplate(value.trim())
    ElMessage.success('任务模板已保存')
  } catch (e) {
    if (e !== 'cancel' && e instanceof Error) ElMessage.error(e.message)
  }
}

async function removeSelectedTemplate() {
  const tpl = taskStore.templates.find((t) => t.id === selectedTpl.value)
  if (!tpl) return
  try {
    await ElMessageBox.confirm(`确定删除模板「${tpl.name}」吗？`, '删除模板', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' })
  } catch {
    return
  }
  try {
    await taskStore.removeTemplate(tpl.id)
    selectedTpl.value = ''
    ElMessage.success('模板已删除')
  } catch (e) {
    ElMessage.error((e as Error).message)
  }
}

onMounted(() => {
  taskStore.loadTemplates().catch(() => {})
  taskStore.fetchActive().catch(() => {})
  taskStore.fetchLogs().catch(() => {})
  if (!mapEl.value) return
  map = createBaseMap(mapEl.value)
  activeLine = L.polyline([], { color: '#d95926', weight: 2.5, dashArray: '6 6', interactive: false }).addTo(map)
  planLine = L.polyline([], { color: '#3987e5', weight: 3, interactive: false }).addTo(map)
  markerLayer = L.layerGroup().addTo(map)
  map.on('click', (e: L.LeafletMouseEvent) => {
    const p = {
      x: Math.max(0, Math.min(MAP.width, Number(e.latlng.lng.toFixed(1)))),
      y: Math.max(0, Math.min(MAP.height, Number(e.latlng.lat.toFixed(1)))),
    }
    if (pickMode.value === 'waypoint') taskStore.addWaypoint(p)
    else taskStore.setEnd(p)
  })
  renderLayers()
  resizeObserver = new ResizeObserver(() => map?.invalidateSize())
  resizeObserver.observe(mapEl.value)
})

watch(() => [device.task?.status, device.task?.progress], () => {
  if (device.task && ['completed', 'failed', 'terminated'].includes(device.task.status)) {
    taskStore.fetchLogs().catch(() => {})
  }
})

watch(() => device.task, (t) => taskStore.syncFromTelemetry(t))
watch(
  () => [taskStore.plan, taskStore.waypoints, taskStore.end, activeTask.value?.path, activeTask.value?.status, device.vehicle?.x, device.vehicle?.y, device.vehicle?.heading],
  renderLayers,
  { deep: true },
)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  map?.remove()
  map = null
})
</script>

<template>
  <div class="task-panel">
    <!-- 地图选点 -->
    <div class="map-box">
      <div ref="mapEl" class="map" data-testid="task-map" />
      <div class="map-hint">点击地图设置{{ pickMode === 'waypoint' ? '途经点' : '终点' }}</div>
    </div>

    <div class="toolbar">
      <el-radio-group v-model="pickMode" size="small">
        <el-radio-button value="waypoint">点击添加途经点</el-radio-button>
        <el-radio-button value="end">点击设置终点</el-radio-button>
      </el-radio-group>
      <label class="avoid-switch">
        <span class="muted">避障行驶</span>
        <el-switch v-model="taskStore.avoid" size="small" data-testid="avoid-switch" />
      </label>
    </div>

    <div class="points-row">
      <div class="points">
        <span class="muted">终点</span>
        <el-tag v-if="taskStore.end" closable size="small" type="warning" @close="taskStore.end = null">({{ taskStore.end.x }}, {{ taskStore.end.y }})</el-tag>
        <el-tag v-else size="small" type="info">未设置（请点击地图选择终点）</el-tag>
        <span class="muted" style="margin-left: 8px">途经点</span>
        <template v-if="taskStore.waypoints.length">
          <el-tag v-for="(p, i) in taskStore.waypoints" :key="`${p.x}-${p.y}-${i}`" closable size="small" @close="taskStore.removeWaypoint(i)">
            {{ i + 1 }}: ({{ p.x }}, {{ p.y }})
          </el-tag>
        </template>
        <span v-else class="muted">暂无（可选）</span>
      </div>
      <div class="plan-actions">
        <el-button size="small" :loading="taskStore.planning" data-testid="btn-plan" @click="handlePlan">规划路径</el-button>
        <el-button size="small" plain data-testid="btn-clear-plan" @click="taskStore.clearPlan()">清除</el-button>
      </div>
    </div>

    <div v-if="taskStore.plan" class="plan-summary" data-testid="plan-summary">
      <span>路径长度 <b class="mono">{{ taskStore.plan.distance }} m</b></span>
      <span>路径点 <b class="mono">{{ taskStore.plan.path.length }}</b></span>
      <span>预计耗时 <b class="mono">{{ planEta }}</b></span>
      <span class="tag" :class="taskStore.plan.avoid ? 'is-good' : 'is-warning'">{{ taskStore.plan.avoid ? '已启用避障' : '直线（不避障）' }}</span>
    </div>

    <!-- 任务模板 -->
    <div class="tpl-row">
      <el-select v-model="selectedTpl" placeholder="选择任务模板" size="default" clearable style="flex: 1; min-width: 160px" data-testid="tpl-select">
        <el-option v-for="t in taskStore.templates" :key="t.id" :label="t.name" :value="t.id" />
      </el-select>
      <el-button :disabled="!selectedTpl" @click="applySelectedTemplate">应用</el-button>
      <el-button data-testid="btn-save-tpl" @click="saveAsTemplate">保存为模板</el-button>
      <el-button type="danger" plain :disabled="!selectedTpl" @click="removeSelectedTemplate">删除</el-button>
    </div>

    <div class="dispatch-row">
      <el-input v-model="taskName" placeholder="任务名称" maxlength="30" style="flex: 1; min-width: 160px" data-testid="task-name" />
      <el-button type="primary" :loading="taskStore.busy" data-testid="btn-dispatch" @click="handleDispatch">下发任务</el-button>
    </div>

    <!-- 执行状态反馈 -->
    <div v-if="activeTask" class="active-task" data-testid="active-task">
      <div class="task-head">
        <div class="task-title">
          <b>{{ activeTask.name }}</b>
          <span class="tag" :class="STATUS_META[activeTask.status].cls">{{ STATUS_META[activeTask.status].label }}</span>
        </div>
        <div v-if="['running', 'paused'].includes(activeTask.status)" class="task-ctrl">
          <el-button v-if="activeTask.status === 'running'" size="small" :loading="controlBusy" data-testid="btn-pause" @click="handleControl('pause')">暂停</el-button>
          <el-button v-if="activeTask.status === 'paused'" size="small" type="primary" :loading="controlBusy" data-testid="btn-resume" @click="handleControl('resume')">继续</el-button>
          <el-button size="small" type="danger" plain :loading="controlBusy" data-testid="btn-terminate" @click="handleControl('terminate')">终止</el-button>
        </div>
      </div>

      <el-progress :percentage="activeTask.progress" :stroke-width="12" :color="STATUS_META[activeTask.status].color" :status="activeTask.status === 'failed' ? 'exception' : activeTask.status === 'completed' ? 'success' : undefined" />

      <div class="task-meta">
        <span>当前步骤：<b data-testid="current-step">{{ activeTask.currentStep }}</b></span>
        <span>剩余时间：<b class="mono">{{ formatDuration(activeTask.remainingSec) }}</b></span>
        <span v-if="activeTask.photoTaken" class="tag is-good">已拍照</span>
      </div>

      <ol class="steps">
        <li v-for="(s, i) in activeTask.steps" :key="i" :class="{ done: i < activeTask.currentStepIndex || activeTask.status === 'completed', current: i === activeTask.currentStepIndex && ['running', 'paused'].includes(activeTask.status) }">
          <span class="step-idx">{{ i + 1 }}</span>{{ s }}
        </li>
      </ol>

      <div v-if="activeTask.failureReason && ['failed', 'terminated'].includes(activeTask.status)" class="fail-reason">失败原因：{{ activeTask.failureReason }}</div>
    </div>
    <div v-else class="empty-task muted">尚未下发任务：在地图上选点 → 规划路径 → 下发任务</div>

    <!-- 任务日志 -->
    <div class="task-logs">
      <div class="log-title">任务日志</div>
      <el-table :data="taskStore.logs.slice(0, 10)" size="small" height="180" empty-text="暂无任务记录">
        <el-table-column label="时间" width="86">
          <template #default="{ row }"><span class="mono">{{ formatTime(row.ts, 'HH:mm:ss') }}</span></template>
        </el-table-column>
        <el-table-column label="动作" width="66">
          <template #default="{ row }">{{ TASK_ACTION_LABEL[row.action] || row.action }}</template>
        </el-table-column>
        <el-table-column label="操作人" width="86" prop="user" />
        <el-table-column label="说明" min-width="200" prop="message" show-overflow-tooltip />
      </el-table>
    </div>
  </div>
</template>

<style scoped lang="scss">
.task-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.map-box {
  position: relative;
  height: 340px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--border);
  cursor: crosshair;
}

.map {
  width: 100%;
  height: 100%;
}

.map-hint {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 500;
  padding: 4px 9px;
  border-radius: 6px;
  font-size: 11px;
  color: var(--text-2);
  background: rgba(14, 15, 14, 0.85);
  border: 1px solid var(--border);
  pointer-events: none;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.avoid-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.points-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.points {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12px;
  flex: 1;
  min-width: 200px;
}

.plan-actions {
  display: flex;
  gap: 6px;
}

.plan-summary {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border-radius: 8px;
  background: rgba(57, 135, 229, 0.08);
  border: 1px solid rgba(57, 135, 229, 0.25);
  font-size: 12px;
  color: var(--text-2);

  b {
    color: var(--text);
  }
}

.tpl-row,
.dispatch-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;

  .el-button {
    margin-left: 0;
  }
}

.active-task {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: 10px;
  background: var(--surface-2);
  border: 1px solid var(--border);
}

.task-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.task-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.task-ctrl {
  display: flex;
  gap: 6px;

  .el-button {
    margin-left: 0;
  }
}

.task-meta {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--text-2);

  b {
    color: var(--text);
  }
}

.steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;

  li {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px 3px 4px;
    border-radius: 999px;
    font-size: 12px;
    background: var(--surface-3);
    color: var(--muted);
    border: 1px solid transparent;

    &.current {
      border-color: rgba(57, 135, 229, 0.6);
      color: #8fbcff;
      background: rgba(57, 135, 229, 0.12);
    }
    &.done {
      color: #4cd94c;
      background: rgba(12, 163, 12, 0.1);
    }
  }
}

.step-idx {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.1);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
}

.fail-reason {
  font-size: 12px;
  color: #ff8a8a;
  padding: 6px 10px;
  border-radius: 6px;
  background: rgba(208, 59, 59, 0.12);
  border: 1px solid rgba(208, 59, 59, 0.4);
}

.empty-task {
  font-size: 12px;
  text-align: center;
  padding: 10px;
  border: 1px dashed var(--border);
  border-radius: 8px;
}

.task-logs {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.log-title {
  font-size: 13px;
  font-weight: 600;
}
</style>
