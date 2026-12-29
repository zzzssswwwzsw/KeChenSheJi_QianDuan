<!-- MainLayout.vue —— 主布局：角色导航侧栏、顶部状态栏、全局告警提示与实时连接生命周期 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import { Aim, Bell, Expand, Odometer, SwitchButton, User, VideoPlay, WarningFilled } from '@element-plus/icons-vue'
import { useUserStore } from '@/pinia/user'
import { useDeviceStore } from '@/pinia/device'
import { useAlertStore } from '@/pinia/alert'
import { useTaskStore } from '@/pinia/task'
import { ALARM_META, LEVEL_LABEL, MODE_LABEL, ROLE_LABEL } from '@/config'
import AlertBanner from '@/components/AlertBanner.vue'
import type { AlarmLevel, Role } from '@/types'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const deviceStore = useDeviceStore()
const alertStore = useAlertStore()
const taskStore = useTaskStore()

const sidebarOpen = ref(false)

interface NavItem {
  path: string
  label: string
  icon: typeof Odometer
  roles?: Role[]
}

const navItems: NavItem[] = [
  { path: '/monitor', label: '实时监控', icon: Odometer },
  { path: '/control', label: '任务控制', icon: Aim, roles: ['operator', 'admin'] },
  { path: '/logs', label: '告警与日志', icon: Bell },
  { path: '/history', label: '历史回放', icon: VideoPlay },
  { path: '/users', label: '用户管理', icon: User, roles: ['admin'] },
]

const visibleNav = computed(() => navItems.filter((n) => !n.roles || n.roles.includes(userStore.role)))

// ── 连接状态徽标文案 ──
const connBadge = computed(() => {
  const d = deviceStore
  if (d.status === 'failed') return { cls: 'is-critical', text: '重连失败' }
  if (d.status === 'reconnecting') return { cls: 'is-warning', text: `重连中 ${d.reconnectInfo?.attempt}/${d.reconnectInfo?.maxAttempts}` }
  if (d.status === 'connecting') return { cls: 'is-warning', text: '连接中…' }
  if (d.dataStale || d.telemetry?.vehicle.online === false) return { cls: 'is-critical', text: '设备离线' }
  return { cls: 'is-good', text: '实时在线' }
})

const modeText = computed(() => {
  const m = deviceStore.vehicle?.mode
  return m ? MODE_LABEL[m] : '--'
})

function closeSidebar() {
  sidebarOpen.value = false
}

async function handleLogout() {
  try {
    await ElMessageBox.confirm('确定退出当前账号吗？', '退出登录', { confirmButtonText: '退出', cancelButtonText: '取消', type: 'warning' })
  } catch {
    return
  }
  deviceStore.reset()
  alertStore.clear()
  await userStore.logout()
  ElMessage.success('已安全退出')
  router.replace('/login')
}

// ── 全局通知：告警、任务结果、重连失败 ──
watch(
  () => alertStore.lastAlarm,
  (alarm) => {
    if (!alarm) return
    const meta = ALARM_META[alarm.type]
    const typeMap: Record<AlarmLevel, 'warning' | 'error' | 'info'> = { warning: 'warning', serious: 'warning', critical: 'error' }
    ElNotification({
      title: `${meta?.label || alarm.type} · ${LEVEL_LABEL[alarm.level]}`,
      message: alarm.message,
      type: typeMap[alarm.level],
      position: 'bottom-right',
      duration: alarm.level === 'warning' ? 4000 : 6000,
    })
  },
)

watch(
  () => taskStore.lastResult,
  (res) => {
    if (!res) return
    if (res.status === 'completed') {
      ElNotification({ title: '任务完成', message: `「${res.name}」${res.message}`, type: 'success', position: 'bottom-right', duration: 6000 })
    } else {
      // 任务失败弹窗提示原因
      ElMessageBox.alert(`任务「${res.name}」执行失败：${res.message}`, '任务执行失败', { type: 'error', confirmButtonText: '知道了' }).catch(() => {})
    }
  },
)

watch(
  () => deviceStore.status,
  (status, old) => {
    if (status === 'failed' && old !== 'failed') {
      ElMessageBox.alert('实时连接自动重连失败，请检查仿真平台服务或网络后重试。', '连接已断开', {
        type: 'error',
        confirmButtonText: '立即重试',
        showClose: false,
      })
        .then(() => deviceStore.retryRealtime())
        .catch(() => {})
    }
    if (status === 'connected' && (old === 'reconnecting' || old === 'connecting')) {
      if (old === 'reconnecting') ElMessage.success('实时连接已恢复')
    }
  },
)

onMounted(() => {
  deviceStore.startRealtime(userStore.token)
  taskStore.fetchLogs().catch(() => {})
})

onBeforeUnmount(() => {
  deviceStore.stopRealtime()
})
</script>

