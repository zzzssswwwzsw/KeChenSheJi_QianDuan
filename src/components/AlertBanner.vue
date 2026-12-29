<!-- AlertBanner.vue —— 页面顶部红色告警警示条：展示未确认的活跃告警 -->
<script setup lang="ts">
import { computed } from 'vue'
import { BellFilled } from '@element-plus/icons-vue'
import { useAlertStore } from '@/pinia/alert'
import { ALARM_META, LEVEL_LABEL } from '@/config'
import { formatTime } from '@/utils/format'

const alertStore = useAlertStore()

const shown = computed(() => alertStore.activeAlarms.slice(0, 3))
const extra = computed(() => Math.max(0, alertStore.activeAlarms.length - shown.value.length))
const worstLevel = computed(() => {
  const levels = alertStore.activeAlarms.map((a) => a.level)
  if (levels.includes('critical')) return 'critical'
  if (levels.includes('serious')) return 'serious'
  return 'warning'
})
</script>

<template>
  <transition name="banner">
    <div v-if="shown.length" class="alert-banner" :class="`level-${worstLevel}`" role="alert" data-testid="alert-banner">
      <div class="banner-head">
        <el-icon :size="18"><BellFilled /></el-icon>
        <span class="banner-title">告警提示</span>
        <span class="banner-count">{{ alertStore.activeAlarms.length }} 条待确认</span>
      </div>
      <ul class="banner-list">
        <li v-for="a in shown" :key="a.id">
          <span class="level-chip">{{ LEVEL_LABEL[a.level] }}</span>
          <b>{{ ALARM_META[a.type]?.label || a.type }}</b>
          <span class="msg">{{ a.message }}</span>
          <span class="time mono">{{ formatTime(a.ts, 'HH:mm:ss') }}</span>
        </li>
        <li v-if="extra" class="more">另有 {{ extra }} 条告警，请前往「告警与日志」查看</li>
      </ul>
      <el-button size="small" type="danger" plain @click="alertStore.dismissAll()">全部确认</el-button>
    </div>
  </transition>
</template>

<style scoped lang="scss">
.alert-banner {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 12px 16px;
  margin-bottom: 14px;
  border-radius: 10px;
  border: 1px solid rgba(208, 59, 59, 0.5);
  background: rgba(208, 59, 59, 0.12);
  color: #ffd4d4;

  &.level-serious {
    border-color: rgba(236, 131, 90, 0.55);
    background: rgba(236, 131, 90, 0.12);
  }
  &.level-warning {
    border-color: rgba(250, 178, 25, 0.5);
    background: rgba(250, 178, 25, 0.1);
  }
}

.banner-head {
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  padding-top: 1px;
  color: #ff8a8a;
}

.banner-title {
  font-weight: 700;
}

.banner-count {
  font-size: 12px;
  color: var(--text-2);
}

.banner-list {
  list-style: none;
  margin: 0;
  padding: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  min-width: 0;

  li {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .msg {
    color: var(--text-2);
  }

  .time {
    color: var(--muted);
    font-size: 12px;
  }

  .more {
    color: var(--muted);
  }
}

.level-chip {
  font-size: 11px;
  padding: 0 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.14);
}

.banner-enter-active,
.banner-leave-active {
  transition: opacity 0.2s ease;
}
.banner-enter-from,
.banner-leave-to {
  opacity: 0;
}

@media (max-width: 720px) {
  .alert-banner {
    flex-wrap: wrap;
  }
}
</style>
