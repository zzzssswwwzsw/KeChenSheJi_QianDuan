// export.ts —— CSV 导出工具（带 BOM，Excel 可直接打开中文）

export interface ExportColumn<T> {
  label: string
  value: (row: T) => string | number
}

/** 将数据导出为 CSV 文件 */
export function exportCsv<T>(filename: string, columns: ExportColumn<T>[], rows: T[]): void {
  const escape = (v: string | number) => {
    const s = String(v ?? '')
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [columns.map((c) => escape(c.label)).join(','), ...rows.map((r) => columns.map((c) => escape(c.value(r))).join(','))]
  // ﻿ BOM 保证 Excel 正确识别 UTF-8 中文
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
