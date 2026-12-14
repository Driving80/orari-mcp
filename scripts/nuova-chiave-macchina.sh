#!/usr/bin/env bash
# Crea la chiave di un harness di casa: la salva nel vault locale e la carica come secret del Worker.
# Uso: scripts/nuova-chiave-macchina.sh <client>    (es. kitt)
# La chiave non viene mai stampata.
set -euo pipefail

client="${1:-}"
if [[ ! "$client" =~ ^[a-z][a-z0-9_]*$ ]]; then
  echo "Uso: $0 <client> (minuscole, cifre, _)" >&2
  exit 2
fi

cartella="$HOME/.pi-secrets-vault/orari-mcp"
file="$cartella/$client.header"
if [[ -e "$file" ]]; then
  echo "Errore: $file esiste già, non lo sovrascrivo." >&2
  exit 1
fi

cd "$(dirname "${BASH_SOURCE[0]}")/.."
nome="CHIAVE_MACCHINA_$(printf '%s' "$client" | tr '[:lower:]' '[:upper:]')"
chiave="$(openssl rand -hex 32)"

umask 077
mkdir -p "$cartella"
printf 'Authorization: Bearer %s\n' "$chiave" > "$file"

# Se il caricamento fallisce si toglie il file appena creato, così si può riprovare.
if ! printf '%s' "$chiave" | npx wrangler secret put "$nome"; then
  rm -f "$file"
  echo "Errore: secret $nome non caricato." >&2
  exit 1
fi
echo "Chiave di $client salvata in $file e caricata come $nome."
