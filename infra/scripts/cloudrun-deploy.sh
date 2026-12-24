#!/usr/bin/env bash
# Deploys one Cloud Run unit from an immutable image reference (<registry>/<name>@sha256:...).
#
#   cloudrun-deploy.sh migrate <image@digest>   deploy the job "migrate", execute it, wait for success
#   cloudrun-deploy.sh api     <image@digest>   deploy the service "api" (100 % traffic once healthy)
#   cloudrun-deploy.sh worker  <image@digest>   deploy the worker pool "worker"
#
# Used by .github/workflows/deploy-staging.yml and deploy-production.yml; also runnable by hand
# (after `gcloud auth login`) for a break-glass deploy or rollback, see infra/runbooks/rollback.md.
#
# Environment:
#   GCP_PROJECT_ID                    required
#   APP_ENV                           required: staging | production
#   GIT_SHA                           required: commit being deployed (label + env var)
#   GCP_REGION                        default asia-south1
#   CLOUD_RUN_API_SERVICE             default api
#   CLOUD_RUN_WORKER_POOL             default worker
#   CLOUD_RUN_MIGRATE_JOB             default migrate
#   API_RUNTIME_SERVICE_ACCOUNT       default api-runtime@<project>.iam.gserviceaccount.com
#   WORKER_RUNTIME_SERVICE_ACCOUNT    default worker-runtime@<project>.iam.gserviceaccount.com
#   MIGRATE_RUNTIME_SERVICE_ACCOUNT   default migrate-runtime@<project>.iam.gserviceaccount.com
#   API_MIN_INSTANCES                 default 0 (set 1 in production: the Send SMS hook has a 5 s budget)
#   API_MAX_INSTANCES                 default 10
#   WORKER_INSTANCES                  default 1
#   plus the plain config names listed in infra/cloudrun/<unit>.vars
#   DRY_RUN=1                         print the gcloud commands instead of running them
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lists="${here}/../cloudrun"

die() { echo "error: $*" >&2; exit 1; }
warn() { echo "warning: $*" >&2; }
need() { local v; for v in "$@"; do [[ -n "${!v:-}" ]] || die "missing required env var ${v}"; done; }
run() {
  if [[ "${DRY_RUN:-0}" == "1" ]]; then
    printf '+'; printf ' %q' "$@"; printf '\n'
  else
    "$@"
  fi
}

secret_has_enabled_version() {
  [[ "${DRY_RUN:-0}" == "1" ]] && return 0
  local found
  found="$(gcloud secrets versions list "$1" --project "${GCP_PROJECT_ID}" \
    --filter='state:ENABLED' --limit=1 --format='value(name)' 2>/dev/null || true)"
  [[ -n "${found}" ]]
}

