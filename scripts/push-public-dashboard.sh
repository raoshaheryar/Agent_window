#!/usr/bin/env bash
# Publishes only the freshly validated dashboard files.
# The token is read from the environment and is not written to the log, the remote URL, or the site.
set -euo pipefail
set +x
unset GIT_TRACE GIT_TRACE_PACKET GIT_TRACE_PERFORMANCE GIT_CURL_VERBOSE GIT_DEBUG GIT_DEBUG_LOOKUP GIT_TRANSLOOP_DEBUG

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Validation rebuilds reports/public/site. A stale folder cannot be published.
node scripts/publish-dashboard.mjs

if [ -z "${REPORTS_REPO_TOKEN:-}" ]; then
  echo "REPORTS_REPO_TOKEN is not set."
  exit 1
fi

if [ -z "${GITHUB_REPOSITORY_OWNER:-}" ]; then
  echo "GITHUB_REPOSITORY_OWNER is not set."
  exit 1
fi

if ! [[ "$GITHUB_REPOSITORY_OWNER" =~ ^[A-Za-z0-9_.-]+$ ]]; then
  echo "Repository owner is not a safe name."
  exit 1
fi

WORK="$(mktemp -d)"
ASKPASS="$(mktemp)"
cleanup() {
  rm -f "$ASKPASS"
  rm -rf "$WORK"
}
trap cleanup EXIT

cat > "$ASKPASS" << 'EOF'
#!/bin/sh
case "$1" in
  *Username*) printf '%s\n' "x-access-token" ;;
  *) printf '%s\n' "$REPORTS_REPO_TOKEN" ;;
esac
EOF
chmod 700 "$ASKPASS"

export GIT_ASKPASS="$ASKPASS"
export GIT_TERMINAL_PROMPT=0
export GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL=/dev/null
export GCM_INTERACTIVE=Never

REMOTE="https://github.com/${GITHUB_REPOSITORY_OWNER}/AgentDesk-Automation-Report.git"
git -c credential.helper= clone --depth 1 "$REMOTE" "$WORK"
cd "$WORK"

if git -c credential.helper= ls-remote --exit-code --heads origin gh-pages >/dev/null 2>&1; then
  git -c credential.helper= fetch --depth 1 origin gh-pages
  git switch -C gh-pages FETCH_HEAD
else
  git switch --orphan gh-pages
fi

find . -mindepth 1 -maxdepth 1 ! -name '.git' -exec rm -rf {} +
node "$ROOT/scripts/publish-dashboard.mjs" --stage "$WORK"

while IFS= read -r -d '' found; do
  name="${found#./}"
  case "$name" in
    index.html|styles.css|README.md|.nojekyll) ;;
    *)
      echo "Refusing to publish an unexpected file."
      exit 1
      ;;
  esac
done < <(find . -P -mindepth 1 -maxdepth 1 ! -name '.git' -print0)

if [ -n "$(find . -P -mindepth 1 -maxdepth 1 ! -name '.git' ! -type f -print)" ]; then
  echo "Refusing to publish a link, directory, or special file."
  exit 1
fi

git add -- index.html styles.css README.md .nojekyll
while IFS= read -r line; do
  [ -n "$line" ] || continue
  path="${line:3}"
  case "$path" in
    index.html|styles.css|README.md|.nojekyll) ;;
    *)
      echo "Refusing to publish an unexpected file."
      exit 1
      ;;
  esac
done < <(git status --porcelain)

if [ -z "$(git status --porcelain)" ]; then
  echo "The public dashboard is already current."
  exit 0
fi

git -c credential.helper= \
  -c core.hooksPath=/dev/null \
  -c user.name="github-actions[bot]" \
  -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
  commit -m "Publish sanitized automation dashboard"

git -c credential.helper= push origin HEAD:gh-pages
echo "Sanitized dashboard published to the gh-pages branch."
