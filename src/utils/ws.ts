// ws.ts —— WebSocket 实时通信客户端：心跳保活、断线自动重连与进度回调

import type { ConnectionStatus } from '@/types'

type MessageHandler = (data: any) => void

export interface ReconnectInfo {
  attempt: number
  maxAttempts: number
  nextRetryMs: number
}

/**
 * 实时通信客户端
 * - 自动重连：1s、2s、4s、8s 退避，连续失败 6 次后进入 failed 状态并弹窗提醒
 * - 事件分发：on('telemetry' | 'alarm' | 'status' | 'task_result' | 'task_log' | 'hello' | 'estop', handler)
 */
export class RealtimeClient {
  private ws: WebSocket | null = null
  private handlers = new Map<string, MessageHandler[]>()
  private manualClose = false
  private attempt = 0
  private retryTimer: number | null = null
  private heartbeatTimer: number | null = null
  private staleTimer: number | null = null
  private maxAttempts = 6
  private lastMessageAt = 0

  onStatus: (status: ConnectionStatus, info?: ReconnectInfo) => void = () => {}
  onStale: () => void = () => {}

  constructor(private url: string, private token: string) {}

  on(event: string, handler: MessageHandler): void {
    const list = this.handlers.get(event) || []
    list.push(handler)
    this.handlers.set(event, list)
  }

  private emit(event: string, data: unknown): void {
    ;(this.handlers.get(event) || []).forEach((h) => h(data))
  }

  connect(): void {
    this.cleanupSocket()
    const ws = new WebSocket(`${this.url}?token=${encodeURIComponent(this.token)}`)
    this.ws = ws

    ws.onopen = () => {
      this.attempt = 0
      this.lastMessageAt = Date.now()
      this.onStatus('connected')
      // 应用层心跳，每 5 秒一次
      this.heartbeatTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }))
      }, 5000)
    }

    ws.onmessage = (ev) => {
      this.lastMessageAt = Date.now()
      try {
        const msg = JSON.parse(ev.data as string)
        this.emit(msg.type, msg.data ?? msg.ts)
      } catch {
        // 忽略非法消息
      }
    }

    ws.onclose = () => {
      this.clearTimers()
      if (this.manualClose) return
      this.scheduleReconnect()
    }

    ws.onerror = () => {
      ws.close()
    }
  }

  private scheduleReconnect(): void {
    if (this.attempt >= this.maxAttempts) {
      this.onStatus('failed', { attempt: this.attempt, maxAttempts: this.maxAttempts, nextRetryMs: 0 })
      return
    }
    const delay = Math.min(8000, 1000 * 2 ** this.attempt)
    this.attempt++
    this.onStatus('reconnecting', { attempt: this.attempt, maxAttempts: this.maxAttempts, nextRetryMs: delay })
    this.retryTimer = window.setTimeout(() => this.connect(), delay)
  }

  /** 数据超时检测：超过 1.5 秒未收到任何消息视为链路异常 */
  startStaleWatch(): void {
    if (this.staleTimer) return
    this.staleTimer = window.setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN && Date.now() - this.lastMessageAt > 1500) {
        this.onStale()
      }
    }, 500)
  }

  private clearTimers(): void {
    if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer)
    if (this.retryTimer) window.clearTimeout(this.retryTimer)
    this.heartbeatTimer = null
    this.retryTimer = null
  }

  private cleanupSocket(): void {
    this.clearTimers()
    if (this.ws) {
      this.ws.onopen = null
      this.ws.onmessage = null
      this.ws.onclose = null
      this.ws.onerror = null
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) this.ws.close()
      this.ws = null
    }
  }

  /** 手动断开（退出登录 / 组件卸载） */
  close(): void {
    this.manualClose = true
    if (this.staleTimer) window.clearInterval(this.staleTimer)
    this.staleTimer = null
    this.cleanupSocket()
  }

  /** 立即重连（重连失败弹窗中用户点击“重试”） */
  retryNow(): void {
    this.manualClose = false
    this.attempt = 0
    this.connect()
  }
}
