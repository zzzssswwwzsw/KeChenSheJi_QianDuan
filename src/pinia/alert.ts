// pinia/alert.ts —— 告警状态：服务端推送告警 + 前端本地检测告警的统一管理

import { defineStore } from 'pinia'
import type { Alarm, AlarmLevel, AlarmType } from '@/types'

const MAX_ALARMS = 100
const AUTO_DISMISS_MS = 30000

export const useAlertStore = defineStore('alert', {
  state: () => ({
    alarms: [] as Alarm[],
    lastAlarm: null as Alarm | null,
  }),
  getters: {
    /** 未确认的活跃告警（用于顶部警示条） */
    activeAlarms: (s) => s.alarms.filter((a) => !a.dismissed),
    /** 最近 5 秒存在严重及以上告警 */
    hasCritical(): boolean {
      return this.activeAlarms.some((a) => a.level === 'critical' || a.level === 'serious')
    },
  },
  actions: {
    push(alarm: Omit<Alarm, 'id' | 'ts' | 'dismissed'> & { id?: string; ts?: number }) {
      const item: Alarm = {
        id: alarm.id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ts: alarm.ts || Date.now(),
        type: alarm.type,
        level: alarm.level,
        value: alarm.value,
        message: alarm.message,
        source: alarm.source,
        dismissed: false,
      }
      this.alarms.unshift(item)
      if (this.alarms.length > MAX_ALARMS) this.alarms.length = MAX_ALARMS
      this.lastAlarm = item
      // 30 秒后自动从警示条移除（记录仍保留在列表中）
      window.setTimeout(() => {
        item.dismissed = true
      }, AUTO_DISMISS_MS)
      return item
    },
    fromServer(alarm: Alarm) {
      // 去重（同一 id 已存在则忽略）
      if (this.alarms.some((a) => a.id === alarm.id)) return
      this.push({ ...alarm, source: 'vehicle' })
    },
    fromLocal(type: AlarmType, level: AlarmLevel, value: string, message: string) {
      this.push({ type, level, value, message, source: 'local' })
    },
    dismiss(id: string) {
      const a = this.alarms.find((x) => x.id === id)
      if (a) a.dismissed = true
    },
    dismissAll() {
      this.alarms.forEach((a) => (a.dismissed = true))
    },
    clear() {
      this.alarms = []
      this.lastAlarm = null
    },
  },
})
