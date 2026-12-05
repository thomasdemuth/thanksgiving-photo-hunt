#!/bin/sh
# Puts the current code on the Skedaddle test address. Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
# The pages in public/ go into the test photo store under asset/ (the Worker serves them from there).
set -e
NS=65bee92a5b7241adb635bc32487c5a91
API="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/storage/kv/namespaces/$NS/values"
cd "$(dirname "$0")/.."
find public -type f | while read -r f; do
  key=$(printf 'asset/%s' "${f#public/}" | sed 's|/|%2F|g')
  curl -sf -X PUT "$API/$key" -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" --data-binary "@$f" > /dev/null || { echo "failed: $f"; exit 1; }
  echo "copied ${f#public/}"
done
npx wrangler deploy -c wrangler.staging.jsonc
