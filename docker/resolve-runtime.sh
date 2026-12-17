#!/usr/bin/env bash
# Resolve once for both platform builds. Accept only fixed repositories and
# stable version numbers before writing to the Actions environment.
set -euo pipefail
pin() {
  local ref="${LIBRARY_PREFIX:-}$1" digest
  digest=$(docker buildx imagetools inspect "$ref" --format '{{.Manifest.Digest}}')
  [[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]] || return 1
  printf '%s@%s\n' "$ref" "$digest"
}
version() {
  docker buildx imagetools inspect "$1" --format '{{json .Image}}' |
    jq -er --arg key "$2" '.["linux/amd64"].config.Env[] | select(startswith($key+"=")) | split("=")[1]'
}
apache=$(pin php:apache)
fpm=$(pin php:fpm)
php=$(version "$apache" PHP_VERSION)
[[ "$php" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$php" == "$(version "$fpm" PHP_VERSION)" ]]
caddy=$(pin caddy:alpine)
cv=$(version "$caddy" CADDY_VERSION)
[[ "$cv" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
python=$(pin python:3-alpine)
url=https://downloads.apache.org/httpd
httpd=$(curl -fsSL --retry 3 "$url/" | grep -Eo 'httpd-2\.4\.[0-9]+\.tar\.bz2' |
  cut -d- -f2 | sed 's/\.tar\.bz2$//' | sort -Vu | tail -1)
[[ "$httpd" =~ ^2\.4\.[0-9]+$ ]]
sha=$(curl -fsSL --retry 3 "$url/httpd-$httpd.tar.bz2.sha256" | awk 'NR==1{print $1}')
[[ "$sha" =~ ^[0-9a-f]{64}$ ]]
# v2 is the standalone CLI used by the CORS worker.
mf=$(npm view miniflare@2 version --json | jq -er 'if type=="array" then .[-1] else . end')
[[ "$mf" =~ ^2\.[0-9]+\.[0-9]+$ ]]
printf 'PHP_APACHE=%s\nPHP_FPM=%s\nPHP_EXPECTED=%s\n' "$apache" "$fpm" "$php"
printf 'CADDY_IMAGE=%s\nCADDY_EXPECTED=%s\nPYTHON_IMAGE=%s\n' "$caddy" "$cv" "$python"
printf 'HTTPD_VERSION=%s\nHTTPD_SHA256=%s\nMINIFLARE_VERSION=%s\n' "$httpd" "$sha" "$mf"