# secrets_arg <list-file>  ->  "A=A:latest,B=B:latest"
secrets_arg() {
  local file="$1" name mode out=()
  while read -r name mode _; do
    [[ -z "${name}" || "${name}" == \#* ]] && continue
    if secret_has_enabled_version "${name}"; then
      out+=("${name}=${name}:latest")
    elif [[ "${mode}" == "required" ]]; then
      die "secret ${name} has no enabled version in project ${GCP_PROJECT_ID} (required by ${file##*/})"
    else
      warn "optional secret ${name} is missing or has no enabled version; not mounted"
    fi
  done < "${file}"
  (IFS=,; echo "${out[*]+"${out[*]}"}")
}

# env_vars_arg <list-file>  ->  "^|^APP_ENV=..|GIT_SHA=..|NAME=value"
# The ^|^ prefix switches gcloud's list delimiter so values may contain commas (ALLOWED_ORIGINS).
env_vars_arg() {
  local file="$1" name mode value out=("APP_ENV=${APP_ENV}" "GIT_SHA=${GIT_SHA}")
  if [[ -n "${file}" ]]; then
    while read -r name mode _; do
      [[ -z "${name}" || "${name}" == \#* ]] && continue
      value="${!name:-}"
      if [[ -n "${value}" ]]; then
        [[ "${value}" == *"|"* ]] && die "value of ${name} must not contain '|'"
        out+=("${name}=${value}")
      elif [[ "${mode}" == "required" ]]; then
        die "missing required runtime config ${name} (GitHub Environment variable, see infra/README.md)"
      fi
    done < "${file}"
  fi
  (IFS='|'; echo "^|^${out[*]}")
}

labels_arg() {
  echo "app=hunchlabs,component=$1,env=${APP_ENV},git-sha=${GIT_SHA}"
}

unit="${1:-}"
image="${2:-}"
[[ -n "${unit}" && -n "${image}" ]] || die "usage: cloudrun-deploy.sh <migrate|api|worker> <image@sha256:digest>"
[[ "${image}" == *@sha256:* ]] || die "image must be pinned by digest (got ${image})"

need GCP_PROJECT_ID APP_ENV GIT_SHA
[[ "${APP_ENV}" == "staging" || "${APP_ENV}" == "production" ]] || die "APP_ENV must be staging or production"
GIT_SHA="$(printf '%s' "${GIT_SHA}" | tr '[:upper:]' '[:lower:]')"

region="${GCP_REGION:-asia-south1}"
sa_domain="${GCP_PROJECT_ID}.iam.gserviceaccount.com"

case "${unit}" in
  migrate)
    job="${CLOUD_RUN_MIGRATE_JOB:-migrate}"
    secrets="$(secrets_arg "${lists}/migrate.secrets")"
    run gcloud run jobs deploy "${job}" \
      --project "${GCP_PROJECT_ID}" --region "${region}" \
      --image "${image}" \
      --service-account "${MIGRATE_RUNTIME_SERVICE_ACCOUNT:-migrate-runtime@${sa_domain}}" \
      --tasks 1 --max-retries 0 --task-timeout 900s \
      --cpu 1 --memory 512Mi \
      --set-env-vars "$(env_vars_arg "")" \
      --set-secrets "${secrets}" \
      --labels "$(labels_arg migrate)" \
      --quiet
    # Fails (non-zero) if prisma migrate deploy fails; nothing after this step runs.
    run gcloud run jobs execute "${job}" \
      --project "${GCP_PROJECT_ID}" --region "${region}" --wait --quiet
    ;;

  api)
    service="${CLOUD_RUN_API_SERVICE:-api}"
    secrets="$(secrets_arg "${lists}/api.secrets")"
    envs="$(env_vars_arg "${lists}/api.vars")"
    # --allow-unauthenticated: browsers reach the API through the Hosting rewrite and providers
    # (Supabase Send SMS hook, payment/KYC/logistics webhooks) call the run.app URL directly;
    # authentication is the app's job (JWT / HMAC). --timeout 60 matches the Hosting rewrite cap.
    run gcloud run deploy "${service}" \
      --project "${GCP_PROJECT_ID}" --region "${region}" \
      --image "${image}" \
      --service-account "${API_RUNTIME_SERVICE_ACCOUNT:-api-runtime@${sa_domain}}" \
      --port 8080 --cpu 1 --memory 512Mi --concurrency 80 --timeout 60 \
      --min-instances "${API_MIN_INSTANCES:-0}" --max-instances "${API_MAX_INSTANCES:-10}" \
      --cpu-boost --execution-environment gen2 \
      --ingress all --allow-unauthenticated \
      --set-env-vars "${envs}" \
      --set-secrets "${secrets}" \
      --labels "$(labels_arg api)" \
      --quiet
    if [[ "${DRY_RUN:-0}" != "1" ]]; then
      url="$(gcloud run services describe "${service}" --project "${GCP_PROJECT_ID}" --region "${region}" --format='value(status.url)')"
      echo "api url: ${url}"
      if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
        echo "api_run_url=${url}" >> "${GITHUB_OUTPUT}"
      fi
    fi
    ;;

  worker)
    pool="${CLOUD_RUN_WORKER_POOL:-worker}"
    secrets="$(secrets_arg "${lists}/worker.secrets")"
    envs="$(env_vars_arg "${lists}/worker.vars")"
    run gcloud run worker-pools deploy "${pool}" \
      --project "${GCP_PROJECT_ID}" --region "${region}" \
      --image "${image}" \
      --service-account "${WORKER_RUNTIME_SERVICE_ACCOUNT:-worker-runtime@${sa_domain}}" \
      --instances "${WORKER_INSTANCES:-1}" \
      --cpu 1 --memory 512Mi \
      --set-env-vars "${envs}" \
      --set-secrets "${secrets}" \
      --labels "$(labels_arg worker)" \
      --quiet
    ;;

  *)
    die "unknown unit ${unit} (expected migrate, api or worker)"
    ;;
esac
