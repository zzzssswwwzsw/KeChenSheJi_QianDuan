<!-- LogsView.vue —— 告警与日志页：告警记录筛选/导出、操作日志与任务日志查询 -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Download, Refresh } from '@element-plus/icons-vue'
import { alarmApi, logApi } from '@/api'
import { useAlertStore } from '@/pinia/alert'
import { ALARM_META, CMD_LABEL, LEVEL_COLOR, LEVEL_LABEL, TASK_ACTION_LABEL } from '@/config'
import { exportCsv } from '@/utils/export'
import { formatTime } from '@/utils/format'
import type { Alarm, OpLog, TaskLog } from '@/types'

const alertStore = useAlertStore()
const activeTab = ref('alarms')
const loading = ref(false)

const alarms = ref<Alarm[]>([])
const opLogs = ref<OpLog[]>([])
const taskLogs = ref<TaskLog[]>([])

// 告警筛选条件
const filterType = ref('')
const filterLevel = ref('')
const filterRange = ref(0) // 0 全部，其余为最近 N 分钟

function alarmLabel(type: string): string {
  return ALARM_META[type as keyof typeof ALARM_META]?.label || type
}
function levelText(level: string): string {
  return LEVEL_LABEL[level as keyof typeof LEVEL_LABEL] || level
}
function levelColor(level: string): string {
  return LEVEL_COLOR[level as keyof typeof LEVEL_COLOR] || '#898781'
}

const filteredAlarms = computed(() => {
  const since = filterRange.value ? Date.now() - filterRange.value * 60000 : 0
  return alarms.value.filter(
    (a) => (!filterType.value || a.type === filterType.value) && (!filterLevel.value || a.level === filterLevel.value) && a.ts >= since,
  )
})

async function refresh() {
  loading.value = true
  try {
    const [a, o, t] = await Promise.all([alarmApi.list(), logApi.operations(), logApi.tasks()])
    // 服务端告警 + 前端本地检测告警合并去重
    const localOnly = alertStore.alarms.filter((x) => x.source === 'local')
    const map = new Map<string, Alarm>()
    for (const item of [...a, ...localOnly]) map.set(item.id, item)
    alarms.value = [...map.values()].sort((x, y) => y.ts - x.ts)
    opLogs.value = o
    taskLogs.value = t
  } catch (e) {
    ElMessage.error((e as Error).message)
  } finally {
    loading.value = false
  }
}

function exportAlarms() {
  exportCsv(
    `告警记录_${formatTime(Date.now(), 'YYYYMMDD_HHmmss')}`,
    [
      { label: '时间', value: (r) => formatTime(r.ts, 'YYYY-MM-DD HH:mm:ss') },
      { label: '告警类型', value: (r) => ALARM_META[r.type]?.label || r.type },
      { label: '级别', value: (r) => LEVEL_LABEL[r.level] },
      { label: '触发值', value: (r) => r.value },
      { label: '描述', value: (r) => r.message },
      { label: '来源', value: (r) => (r.source === 'local' ? '前端检测' : '车端上报') },
    ],
    filteredAlarms.value,
  )
  ElMessage.success(`已导出 ${filteredAlarms.value.length} 条告警记录`)
}

function exportOps() {
  exportCsv(
    `操作日志_${formatTime(Date.now(), 'YYYYMMDD_HHmmss')}`,
    [
      { label: '时间', value: (r) => formatTime(r.ts, 'YYYY-MM-DD HH:mm:ss') },
      { label: '操作人', value: (r) => r.user },
      { label: '指令', value: (r) => CMD_LABEL[r.cmd] || r.cmd },
      { label: '参数', value: (r) => JSON.stringify(r.params || {}) },
      { label: '执行结果', value: (r) => (r.ok ? '成功' : '失败') },
      { label: '说明', value: (r) => r.message },
    ],
    opLogs.value,
  )
  ElMessage.success(`已导出 ${opLogs.value.length} 条操作日志`)
}

function exportTasks() {
  exportCsv(
    `任务日志_${formatTime(Date.now(), 'YYYYMMDD_HHmmss')}`,
    [
      { label: '时间', value: (r) => formatTime(r.ts, 'YYYY-MM-DD HH:mm:ss') },
      { label: '任务名称', value: (r) => r.taskName },
      { label: '动作', value: (r) => TASK_ACTION_LABEL[r.action] || r.action },
      { label: '操作人', value: (r) => r.user },
      { label: '说明', value: (r) => r.message },
    ],
    taskLogs.value,
  )
  ElMessage.success(`已导出 ${taskLogs.value.length} 条任务日志`)
}

onMounted(refresh)
</script>

