import { useEffect } from 'react'
import type { Category } from '../engine/widgets'

export const COLOR: Record<Category, string> = { data: '#ef8e1b', transform: '#dd4f78', visual: '#2e86de', model: '#7a5bd0', eval: '#1f9a7c' }

// src/widget-kit은 위젯 키트 v5의 ds-widgets 폴더다. 그림을 바꿀 때는 같은 이름으로 덮어쓴다.
const pics = import.meta.glob<string>('../widget-kit/**/*.webp', { eager: true, query: '?url', import: 'default' })
/** 키트와 앱의 이름이 다른 위젯 */
const ALIAS: Record<string, string> = { corr: 'correlation', stats: 'columnstats', continuize: 'encode' }
const pic = (type: string, dir: string) => pics[`../widget-kit/${dir}/${ALIAS[type] ?? type}.webp`]

/** 캔버스의 위젯. 데이터가 준비되기 전에는 흰 바탕 그림을 쓴다. */
export function Tile({ type, ready = true, size = 64, flat }: { type: string; ready?: boolean; size?: number; flat?: boolean }) {
  const full = pic(type, 'webp')
  // 준비되는 순간 그림이 깜빡이지 않도록 미리 받아 둔다.
  useEffect(() => { if (!ready) new Image().src = full }, [ready, full])
  return <img className={flat ? 'ds-widget ds-widget--small' : 'ds-widget'} style={{ '--ds-size': `${size}px` } as React.CSSProperties} src={ready ? full : pic(type, 'waiting/webp')} width={size} height={size} data-state={ready ? 'ready' : 'waiting'} draggable={false} alt="" />
}
/** 목록과 창 제목의 작은 위젯. */
export const Mini = ({ type, size }: { type: string; size: number }) => (
  <img className="ds-widget ds-widget--small" style={{ '--ds-size': `${size}px` } as React.CSSProperties} src={pic(type, 'small')} width={size} height={size} draggable={false} alt="" />
)
