import { josa } from '../core/table'
import type { Port, Settings, Signal } from './types'

export type Category = 'data' | 'transform' | 'visual' | 'model' | 'eval'
export const CATEGORIES: { id: Category; name: string }[] = [
  { id: 'data', name: '데이터' },
  { id: 'transform', name: '변환' },
  { id: 'visual', name: '시각화' },
  { id: 'model', name: '모델' },
  { id: 'eval', name: '평가' },
]

export interface WidgetSpec {
  type: string
  name: string
  en: string
  cat: Category
  hint: string
  inputs: Port[]
  outputs: Port[]
  defaults: Settings
  /** 창의 기본 크기 */
  size: [number, number]
}

const data = (id = 'data', label = '데이터', more: Partial<Port> = {}): Port => ({ id, label, type: 'data', ...more })
const learnerOut: Port[] = [{ id: 'learner', label: '학습기', type: 'learner' }, { id: 'model', label: '학습된 모델', type: 'model' }]
const picked = data('selected', '선택한 데이터')

/** 내보낼 것이 아직 없을 때 연결선에 적는, 사용자가 할 일. */
export function emptyHint(type: string, out: string) {
  if (out === 'selected') return type === 'scatter' ? '점을 골라 주세요' : type === 'confusion' ? '칸을 골라 주세요' : '행을 골라 주세요'
  return out === 'model' ? '데이터를 이어 주세요' : '아직 비어 있어요'
}