<template>
  <div class="page">
    <section class="panel">
      <div class="panel-head">
        <h3 class="panel-title">日志中心</h3>
        <div class="panel-extra">
          <el-button size="small" :icon="Refresh" :loading="loading" @click="refresh">刷新</el-button>
        </div>
      </div>
      <div class="panel-body">
        <el-tabs v-model="activeTab">
          <!-- 告警记录 -->
          <el-tab-pane :label="`告警记录 (${alarms.length})`" name="alarms">
            <div class="filters">
              <el-select v-model="filterType" placeholder="告警类型" clearable style="width: 170px">
                <el-option v-for="(meta, key) in ALARM_META" :key="key" :label="meta.label" :value="key" />
              </el-select>
              <el-select v-model="filterLevel" placeholder="告警级别" clearable style="width: 130px">
                <el-option v-for="(label, key) in LEVEL_LABEL" :key="key" :label="label" :value="key" />
              </el-select>
              <el-select v-model="filterRange" style="width: 140px">
                <el-option label="全部时间" :value="0" />
                <el-option label="最近 5 分钟" :value="5" />
                <el-option label="最近 30 分钟" :value="30" />
              </el-select>
              <span class="muted count">共 {{ filteredAlarms.length }} 条</span>
              <el-button type="primary" plain size="small" :icon="Download" data-testid="export-alarms" @click="exportAlarms">导出 CSV</el-button>
            </div>
            <el-table :data="filteredAlarms" size="small" height="480" empty-text="暂无告警记录">
              <el-table-column label="时间" width="168">
                <template #default="{ row }"><span class="mono">{{ formatTime(row.ts, 'YYYY-MM-DD HH:mm:ss') }}</span></template>
              </el-table-column>
              <el-table-column label="告警类型" width="130">
                <template #default="{ row }">{{ alarmLabel(row.type) }}</template>
              </el-table-column>
              <el-table-column label="级别" width="84">
                <template #default="{ row }">
                  <span class="level-pill" :style="{ color: levelColor(row.level), borderColor: levelColor(row.level) }">{{ levelText(row.level) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="触发值" width="120" prop="value" />
              <el-table-column label="描述" min-width="240" prop="message" show-overflow-tooltip />
              <el-table-column label="来源" width="90">
                <template #default="{ row }">{{ row.source === 'local' ? '前端检测' : '车端上报' }}</template>
              </el-table-column>
            </el-table>
          </el-tab-pane>

          <!-- 操作日志 -->
          <el-tab-pane :label="`操作日志 (${opLogs.length})`" name="operations">
            <div class="filters">
              <span class="muted count">记录全部手动控制指令：时间、指令类型、参数与执行结果</span>
              <el-button type="primary" plain size="small" :icon="Download" data-testid="export-ops" @click="exportOps">导出 CSV</el-button>
            </div>
            <el-table :data="opLogs" size="small" height="480" empty-text="暂无操作记录">
              <el-table-column label="时间" width="168">
                <template #default="{ row }"><span class="mono">{{ formatTime(row.ts, 'YYYY-MM-DD HH:mm:ss') }}</span></template>
              </el-table-column>
              <el-table-column label="操作人" width="110" prop="user" />
              <el-table-column label="指令" width="90">
                <template #default="{ row }">{{ CMD_LABEL[row.cmd] || row.cmd }}</template>
              </el-table-column>
              <el-table-column label="参数" width="170">
                <template #default="{ row }"><span class="mono">{{ row.params?.speed ?? '-' }} km/h / {{ row.params?.angle ?? '-' }}°</span></template>
              </el-table-column>
              <el-table-column label="执行结果" width="84">
                <template #default="{ row }">
                  <span class="tag" :class="row.ok ? 'is-good' : 'is-critical'">{{ row.ok ? '成功' : '失败' }}</span>
                </template>
              </el-table-column>
              <el-table-column label="说明" min-width="220" prop="message" show-overflow-tooltip />
            </el-table>
          </el-tab-pane>

          <!-- 任务日志 -->
          <el-tab-pane :label="`任务日志 (${taskLogs.length})`" name="tasks">
            <div class="filters">
              <span class="muted count">记录任务下发、暂停、恢复、完成、失败与终止事件</span>
              <el-button type="primary" plain size="small" :icon="Download" data-testid="export-tasks" @click="exportTasks">导出 CSV</el-button>
            </div>
            <el-table :data="taskLogs" size="small" height="480" empty-text="暂无任务记录">
              <el-table-column label="时间" width="168">
                <template #default="{ row }"><span class="mono">{{ formatTime(row.ts, 'YYYY-MM-DD HH:mm:ss') }}</span></template>
              </el-table-column>
              <el-table-column label="任务名称" width="200" prop="taskName" show-overflow-tooltip />
              <el-table-column label="动作" width="80">
                <template #default="{ row }">{{ TASK_ACTION_LABEL[row.action] || row.action }}</template>
              </el-table-column>
              <el-table-column label="操作人" width="100" prop="user" />
              <el-table-column label="说明" min-width="260" prop="message" show-overflow-tooltip />
            </el-table>
          </el-tab-pane>
        </el-tabs>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.filters {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.count {
  font-size: 12px;
  margin-right: auto;
}

.level-pill {
  display: inline-block;
  padding: 0 7px;
  border-radius: 4px;
  border: 1px solid;
  font-size: 12px;
  line-height: 20px;
}
</style>
