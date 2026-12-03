#!/usr/bin/env bash
set -euo pipefail
: "${GO:=go}"
version=0.2.0-prototype
output="${1:-../beyondrealm-output}"
mkdir -p "$output"
output="$(cd "$output" && pwd)"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
app="$tmp/Beyondrealm_Chronicles"
mkdir -p "$app/game"
cp -a dist/. "$app/game/"
GOTOOLCHAIN=local GO111MODULE=off CGO_ENABLED=0 GOOS=windows GOARCH=amd64 "$GO" build -trimpath -buildvcs=false -ldflags='-s -w' -o "$app/Beyondrealm.exe" tools/launcher/main.go
GOTOOLCHAIN=local GO111MODULE=off CGO_ENABLED=0 GOOS=linux GOARCH=amd64 "$GO" build -trimpath -buildvcs=false -ldflags='-s -w' -o "$app/Beyondrealm-linux-x64" tools/launcher/main.go
printf '@echo off\r\nstart "" "%%~dp0Beyondrealm.exe"\r\n' > "$app/Start-Beyondrealm.bat"
cp docs/PLAY-OFFLINE.txt "$app/PLAY-OFFLINE.txt"
(
  cd "$tmp"
  out="$output/Beyondrealm_Chronicles_v$version.zip"
  rm -f "$out"
  zip -q -9 -r "$out" Beyondrealm_Chronicles
  unzip -tq "$out"
  cd "$output"
  sha256sum "Beyondrealm_Chronicles_v$version.zip" > "Beyondrealm_Chronicles_v$version.sha256"
  stat -c '%s %n' "Beyondrealm_Chronicles_v$version.zip"
)