export const WIDGETS: WidgetSpec[] = [
  { type: 'file', name: '파일', en: 'File', cat: 'data', hint: '내 컴퓨터의 CSV, 엑셀 파일을 엽니다.', inputs: [], outputs: [data()], defaults: { over: {} }, size: [740, 500] },
  { type: 'dataset', name: '예제 데이터', en: 'Datasets', cat: 'data', hint: '바로 써 볼 수 있는 데이터를 고릅니다.', inputs: [], outputs: [data()], defaults: { id: 'iris' }, size: [700, 540] },
  { type: 'input', name: '데이터 입력', en: 'Enter Data', cat: 'data', hint: '표에 값을 바로 적어 데이터를 만듭니다. 엑셀에서 복사해 붙여 넣을 수도 있습니다.', inputs: [], outputs: [data()], defaults: { cols: [{ name: '이름' }, { name: '키(cm)' }, { name: '신발 크기(mm)' }], rows: [] }, size: [820, 480] },
  { type: 'paint', name: '데이터 그리기', en: 'Paint Data', cat: 'data', hint: '빈 좌표에 점을 찍어 데이터를 만듭니다. 모델이 어떻게 나누는지 실험하기 좋습니다.', inputs: [], outputs: [data()], defaults: { dots: [], size: 24, group: true }, size: [820, 620] },
  { type: 'table', name: '데이터 테이블', en: 'Data Table', cat: 'data', hint: '데이터를 표로 보고 행을 고릅니다.', inputs: [data()], outputs: [picked, data('data', '전체 데이터')], defaults: { sel: [], bars: true, tint: true }, size: [900, 520] },
  { type: 'stats', name: '열 통계', en: 'Column Statistics', cat: 'data', hint: '열마다 평균, 중앙값, 퍼진 정도, 빈칸 수를 한 표로 봅니다.', inputs: [data()], outputs: [data('table', '통계 표')], defaults: { sort: '', desc: true }, size: [1000, 520] },
  { type: 'save', name: '데이터 저장', en: 'Save Data', cat: 'data', hint: '결과를 CSV 파일로 내보냅니다.', inputs: [data()], outputs: [], defaults: { name: '' }, size: [600, 330] },

  { type: 'columns', name: '열 선택', en: 'Select Columns', cat: 'transform', hint: '쓸 열을 고르고 맞힐 목표를 정합니다.', inputs: [data()], outputs: [data()], defaults: { roles: {} }, size: [740, 480] },
  { type: 'rows', name: '행 선택', en: 'Select Rows', cat: 'transform', hint: '조건에 맞는 행만 남깁니다.', inputs: [data()], outputs: [data('match', '맞는 데이터'), data('rest', '나머지 데이터')], defaults: { conds: [], any: false, purge: false }, size: [820, 540] },
  { type: 'sampler', name: '데이터 샘플러', en: 'Data Sampler', cat: 'transform', hint: '행을 무작위로 뽑아 둘로 나눕니다. 학습용과 시험용을 나눌 때 씁니다.', inputs: [data()], outputs: [data('sample', '뽑은 데이터'), data('rest', '나머지 데이터')], defaults: { mode: 'pct', pct: 70, size: 50, replace: false, folds: 10, unused: 1, fixed: false, seed: 42, stratify: true }, size: [760, 560] },
  { type: 'merge', name: '데이터 합치기', en: 'Merge Data', cat: 'transform', hint: '데이터를 옆으로 붙여 열을 늘리거나, 아래로 이어 붙여 행을 늘립니다.', inputs: [data(), data('extra', '추가 데이터', { many: true })], outputs: [data()], defaults: { way: 'side', mode: 'left', on: [], columns: 'all', source: true }, size: [880, 600] },
  { type: 'groupby', name: '그룹별 집계 (Group by)', en: 'Group by', cat: 'transform', hint: '반별 평균처럼 집단마다 평균, 합계, 행 수를 구합니다.', inputs: [data()], outputs: [data()], defaults: { keys: [], values: null, stats: ['mean', 'count'] }, size: [820, 560] },
  { type: 'formula', name: '수식', en: 'Formula', cat: 'transform', hint: '식을 써서 새 열을 만들고, 식 속의 수를 슬라이더로 움직여 봅니다.', inputs: [data()], outputs: [data()], defaults: { list: [{ name: '', expr: '' }], sliders: [] }, size: [820, 620] },
  { type: 'impute', name: '결측치 처리', en: 'Impute', cat: 'transform', hint: '비어 있는 값을 채우거나 그 행을 뺍니다.', inputs: [data()], outputs: [data()], defaults: { all: 'mean', by: {}, value: {} }, size: [760, 500] },
  { type: 'continuize', name: '범주 인코딩 (Continuize)', en: 'Continuize', cat: 'transform', hint: '범주를 0과 1로 풀거나 번호로 바꾸고, 숫자의 크기를 맞춥니다.', inputs: [data()], outputs: [data()], defaults: { cat: 'onehot', num: 'keep', by: {} }, size: [800, 540] },
  { type: 'discretize', name: '구간 나누기', en: 'Discretize', cat: 'transform', hint: '숫자를 몇 개의 구간으로 나눠 범주로 바꿉니다.', inputs: [data()], outputs: [data()], defaults: { way: 'freq', k: 3, by: {} }, size: [780, 560] },
  { type: 'pca', name: '주성분 분석', en: 'PCA', cat: 'transform', hint: '여러 숫자 열을 가장 잘 요약하는 몇 개의 축으로 줄입니다.', inputs: [data()], outputs: [data('data', '줄인 데이터'), data('all', '원래 데이터에 붙이기'), data('table', '주성분 무게 표')], defaults: { k: 2, scale: true }, size: [760, 600] },

  { type: 'scatter', name: '산점도', en: 'Scatter Plot', cat: 'visual', hint: '두 변수의 관계를 점으로 봅니다.', inputs: [data()], outputs: [picked, data('data', '전체 데이터')], defaults: { sel: [] }, size: [900, 560] },
  { type: 'bar', name: '막대그래프', en: 'Bar Plot', cat: 'visual', hint: '집단마다 평균이나 합계를 막대로 비교합니다.', inputs: [data()], outputs: [], defaults: { stat: 'mean', sort: false, spread: false }, size: [860, 500] },
  { type: 'line', name: '꺾은선그래프', en: 'Line Plot', cat: 'visual', hint: '시간이나 순서에 따라 어떻게 변하는지 봅니다.', inputs: [data()], outputs: [], defaults: { ys: [], dots: true, range: false }, size: [900, 560] },
  { type: 'dist', name: '분포', en: 'Distributions', cat: 'visual', hint: '값이 어디에 몰려 있는지 막대로 봅니다.', inputs: [data()], outputs: [], defaults: { bins: 12, curve: false, cum: false }, size: [820, 520] },
  { type: 'box', name: '상자 그림', en: 'Box Plot', cat: 'visual', hint: '집단별 중앙값과 퍼진 정도를 비교합니다.', inputs: [data()], outputs: [], defaults: {}, size: [820, 470] },
  { type: 'violin', name: '바이올린 플롯', en: 'Violin Plot', cat: 'visual', hint: '집단마다 값이 몰린 곳을 두께로 보여 줍니다.', inputs: [data()], outputs: [], defaults: { wide: 1, box: true }, size: [840, 520] },
  { type: 'heatmap', name: '히트맵', en: 'Heat Map', cat: 'visual', hint: '여러 숫자 열의 크고 작음을 색으로 한눈에 봅니다.', inputs: [data()], outputs: [], defaults: { mode: 'rows' }, size: [860, 560] },
  { type: 'silhouette', name: '실루엣 플롯', en: 'Silhouette Plot', cat: 'visual', hint: '행마다 제 묶음에 잘 어울리는지 막대로 봅니다.', inputs: [data()], outputs: [data('data', '실루엣을 붙인 데이터')], defaults: { col: '', scale: true }, size: [800, 560] },
  { type: 'corr', name: '상관관계', en: 'Correlations', cat: 'visual', hint: '숫자 열끼리 얼마나 함께 변하는지 한눈에 봅니다.', inputs: [data()], outputs: [data('data', '고른 두 변수'), data('table', '상관계수 표')], defaults: { method: 'pearson', pair: [] }, size: [860, 580] },
  { type: 'treeview', name: '트리 보기', en: 'Tree Viewer', cat: 'visual', hint: '결정 트리가 나눈 기준을 그림으로 봅니다.', inputs: [{ id: 'model', label: '트리 모델', type: 'model' }], outputs: [], defaults: {}, size: [940, 520] },

  { type: 'tree', name: '결정 트리', en: 'Tree', cat: 'model', hint: '질문을 이어 가며 답을 맞힙니다.', inputs: [data('data', '데이터', { optional: true })], outputs: learnerOut, defaults: { maxDepth: 5, minLeaf: 2, minSplit: 5, majority: 95 }, size: [420, 640] },
  { type: 'forest', name: '랜덤 포레스트', en: 'Random Forest', cat: 'model', hint: '조금씩 다른 결정 트리 여러 그루의 의견을 모읍니다.', inputs: [data('data', '데이터', { optional: true })], outputs: learnerOut, defaults: { trees: 100, maxDepth: 30, minLeaf: 1, mtry: 0 }, size: [720, 560] },
  { type: 'knn', name: 'k-최근접 이웃', en: 'kNN', cat: 'model', hint: '가장 가까운 이웃들을 보고 맞힙니다.', inputs: [data('data', '데이터', { optional: true })], outputs: learnerOut, defaults: { k: 5, metric: 'euclidean', weights: 'uniform', scale: true }, size: [420, 620] },
  { type: 'bayes', name: '나이브 베이즈', en: 'Naive Bayes', cat: 'model', hint: '조건부 확률을 곱해 어느 범주일지 계산합니다.', inputs: [data('data', '데이터', { optional: true })], outputs: learnerOut, defaults: {}, size: [760, 560] },
  { type: 'logistic', name: '로지스틱 회귀', en: 'Logistic Regression', cat: 'model', hint: '범주에 속할 확률을 계산합니다.', inputs: [data('data', '데이터', { optional: true })], outputs: learnerOut, defaults: { C: 1 }, size: [720, 480] },
  { type: 'linear', name: '선형 회귀', en: 'Linear Regression', cat: 'model', hint: '직선 관계로 숫자를 예측합니다.', inputs: [data('data', '데이터', { optional: true })], outputs: learnerOut, defaults: { alpha: 0, reg: '' }, size: [720, 480] },
  { type: 'svm', name: 'SVM', en: 'Support Vector Machine', cat: 'model', hint: '서포트 벡터 머신. 두 무리 사이에 가장 넓은 길을 냅니다.', inputs: [data('data', '데이터', { optional: true })], outputs: learnerOut, defaults: { kernel: 'rbf', C: 1, gamma: 0, degree: 3, eps: 0.1 }, size: [700, 560] },
  { type: 'neural', name: '신경망', en: 'Neural Network', cat: 'model', hint: '뉴런을 층층이 이어 복잡한 관계를 배웁니다. 딥러닝의 기초입니다.', inputs: [data('data', '데이터', { optional: true })], outputs: learnerOut, defaults: { layers: 1, units: 8, act: 'relu', alpha: 0.0001, epochs: 200 }, size: [800, 640] },
  { type: 'kmeans', name: 'k-평균 군집화', en: 'k-Means', cat: 'model', hint: '정답 없이 비슷한 행끼리 묶습니다.', inputs: [data()], outputs: [data('data', '묶인 데이터'), data('centers', '묶음의 중심')], defaults: { auto: false, k: 3, from: 2, to: 8, init: 'plus', runs: 10, iters: 300, scale: true }, size: [800, 620] },

  {
    type: 'test', name: '모델 평가', en: 'Test and Score', cat: 'eval', hint: '여러 모델의 실력을 같은 시험으로 비교합니다.',
    inputs: [data('data', '데이터'), { id: 'learner', label: '학습기', type: 'learner', many: true }, data('test', '시험 데이터', { optional: true })],
    outputs: [{ id: 'eval', label: '평가 결과', type: 'eval' }], defaults: { scheme: 'cv', folds: 5, trainPct: 70, repeats: 1, stratify: true, cls: '' }, size: [880, 540],
  },
  {
    type: 'predict', name: '예측', en: 'Predictions', cat: 'eval', hint: '학습된 모델로 새 데이터의 답을 구합니다.',
    inputs: [data(), { id: 'model', label: '모델', type: 'model', many: true }], outputs: [data('data', '예측 결과')], defaults: {}, size: [960, 600],
  },
  { type: 'confusion', name: '혼동 행렬', en: 'Confusion Matrix', cat: 'eval', hint: '무엇을 무엇으로 헷갈렸는지 봅니다.', inputs: [{ id: 'eval', label: '평가 결과', type: 'eval' }], outputs: [picked], defaults: { run: 0, cells: [] }, size: [800, 540] },
  { type: 'roc', name: 'ROC 곡선', en: 'ROC Analysis', cat: 'eval', hint: '기준 확률을 바꿀 때 찾아낸 비율과 거짓 경보율이 어떻게 변하는지 봅니다. AUC의 뜻을 그림으로 봅니다.', inputs: [{ id: 'eval', label: '평가 결과', type: 'eval' }], outputs: [], defaults: { cls: '', at: 0.5 }, size: [840, 620] },
  { type: 'importance', name: '속성 중요도', en: 'Feature Importance', cat: 'eval', hint: '속성 하나를 뒤섞었을 때 점수가 얼마나 떨어지는지로 중요한 속성을 찾습니다.', inputs: [data(), { id: 'model', label: '모델', type: 'model', many: true }], outputs: [data('table', '중요도 표')], defaults: { run: 0, repeats: 5 }, size: [780, 540] },

]

