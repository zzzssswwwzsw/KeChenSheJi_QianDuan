// pinia/user.ts —— 用户与权限状态：登录态持久化、角色判断、注销

import { defineStore } from 'pinia'
import { authApi } from '@/api'
import { STORAGE_KEY, STORAGE_USER_KEY } from '@/config'
import type { Role, User } from '@/types'

function readStored(key: string): string | null {
  return localStorage.getItem(key) || sessionStorage.getItem(key)
}

function writeStored(key: string, value: string, remember: boolean): void {
  if (remember) {
    localStorage.setItem(key, value)
    sessionStorage.removeItem(key)
  } else {
    sessionStorage.setItem(key, value)
    localStorage.removeItem(key)
  }
}

function clearStored(): void {
  localStorage.removeItem(STORAGE_KEY)
  localStorage.removeItem(STORAGE_USER_KEY)
  sessionStorage.removeItem(STORAGE_KEY)
  sessionStorage.removeItem(STORAGE_USER_KEY)
}

function loadUser(): User | null {
  const raw = readStored(STORAGE_USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as User
  } catch {
    return null
  }
}

export const useUserStore = defineStore('user', {
  state: () => ({
    token: readStored(STORAGE_KEY) || '',
    user: loadUser(),
  }),
  getters: {
    isLoggedIn: (s) => Boolean(s.token && s.user),
    role: (s): Role => s.user?.role || 'viewer',
    /** 是否具备控制权限（操作员 / 管理员） */
    canControl(): boolean {
      return this.role === 'operator' || this.role === 'admin'
    },
    isAdmin(): boolean {
      return this.role === 'admin'
    },
  },
  actions: {
    async login(username: string, password: string, remember: boolean) {
      const res = await authApi.login(username, password)
      this.token = res.token
      this.user = res.user
      writeStored(STORAGE_KEY, res.token, remember)
      writeStored(STORAGE_USER_KEY, JSON.stringify(res.user), remember)
      return res.user
    },
    async logout() {
      try {
        if (this.token) await authApi.logout()
      } catch {
        // 注销接口失败不影响本地清理
      }
      this.reset()
    },
    reset() {
      this.token = ''
      this.user = null
      clearStored()
    },
  },
})
