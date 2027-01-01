import type { Graph, Settings } from './engine/types'
import { SPEC } from './engine/widgets'

const n = (id: string, type: string, x: number, y: number, s: Settings = {}, title?: string) => ({ id, type, x, y, title, settings: { ...structuredClone(SPEC[type].defaults), ...s } })
const e = (from: string, out: string, to: string, i = 'data') => ({ id: `${from}.${out}-${to}.${i}`, from, out, to, in: i })

export const EXAMPLES: { name: string; about: string; graph: () => Graph }[] = [
  {
    name: '붓꽃 품종 맞히기', about: '두 모델을 비교하고 헷갈린 꽃을 찾아봅니다.',
    graph: () => ({
      nodes: [n('d', 'dataset', 0, 160, { id: 'iris' }), n('s', 'scatter', 210, 0), n('t', 'table', 420, 0), n('m1', 'tree', 210, 440), n('m2', 'logistic', 210, 300), n('v', 'treeview', 430, 440), n('e', 'test', 430, 160), n('c', 'confusion', 640, 160)],
      edges: [e('d', 'data', 's'), e('s', 'selected', 't'), e('d', 'data', 'm1'), e('m1', 'model', 'v', 'model'), e('m1', 'learner', 'e', 'learner'), e('m2', 'learner', 'e', 'learner'), e('d', 'data', 'e'), e('e', 'eval', 'c', 'eval')],
    }),
  },
  {
    name: '펭귄 살펴보기', about: '몸 크기와 성별, 종의 관계를 그래프로 봅니다.',
    graph: () => ({
      nodes: [n('d', 'dataset', 0, 150, { id: 'penguins' }), n('r', 'rows', 210, 150, { conds: [{ col: '성별', op: 'known', value: '' }] }), n('s', 'scatter', 430, 0), n('h', 'dist', 430, 150), n('b', 'box', 430, 300, { value: '몸무게(g)', group: '성별' }), n('t', 'table', 640, 0)],
      edges: [e('d', 'data', 'r'), e('r', 'match', 's'), e('r', 'match', 'h'), e('r', 'match', 'b'), e('s', 'selected', 't')],
    }),
  },
  {
    name: '시험 점수 예측하기', about: '공부 시간으로 점수를 예측하고 오차를 확인합니다.',
    graph: () => ({
      nodes: [n('d', 'dataset', 0, 150, { id: 'study' }), n('s', 'scatter', 210, 0, { line: true }), n('m', 'linear', 210, 310), n('k', 'tree', 210, 460, { maxDepth: 3 }), n('p', 'predict', 650, 310), n('e', 'test', 430, 150)],
      edges: [e('d', 'data', 's'), e('d', 'data', 'm'), e('d', 'data', 'p'), e('m', 'model', 'p', 'model'), e('d', 'data', 'e'), e('m', 'learner', 'e', 'learner'), e('k', 'learner', 'e', 'learner')],
    }),
  },
  {
    name: '학습용과 시험용 나누기', about: '데이터를 7:3으로 나눠, 처음 보는 데이터도 잘 맞히는지 확인합니다.',
    graph: () => ({
      nodes: [n('d', 'dataset', 0, 150, { id: 'penguins' }), n('i', 'impute', 190, 150), n('a', 'sampler', 380, 150, { stratify: true }), n('m1', 'tree', 600, 0), n('m2', 'knn', 600, 300), n('p', 'predict', 820, 150)],
      edges: [e('d', 'data', 'i'), e('i', 'data', 'a'), e('a', 'sample', 'm1'), e('a', 'sample', 'm2'), e('a', 'rest', 'p'), e('m1', 'model', 'p', 'model'), e('m2', 'model', 'p', 'model')],
    }),
  },
  {
    name: '비슷한 것끼리 묶기', about: '품종을 모르는 척하고 묶은 결과를 실제 품종과 비교합니다.',
    graph: () => ({
      nodes: [n('d', 'dataset', 0, 150, { id: 'iris' }), n('c', 'corr', 210, 0), n('s1', 'scatter', 430, 0, {}, '상관이 큰 두 변수'), n('k', 'kmeans', 210, 250), n('s2', 'scatter', 430, 170, { color: '묶음' }, '묶음별 산점도'), n('b', 'dist', 430, 330, { col: '묶음', by: '품종' }, '묶음과 실제 품종')],
      edges: [e('d', 'data', 'c'), e('c', 'data', 's1'), e('d', 'data', 'k'), e('k', 'data', 's2'), e('k', 'data', 'b')],
    }),
  },
]
