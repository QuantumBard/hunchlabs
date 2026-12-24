#!/usr/bin/env bash
# Monitoring for one environment (Plan 01 §3.5, T18, §13A P0-9). Run AFTER the first successful
# deploy (the api service and its request logs must exist). Dry run by default; APPLY=1 executes.
#
#   ENV_NAME=production GCP_PROJECT_ID=<id> ALERT_EMAIL=oncall@<domain> bash infra/scripts/bootstrap-monitoring.sh
#
# Creates:
#   - log-based metrics from Cloud Run *request* logs of the api (no app code needed):
#       otp_sms_hook_ok      200 responses on POST /v1/internal/auth-hooks/send-sms (= SMS sent)
#       otp_sms_hook_errors  5xx responses on the same path
#   - an e-mail notification channel (ALERT_EMAIL)
#   - alert policies from infra/monitoring/*.json (SMS spend spike, hook errors, api uptime)
#   - an uptime check on https://<api run.app host>/v1/health
# Budgets need the billing account and are created separately (infra/README.md step 12).
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mon="${here}/../monitoring"

die() { echo "error: $*" >&2; exit 1; }
run() {
  printf '+'; printf ' %q' "$@"; printf '\n'
  if [[ "${APPLY:-0}" == "1" ]]; then "$@"; fi
}
try() {
  if ! run "$@"; then echo "  ^ failed (usually: already exists); continuing" >&2; fi
}

: "${ENV_NAME:?ENV_NAME must be staging or production}"
: "${GCP_PROJECT_ID:?GCP_PROJECT_ID is not set}"
: "${ALERT_EMAIL:?ALERT_EMAIL (on-call address) is not set}"
P="${GCP_PROJECT_ID}"
REGION="${GCP_REGION:-asia-south1}"
SERVICE="${CLOUD_RUN_API_SERVICE:-api}"
HOOK_PATH="/v1/internal/auth-hooks/send-sms"

hook_filter() {
  printf '%s' "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${SERVICE}\" AND log_id(\"run.googleapis.com/requests\") AND httpRequest.requestMethod=\"POST\" AND httpRequest.requestUrl:\"${HOOK_PATH}\" AND $1"
}

echo "# 1. Log-based metrics (counters) from api request logs"
try gcloud logging metrics create otp_sms_hook_ok --project "${P}" \
  --description "Send SMS hook calls answered 200 (one SMS sent per call)" \
  --log-filter "$(hook_filter 'httpRequest.status=200')"
try gcloud logging metrics create otp_sms_hook_errors --project "${P}" \
  --description "Send SMS hook calls answered 5xx" \
  --log-filter "$(hook_filter 'httpRequest.status>=500')"

echo "# 2. Notification channel"
if [[ "${APPLY:-0}" == "1" ]]; then
  CHANNEL="$(gcloud beta monitoring channels list --project "${P}" \
    --filter "type=\"email\" AND labels.email_address=\"${ALERT_EMAIL}\"" --format 'value(name)' | head -n1)"
  if [[ -z "${CHANNEL}" ]]; then
    CHANNEL="$(gcloud beta monitoring channels create --project "${P}" --type email \
      --display-name "On-call ${ALERT_EMAIL}" --channel-labels "email_address=${ALERT_EMAIL}" --format 'value(name)')"
  fi
else
  CHANNEL="projects/${P}/notificationChannels/CHANNEL_ID"
  run gcloud beta monitoring channels create --project "${P}" --type email \
    --display-name "On-call ${ALERT_EMAIL}" --channel-labels "email_address=${ALERT_EMAIL}"
fi

echo "# 3. Uptime check on the api's Cloud Run URL"
if [[ "${APPLY:-0}" == "1" ]]; then
  API_URL="$(gcloud run services describe "${SERVICE}" --project "${P}" --region "${REGION}" --format 'value(status.url)')"
  [[ -n "${API_URL}" ]] || die "service ${SERVICE} not found in ${REGION}; deploy first"
else
  API_URL="https://${SERVICE}-PROJECT_NUMBER.${REGION}.run.app"
fi
API_HOST="${API_URL#https://}"
try gcloud monitoring uptime create "hunchlabs-${ENV_NAME}-api-health" --project "${P}" \
  --resource-type uptime-url --resource-labels "host=${API_HOST},project_id=${P}" \
  --protocol https --path /v1/health --period 1 --timeout 10 \
  --regions asia-pacific,usa-virginia,europe

echo "# 4. Alert policies"
run gcloud monitoring policies create --project "${P}" \
  --policy-from-file "${mon}/alert-otp-sms-spike.json" --notification-channels "${CHANNEL}"
run gcloud monitoring policies create --project "${P}" \
  --policy-from-file "${mon}/alert-sms-hook-errors.json" --notification-channels "${CHANNEL}"
if [[ "${APPLY:-0}" == "1" ]]; then
  CHECK_ID="$(gcloud monitoring uptime list-configs --project "${P}" \
    --filter "displayName=\"hunchlabs-${ENV_NAME}-api-health\"" --format 'value(name)' | head -n1 | awk -F/ '{print $NF}')"
else
  CHECK_ID="UPTIME_CHECK_ID"
fi
uptime_policy="$(mktemp)"
sed "s/UPTIME_CHECK_ID/${CHECK_ID}/" "${mon}/alert-api-uptime.json" > "${uptime_policy}"
run gcloud monitoring policies create --project "${P}" \
  --policy-from-file "${uptime_policy}" --notification-channels "${CHANNEL}"
rm -f "${uptime_policy}"

echo "# Done (APPLY=${APPLY:-0}). Re-running creates duplicate alert policies: delete old ones first."
