# 데이터 스튜디오

둥근 위젯을 선으로 이어 데이터를 분석하는 웹 도구입니다. 설치와 로그인이 없고, 모든 계산은 브라우저 안에서 이루어집니다.

## 실행

```bash
npm install
npm run dev      # 개발 서버
npm test         # 계산과 엔진 시험
npm run build    # dist/에 배포용 파일 생성
```

`main`에 올리면 `.github/workflows/pages.yml`이 시험과 빌드를 거쳐 https://imuzikr.github.io/data/ 에 배포합니다. 저장소 Settings > Pages의 Source는 "GitHub Actions"로 둡니다.
`dist/`는 정적 파일이라 GitHub Pages, Cloudflare Pages, Netlify 어디에나 그대로 올릴 수 있습니다.
브라우저로 눌러 보는 시험은 `tests/e2e.mjs` 첫머리의 설명을 따르세요.

## 위젯 39개

| 분류 | 위젯 |
| --- | --- |
| 데이터 | 파일(CSV, TSV, xlsx), 예제 데이터, 데이터 표, 열 통계, 데이터 저장 |
| 변환 | 열 선택, 행 선택, 데이터 샘플러, 데이터 합치기(옆으로, 아래로), 묶어서 계산, 계산 열 만들기, 결측치 처리, 범주를 숫자로, 구간 나누기, 주성분 분석 |
| 시각화 | 산점도, 막대그래프, 꺾은선그래프, 분포, 상자 그림, 바이올린 그림, 히트맵, 상관관계, 실루엣 그림, 트리 보기 |
| 모델 | 결정 트리, 랜덤 포레스트, k-최근접 이웃, 나이브 베이즈, 로지스틱 회귀, 선형 회귀, SVM, 신경망, k-평균 군집화 |
| 평가 | 모델 평가, 예측, 혼동 행렬, ROC 곡선, 속성 중요도 |

## 캔버스 조작

| 하고 싶은 일 | 방법 |
| --- | --- |
| 여러 위젯 고르기 | 빈 곳을 끌어 상자로 감싸기, 또는 Ctrl을 누른 채 하나씩 누르기 |
| 위젯 메뉴 | 위젯을 오른쪽 클릭하거나 길게 누르기(열기, 이름 변경, 복제, 연결 끊기, 제거) |
| 이름 | 같은 위젯을 여러 개 놓으면 뒤에 (1), (2)가 붙어요. 이름을 바꾸면 그 이름을 써요 |
| 화면 옮기기 | 터치패드 두 손가락 또는 휠, 마우스 오른쪽 버튼을 누른 채 끌기, 왼쪽 아래 이동 도구 |
| 확대·축소 | Ctrl+휠, 터치패드 두 손가락 벌리기, 왼쪽 아래 단추 |

## 구조

```
src/core      표(열 단위 저장), 파일 읽기, 통계, 나누기·합치기·채우기, 묶어서 계산, 구간과 숫자로 바꾸기, 계산식 읽기
src/ml        부호화, 모델 8종, k-평균, 주성분 분석, 평가 지표
src/engine    위젯 목록과 연결 규칙, 바뀐 곳만 다시 계산하는 엔진(Web Worker)
src/widgets   위젯 창의 화면
src/ui        캔버스, 위젯 상자, 창
src/widget-kit 위젯 그림(위젯 키트 v4). 같은 이름의 파일로 덮어쓰면 그림이 바뀝니다. 키트에 없던 그림 열두 개는 tools/draw_widgets.py로 그렸습니다
src/store.ts  작업 상태, 되돌리기, 저장
```

새 위젯을 더하려면 `src/engine/widgets.ts`에 이름과 입출력을, `src/engine/run.ts`에 계산을, `src/widgets/index.ts`에 화면을, `src/ui/icons.tsx`에 그림을 추가합니다.

모델의 정확성은 `tests/make_reference.py`가 만든 scikit-learn 결과와 비교해 확인합니다.

## 데이터와 글꼴 출처

- 붓꽃, 와인: UCI Machine Learning Repository, CC BY 4.0 (열 이름을 한국어로 옮김)
- 펭귄: palmerpenguins, CC0 (열 이름과 범주를 한국어로 옮김)
- 공부 시간과 점수: 수업용으로 만든 가상 데이터
- 글꼴: Pretendard, SIL Open Font License 1.1 (전문: `public/fonts/LICENSE.txt`)

이 프로젝트는 Orange Data Mining의 공식 제품이 아니며, 그 코드나 그림을 포함하지 않습니다.
