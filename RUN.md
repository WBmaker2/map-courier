# 지도 배달부 — 실행 안내

## 플레이

```sh
ga serve .
```

출력된 `http://127.0.0.1:<port>/game/index.html`을 엽니다. `?lang=en`으로 영어 화면, `?day=4`로 4일차, `?seed=101`로 고정 시드를 쓸 수 있습니다. 6일차까지 플레이하면 축제 결말이 열립니다.

## 조작

- 지도 아래 **길 카드**를 누르거나 지도 위의 길을 누릅니다.
- 지도 오른쪽 아래 **↺ / ↻**로 90°씩 돌립니다. 방위가 맞으면 `방향 맞음`이 됩니다.
- 손님 집에 도착하면 지도 위 **빨간 도장**으로 배달합니다.
- **기호**로 범례, **거리**로 축척을 언제든 볼 수 있습니다.
- 키보드: `Tab`으로 이동, `Enter`/`Space`로 선택, `R`로 지도 돌리기, `Shift+R`로 반대로 돌리기, `Esc`로 닫기.
- 상단의 `EN`/`한`으로 언어를 바꿉니다. 진행 상태는 유지됩니다.
- 메뉴에서 자전거 꾸미기, 날짜 고르기, 배달 신문, 소리·배달 타이밍 자동·저장 지우기·업데이트 내역을 이용합니다.
- 같은 날을 다시 배달하면 내 최고 경로가 옅은 파란 고스트 선으로 보입니다.

## 검증

```sh
ga validate .
ga verify . --only onboarding,copy,i18n,ux,notext,life,world
ga verify . --only art,anim,difficulty,env,mastery   # 릴리스 전 남은 진단
ga spec-check . --lint
ga assets check .
```

## 메모

- 이 빌드는 1~6일차와 축제 결말까지 들어 있는 세로 슬라이스입니다.
- 학습 주장은 아직 측정 전이라 `claims.knowledge: false`입니다. 규칙 출처와 경계는 `design/knowledge.json`에 있습니다.
- 배포 전에는 `docs/UPDATELOG.md`와 `game/updates.js`를 함께 갱신합니다.
