"""scikit-learn으로 기준값을 만든다. 실행: python3 tests/make_reference.py"""
import json, pathlib
import numpy as np
import pandas as pd
from scipy.stats import gaussian_kde
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.compose import TransformedTargetRegressor, make_column_transformer
from sklearn.linear_model import Lasso, LinearRegression, LogisticRegression, Ridge
from sklearn.metrics import (accuracy_score, f1_score, matthews_corrcoef, precision_score,
                             recall_score, roc_auc_score, roc_curve, silhouette_samples, silhouette_score)
from sklearn.inspection import permutation_importance
from sklearn.naive_bayes import CategoricalNB, GaussianNB
from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor
from sklearn.neural_network import MLPClassifier, MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.svm import SVC, SVR
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

here = pathlib.Path(__file__).parent
load = lambda n: pd.read_csv(here.parent / f"src/datasets/{n}.csv")
out = {}

for name, y in (("iris", "품종"), ("wine", "품종")):
    d = load(name); X = d.drop(columns=y); t = d[y]
    r = {}
    m = make_pipeline(StandardScaler(), LogisticRegression(C=1, tol=1e-10, max_iter=10000)).fit(X, t)
    p = m.predict_proba(X)
    r["logistic"] = p.tolist()
    h = m.predict(X)
    a = dict(average="weighted")
    r["scores"] = dict(auc=roc_auc_score(t, p, multi_class="ovr", **a), ca=accuracy_score(t, h), f1=f1_score(t, h, **a),
                       precision=precision_score(t, h, **a), recall=recall_score(t, h, **a), mcc=matthews_corrcoef(t, h))
    r["by"] = [dict(auc=roc_auc_score(t == c, p[:, k]), ca=accuracy_score(t == c, h == c), f1=f1_score(t == c, h == c), precision=precision_score(t == c, h == c),
                    recall=recall_score(t == c, h == c), mcc=matthews_corrcoef(t == c, h == c)) for k, c in enumerate(m.classes_)]
    Z = StandardScaler().fit_transform(X)
    r["kmeans"] = []
    for k in (2, 3, 4):
        km = KMeans(k, n_init=50, random_state=0, tol=0).fit(Z)
        r["kmeans"].append(dict(k=k, inertia=km.inertia_, silhouette=silhouette_score(Z, km.labels_), labels=km.labels_.tolist()))
    r["chebyshev"] = KNeighborsClassifier(5, metric="chebyshev", weights="distance").fit(X[::2], t[::2]).predict_proba(X[1::2]).tolist()
    r["knn"] = make_pipeline(StandardScaler(), KNeighborsClassifier(5, weights="distance")).fit(X[::2], t[::2]).predict_proba(X[1::2]).tolist()
    r["tree_acc"] = [accuracy_score(t[1::2], DecisionTreeClassifier(max_depth=4, min_samples_leaf=2, min_samples_split=5, random_state=s).fit(X[::2], t[::2]).predict(X[1::2])) for s in range(10)]
    r["stump"] = float(DecisionTreeClassifier(max_depth=1, random_state=0).fit(X, t).tree_.impurity[1:].tolist()[0])
    # 범주가 둘인 경우
    two = d[t != sorted(t.unique())[0]]
    r["binary"] = make_pipeline(StandardScaler(), LogisticRegression(C=1, tol=1e-10, max_iter=10000)).fit(two.drop(columns=y), two[y]).predict_proba(two.drop(columns=y))[:, 1].tolist()
    acc = lambda m: accuracy_score(t[1::2], m.fit(X[::2], t[::2]).predict(X[1::2]))
    r["svm"] = {k: make_pipeline(StandardScaler(), SVC(kernel=k, coef0=1, tol=1e-6, decision_function_shape="ovo")).fit(X, t).decision_function(X).tolist() for k in ("linear", "rbf", "poly")}
    r["svm_acc"] = acc(make_pipeline(StandardScaler(), SVC()))
    r["bayes"] = GaussianNB().fit(X, t).predict_proba(X).tolist()
    r["forest_acc"] = [acc(RandomForestClassifier(100, random_state=s)) for s in range(10)]
    r["importance"] = np.mean([RandomForestClassifier(300, random_state=s).fit(X, t).feature_importances_ for s in range(3)], 0).tolist()
    r["neural_acc"] = [acc(make_pipeline(StandardScaler(), MLPClassifier((16,), learning_rate_init=.01, batch_size=32, random_state=s, max_iter=200))) for s in range(10)]
    for n_, scaled in (("pca", Z), ("pca_raw", X.values)):
        q = PCA().fit(scaled)
        r[n_] = dict(ratio=q.explained_variance_ratio_.tolist(), w=q.components_.tolist(), scores=q.transform(scaled).T.tolist())
    out[name] = r

