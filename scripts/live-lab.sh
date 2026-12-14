#!/usr/bin/env bash
set -euo pipefail
umask 077

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
mode=${1:-}
host=${2:-}
data_dir=${ST_LAB_DATA_DIR:-"$HOME/signage-live-lab/data"}
if [[ ! $mode =~ ^(init|run)$ || ! $host =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]]; then
  printf 'Usage: bash scripts/live-lab.sh {init|run} LAN_IPV4\n' >&2
  exit 2
fi
if [[ $(node -p "require('node:net').isIPv4(process.argv[1])" "$host") != true ]]; then
  printf 'Use a valid LAN IPv4 address.\n' >&2
  exit 2
fi

tls=${ST_LAB_TLS_DIR:-"$data_dir/tls"}
mkdir -p -- "$tls"
valid_certificate() {
  [[ -s $tls/cert.pem && -s $tls/key.pem && -s $tls/lab-ca.pem ]] &&
    openssl verify -CAfile "$tls/lab-ca.pem" -verify_ip "$host" "$tls/cert.pem" >/dev/null 2>&1 &&
    openssl x509 -in "$tls/cert.pem" -noout -checkend 86400 >/dev/null
}

if [[ $mode == init ]]; then
  if [[ ! -s $tls/lab-ca.pem || ! -s $tls/lab-ca.key ]]; then
    if [[ -e $tls/lab-ca.pem || -e $tls/lab-ca.key ]]; then
      printf 'The lab CA is incomplete. Restore its matching certificate and key or configure a new lab data directory.\n' >&2
      exit 1
    fi
    openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 365 \
      -subj '/CN=ScreenTinker Mobile Lab CA' \
      -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' \
      -addext 'keyUsage=critical,keyCertSign,cRLSign' \
      -keyout "$tls/lab-ca.key" -out "$tls/lab-ca.pem"
  fi
  if ! valid_certificate; then
    openssl req -new -newkey rsa:2048 -nodes -subj "/CN=$host" \
      -keyout "$tls/key.pem" -out "$tls/server.csr"
    openssl x509 -req -sha256 -days 30 -in "$tls/server.csr" -out "$tls/cert.pem" \
      -CA "$tls/lab-ca.pem" -CAkey "$tls/lab-ca.key" -CAcreateserial \
      -extfile <(printf 'subjectAltName=IP:%s,IP:127.0.0.1,DNS:localhost\nextendedKeyUsage=serverAuth\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\n' "$host")
  fi
  printf 'Public lab CA certificate: %s/lab-ca.pem\n' "$tls"
  exit 0
fi

if ! valid_certificate; then
  printf 'Run init for this LAN address before starting the lab.\n' >&2
  exit 1
fi

export SELF_HOSTED=true DATA_DIR="$data_dir"
export SSL_CERT="$tls/cert.pem" SSL_KEY="$tls/key.pem"
export TMPDIR="$data_dir/tmp"
mkdir -p -- "$TMPDIR"
export HTTPS_PORT="${ST_LAB_HTTPS_PORT:-3443}" APP_URL="https://$host:${ST_LAB_HTTPS_PORT:-3443}"
export ST_DISABLE_HTTP_REDIRECT=1 ST_DISABLE_GHCR_POLL=1 ST_SQLITE_DRIVER=node
export ST_LIVE_BROADCAST_MOCK="${ST_LIVE_BROADCAST_MOCK:-1}" ST_LIVE_BROADCAST_STATS_SECONDS="${ST_LIVE_BROADCAST_STATS_SECONDS:-15}"
export ST_LIVE_BROADCAST_LOCAL_RTC="${ST_LIVE_BROADCAST_LOCAL_RTC:-1}"
cd -- "$repo/server"
exec node server.js