export const SPEC = Object.fromEntries(WIDGETS.map(w => [w.type, w]))
export const SIGNAL_NAME: Record<Signal, string> = { data: '데이터', learner: '학습기', model: '학습된 모델', eval: '평가 결과' }

/** 두 위젯을 이을 수 있는 모든 방법. 앞에 있을수록 먼저 쓴다. */
export function pairings(from: string, to: string) {
  const out: { out: Port; in: Port }[] = []
  for (const i of SPEC[to].inputs) for (const o of SPEC[from].outputs) if (o.type === i.type) out.push({ out: o, in: i })
  return out
}

export function whyNot(from: string, to: string): string {
  const a = SPEC[from], b = SPEC[to]
  if (!a.outputs.length) return `${josa(a.name, '은', '는')} 내보내는 것이 없어 뒤에 이을 수 없어요.`
  if (!b.inputs.length) return `${josa(b.name, '은', '는')} 시작 위젯이라 앞에 이을 수 없어요.`
  const need = [...new Set(b.inputs.map(i => SIGNAL_NAME[i.type]))].join(' 또는 ')
  const give = [...new Set(a.outputs.map(o => SIGNAL_NAME[o.type]))].join(', ')
  return `${b.name}에는 ${josa(need, '이', '가')} 필요한데, ${josa(a.name, '은', '는')} ${josa(give, '을', '를')} 보내요.`
}

export const roll = () => 1 + Math.floor(Math.random() * 1e9)
/** 새로 놓는 위젯의 설정. 결과를 고정하지 않는 위젯은 놓을 때마다 다르게 뽑는다. */
export function freshSettings(type: string): Settings {
  const s = structuredClone(SPEC[type].defaults)
  return s.fixed === false ? { ...s, seed: roll() } : s
}
