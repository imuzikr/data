import type { ComponentType } from 'react'
import { BoxView, DistView, ScatterView } from './charts'
import { ColumnsView, DatasetView, FileView, RowsView, SaveView, TableView } from './data'
import { ConfusionView, PredictView, TestView } from './evals'
import { KnnView, LinearView, LogisticView, TreeView, TreeViewer } from './models'
import { CorrView, ImputeView, KMeansView, MergeView, SamplerView } from './prep'
import { BayesView, ForestView, NeuralView, PcaView, SvmView } from './more'
import type { ViewProps } from './parts'

export const VIEWS: Record<string, ComponentType<ViewProps>> = {
  file: FileView, dataset: DatasetView, table: TableView, save: SaveView, columns: ColumnsView, rows: RowsView,
  scatter: ScatterView, dist: DistView, box: BoxView, treeview: TreeViewer,
  tree: TreeView, knn: KnnView, logistic: LogisticView, linear: LinearView, forest: ForestView, bayes: BayesView, svm: SvmView, neural: NeuralView, pca: PcaView,
  sampler: SamplerView, merge: MergeView, impute: ImputeView, corr: CorrView, kmeans: KMeansView,
  test: TestView, predict: PredictView, confusion: ConfusionView,
}
