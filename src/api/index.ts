// api/index.ts —— 业务接口封装：认证、车辆、告警、日志、历史、任务与仿真事件

import { request } from './http'
import type {
  Alarm,
  HistoryResult,
  OpLog,
  PlanResult,
  Point,
  Role,
  SimEventType,
  TaskLog,
  TaskState,
  TaskTemplate,
  Telemetry,
  User,
} from '@/types'

// ── 认证 ──
export const authApi = {
  login: (username: string, password: string) =>
    request<{ token: string; user: User }>({ url: '/auth/login', method: 'POST', data: { username, password } }),
  logout: () => request<void>({ url: '/auth/logout', method: 'POST' }),
  me: () => request<User>({ url: '/auth/me' }),
}

// ── 车辆监控 ──
export interface CommandResult {
  ackId: string
  seq: number
  clientTs: number
  ackTs: number
  message: string
}

export const vehicleApi = {
  status: () => request<Telemetry>({ url: '/vehicle/status' }),
  command: (cmd: string, params: Record<string, number> = {}, seq = 0, ts = Date.now()) =>
    request<CommandResult>({ url: '/vehicle/command', method: 'POST', data: { cmd, params, seq, ts } }),
}

// ── 告警与日志 ──
export const alarmApi = {
  list: (params?: { type?: string; level?: string; from?: number; to?: number }) => request<Alarm[]>({ url: '/alarms', params }),
}

export const logApi = {
  operations: () => request<OpLog[]>({ url: '/logs/operations' }),
  tasks: () => request<TaskLog[]>({ url: '/logs/tasks' }),
}

// ── 历史数据 ──
export const historyApi = {
  list: (from?: number, to?: number) => request<HistoryResult>({ url: '/history', params: { from, to } }),
}

// ── AI 任务 ──
export const taskApi = {
  templates: () => request<TaskTemplate[]>({ url: '/tasks/templates' }),
  createTemplate: (data: Omit<TaskTemplate, 'id'>) => request<TaskTemplate>({ url: '/tasks/templates', method: 'POST', data }),
  updateTemplate: (id: string, data: Partial<Omit<TaskTemplate, 'id'>>) => request<TaskTemplate>({ url: `/tasks/templates/${id}`, method: 'PUT', data }),
  removeTemplate: (id: string) => request<void>({ url: `/tasks/templates/${id}`, method: 'DELETE' }),
  plan: (waypoints: Point[], end: Point, avoid: boolean) =>
    request<PlanResult>({ url: '/tasks/plan', method: 'POST', data: { waypoints, end, avoid } }),
  dispatch: (data: { name: string; waypoints: Point[]; end: Point; avoid: boolean; endActions: string[] }) =>
    request<{ id: string; path: Point[]; totalDist: number; steps: string[] }>({ url: '/tasks/dispatch', method: 'POST', data }),
  control: (action: 'pause' | 'resume' | 'terminate') => request<void>({ url: '/tasks/control', method: 'POST', data: { action } }),
  active: () => request<TaskState | null>({ url: '/tasks/active' }),
}

// ── 用户管理（管理员） ──
export const userApi = {
  list: () => request<User[]>({ url: '/users' }),
  create: (data: { username: string; name: string; role: Role; password: string }) => request<User>({ url: '/users', method: 'POST', data }),
}

// ── 仿真事件注入 ──
export const simApi = {
  event: (type: SimEventType) => request<void>({ url: '/sim/event', method: 'POST', data: { type } }),
}
