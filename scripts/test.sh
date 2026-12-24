#!/usr/bin/env bash
# Builds the Rust tests once, then runs every suite at the same time.
set -uo pipefail
cd "$(dirname "$0")/.."
logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT
if ! cargo test --workspace --no-run --message-format=short >"$logs/build" 2>&1; then
  grep -E "^error|: error" "$logs/build"
  exit 1
fi
grep -oE '\(target[^)]+\)' "$logs/build" | tr -d '()' | tr '\\' '/' | sort -u >"$logs/suites"
while read -r suite; do
  name=$(basename "$suite" .exe)
  # Suites that need files find them from CARGO_MANIFEST_DIR, so the folder does not matter.
  ("./$suite" >"$logs/$name.out" 2>&1; echo $? >"$logs/$name.code") &
done <"$logs/suites"
wait
status=0
for code in "$logs"/*.code; do
  if [ "$(cat "$code")" != 0 ]; then
    status=1
    echo "FAILED: $(basename "$code" .code)"
    grep -vE '\.\.\. ok$' "${code%.code}.out"
  fi
done
cat "$logs"/*.out | awk '/^test result/ { passed += $4; failed += $6 } END { print passed " passed, " failed " failed" }'
exit $status
