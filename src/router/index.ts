// router/index.ts —— 路由配置与权限守卫（登录认证 + 角色权限控制）

import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useUserStore } from '@/pinia/user'
import type { Role } from '@/types'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    public?: boolean
    roles?: Role[]
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录', public: true },
  },
  {
    path: '/',
    component: () => import('@/layouts/MainLayout.vue'),
    redirect: '/monitor',
    children: [
      {
        path: 'monitor',
        name: 'monitor',
        component: () => import('@/views/MonitorView.vue'),
        meta: { title: '实时监控' },
      },
      {
        path: 'control',
        name: 'control',
        component: () => import('@/views/ControlView.vue'),
        meta: { title: '任务控制', roles: ['operator', 'admin'] },
      },
      {
        path: 'logs',
        name: 'logs',
        component: () => import('@/views/LogsView.vue'),
        meta: { title: '告警与日志' },
      },
      {
        path: 'history',
        name: 'history',
        component: () => import('@/views/HistoryView.vue'),
        meta: { title: '历史回放' },
      },
      {
        path: 'users',
        name: 'users',
        component: () => import('@/views/UsersView.vue'),
        meta: { title: '用户管理', roles: ['admin'] },
      },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/monitor' },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

// 全局前置守卫：未登录跳转登录页；角色不符跳转监控页
router.beforeEach((to) => {
  const user = useUserStore()
  document.title = `${to.meta.title || '无人车监控'} · 无人车实时监控与任务控制系统`

  if (to.meta.public) {
    if (to.name === 'login' && user.isLoggedIn) return { path: '/monitor' }
    return true
  }
  if (!user.isLoggedIn) {
    return { path: '/login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : undefined }
  }
  if (to.meta.roles && !to.meta.roles.includes(user.role)) {
    ElMessage.warning('当前角色无权访问该页面')
    return { path: '/monitor' }
  }
  return true
})

export default router
