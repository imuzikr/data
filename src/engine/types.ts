import type { Overrides, Table } from '../core/table'
import type { EvalResult, Scheme } from '../ml/evaluate'
import type { Learner, Model } from '../ml/models'

/** 연결선을 타고 흐르는 것의 종류. */
export type Signal = 'data' | 'learner' | 'model' | 'eval'
export type Payload = Table | Learner | Model | EvalResult

export interface Port { id: string; label: string; type: Signal; many?: boolean; optional?: boolean }

export type Settings = Record<string, any>
export interface GNode { id: string; type: string; x: number; y: number; title?: string; settings: Settings }
export interface GEdge { id: string; from: string; out: string; to: string; in: string }
export interface Graph { nodes: GNode[]; edges: GEdge[] }

export interface RunResult { outputs: Record<string, Payload | undefined>; view?: any; summary: string }
export interface NodeState {
  status: 'waiting' | 'running' | 'done' | 'error'
  summary: string
  view?: any
  /** 출력마다 지금 흐르는 양. 아직 내보내지 않은 출력은 없다. */
  flow?: Record<string, string>
}

export type ToWorker =
  | { t: 'file'; id: string; name: string; text: string }
  | { t: 'graph'; version: number; graph: Graph }
export type FromWorker =
  | { t: 'state'; id: string; state: NodeState; version: number }
  | { t: 'idle'; version: number }

export type FileSettings = { fileId?: string; fileName?: string; over: Overrides }
export type Condition = { col: string; op: string; value: string; value2?: string }
export type TestSettings = { scheme: Scheme; folds: number; trainPct: number }
