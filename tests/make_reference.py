"""scikit-learn으로 기준값을 만든다. 실행: python3 tests/make_reference.py"""
import json, pathlib
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.compose import make_column_transformer
from sklearn.linear_model import Lasso, LinearRegression, LogisticRegression, Ridge
from sklearn.metrics import (accuracy_score, f1_score, matthews_corrcoef, precision_score,
                             recall_score, roc_auc_score, silhouette_score)
from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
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
d = load("penguins").select_dtypes("number")
out["corr"] = {m: d.corr(m).values.tolist() for m in ("pearson", "spearman")}
(here / "reference.json").write_text(json.dumps(out))
