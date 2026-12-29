<!-- ManualControl.vue —— 手动控制面板：方向按键、速度/转向角调节、急停锁定与操作日志 -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { CaretBottom, CaretLeft, CaretRight, CaretTop, Lock, Unlock, VideoPause } from '@element-plus/icons-vue'
import { useDeviceStore } from '@/pinia/device'
import { logApi } from '@/api'
import { sendCommand } from '@/utils/command'
import { CMD_LABEL } from '@/config'
import { formatTime } from '@/utils/format'
import type { OpLog } from '@/types'

const device = useDeviceStore()

const speed = ref(2)
const angle = ref(20)
const busy = ref(false)
const logs = ref<OpLog[]>([])
const lastAck = ref('')

const estop = computed(() => device.vehicle?.estop === true)
const taskRunning = computed(() => device.task?.status === 'running')
const locked = computed(() => estop.value || taskRunning.value)
const maxSpeed = computed(() => device.limits.maxSpeed || 5)
const maxAngle = computed(() => device.limits.maxAngle || 45)

async function refreshLogs() {
  try {
    logs.value = (await logApi.operations()).slice(0, 20)
  } catch {
    // 日志刷新失败不打断控制流程
  }
}

async function runCommand(cmd: string) {
  if (busy.value) return
  if (taskRunning.value && !['estop'].includes(cmd)) {
    ElMessage.warning('自动任务执行中，请先暂停或终止任务')
    return
  }
  busy.value = true
  try {
    const res = await sendCommand(cmd, { speed: Number(speed.value.toFixed(1)), angle: angle.value })
    const latency = res.ackTs - res.clientTs
    const retryText = res.retryCount > 0 ? `，失败后自动重试 ${res.retryCount} 次成功` : ''
    lastAck.value = `${CMD_LABEL[cmd] || cmd} · 回执 ${latency}ms · 序号 #${res.seq}`
    ElMessage.success(`${CMD_LABEL[cmd] || cmd} 指令已执行，回执延迟 ${latency}ms${retryText}`)
    await refreshLogs()
  } catch (e) {
    ElMessage.error((e as Error).message)
    await refreshLogs()
  } finally {
    busy.value = false
  }
}

function cmdParams(log: OpLog): string {
  if (['forward', 'backward'].includes(log.cmd)) return `速度 ${log.params.speed ?? '-'} km/h`
  if (['left', 'right'].includes(log.cmd)) return `转向角 ${log.params.angle ?? '-'}°`
  return '--'
}

onMounted(refreshLogs)
</script>

