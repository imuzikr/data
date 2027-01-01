import type { ComponentType } from 'react'
import { InputView } from './Sheet'
import { PaintView } from './Paint'
import { BoxView, DistView, ScatterView } from './charts'
import { ColumnsView, DatasetView, FileView, RowsView, SaveView, TableView } from './data'
import { ConfusionView, PredictView, TestView } from './evals'
import { KnnView, LinearView, LogisticView, TreeView, TreeViewer } from './models'
import { CorrView, ImputeView, KMeansView, MergeView, SamplerView } from './prep'
import { BayesView, ForestView, NeuralView, PcaView, SvmView } from './more'
import { BarView, HeatmapView, ImportanceView, LineView, RocView, SilhouetteView, ViolinView } from './plots'
import { ContinuizeView, DiscretizeView, FormulaView, GroupByView, StatsView } from './tables'
import type { ViewProps } from './parts'

export const VIEWS: Record<string, ComponentType<ViewProps>> = {
  file: FileView, dataset: DatasetView, input: InputView, paint: PaintView, table: TableView, save: SaveView, columns: ColumnsView, rows: RowsView,
  scatter: ScatterView, dist: DistView, box: BoxView, treeview: TreeViewer,
  tree: TreeView, knn: KnnView, logistic: LogisticView, linear: LinearView, forest: ForestView, bayes: BayesView, svm: SvmView, neural: NeuralView, pca: PcaView,
  sampler: SamplerView, merge: MergeView, impute: ImputeView, corr: CorrView, kmeans: KMeansView,
  test: TestView, predict: PredictView, confusion: ConfusionView, roc: RocView, importance: ImportanceView,
  bar: BarView, line: LineView, violin: ViolinView, heatmap: HeatmapView, silhouette: SilhouetteView,
  stats: StatsView, continuize: ContinuizeView, discretize: DiscretizeView, groupby: GroupByView, formula: FormulaView,
}
