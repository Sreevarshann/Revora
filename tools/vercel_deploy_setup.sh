#!/usr/bin/env bash
# Revora · preparation for the Vercel Services deployment (docs/VERCEL_DEPLOYMENT.md).
#
#   tools/vercel_deploy_setup.sh key
#       Generates the deployment identity's key pair on this machine; nothing is sent anywhere.
#       ~/.revora/keys/revora_api_vercel_svc.p8 (PKCS#8, AES-256-CBC encrypted, mode 600) and .pub;
#       the random passphrase goes to the macOS Keychain (service revora-snowflake-key, account
#       revora-api-vercel-svc). Writes the filled script 013 to ~/.revora/013_revora_api_vercel_svc.sql
#       and copies it to the clipboard. Refuses to overwrite an existing key.
#
#   tools/vercel_deploy_setup.sh env <https-site-url>
#       Stores every Production environment variable in the linked Vercel project with
#       `vercel env add --force`, values on stdin (never in argv, never printed). Secrets are
#       stored as Sensitive. Needs `npx vercel login` and `npx vercel link` in the repository root
#       first. Reads the Snowflake account, OIDC and Supabase settings from backend/.env (the same
#       Supabase project as local development), the key from step `key`, and generates the proxy
#       shared secret. The local development key is never read or uploaded.
#
#   tools/vercel_deploy_setup.sh names
#       Lists the variable names `env` sets, without values.
set -euo pipefail
umask 077

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMPLATE="$ROOT/snowflake/admin/013_revora_api_vercel_service_user.sql"
KEY_DIR="${REVORA_KEY_DIR:-$HOME/.revora/keys}"
KEY="$KEY_DIR/revora_api_vercel_svc.p8"
OUT_SQL="${REVORA_FILLED_SQL:-$HOME/.revora/013_revora_api_vercel_svc.sql}"
ENV_FILE="$ROOT/backend/.env"
KEYCHAIN_SERVICE="revora-snowflake-key"
KEYCHAIN_ACCOUNT="${REVORA_KEYCHAIN_ACCOUNT:-revora-api-vercel-svc}"
LINK_FILE="${REVORA_VERCEL_LINK_FILE:-$ROOT/.vercel/project.json}"
VERCEL="${VERCEL_CLI:-npx -y vercel@latest}"

PLAIN_NAMES=(REVORA_ENV REVORA_DATA_SOURCE REVORA_SNOWFLAKE_ACCOUNT REVORA_SNOWFLAKE_USER REVORA_SNOWFLAKE_ROLE
  REVORA_SNOWFLAKE_WAREHOUSE REVORA_SNOWFLAKE_DATABASE REVORA_AUTH_MODE REVORA_OIDC_ISSUER REVORA_OIDC_AUDIENCE
  REVORA_OIDC_JWKS_URL REVORA_OIDC_ALGORITHMS REVORA_ANONYMOUS_ACCESS REVORA_SUPABASE_URL
  REVORA_SUPABASE_PUBLISHABLE_KEY REVORA_CORS_ORIGINS REVORA_QUERY_CACHE_SECONDS REVORA_RATE_LIMIT_IP_PER_MINUTE
  REVORA_RATE_LIMIT_IP_BURST SUPABASE_URL
  SUPABASE_PUBLISHABLE_KEY REVORA_SITE_URL)
SECRET_NAMES=(REVORA_SNOWFLAKE_PRIVATE_KEY REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE REVORA_PROXY_SHARED_SECRET)

die() { echo "$*" >&2; exit 2; }

