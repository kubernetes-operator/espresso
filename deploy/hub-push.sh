#!/bin/bash
# 이미 빌드한 이미지(deploy/images.sh)를 Docker Hub 이름으로 다시 태그하고 push
#   사전 조건: 사용자가 직접 `docker login -u <Docker Hub 사용자>` (액세스 토큰) 완료
#   사용:  HUB_NS=<Docker Hub 사용자 또는 조직> deploy/hub-push.sh [--push]
#          --push 없이 실행하면 태그만 붙이고 무엇을 올릴지 보여 줌 (외부 저장소 쓰기는 확인 후 --push)
#   이름:  HUB_MODE=multi (기본) → <ns>/cafedelyon-{auth,core,settlement,web}:<태그>   (저장소 4개)
#          HUB_MODE=single       → <ns>/cafedelyon:{auth,core,settlement,web}-<태그>   (저장소 1개 — 무료 플랜 비공개 1개에 맞춤)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
: "${HUB_NS:?HUB_NS=<Docker Hub 사용자 또는 조직> 을 지정하세요}"
SRC_REG="${REGISTRY:-registry.local.cloud:5000}"
SRC_REPO="${IMAGE_REPO:-cafedelyon}"
TAG="${TAG:-$(git -C "$ROOT" rev-parse --short=7 HEAD)}"
MODE="${HUB_MODE:-multi}"
targets=()
for svc in auth core settlement web; do
  src="$SRC_REG/$SRC_REPO/$svc:$TAG"
  docker image inspect "$src" >/dev/null 2>&1 || { echo "없음: $src — 먼저 deploy/images.sh 로 빌드하세요"; exit 1; }
  if [ "$MODE" = "single" ]; then dst="docker.io/$HUB_NS/cafedelyon:$svc-$TAG"; else dst="docker.io/$HUB_NS/cafedelyon-$svc:$TAG"; fi
  docker tag "$src" "$dst"
  targets+=("$dst")
done
printf '태그 완료:\n'; printf '  %s\n' "${targets[@]}"
if [ "${1:-}" = "--push" ]; then
  for t in "${targets[@]}"; do docker push -q "$t"; done
  echo "Docker Hub push 완료"
else
  echo "올리려면 같은 명령에 --push 를 붙여 다시 실행하세요. (저장소가 없으면 push 시 '기본 공개 범위'로 자동 생성되므로, 먼저 비공개로 만들어 두세요)"
fi
