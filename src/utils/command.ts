// command.ts —— 控制指令封装：时间戳/序号对齐 + 失败自动重试（最多 3 次）

import { vehicleApi, type CommandResult } from '@/api'

export interface SendResult extends CommandResult {
  retryCount: number
  totalMs: number
}

let seq = 0

/**
 * 发送控制指令，失败时最多重试 3 次（指数退避 300ms / 600ms / 900ms）
 * @param cmd 指令名 forward/backward/left/right/brake/stop/estop/release_estop
 * @param params 指令参数（speed 车速 km/h，angle 转向角）
 */
export async function sendCommand(cmd: string, params: Record<string, number> = {}, maxRetry = 3): Promise<SendResult> {
  const mySeq = ++seq
  const clientTs = Date.now()
  let lastError: Error = new Error('指令发送失败')
  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    try {
      const res = await vehicleApi.command(cmd, params, mySeq, clientTs)
      return { ...res, retryCount: attempt, totalMs: Date.now() - clientTs }
    } catch (e) {
      lastError = e as Error
      // 业务拒绝（400/403）无需重试
      const status = (e as { status?: number }).status
      if (status === 400 || status === 403) break
      if (attempt < maxRetry) await new Promise((r) => setTimeout(r, 300 * (attempt + 1)))
    }
  }
  throw new Error(`${lastError.message}${maxRetry > 0 ? `（已重试 ${maxRetry} 次，请检查设备连接）` : ''}`)
}