<template>
  <div class="manual">
    <!-- 锁定遮罩 -->
    <div v-if="estop" class="lock-mask" data-testid="estop-lock">
      <el-icon :size="34"><Lock /></el-icon>
      <div class="lock-title">急停已触发，控制界面已锁定</div>
      <div class="lock-sub">请确认现场安全后解除急停，方可继续操作</div>
      <el-button type="warning" size="large" :icon="Unlock" :loading="busy" data-testid="release-estop-btn" @click="runCommand('release_estop')">解除急停并解锁</el-button>
    </div>

    <div class="pad-area" :class="{ dimmed: locked }">
      <div class="pad">
        <el-button class="pad-btn up" size="large" :icon="CaretTop" :disabled="locked || busy" data-testid="btn-forward" @click="runCommand('forward')">前进</el-button>
        <el-button class="pad-btn left" size="large" :icon="CaretLeft" :disabled="locked || busy" data-testid="btn-left" @click="runCommand('left')">左转</el-button>
        <el-button class="pad-btn center" size="large" :icon="VideoPause" :disabled="locked || busy" data-testid="btn-stop" @click="runCommand('stop')">停止</el-button>
        <el-button class="pad-btn right" size="large" :icon="CaretRight" :disabled="locked || busy" data-testid="btn-right" @click="runCommand('right')">右转</el-button>
        <el-button class="pad-btn down" size="large" :icon="CaretBottom" :disabled="locked || busy" data-testid="btn-backward" @click="runCommand('backward')">后退</el-button>
      </div>

      <el-button type="danger" class="estop-btn" size="large" :loading="busy" :disabled="estop" data-testid="btn-estop" @click="runCommand('estop')">
        急停 E-STOP
      </el-button>
    </div>

    <div class="params">
      <div class="param-row">
        <div class="param-head">
          <span>行驶速度</span>
          <b class="mono">{{ speed.toFixed(1) }} km/h</b>
        </div>
        <el-slider v-model="speed" :min="0.5" :max="maxSpeed" :step="0.1" :disabled="locked" :format-tooltip="(v: number) => `${v.toFixed(1)} km/h`" />
        <div class="range-tip muted"><span>0.5</span><span>上限 {{ maxSpeed }} km/h（超出将被限制）</span></div>
      </div>
      <div class="param-row">
        <div class="param-head">
          <span>转向角度</span>
          <b class="mono">{{ angle }} °</b>
        </div>
        <el-slider v-model="angle" :min="5" :max="maxAngle" :step="5" :disabled="locked" :format-tooltip="(v: number) => `${v}°`" />
        <div class="range-tip muted"><span>5°</span><span>上限 {{ maxAngle }}°</span></div>
      </div>
    </div>

    <div class="param-preview" data-testid="cmd-preview">
      <span class="muted">当前指令参数</span>
      <span class="mono">速度 {{ speed.toFixed(1) }} km/h · 转向角 {{ angle }}°</span>
      <span v-if="lastAck" class="ack mono">{{ lastAck }}</span>
    </div>

    <div class="log-block">
      <div class="log-head">
        <span class="log-title">操作日志</span>
        <span class="muted">记录全部手动控制指令（时间、类型、参数、执行结果）</span>
      </div>
      <el-table :data="logs" size="small" height="220" empty-text="暂无操作记录">
        <el-table-column label="时间" width="88">
          <template #default="{ row }"><span class="mono">{{ formatTime(row.ts, 'HH:mm:ss') }}</span></template>
        </el-table-column>
        <el-table-column label="操作人" width="92" prop="user" />
        <el-table-column label="指令" width="76">
          <template #default="{ row }">{{ CMD_LABEL[row.cmd] || row.cmd }}</template>
        </el-table-column>
        <el-table-column label="参数" width="118">
          <template #default="{ row }">{{ cmdParams(row) }}</template>
        </el-table-column>
        <el-table-column label="结果" width="70">
          <template #default="{ row }">
            <span class="tag" :class="row.ok ? 'is-good' : 'is-critical'">{{ row.ok ? '成功' : '失败' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="说明" min-width="150" prop="message" show-overflow-tooltip />
      </el-table>
    </div>
  </div>
</template>

<style scoped lang="scss">
.manual {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.lock-mask {
  position: absolute;
  inset: 0 0 auto 0;
  min-height: 240px;
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
  padding: 18px;
  border-radius: 10px;
  background: rgba(208, 59, 59, 0.16);
  border: 1px solid rgba(208, 59, 59, 0.6);
  backdrop-filter: blur(2px);
  color: #ffb3b3;
}

.lock-title {
  font-size: 16px;
  font-weight: 700;
  color: #fff;
}

.lock-sub {
  font-size: 12px;
  color: #ffc9c9;
  margin-bottom: 6px;
}

.pad-area {
  display: flex;
  align-items: center;
  gap: 18px;

  &.dimmed {
    opacity: 0.25;
    pointer-events: none;
  }
}

.pad {
  display: grid;
  grid-template-columns: repeat(3, 76px);
  grid-template-rows: repeat(3, 52px);
  gap: 8px;

  .el-button {
    margin: 0;
    width: 100%;
    height: 100%;
    padding: 0;
  }
}

.pad-btn.up { grid-column: 2; grid-row: 1; }
.pad-btn.left { grid-column: 1; grid-row: 2; }
.pad-btn.center { grid-column: 2; grid-row: 2; }
.pad-btn.right { grid-column: 3; grid-row: 2; }
.pad-btn.down { grid-column: 2; grid-row: 3; }

.estop-btn {
  flex: 1;
  height: 92px;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.04em;
  border-radius: 12px;
}

.params {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.param-row {
  padding: 10px 12px 4px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
}

.param-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 13px;
  margin-bottom: 2px;

  b {
    color: #8fbcff;
    font-size: 15px;
  }
}

.range-tip {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  margin-top: -6px;
}

.param-preview {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border-radius: 8px;
  background: rgba(57, 135, 229, 0.08);
  border: 1px solid rgba(57, 135, 229, 0.25);
  font-size: 12px;

  .ack {
    margin-left: auto;
    color: #8fbcff;
  }
}

.log-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.log-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
}

.log-title {
  font-weight: 600;
  font-size: 13px;
}

@media (max-width: 560px) {
  .pad-area {
    flex-direction: column;
    align-items: stretch;
  }
  .pad {
    grid-template-columns: repeat(3, 1fr);
    margin: 0 auto;
    width: 100%;
    max-width: 280px;
  }
  .estop-btn {
    height: 64px;
  }
  .params {
    grid-template-columns: 1fr;
  }
}
</style>