d = load("study"); y = d["시험 점수"]; X = d.drop(columns="시험 점수")
enc = lambda: make_column_transformer((OneHotEncoder(), ["학원"]), remainder="passthrough")
num = X.drop(columns="학원")
out["study"] = dict(
    linear=make_pipeline(enc(), LinearRegression()).fit(X, y).predict(X).tolist(),
    ridge=make_pipeline(enc(), Ridge(alpha=10)).fit(X, y).predict(X).tolist(),
    lasso=make_pipeline(enc(), Lasso(alpha=1, tol=1e-12, max_iter=100000)).fit(X, y).predict(X).tolist(),
    r2=make_pipeline(enc(), LinearRegression()).fit(X, y).score(X, y),
    knn=make_pipeline(StandardScaler(), KNeighborsRegressor(5)).fit(num[::2], y[::2]).predict(num[1::2]).tolist(),
    tree=DecisionTreeRegressor(max_depth=3, min_samples_leaf=5, random_state=0).fit(num, y).predict(num).tolist())
Z = StandardScaler().fit_transform(num); m, sd = y.mean(), y.std(ddof=0)
r2 = lambda mk: [mk(s).fit(num[::2], y[::2]).score(num[1::2], y[1::2]) for s in range(10)]
out["study"]["svr"] = (SVR(tol=1e-6).fit(Z, (y - m) / sd).predict(Z) * sd + m).tolist()
out["study"]["forest"] = r2(lambda s: RandomForestRegressor(100, max_features=1/3, random_state=s))
out["study"]["neural"] = r2(lambda s: make_pipeline(StandardScaler(), TransformedTargetRegressor(MLPRegressor(hidden_layer_sizes=(16,), learning_rate_init=.01, batch_size=32, random_state=s), transformer=StandardScaler())))
c = pd.DataFrame(dict(a=list("xxyyzzxyzx"), b=list("ppqqpqpqqp"), y=list("NNYYYNNYYN")))
E_ = lambda f: f.apply(lambda v: v.astype("category").cat.codes)
out["nominal"] = CategoricalNB().fit(E_(c[["a", "b"]]), c.y).predict_proba(E_(c[["a", "b"]])).tolist()
d = load("penguins").select_dtypes("number")
out["corr"] = {m: d.corr(m).values.tolist() for m in ("pearson", "spearman")}
# 막대그래프, 열 통계, 묶어서 계산, 구간 나누기, 범주 인코딩 (Continuize), 바이올린, 실루엣, ROC, 속성 중요도
d = load("penguins"); n = d.select_dtypes("number"); v = d["몸무게(g)"]
g = n.groupby([d["종"], d["섬"]])
w = (v - v.min()) / (v.max() - v.min())
one = pd.get_dummies(d["섬"]).astype(float)
i = load("iris"); X = i.drop(columns="품종"); Z = StandardScaler().fit_transform(X)
half = LogisticRegression().fit(Z[:, :2], i["품종"]).predict_proba(Z[:, :2])
s = load("study"); sx = s.drop(columns=["시험 점수", "학원"]); lin = LinearRegression().fit(sx, s["시험 점수"])
pi = permutation_importance(lin, sx, s["시험 점수"], n_repeats=200, random_state=0)
nul = lambda a: [None if x != x else float(x) for x in np.ravel(a)]
out["tables"] = dict(
    stats={c: [n[c].mean(), n[c].median(), n[c].std(ddof=0), n[c].min(), n[c].max(), int(n[c].nunique()), int(n[c].isna().sum())] for c in n},
    groups=[list(k) for k in g.groups], count=g.size().tolist(),
    agg={f"{c}/{f}": nul(g[c].agg(f)) for c in n for f in ("mean", "median", "sum", "max", "min")},
    width=pd.cut(v, 4, labels=False, right=False).value_counts().sort_index().tolist(),
    freq=pd.qcut(i["꽃잎 길이"], 3, labels=False).value_counts().sort_index().tolist(),
    std=nul((v - v.mean()) / v.std(ddof=0)), unit=nul(w), onehot={k: one[k].tolist() for k in one},
    kde=gaussian_kde(v.dropna())(np.linspace(2000, 7000, 101)).tolist(),
    silhouette=silhouette_samples(Z, i["품종"]).tolist(),
    half=half.tolist(), roc=[[a.tolist() for a in roc_curve(i["품종"] == c, half[:, k], drop_intermediate=False)[:2]] for k, c in enumerate(sorted(set(i["품종"])))],
    importance=dict(zip(sx.columns, pi.importances_mean.tolist())), base=lin.score(sx, s["시험 점수"]))
(here / "reference.json").write_text(json.dumps(out))
