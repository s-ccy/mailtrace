#!/usr/bin/env bash
# Attaches build outputs to the DRAFT GitHub Release for a tag, creating the draft if needed.
# Several packaging workflows run in parallel for the same tag, so creation is de-duplicated:
# whoever created a duplicate draft deletes it and uploads to the oldest one instead.
#
# Usage: attach-to-draft-release.sh <tag> <file>...
# Requires: GH_TOKEN (contents: write), GITHUB_REPOSITORY, gh, jq, curl.
set -euo pipefail

tag="${1:?usage: attach-to-draft-release.sh <tag> <file>...}"
shift
if [ "$#" -eq 0 ]; then
  echo "::error::No files to attach for ${tag}." >&2
  exit 1
fi

api="repos/${GITHUB_REPOSITORY}/releases"

release_ids() {
  gh api --paginate "${api}?per_page=100" --jq ".[] | select(.tag_name == \"${tag}\") | .id" | sort -n
}

ids="$(release_ids)"
if [ -z "${ids}" ]; then
  created="$(gh api -X POST "${api}" \
    -f tag_name="${tag}" \
    -f name="MailTrace ${tag}" \
    -F draft=true \
    -f body="Draft created automatically by CI for ${tag}. Review the assets and their signing status before publishing. Unsigned builds are not equivalent to signed and notarised releases." \
    --jq .id)"
  sleep 10
  ids="$(release_ids)"
  keep="$(echo "${ids}" | head -n 1)"
  if [ "${created}" != "${keep}" ]; then
    echo "Another workflow created the draft for ${tag} concurrently; removing duplicate ${created}."
    gh api -X DELETE "${api}/${created}"
  fi
fi

release_id="$(release_ids | head -n 1)"
is_draft="$(gh api "${api}/${release_id}" --jq .draft)"
if [ "${is_draft}" != "true" ]; then
  echo "::error::Release ${tag} is already published; refusing to modify its assets from CI." >&2
  exit 1
fi

for file in "$@"; do
  name="$(basename "${file}")"
  existing="$(gh api "${api}/${release_id}/assets?per_page=100" --jq ".[] | select(.name == \"${name}\") | .id")"
  if [ -n "${existing}" ]; then
    gh api -X DELETE "${api}/assets/${existing}"
  fi
  echo "Uploading ${name} to draft release ${tag}"
  curl --fail --silent --show-error \
    -H "Authorization: Bearer ${GH_TOKEN}" \
    -H "Content-Type: application/octet-stream" \
    --data-binary "@${file}" \
    "https://uploads.github.com/${api}/${release_id}/assets?name=$(jq -rn --arg n "${name}" '$n|@uri')" \
    > /dev/null
done