step_key() {
  for f in "$KEY" "${KEY%.p8}.pub"; do
    [[ -e "$f" ]] && die "refusing: $f already exists (existing keys are never overwritten)"
  done
  grep -q "<PASTE_VERCEL_PUBLIC_KEY_BODY>" "$TEMPLATE" || die "template placeholder not found"
  command -v security >/dev/null 2>&1 || die "the macOS Keychain (security) is required for the passphrase"
  mkdir -p "$KEY_DIR" "$(dirname "$OUT_SQL")"
  chmod 700 "$KEY_DIR"
  local pass body fp
  pass="$(openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-40)"
  REVORA_KEY_PASSPHRASE="$pass" bash -c '
    set -euo pipefail
    openssl genrsa 2048 2>/dev/null \
      | openssl pkcs8 -topk8 -v2 aes-256-cbc -inform PEM -passout env:REVORA_KEY_PASSPHRASE -out "$0"
    openssl rsa -in "$0" -passin env:REVORA_KEY_PASSPHRASE -pubout -out "$1" 2>/dev/null' "$KEY" "${KEY%.p8}.pub"
  chmod 600 "$KEY"
  chmod 644 "${KEY%.p8}.pub"
  # `security -i` reads the command from stdin, so the passphrase never appears in argv.
  printf 'add-generic-password -U -a %s -s %s -w %s\n' "$KEYCHAIN_ACCOUNT" "$KEYCHAIN_SERVICE" "$pass" | security -i >/dev/null
  unset pass
  body="$(grep -v "PUBLIC KEY" "${KEY%.p8}.pub" | tr -d '\n')"
  [[ "$body" =~ ^[A-Za-z0-9+/=]+$ ]] || die "unexpected public key format"
  sed -e "s|<PASTE_VERCEL_PUBLIC_KEY_BODY>|$body|" "$TEMPLATE" > "$OUT_SQL"
  chmod 600 "$OUT_SQL"
  local copied="not copied to the clipboard"
  if [[ -z "${REVORA_NO_CLIPBOARD:-}" ]] && command -v pbcopy >/dev/null 2>&1; then
    pbcopy < "$OUT_SQL"
    copied="copied to the clipboard"
  fi
  fp="SHA256:$(openssl rsa -pubin -in "${KEY%.p8}.pub" -outform DER 2>/dev/null | openssl dgst -sha256 -binary | openssl enc -base64)"
  cat <<OUT
Done. Nothing was sent to Snowflake or Vercel.
  key          $KEY (encrypted, mode 600)
  fingerprint  $fp
  passphrase   macOS Keychain ($KEYCHAIN_SERVICE / $KEYCHAIN_ACCOUNT)
  script 013   $OUT_SQL ($copied)
Next: paste into a new Snowsight worksheet and Run All. RSA_PUBLIC_KEY_FP must equal the fingerprint.
OUT
}

env_value() {  # env_value NAME -> the value of NAME in backend/.env (first match), or fails
  local line
  line="$(grep -E "^$1=" "$ENV_FILE" | head -1)" || die "$1 is missing from backend/.env"
  line="${line#*=}"; line="${line%\"}"; line="${line#\"}"; line="${line%\'}"; line="${line#\'}"
  [[ -n "$line" ]] || die "$1 is empty in backend/.env"
  printf '%s' "$line"
}

put() {  # put NAME sensitive|plain  (value on stdin)
  local flag="--no-sensitive"
  [[ "$2" == sensitive ]] && flag="--sensitive"
  # shellcheck disable=SC2086
  $VERCEL env add "$1" --environment production --force $flag --yes >/dev/null || die "vercel env add $1 failed"
  echo "  set $1 ($2)"
}

