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

/** 창 왼쪽 위에 보이는 정보 한 줄. value가 비면 '없음'으로 보인다. */
export interface Fact { label: string; value: string; sub?: string; warn?: boolean; title?: string }

export interface RunResult { outputs: Record<string, Payload | undefined>; view?: any; summary: string; /** 적지 않으면 done */ status?: 'held' | 'ready' | 'waiting' }
export interface NodeState {
  /** ready: 데이터 없이 학습기 설정만 내보냈다. 아직 배운 것은 없다.
   *  held: 계산은 했지만 사용자가 확인하고 고를 때까지 결과를 내보내지 않는다. */
  status: 'waiting' | 'ready' | 'running' | 'done' | 'held' | 'error'
  summary: string
  view?: any
  /** 출력마다 지금 흐르는 양. 아직 내보내지 않은 출력은 없다. */
  flow?: Record<string, string>
  /** base는 들어온 데이터나 모델, made는 이 위젯이 만든 결과 */
  about?: { base: Fact[]; made: Fact[] }
}

export type ToWorker =
  | { t: 'file'; id: string; name: string; text: string }
  | { t: 'graph'; version: number; graph: Graph; /** 화면에 결과가 없는 위젯 */ want?: string[] }
export type FromWorker =
  | { t: 'state'; id: string; state: NodeState; version: number }
  | { t: 'idle'; version: number }

export type FileSettings = { fileId?: string; fileName?: string; over: Overrides }
export type Condition = { col: string; op: string; value: string; value2?: string }
export type TestSettings = { scheme: Scheme; folds: number; trainPct: number }
