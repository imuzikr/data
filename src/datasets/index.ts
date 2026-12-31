import iris from './iris.csv?raw'
import penguins from './penguins.csv?raw'
import study from './study.csv?raw'
import wine from './wine.csv?raw'

export interface Dataset { id: string; name: string; csv: string; target: string; task: string; about: string; source: string }

export const DATASETS: Dataset[] = [
  { id: 'iris', name: '붓꽃', csv: iris, target: '품종', task: '분류', about: '꽃받침과 꽃잎의 크기로 붓꽃 세 품종을 구별합니다.', source: 'Fisher(1936), UCI Machine Learning Repository, CC BY 4.0' },
  { id: 'penguins', name: '펭귄', csv: penguins, target: '종', task: '분류', about: '남극 펭귄 세 종의 몸 크기입니다. 비어 있는 값이 조금 있습니다.', source: 'palmerpenguins(Horst, Hill, Gorman), CC0' },
  { id: 'study', name: '공부 시간과 점수', csv: study, target: '시험 점수', task: '회귀', about: '공부, 수면, 결석으로 시험 점수를 예측합니다.', source: '수업용으로 만든 가상 데이터' },
  { id: 'wine', name: '와인', csv: wine, target: '품종', task: '분류', about: '화학 성분 13가지로 포도 품종 세 가지를 구별합니다.', source: 'Aeberhard, Forina(1991), UCI Machine Learning Repository, CC BY 4.0' },
]
