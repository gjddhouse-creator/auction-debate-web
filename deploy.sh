#!/usr/bin/env bash
# auction-debate-web 배포 스크립트
#   사용법: bash deploy.sh            (기본: gjddhouse-creator/auction-debate-web, main 브랜치)
# 리포지토리가 이미 만들어져 있고, 픽클 GitHub 연결이 그 리포에 접근할 수 있어야 합니다.
set -euo pipefail

OWNER="${OWNER:-gjddhouse-creator}"
REPO="${REPO:-auction-debate-web}"
DIR="$(cd "$(dirname "$0")" && pwd)"
BRANCH="main"

cd "$DIR"
if [ ! -d .git ]; then
  git init -q -b "$BRANCH"
fi
git add -A
git -c user.name="Pickle" -c user.email="pickle@users.noreply.github.com" \
    commit -qm "경매 AI 토론방 웹 ${1:-update}" || echo "변경 없음"
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$OWNER/$REPO.git"
git push -u origin "$BRANCH"

echo "--- GitHub Pages 활성화 시도"
gh api -X POST "repos/$OWNER/$REPO/pages" \
   -f "source[branch]=$BRANCH" -f "source[path]=/" 2>&1 | head -5 || true
gh api "repos/$OWNER/$REPO/pages" --jq '.html_url,.status' 2>&1 | head -5 || true
echo
echo "공개 주소: https://$OWNER.github.io/$REPO/"
