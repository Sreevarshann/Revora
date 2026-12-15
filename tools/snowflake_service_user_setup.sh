#!/usr/bin/env bash
# Revora · one-command local preparation for the backend's Snowflake service user (script 010).
#
# RUN ONLY AFTER YOU APPROVE CREATING THE SERVICE CREDENTIAL. It creates a credential on this
# machine; nothing is sent to Snowflake. What it does:
#   1. Generates an RSA-2048 key pair in ~/.revora/keys (PKCS#8, AES-256-CBC encrypted, mode 600),
#      with a random passphrase. It refuses to run if that key already exists (keys are never
#      overwritten; rotate deliberately).
#   2. Writes a filled copy of snowflake/admin/010_revora_api_readonly_service_user.sql, with the
#      PUBLIC key body in place of the placeholder, to ~/.revora/010_revora_api_svc.sql (outside
#      the repository), and copies it to the clipboard when pbcopy exists.
#   3. Writes backend/.env (gitignored, mode 600) for the live backend, only if it does not exist;
#      otherwise prints the lines to merge. The passphrase is written only there, never printed.
#   4. Prints the public-key fingerprint, to compare with RSA_PUBLIC_KEY_FP after script 010 runs.
#
# Usage: tools/snowflake_service_user_setup.sh <account-identifier>   (e.g. ORGNAME-ACCOUNTNAME)
# The private key and passphrase never enter the repository, a worksheet, the clipboard or a log.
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
KEY="$KEY_DIR/revora_api_svc.p8"
PUB="$KEY_DIR/revora_api_svc.pub"
OUT_SQL="${REVORA_FILLED_SQL:-$HOME/.revora/010_revora_api_svc.sql}"
ENV_FILE="${REVORA_ENV_FILE:-$ROOT/backend/.env}"

if [[ -e "$KEY" || -e "$PUB" ]]; then
  echo "refusing: $KEY or its public key already exists (existing keys are never overwritten)" >&2
  exit 3
fi
grep -q "<PASTE_PUBLIC_KEY_BODY>" "$TEMPLATE" || { echo "template placeholder not found" >&2; exit 4; }

mkdir -p "$KEY_DIR" "$(dirname "$OUT_SQL")"
chmod 700 "$KEY_DIR"

PASSPHRASE="$(openssl rand -base64 32 | tr -d '\n/+=' | cut -c1-40)"
export REVORA_KEY_PASSPHRASE="$PASSPHRASE"
openssl genrsa 2048 2>/dev/null \
  | openssl pkcs8 -topk8 -v2 aes-256-cbc -inform PEM -passout env:REVORA_KEY_PASSPHRASE -out "$KEY"
chmod 600 "$KEY"
openssl rsa -in "$KEY" -passin env:REVORA_KEY_PASSPHRASE -pubout -out "$PUB" 2>/dev/null
chmod 644 "$PUB"
unset REVORA_KEY_PASSPHRASE

BODY="$(grep -v "PUBLIC KEY" "$PUB" | tr -d '\n')"
[[ "$BODY" =~ ^[A-Za-z0-9+/=]+$ ]] || { echo "unexpected public key format" >&2; exit 5; }
FP="SHA256:$(openssl rsa -pubin -in "$PUB" -outform DER 2>/dev/null | openssl dgst -sha256 -binary | openssl enc -base64)"

sed "s|<PASTE_PUBLIC_KEY_BODY>|$BODY|" "$TEMPLATE" > "$OUT_SQL"
chmod 600 "$OUT_SQL"
if command -v pbcopy >/dev/null 2>&1; then pbcopy < "$OUT_SQL"; COPIED="copied to the clipboard"; else COPIED="not copied (no pbcopy)"; fi

ENV_LINES="REVORA_DATA_SOURCE=snowflake
REVORA_SNOWFLAKE_ACCOUNT=$ACCOUNT
REVORA_SNOWFLAKE_USER=REVORA_API_SVC
REVORA_SNOWFLAKE_ROLE=REVORA_API_READER
REVORA_SNOWFLAKE_WAREHOUSE=REVORA_DEV_WH
REVORA_SNOWFLAKE_DATABASE=REVORA_DB
REVORA_SNOWFLAKE_PRIVATE_KEY_PATH=$KEY"
if [[ -e "$ENV_FILE" ]]; then
  ENV_NOTE="$ENV_FILE exists and was NOT changed. Merge these lines into it, plus
REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE (not shown; rerun on a fresh machine or rotate to obtain one):
$ENV_LINES"
else
  printf '%s\nREVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE=%s\n' "$ENV_LINES" "$PASSPHRASE" > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  ENV_NOTE="wrote $ENV_FILE (mode 600, gitignored)"
fi
unset PASSPHRASE

cat <<EOF
Done. Nothing was sent to Snowflake.
  private key   $KEY (encrypted, mode 600)
  public key    $PUB
  fingerprint   $FP
  script 010    $OUT_SQL ($COPIED)
  backend env   $ENV_NOTE
Next: paste the clipboard into a new Snowsight worksheet and click Run All. RSA_PUBLIC_KEY_FP in
its verification grid must equal the fingerprint above.
EOF
