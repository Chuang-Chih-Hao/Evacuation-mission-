#!/usr/bin/env bash
# Opt-in release verification; runs only in a build for an already-live commit.
set -euo pipefail
sandbox_dir=$(mktemp -d)
trap 'rm -rf "$sandbox_dir"' EXIT
env -u TEACHER_KEY python3 -m venv "$sandbox_dir/py"
env -u TEACHER_KEY "$sandbox_dir/py/bin/python" -m pip --disable-pip-version-check --quiet install playwright==1.56.0
if [[ -z "${CHROMIUM_PATH:-}" ]]; then
  chrome_archive="$sandbox_dir/chrome.zip"
  env -u TEACHER_KEY curl --fail --silent --show-error --location --retry 2 --max-time 150 \
    https://storage.googleapis.com/chrome-for-testing-public/142.0.7444.175/linux64/chrome-headless-shell-linux64.zip -o "$chrome_archive"
  unzip -q "$chrome_archive" -d "$sandbox_dir"
  export CHROMIUM_PATH="$sandbox_dir/chrome-headless-shell-linux64/chrome-headless-shell"
fi
export GAME_URL=https://evacuation-mission.onrender.com
if [[ "${VERIFY_PUBLIC_BROWSER:-}" == "distributed" ]]; then
  "$sandbox_dir/py/bin/python" scripts/public-classroom.py
else
  "$sandbox_dir/py/bin/python" scripts/browser-smoke.py
fi
