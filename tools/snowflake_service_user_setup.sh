#!/usr/bin/env bash
# Revora · one-command local preparation for the backend's Snowflake service users (script 010).
#
# It creates credentials on this machine; nothing is sent to Snowflake. What it does:
#   1. Generates two RSA-2048 key pairs in ~/.revora/keys (PKCS#8, AES-256-CBC encrypted,
#      mode 600), each with its own random passphrase:
#        revora_api_svc.p8      production (REVORA_API_SVC; uploaded to Render as a secret file)
#        revora_api_dev_svc.p8  local development (REVORA_API_DEV_SVC)
#      It refuses to run if either key already exists (keys are never overwritten).
#   2. Stores the production passphrase in the macOS Keychain (service revora-snowflake-key,
#      account revora-api-svc), passed on stdin, never on a command line. Without the
#      `security` tool it writes ~/.revora/keys/revora_api_svc.passphrase (mode 600) instead.
#   3. Writes a filled copy of snowflake/admin/010_revora_api_readonly_service_user.sql, with
#      both PUBLIC key bodies in place of the placeholders, to ~/.revora/010_revora_api_svc.sql
#      (outside the repository), and copies it to the clipboard when pbcopy exists.
#   4. Writes backend/.env (gitignored, mode 600) for local development with the DEV identity,
#      only if it does not exist; otherwise prints the lines to merge. The development
#      passphrase is written only there, never printed.
#   5. Prints both public-key fingerprints, to compare with RSA_PUBLIC_KEY_FP after 010 runs.
#
# Usage: tools/snowflake_service_user_setup.sh <account-identifier>   (e.g. ORGNAME-ACCOUNTNAME)
# No private key or passphrase enters the repository, a worksheet, the clipboard or a log.
set -euo pipefail
umask 077

ACCOUNT="${1:-}"
if [[ ! "$ACCOUNT" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{2,100}$ ]]; then
  echo "usage: $0 <account-identifier>   (orgname-accountname)" >&2
  exit 2
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMPLATE="$ROOT/snowflake/admin/010_revora_api_readonly_service_user.sql"
KEY_DIR="${REVORA_KEY_DIR:-$HOME/.revora/keys}"
PROD_KEY="$KEY_DIR/revora_api_svc.p8"
DEV_KEY="$KEY_DIR/revora_api_dev_svc.p8"
OUT_SQL="${REVORA_FILLED_SQL:-$HOME/.revora/010_revora_api_svc.sql}"
ENV_FILE="${REVORA_ENV_FILE:-$ROOT/backend/.env}"
KEYCHAIN_SERVICE="revora-snowflake-key"
KEYCHAIN_ACCOUNT="revora-api-svc"

for f in "$PROD_KEY" "${PROD_KEY%.p8}.pub" "$DEV_KEY" "${DEV_KEY%.p8}.pub"; do
  if [[ -e "$f" ]]; then
    echo "refusing: $f already exists (existing keys are never overwritten)" >&2
    exit 3
  fi
done
for ph in "<PASTE_PROD_PUBLIC_KEY_BODY>" "<PASTE_DEV_PUBLIC_KEY_BODY>"; do
  grep -q "$ph" "$TEMPLATE" || { echo "template placeholder $ph not found" >&2; exit 4; }
done

mkdir -p "$KEY_DIR" "$(dirname "$OUT_SQL")"
chmod 700 "$KEY_DIR"

new_passphrase() { openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-40; }

