// format.ts —— 时间、数值与枚举文案格式化工具

import dayjs from 'dayjs'

/** 时间戳格式化为 YYYY-MM-DD HH:mm:ss.SSS */
export function formatTime(ts: number, pattern = 'YYYY-MM-DD HH:mm:ss'): string {
  return dayjs(ts).format(pattern)
}

/** 秒数格式化为 mm:ss */
export function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '--:--'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** 保留 n 位小数，空值返回占位符 */
export function fixed(v: number | null | undefined, n = 1, empty = '--'): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return empty
  return v.toFixed(n)
}

/** 本地坐标转为地图经纬度（仅用于展示换算） */
export function headingText(deg: number): string {
  const dirs = ['东', '东北', '北', '西北', '西', '西南', '南', '东南']
  const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8
  return dirs[idx]
}
