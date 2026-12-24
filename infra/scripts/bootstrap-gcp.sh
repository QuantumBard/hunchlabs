#!/usr/bin/env bash
# First-time setup of ONE hosted environment's Firebase/GCP project (Plan 01 T1-lite, §13A P0-3).
# Terraform replaces this in P1 (infra/README.md "Terraform").
#
# Dry run by default: prints every gcloud command. APPLY=1 executes them (run as a project Owner
# after `gcloud auth login`; never from CI). Re-runnable: create commands tolerate "already exists".
#
#   ENV_NAME=staging GCP_PROJECT_ID=<id> GITHUB_REPOSITORY=<owner>/<repo> bash infra/scripts/bootstrap-gcp.sh
#   APPLY=1 ENV_NAME=staging GCP_PROJECT_ID=<id> GITHUB_REPOSITORY=<owner>/<repo> bash infra/scripts/bootstrap-gcp.sh
#
# Optional env:
#   GCP_REGION          asia-south1 (Cloud Run, Artifact Registry, secrets, log bucket)
#   GAR_REPOSITORY      hunchlabs
#   LOG_BUCKET          hunchlabs-logs (400-day retention, Plan 01 §8.2: CERT-In 180 d in India + DPDP 1 y)
#   STAGING_PROJECT_ID  production only: lets the production deployer read staging images (promotion)
#
# NOT done here (see infra/README.md): creating the project, Blaze billing, adding Firebase,
# App Hosting backends, the Hosting site, custom domains, budgets, secret VALUES, monitoring
# (infra/scripts/bootstrap-monitoring.sh runs after the first deploy).
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lists="${here}/../cloudrun"

die() { echo "error: $*" >&2; exit 1; }
run() {
  printf '+'; printf ' %q' "$@"; printf '\n'
  if [[ "${APPLY:-0}" == "1" ]]; then "$@"; fi
}
# For create-style commands that fail when the resource already exists.
try() {
  if ! run "$@"; then echo "  ^ failed (usually: already exists); continuing" >&2; fi
}