# make_key <path.p8> <passphrase>: encrypted PKCS#8 private key and its .pub; prints the body.
make_key() {
  local key="$1" pub="${1%.p8}.pub" body
  REVORA_KEY_PASSPHRASE="$2" bash -c '
    set -euo pipefail
    openssl genrsa 2048 2>/dev/null \
      | openssl pkcs8 -topk8 -v2 aes-256-cbc -inform PEM -passout env:REVORA_KEY_PASSPHRASE -out "$0"
    openssl rsa -in "$0" -passin env:REVORA_KEY_PASSPHRASE -pubout -out "$1" 2>/dev/null' "$key" "$pub"
  chmod 600 "$key"
  chmod 644 "$pub"
  body="$(grep -v "PUBLIC KEY" "$pub" | tr -d '\n')"
  [[ "$body" =~ ^[A-Za-z0-9+/=]+$ ]] || { echo "unexpected public key format" >&2; exit 5; }
  printf '%s' "$body"
}
fingerprint() {
  echo "SHA256:$(openssl rsa -pubin -in "${1%.p8}.pub" -outform DER 2>/dev/null | openssl dgst -sha256 -binary | openssl enc -base64)"
}

PROD_PASS="$(new_passphrase)"
DEV_PASS="$(new_passphrase)"
PROD_BODY="$(make_key "$PROD_KEY" "$PROD_PASS")"
DEV_BODY="$(make_key "$DEV_KEY" "$DEV_PASS")"

if command -v security >/dev/null 2>&1 && [[ -z "${REVORA_NO_KEYCHAIN:-}" ]]; then
  # `security -i` reads the command from stdin, so the passphrase never appears in argv.
  printf 'add-generic-password -U -a %s -s %s -w %s\n' "$KEYCHAIN_ACCOUNT" "$KEYCHAIN_SERVICE" "$PROD_PASS" \
    | security -i >/dev/null
  PROD_PASS_NOTE="macOS Keychain (service $KEYCHAIN_SERVICE, account $KEYCHAIN_ACCOUNT)"
else
  printf '%s\n' "$PROD_PASS" > "$KEY_DIR/revora_api_svc.passphrase"
  chmod 600 "$KEY_DIR/revora_api_svc.passphrase"
  PROD_PASS_NOTE="$KEY_DIR/revora_api_svc.passphrase (mode 600)"
fi
unset PROD_PASS

sed -e "s|<PASTE_PROD_PUBLIC_KEY_BODY>|$PROD_BODY|" -e "s|<PASTE_DEV_PUBLIC_KEY_BODY>|$DEV_BODY|" \
  "$TEMPLATE" > "$OUT_SQL"
chmod 600 "$OUT_SQL"
if command -v pbcopy >/dev/null 2>&1; then pbcopy < "$OUT_SQL"; COPIED="copied to the clipboard"; else COPIED="not copied (no pbcopy)"; fi

ENV_LINES="REVORA_DATA_SOURCE=snowflake
REVORA_SNOWFLAKE_ACCOUNT=$ACCOUNT
REVORA_SNOWFLAKE_USER=REVORA_API_DEV_SVC
REVORA_SNOWFLAKE_ROLE=REVORA_API_READER
REVORA_SNOWFLAKE_WAREHOUSE=REVORA_DEV_WH
REVORA_SNOWFLAKE_DATABASE=REVORA_DB
REVORA_SNOWFLAKE_PRIVATE_KEY_PATH=$DEV_KEY"
if [[ -e "$ENV_FILE" ]]; then
  ENV_NOTE="$ENV_FILE exists and was NOT changed. Merge these lines into it, plus
REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE (not shown; rotate the development key to obtain one):
$ENV_LINES"
else
  printf '%s\nREVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE=%s\n' "$ENV_LINES" "$DEV_PASS" > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  ENV_NOTE="wrote $ENV_FILE (mode 600, gitignored; development identity)"
fi
unset DEV_PASS

cat <<EOF
Done. Nothing was sent to Snowflake.
  production key   $PROD_KEY (encrypted, mode 600)
                   fingerprint $(fingerprint "$PROD_KEY")
                   passphrase  $PROD_PASS_NOTE
  development key  $DEV_KEY (encrypted, mode 600)
                   fingerprint $(fingerprint "$DEV_KEY")
  script 010       $OUT_SQL ($COPIED)
  backend env      $ENV_NOTE
Next: paste the clipboard into a new Snowsight worksheet and click Run All. RSA_PUBLIC_KEY_FP of
REVORA_API_SVC and REVORA_API_DEV_SVC must equal the fingerprints above.
EOF
