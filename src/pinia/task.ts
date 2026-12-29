// pinia/task.ts —— AI 任务状态：模板管理、路径规划、任务下发 / 暂停 / 终止与执行结果反馈

import { defineStore } from 'pinia'
import { logApi, taskApi } from '@/api'
import { DEFAULT_END } from '@/config'
import type { PlanResult, Point, TaskLog, TaskState, TaskTemplate } from '@/types'

export interface TaskResultNotice {
  status: string
  name: string
  message: string
  progress: number
  ts: number
}

export const useTaskStore = defineStore('task', {
  state: () => ({
    templates: [] as TaskTemplate[],
    /** 地图上已选中的途经点与终点 */
    waypoints: [] as Point[],
    end: null as Point | null,
    avoid: true,
    endActions: ['stop', 'photo'] as string[],
    plan: null as PlanResult | null,
    /** 当前生效（最近一次下发）的任务，详情来自遥测 */
    activeTask: null as TaskState | null,
    logs: [] as TaskLog[],
    lastResult: null as TaskResultNotice | null,
    planning: false,
    busy: false,
  }),
  getters: {
    endPoint(state): Point {
      return state.end || DEFAULT_END
    },
    /** 是否具备下发条件（必须在地图上选定终点） */
    canDispatch: (s) => s.end !== null,
    isRunning: (s) => s.activeTask?.status === 'running',
    isPaused: (s) => s.activeTask?.status === 'paused',
  },
  actions: {
    async loadTemplates() {
      this.templates = await taskApi.templates()
    },
    async saveTemplate(name: string, editingId?: string) {
      const payload = {
        name,
        waypoints: this.waypoints.map((p) => ({ ...p })),
        end: this.end || undefined,
        avoid: this.avoid,
        endActions: [...this.endActions],
      }
      if (editingId) {
        const updated = await taskApi.updateTemplate(editingId, payload)
        const idx = this.templates.findIndex((t) => t.id === editingId)
        if (idx >= 0) this.templates[idx] = updated
      } else {
        const created = await taskApi.createTemplate(payload)
        this.templates.push(created)
      }
    },
    async removeTemplate(id: string) {
      await taskApi.removeTemplate(id)
      this.templates = this.templates.filter((t) => t.id !== id)
    },
    applyTemplate(tpl: TaskTemplate) {
      this.waypoints = tpl.waypoints.map((p) => ({ ...p }))
      this.end = tpl.end ? { ...tpl.end } : null
      this.avoid = tpl.avoid
      this.endActions = [...tpl.endActions]
      this.plan = null
    },
    addWaypoint(p: Point) {
      this.waypoints.push({ x: Number(p.x.toFixed(1)), y: Number(p.y.toFixed(1)) })
      this.plan = null
    },
    removeWaypoint(index: number) {
      this.waypoints.splice(index, 1)
      this.plan = null
    },
    setEnd(p: Point) {
      this.end = { x: Number(p.x.toFixed(1)), y: Number(p.y.toFixed(1)) }
      this.plan = null
    },
    clearPlan() {
      this.waypoints = []
      this.end = null
      this.plan = null
    },
    async planRoute() {
      this.planning = true
      try {
        this.plan = await taskApi.plan(this.waypoints, this.endPoint, this.avoid)
        return this.plan
      } finally {
        this.planning = false
      }
    },
    async dispatch(name: string, waypoints: Point[], end: Point) {
      this.busy = true
      try {
        await taskApi.dispatch({ name, waypoints, end, avoid: this.avoid, endActions: this.endActions })
        await this.fetchActive()
      } finally {
        this.busy = false
      }
    },
    async control(action: 'pause' | 'resume' | 'terminate') {
      await taskApi.control(action)
      await this.fetchActive()
    },
    async fetchActive() {
      this.activeTask = await taskApi.active()
    },
    async fetchLogs() {
      this.logs = await logApi.tasks()
    },
    /** 同步遥测中的任务状态（由设备 store/视图调用） */
    syncFromTelemetry(task: TaskState | null) {
      if (!task) return
      this.activeTask = task
    },
    /** WebSocket 推送的任务结果通知 */
    handleResult(data: { status: string; name: string; message: string; progress: number }) {
      this.lastResult = { ...data, ts: Date.now() }
      if (this.activeTask) {
        this.activeTask = { ...this.activeTask, status: data.status as TaskState['status'], failureReason: data.message }
      }
    },
  },
})