<template>
  <div class="layout" :class="{ 'sidebar-open': sidebarOpen }">
    <!-- 侧边导航 -->
    <aside class="sidebar">
      <div class="logo">
        <span class="logo-dot" />
        <div>
          <div class="logo-title">UGV CONTROL</div>
          <div class="logo-sub">无人车监控平台</div>
        </div>
      </div>
      <nav class="nav">
        <router-link v-for="item in visibleNav" :key="item.path" :to="item.path" class="nav-item" :class="{ active: route.path === item.path }" @click="closeSidebar">
          <el-icon :size="17"><component :is="item.icon" /></el-icon>
          <span>{{ item.label }}</span>
        </router-link>
      </nav>
      <div class="sidebar-foot">
        <div class="foot-line"><span class="muted">仿真平台</span><span class="mono">127.0.0.1:3001</span></div>
        <div class="foot-line"><span class="muted">推送周期</span><span class="mono">200 ms</span></div>
      </div>
    </aside>
    <div class="overlay" @click="closeSidebar" />

    <!-- 主区域 -->
    <div class="main">
      <header class="topbar">
        <div class="topbar-left">
          <button class="menu-btn" aria-label="展开菜单" @click="sidebarOpen = !sidebarOpen">
            <el-icon :size="20"><Expand /></el-icon>
          </button>
          <h2 class="page-title">{{ route.meta.title }}</h2>
        </div>
        <div class="topbar-right">
          <span class="tag" :class="connBadge.cls" data-testid="conn-badge">{{ connBadge.text }}</span>
          <span class="mode-chip muted">模式 <b>{{ modeText }}</b></span>
          <el-dropdown trigger="click" @command="(c: string) => c === 'logout' && handleLogout()">
            <button class="user-btn" data-testid="user-menu">
              <span class="avatar">{{ userStore.user?.name?.slice(0, 1) || 'U' }}</span>
              <span class="user-info">
                <span class="user-name">{{ userStore.user?.name }}</span>
                <span class="user-role">{{ ROLE_LABEL[userStore.role] }}</span>
              </span>
            </button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item disabled>
                  <el-icon><User /></el-icon>账号：{{ userStore.user?.username }}
                </el-dropdown-item>
                <el-dropdown-item divided command="logout">
                  <el-icon><SwitchButton /></el-icon>退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <!-- 重连进度提示 -->
      <div v-if="deviceStore.status === 'reconnecting'" class="reconnect-bar" role="status">
        <el-icon class="is-loading"><WarningFilled /></el-icon>
        实时连接已断开，正在进行第 {{ deviceStore.reconnectInfo?.attempt }}/{{ deviceStore.reconnectInfo?.maxAttempts }} 次重连，{{ Math.round((deviceStore.reconnectInfo?.nextRetryMs || 0) / 1000) }} 秒后重试…
      </div>

      <main class="content">
        <AlertBanner v-if="userStore.isLoggedIn" />
        <router-view />
      </main>
    </div>
  </div>
</template>

<style scoped lang="scss">
.layout {
  display: flex;
  min-height: 100%;
  background: var(--bg);
}

.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  width: var(--sidebar-w, 208px);
  background: var(--surface);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  z-index: 30;
  transition: transform 0.2s ease;
}

.logo {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 18px 16px;
  border-bottom: 1px solid var(--border);
}

.logo-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 4px rgba(57, 135, 229, 0.2);
}

.logo-title {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.logo-sub {
  font-size: 11px;
  color: var(--muted);
}

.nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 10px;
  flex: 1;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  color: var(--text-2);
  text-decoration: none;
  font-size: 14px;
  transition: background 0.15s ease, color 0.15s ease;

  &:hover {
    background: var(--surface-2);
    color: var(--text);
  }

  &.active {
    background: rgba(57, 135, 229, 0.14);
    color: #8fbcff;
    font-weight: 600;
  }
}

.sidebar-foot {
  padding: 14px 16px;
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 11px;
}

.foot-line {
  display: flex;
  justify-content: space-between;
}

.main {
  flex: 1;
  min-width: 0;
  margin-left: 208px;
  display: flex;
  flex-direction: column;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 20px;
  background: rgba(14, 15, 14, 0.92);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--border);
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.page-title {
  font-size: 16px;
  font-weight: 600;
  white-space: nowrap;
}

.menu-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.mode-chip {
  font-size: 12px;
  b {
    color: var(--text);
    font-weight: 600;
  }
}

.user-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px 4px 4px;
  background: transparent;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--text);
  cursor: pointer;

  &:hover {
    background: var(--surface-2);
  }
}

.avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: rgba(57, 135, 229, 0.2);
  color: #8fbcff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  font-size: 13px;
}

.user-info {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
  text-align: left;
}

.user-name {
  font-size: 12px;
  font-weight: 600;
}

.user-role {
  font-size: 11px;
  color: var(--muted);
}

.reconnect-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 20px;
  background: rgba(250, 178, 25, 0.12);
  border-bottom: 1px solid rgba(250, 178, 25, 0.3);
  color: var(--warning);
  font-size: 13px;
}

.content {
  padding: 16px 20px 28px;
  flex: 1;
  min-width: 0;
}

.overlay {
  display: none;
}

@media (max-width: 900px) {
  .sidebar {
    transform: translateX(-100%);
  }
  .sidebar-open .sidebar {
    transform: translateX(0);
  }
  .sidebar-open .overlay {
    display: block;
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.5);
    z-index: 25;
  }
  .main {
    margin-left: 0;
  }
  .menu-btn {
    display: inline-flex;
  }
  .mode-chip {
    display: none;
  }
  .content {
    padding: 12px;
  }
  .topbar {
    padding: 0 12px;
  }
}

@media (max-width: 480px) {
  .user-info {
    display: none;
  }
}
</style>