: "${ENV_NAME:?ENV_NAME must be staging or production}"
: "${GCP_PROJECT_ID:?GCP_PROJECT_ID is not set}"
: "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY (owner/repo) is not set}"
[[ "${ENV_NAME}" == "staging" || "${ENV_NAME}" == "production" ]] || die "ENV_NAME must be staging or production"
[[ "${GITHUB_REPOSITORY}" == */* ]] || die "GITHUB_REPOSITORY must look like owner/repo"

P="${GCP_PROJECT_ID}"
REGION="${GCP_REGION:-asia-south1}"
REPO="${GAR_REPOSITORY:-hunchlabs}"
BUCKET="${LOG_BUCKET:-hunchlabs-logs}"
SA_DOMAIN="${P}.iam.gserviceaccount.com"
DEPLOYER="github-deployer@${SA_DOMAIN}"

if [[ "${APPLY:-0}" == "1" ]]; then
  NUMBER="$(gcloud projects describe "${P}" --format='value(projectNumber)')"
  [[ -n "${NUMBER}" ]] || die "cannot read the project number of ${P}"
else
  NUMBER="PROJECT_NUMBER"
  echo "# DRY RUN (set APPLY=1 to execute). PROJECT_NUMBER is resolved at apply time."
fi

echo "# 1. APIs"
run gcloud services enable --project "${P}" \
  run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com serviceusage.googleapis.com \
  cloudbuild.googleapis.com storage.googleapis.com \
  firebase.googleapis.com firebaseapphosting.googleapis.com firebasehosting.googleapis.com \
  logging.googleapis.com monitoring.googleapis.com cloudtrace.googleapis.com \
  billingbudgets.googleapis.com

echo "# 2. Artifact Registry (${REGION}): immutable tags, keep the 30 newest versions"
try gcloud artifacts repositories create "${REPO}" --project "${P}" --location "${REGION}" \
  --repository-format docker --immutable-tags \
  --description "HunchLabs api, worker and migrate images (${ENV_NAME})"
run gcloud artifacts repositories set-cleanup-policies "${REPO}" --project "${P}" --location "${REGION}" \
  --policy "${here}/../gcp/artifact-registry-cleanup.json" --no-dry-run

echo "# 3. Service accounts"
try gcloud iam service-accounts create github-deployer --project "${P}" --display-name "GitHub Actions deployer (${ENV_NAME})"
try gcloud iam service-accounts create api-runtime --project "${P}" --display-name "Cloud Run api runtime"
try gcloud iam service-accounts create worker-runtime --project "${P}" --display-name "Cloud Run worker pool runtime"
try gcloud iam service-accounts create migrate-runtime --project "${P}" --display-name "Cloud Run migrate job runtime"

echo "# 4. Deployer permissions (tighten per resource in the P1 Terraform)"
for role in roles/run.admin roles/firebaseapphosting.admin roles/firebasehosting.admin \
            roles/secretmanager.viewer roles/serviceusage.serviceUsageConsumer \
            roles/serviceusage.serviceUsageViewer roles/iam.serviceAccountViewer \
            roles/storage.admin roles/browser roles/logging.viewer; do
  run gcloud projects add-iam-policy-binding "${P}" --member "serviceAccount:${DEPLOYER}" \
    --role "${role}" --condition None --quiet
done
run gcloud artifacts repositories add-iam-policy-binding "${REPO}" --project "${P}" --location "${REGION}" \
  --member "serviceAccount:${DEPLOYER}" --role roles/artifactregistry.writer
for sa in api-runtime worker-runtime migrate-runtime; do
  run gcloud iam service-accounts add-iam-policy-binding "${sa}@${SA_DOMAIN}" --project "${P}" \
    --member "serviceAccount:${DEPLOYER}" --role roles/iam.serviceAccountUser
done

echo "# 5. Runtime service account permissions"
for sa in api-runtime worker-runtime; do
  for role in roles/logging.logWriter roles/monitoring.metricWriter roles/cloudtrace.agent; do
    run gcloud projects add-iam-policy-binding "${P}" --member "serviceAccount:${sa}@${SA_DOMAIN}" \
      --role "${role}" --condition None --quiet
  done
done
run gcloud projects add-iam-policy-binding "${P}" --member "serviceAccount:migrate-runtime@${SA_DOMAIN}" \
  --role roles/logging.logWriter --condition None --quiet

echo "# 6. Secret Manager: secrets (no values), replicated only in ${REGION}; per-unit accessor grants"
all_secrets=()
while read -r name; do all_secrets+=("${name}"); done < <(cat "${lists}"/*.secrets | awk '!/^#/ && NF {print $1}' | sort -u)
for name in "${all_secrets[@]}"; do
  try gcloud secrets create "${name}" --project "${P}" \
    --replication-policy user-managed --locations "${REGION}" \
    --labels "app=hunchlabs,env=${ENV_NAME}"
done
for unit in api worker migrate; do
  while read -r name _; do
    [[ -z "${name}" || "${name}" == \#* ]] && continue
    run gcloud secrets add-iam-policy-binding "${name}" --project "${P}" \
      --member "serviceAccount:${unit}-runtime@${SA_DOMAIN}" --role roles/secretmanager.secretAccessor --quiet
  done < "${lists}/${unit}.secrets"
done

echo "# 7. Workload Identity Federation: only jobs in GitHub Environment '${ENV_NAME}' of ${GITHUB_REPOSITORY}"
try gcloud iam workload-identity-pools create github --project "${P}" --location global \
  --display-name "GitHub Actions"
try gcloud iam workload-identity-pools providers create-oidc github --project "${P}" --location global \
  --workload-identity-pool github --display-name "GitHub OIDC" \
  --issuer-uri "https://token.actions.githubusercontent.com" \
  --attribute-mapping "google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.environment=assertion.environment,attribute.ref=assertion.ref" \
  --attribute-condition "assertion.repository == '${GITHUB_REPOSITORY}' && assertion.environment == '${ENV_NAME}'"
run gcloud iam service-accounts add-iam-policy-binding "${DEPLOYER}" --project "${P}" \
  --role roles/iam.workloadIdentityUser \
  --member "principal://iam.googleapis.com/projects/${NUMBER}/locations/global/workloadIdentityPools/github/subject/repo:${GITHUB_REPOSITORY}:environment:${ENV_NAME}"

if [[ "${ENV_NAME}" == "production" && -n "${STAGING_PROJECT_ID:-}" ]]; then
  echo "# 8. Promotion: production deployer may read the staging repository"
  run gcloud artifacts repositories add-iam-policy-binding "${REPO}" --project "${STAGING_PROJECT_ID}" --location "${REGION}" \
    --member "serviceAccount:${DEPLOYER}" --role roles/artifactregistry.reader
fi

echo "# 9. Logs: Mumbai bucket (400 d) + sink for Cloud Run services, jobs, worker pools and App Hosting"
try gcloud logging buckets create "${BUCKET}" --project "${P}" --location "${REGION}" \
  --retention-days 400 --description "HunchLabs application logs (CERT-In 180 d in India, DPDP >= 1 y)"
try gcloud logging sinks create hunchlabs-cloud-run-to-mumbai \
  "logging.googleapis.com/projects/${P}/locations/${REGION}/buckets/${BUCKET}" \
  --project "${P}" --log-filter 'resource.type=~"^cloud_run_"' \
  --description "Cloud Run (api, worker, migrate) and App Hosting request/app logs"

cat <<EOF

# Done (APPLY=${APPLY:-0}). GitHub Environment "${ENV_NAME}" variables:
#   GCP_PROJECT_ID=${P}
#   GCP_WORKLOAD_IDENTITY_PROVIDER=projects/${NUMBER}/locations/global/workloadIdentityPools/github/providers/github
#   GCP_DEPLOY_SERVICE_ACCOUNT=${DEPLOYER}
#   API_RUNTIME_SERVICE_ACCOUNT=api-runtime@${SA_DOMAIN}
#   WORKER_RUNTIME_SERVICE_ACCOUNT=worker-runtime@${SA_DOMAIN}
#   MIGRATE_RUNTIME_SERVICE_ACCOUNT=migrate-runtime@${SA_DOMAIN}
# Next: add secret values (infra/runbooks/secrets-rotation.md), create the App Hosting backends and
# the Hosting site (infra/README.md steps 6-8).
EOF