step_env() {
  local site="${1:-}"
  [[ "$site" =~ ^https://[a-z0-9.-]+$ ]] || die "usage: $0 env https://<project>.vercel.app   (no trailing slash)"
  [[ -f "$KEY" ]] || die "run '$0 key' and script 013 first"
  [[ -f "$LINK_FILE" ]] || die "run 'npx vercel login' and 'npx vercel link' in $ROOT first"
  local account issuer jwks sburl sbkey
  account="$(env_value REVORA_SNOWFLAKE_ACCOUNT)"; issuer="$(env_value REVORA_OIDC_ISSUER)"
  jwks="$(env_value REVORA_OIDC_JWKS_URL)"; sburl="$(env_value REVORA_SUPABASE_URL)"
  sbkey="$(env_value REVORA_SUPABASE_PUBLISHABLE_KEY)"
  [[ "$sbkey" == sb_secret_* ]] && die "REVORA_SUPABASE_PUBLISHABLE_KEY holds a secret key"
  # Everything is read and checked before the first variable is written, so a missing input
  # never leaves the project half configured.
  local keyb64 pass
  keyb64="$(base64 < "$KEY" | tr -d '\n')"
  pass="$(security find-generic-password -a "$KEYCHAIN_ACCOUNT" -s "$KEYCHAIN_SERVICE" -w 2>/dev/null | tr -d '\n')" \
    || die "the key passphrase is not in the Keychain ($KEYCHAIN_SERVICE / $KEYCHAIN_ACCOUNT)"
  [[ -n "$keyb64" && -n "$pass" ]] || die "the key or its passphrase is empty"
  REVORA_KEY_PASSPHRASE="$pass" openssl pkey -in "$KEY" -passin env:REVORA_KEY_PASSPHRASE -noout 2>/dev/null \
    || die "the Keychain passphrase does not open $KEY"
  echo "Setting Production variables on the linked Vercel project:"
  printf '%s' production | put REVORA_ENV plain
  printf '%s' snowflake | put REVORA_DATA_SOURCE plain
  printf '%s' "$account" | put REVORA_SNOWFLAKE_ACCOUNT plain
  printf '%s' REVORA_API_VERCEL_SVC | put REVORA_SNOWFLAKE_USER plain
  printf '%s' REVORA_API_READER | put REVORA_SNOWFLAKE_ROLE plain
  printf '%s' REVORA_DEV_WH | put REVORA_SNOWFLAKE_WAREHOUSE plain
  printf '%s' REVORA_DB | put REVORA_SNOWFLAKE_DATABASE plain
  printf '%s' oidc | put REVORA_AUTH_MODE plain
  printf '%s' "$issuer" | put REVORA_OIDC_ISSUER plain
  printf '%s' authenticated | put REVORA_OIDC_AUDIENCE plain
  printf '%s' "$jwks" | put REVORA_OIDC_JWKS_URL plain
  printf '%s' '["ES256","RS256"]' | put REVORA_OIDC_ALGORITHMS plain
  printf '%s' viewer | put REVORA_ANONYMOUS_ACCESS plain
  printf '%s' "$sburl" | put REVORA_SUPABASE_URL plain
  printf '%s' "$sbkey" | put REVORA_SUPABASE_PUBLISHABLE_KEY plain
  printf '["%s"]' "$site" | put REVORA_CORS_ORIGINS plain
  printf '%s' 300 | put REVORA_QUERY_CACHE_SECONDS plain
  printf '%s' 120 | put REVORA_RATE_LIMIT_IP_PER_MINUTE plain
  printf '%s' 60 | put REVORA_RATE_LIMIT_IP_BURST plain
  printf '%s' "$sburl" | put SUPABASE_URL plain
  printf '%s' "$sbkey" | put SUPABASE_PUBLISHABLE_KEY plain
  printf '%s' "$site" | put REVORA_SITE_URL plain
  printf '%s' "$keyb64" | put REVORA_SNOWFLAKE_PRIVATE_KEY sensitive
  printf '%s' "$pass" | put REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE sensitive
  unset keyb64 pass
  openssl rand -hex 32 | tr -d '\n' | put REVORA_PROXY_SHARED_SECRET sensitive
  echo "Done. REVORA_API_URL is not set here: the service binding in vercel.json supplies it."
  echo "Redeploy Production for the variables to take effect."
}

case "${1:-}" in
  key) step_key ;;
  env) step_env "${2:-}" ;;
  names) printf '%s\n' "${PLAIN_NAMES[@]}" "${SECRET_NAMES[@]}" ;;
  *) die "usage: $0 key | env <https-site-url> | names" ;;
esac
