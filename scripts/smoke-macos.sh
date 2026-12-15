#!/usr/bin/env bash
# Launch a disposable copy on a fresh GitHub-hosted Mac. Do not run on an
# operator's machine, where starting Switchboard could open their profile.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_OS:-}" == macOS && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
[[ "$(uname -s)" == Darwin ]]
db="$HOME/Library/Application Support/io.github.dylanopet.switchboard/switchboard.sqlite3"
if [[ -e "$db" ]]; then
  echo "Expected a fresh user account for the startup check."
  exit 1
fi

bundle="src-tauri/target/release/bundle/macos/Switchboard Desktop.app"
copy="$(mktemp -d "$RUNNER_TEMP/switchboard.XXXXXX")/Switchboard Desktop.app"
ditto "$bundle" "$copy"
# An ad hoc signature lets the test copy run on Apple silicon. It does not
# establish a publisher identity, notarize the app or change the release build.
codesign --force --sign - --timestamp=none "$copy"
codesign --verify --strict "$copy"
binary=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$copy/Contents/Info.plist")
"$copy/Contents/MacOS/$binary" >"$RUNNER_TEMP/switchboard-startup.log" 2>&1 &
child=$!
cleanup() {
  kill -TERM "$child" 2>/dev/null || true
  wait "$child" 2>/dev/null || true
}
trap cleanup EXIT

for ((attempt=0;attempt<40;attempt++)); do
  if ! kill -0 "$child" 2>/dev/null; then
    echo "Switchboard exited before native startup completed."
    exit 1
  fi
  if [[ -s "$db" ]] && [[ "$(sqlite3 -readonly "$db" 'SELECT count(*) FROM calls;' 2>/dev/null)" == 0 ]]; then
    sleep 3
    kill -0 "$child"
    [[ "$(sqlite3 -readonly "$db" 'SELECT (SELECT count(*) FROM calls) + (SELECT count(*) FROM prefs);')" == 0 ]]
    echo "Native macOS startup passed. The fresh profile has no calls or saved settings."
    exit 0
  fi
  sleep 1
done
echo "Timed out waiting for Switchboard to initialize its local database."
exit 1
