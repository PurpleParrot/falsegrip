import type { CSSProperties } from 'react'
import { fmtNum } from '../format'

/** "▲ +12 %" in green, "▼ -5 %" in red, "▶ 0 %" muted. */
export function Trend({ pct, className = '', title, style }: { pct: number; className?: string; title?: string; style?: CSSProperties }) {
  const r = Math.round(pct) || 0
  return (
    <span className={`trend ${r > 0 ? 'up' : r < 0 ? 'down' : ''} ${className}`} title={title} style={style}>
      {r > 0 ? '▲' : r < 0 ? '▼' : '▶'} {r > 0 ? '+' : ''}
      {fmtNum(r, 0)} %
    </span>
  )
}
