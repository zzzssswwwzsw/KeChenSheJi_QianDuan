<!-- ControlView.vue —— 任务控制页：手动控制 + AI 任务控制 + 仿真事件注入 -->
<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import ManualControl from '@/components/ManualControl.vue'
import TaskPanel from '@/components/TaskPanel.vue'
import { simApi } from '@/api'
import type { SimEventType } from '@/types'

const injecting = ref('')

const simEvents: Array<{ type: SimEventType; label: string; desc: string; danger?: boolean }> = [
  { type: 'low_battery', label: '低电量', desc: '电量降至 12%，触发低电量告警' },
  { type: 'overspeed', label: '超速', desc: '车速上报 6.4 km/h，触发超速告警' },
  { type: 'obstacle', label: '障碍物过近', desc: '毫米波距离 0.6m，任务将失败并终止', danger: true },
  { type: 'gps_lost', label: '定位丢失', desc: 'GPS 信号丢失 6 秒' },
  { type: 'anomaly', label: '传感器异常', desc: '注入 NaN 与越界值，前端兜底并告警' },
  { type: 'command_fail', label: '指令失败', desc: '下一条控制指令失败一次，演示自动重试' },
  { type: 'offline', label: '设备离线', desc: '车端离线 6 秒，在线上报离线' },
  { type: 'ws_drop', label: '断连重连', desc: '强制断开 WebSocket，前端自动重连', danger: true },
  { type: 'reset', label: '恢复正常', desc: '清除所有仿真故障状态' },
]

async function inject(type: SimEventType) {
  injecting.value = type
  try {
    await simApi.event(type)
    const item = simEvents.find((e) => e.type === type)
    ElMessage.success(`已触发：${item?.label || type}`)
  } catch (e) {
    ElMessage.error((e as Error).message)
  } finally {
    injecting.value = ''
  }
}
</script>

<template>
  <div class="page">
    <div class="grid-12">
      <section class="panel col-5">
        <div class="panel-head">
          <h3 class="panel-title">手动控制</h3>
          <div class="panel-extra"><span>方向按键 · 速度/转向调节 · 急停</span></div>
        </div>
        <div class="panel-body">
          <ManualControl />
        </div>
      </section>

      <section class="panel col-7">
        <div class="panel-head">
          <h3 class="panel-title">AI 任务控制</h3>
          <div class="panel-extra"><span>路径规划 · 任务序列 · 执行反馈</span></div>
        </div>
        <div class="panel-body">
          <TaskPanel />
        </div>
      </section>
    </div>

    <section class="panel">
      <div class="panel-head">
        <h3 class="panel-title">仿真事件注入</h3>
        <div class="panel-extra"><span>通过仿真平台主动触发故障与异常场景，验证告警与容错逻辑</span></div>
      </div>
      <div class="panel-body">
        <div class="events">
          <el-tooltip v-for="ev in simEvents" :key="ev.type" :content="ev.desc" placement="top">
            <el-button :type="ev.danger ? 'danger' : 'default'" plain size="small" :loading="injecting === ev.type" :data-testid="`sim-${ev.type}`" @click="inject(ev.type)">
              {{ ev.label }}
            </el-button>
          </el-tooltip>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.events {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  .el-button {
    margin-left: 0;
  }
}
</style>
