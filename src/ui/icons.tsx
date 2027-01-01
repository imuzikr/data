import type { ReactNode } from 'react'
import type { Category } from '../engine/widgets'

export const COLOR: Record<Category, string> = { data: '#ef8e1b', transform: '#dd4f78', visual: '#2e86de', model: '#7a5bd0', eval: '#1f9a7c', unsup: '#96643c' }

const dot = (x: number, y: number, r = 1.6) => <circle key={`${x}${y}`} cx={x} cy={y} r={r} fill="currentColor" stroke="none" />

/** 24칸 격자에 그린 위젯 그림. 이름을 몰라도 하는 일이 보이게 한다. */
const ART: Record<string, ReactNode> = {
  file: <><path d="M6 3.5h7.5L18.5 8.5v12H6z" /><path d="M13.5 3.5v5h5M12.2 17.5v-6M9.6 14l2.6-2.6 2.6 2.6" /></>,
  dataset: <><ellipse cx="12" cy="6" rx="7" ry="2.8" /><path d="M5 6v6c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8V6M5 12v6c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8v-6" /></>,
  table: <><rect x="3.5" y="4.5" width="17" height="15" rx="1.8" /><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10" /></>,
  save: <><path d="M12 4v10.5M7.8 10.5l4.2 4.2 4.2-4.2" /><path d="M4.5 15.5v4h15v-4" /></>,
  columns: <><rect x="3.8" y="4.5" width="4.4" height="15" rx="1.2" /><rect x="9.8" y="4.5" width="4.4" height="15" rx="1.2" fill="currentColor" /><rect x="15.8" y="4.5" width="4.4" height="15" rx="1.2" /></>,
  rows: <path d="M4 5h16l-6.2 7.2v5.6l-3.6 1.9v-7.5z" />,
  sampler: <><rect x="4.4" y="4.4" width="15.2" height="15.2" rx="3.4" />{dot(8.9, 8.9, 1.7)}{dot(15.1, 8.9, 1.7)}{dot(12, 12, 1.7)}{dot(8.9, 15.1, 1.7)}{dot(15.1, 15.1, 1.7)}</>,
  merge: <><rect x="3.4" y="7.4" width="6.6" height="12.2" rx="1.2" /><rect x="14" y="4.4" width="6.6" height="15.2" rx="1.2" fill="currentColor" /><path d="M3.4 13.5H10M12 9.6v7.8M10.4 13.5h3.2" /></>,
  impute: <><rect x="3.8" y="3.8" width="16.4" height="16.4" rx="2" /><path d="M3.8 12h16.4M12 3.8v16.4" /><rect x="12" y="12" width="8.2" height="8.2" rx="1" fill="currentColor" /></>,
  corr: <><path d="M4.4 4.4h4.8v4.8H4.4zM9.6 9.6h4.8v4.8H9.6zM14.8 14.8h4.8v4.8h-4.8z" fill="currentColor" /><path d="M4.4 12h2.4M4.4 17.2h7.2" />{dot(17.2, 6.8, 1.3)}{dot(12, 6.8, 1)}{dot(17.2, 12, 1)}</>,
  kmeans: <><ellipse cx="8" cy="8.4" rx="5" ry="4.8" strokeDasharray="2.4 2.4" /><ellipse cx="16" cy="15.8" rx="5" ry="4.8" strokeDasharray="2.4 2.4" />{dot(6.6, 7.4, 1.5)}{dot(9.6, 9.6, 1.5)}{dot(14.6, 14.6, 1.5)}{dot(17.6, 16.8, 1.5)}</>,
  scatter: <><path d="M4 4v16h16" />{dot(8.2, 15.4)}{dot(10.6, 11)}{dot(13.6, 13.2)}{dot(15.2, 8.4)}{dot(18.6, 6)}</>,
  dist: <path d="M3.5 20h17M5.8 20v-4.5M9.9 20V9.5M14.1 20V5M18.2 20v-7.5" strokeWidth="2.6" />,
  box: <><path d="M3 12h4M17 12h4M3 9.4v5.2M21 9.4v5.2" /><rect x="7" y="7.2" width="10" height="9.6" rx="1" /><path d="M11 7.2v9.6" strokeWidth="2.4" /></>,
  treeview: <><rect x="8.6" y="3.4" width="6.8" height="4.6" rx="1.2" /><rect x="3" y="16" width="6.8" height="4.6" rx="1.2" /><rect x="14.2" y="16" width="6.8" height="4.6" rx="1.2" /><path d="M12 8v4M6.4 16v-4h11.2v4" /></>,
  tree: <><path d="M12 6.4v3.8M12 10.2 6.6 15M12 10.2l5.4 4.8" /><circle cx="12" cy="4.9" r="2" /><circle cx="6" cy="17.2" r="2.4" fill="currentColor" /><circle cx="18" cy="17.2" r="2.4" /></>,
  knn: <><circle cx="12" cy="12" r="8.6" strokeDasharray="2.6 2.6" /><path d="M12 12 8.4 8.6M12 12l4.6-1.6M12 12l-1 4.8" />{dot(12, 12, 2.3)}{dot(8, 8.2)}{dot(17, 10.2)}{dot(10.9, 17.2)}</>,
  logistic: <><path d="M3.5 18.5h3.2c6 0 4.6-13 10.6-13h3.2" strokeWidth="2.2" />{dot(5.2, 14.6)}{dot(18.8, 9.4)}</>,
  linear: <><path d="M4 19 20 5" strokeWidth="2.2" />{dot(7, 12.6)}{dot(11, 15.6)}{dot(13, 8)}{dot(17.6, 11)}</>,
  test: <><path d="M4 7.5h9M4 12.5h6M4 17.5h5" /><path d="m12.5 15.5 2.8 3 5.4-7.5" strokeWidth="2.4" /></>,
  predict: <><path d="M4 18.5 9 13l3 2.6" /><path d="m13.8 13.6 5.4-6.4" strokeDasharray="2.2 2.4" /><path d="M15.2 6.2h4.8V11" /></>,
  confusion: <><rect x="4" y="4" width="7.2" height="7.2" rx="1.2" fill="currentColor" /><rect x="12.8" y="4" width="7.2" height="7.2" rx="1.2" /><rect x="4" y="12.8" width="7.2" height="7.2" rx="1.2" /><rect x="12.8" y="12.8" width="7.2" height="7.2" rx="1.2" fill="currentColor" /></>,
}
export const Art = ({ type, size = 24 }: { type: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ART[type]}</svg>
)
