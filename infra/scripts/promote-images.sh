#!/usr/bin/env bash
# Promotes the api, worker and migrate images of one commit from the staging Artifact Registry
# to the production one *by digest*. `crane copy` copies manifest bytes unchanged, so the digest
# in production equals the digest that ran in staging (checked below).
#
#   promote-images.sh <git-sha>
#
# Environment:
#   SOURCE_IMAGE_REGISTRY   e.g. asia-south1-docker.pkg.dev/<staging-project>/hunchlabs
#   TARGET_IMAGE_REGISTRY   e.g. asia-south1-docker.pkg.dev/<production-project>/hunchlabs
#   GITHUB_OUTPUT           optional; receives api_image=..., worker_image=..., migrate_image=...
#
# Needs `crane` and Docker credentials for both registries (`gcloud auth configure-docker
# asia-south1-docker.pkg.dev` as the production deployer, which has artifactregistry.reader on
# the staging repository; see infra/README.md).
set -euo pipefail

die() { echo "error: $*" >&2; exit 1; }

sha="${1:-}"
[[ "${sha}" =~ ^[0-9a-f]{40}$ ]] || die "usage: promote-images.sh <full 40-char git sha>"
[[ -n "${SOURCE_IMAGE_REGISTRY:-}" ]] || die "SOURCE_IMAGE_REGISTRY is not set"
[[ -n "${TARGET_IMAGE_REGISTRY:-}" ]] || die "TARGET_IMAGE_REGISTRY is not set"
command -v crane >/dev/null || die "crane is not installed"

for name in api worker migrate; do
  src="${SOURCE_IMAGE_REGISTRY}/${name}:${sha}"
  src_digest="$(crane digest "${src}")" || die "${src} not found: was ${sha} deployed to staging?"
  crane copy "${SOURCE_IMAGE_REGISTRY}/${name}@${src_digest}" "${TARGET_IMAGE_REGISTRY}/${name}:${sha}"
  dst_digest="$(crane digest "${TARGET_IMAGE_REGISTRY}/${name}:${sha}")"
  [[ "${src_digest}" == "${dst_digest}" ]] || die "${name}: digest changed during copy (${src_digest} -> ${dst_digest})"
  ref="${TARGET_IMAGE_REGISTRY}/${name}@${dst_digest}"
  echo "${name}: ${ref}"
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    echo "${name}_image=${ref}" >> "${GITHUB_OUTPUT}"
  fi
done
