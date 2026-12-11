#!/usr/bin/env bash
set -euo pipefail
ref=refs/heads/upstream
if git worktree list --porcelain | grep -Fx "branch $ref" >/dev/null; then
  echo "Switch the worktree holding upstream to another branch first." >&2
  exit 1
fi
git fetch --no-tags upstream +refs/heads/main:refs/remotes/upstream/main
target=$(git rev-parse refs/remotes/upstream/main)
remote=$(git ls-remote --heads origin "$ref")
remote=${remote%%[[:space:]]*}
local_tip=$(git rev-parse --verify --quiet "$ref" || true)
if [[ -n "$remote" ]]; then
  git fetch --no-tags origin "$ref"
  test "$(git rev-parse FETCH_HEAD)" = "$remote"
fi
for old in "$local_tip" "$remote"; do
  if [[ -n "$old" ]] && ! git merge-base --is-ancestor "$old" "$target"; then
    git update-ref "refs/backup/upstream/$old" "$old"
    echo "Preserved refs/backup/upstream/$old"
  fi
done
if [[ "$remote" != "$target" ]]; then
  git push --force-with-lease="$ref:$remote" origin "$target:$ref"
fi
git update-ref "$ref" "$target" "$local_tip"
for source in "origin $ref" "upstream refs/heads/main"; do
  read -r host branch <<< "$source"
  result=$(git ls-remote --heads "$host" "$branch")
  test "${result%%[[:space:]]*}" = "$target"
done
git rev-parse "$ref"
