#!/usr/bin/env bash
# Richtet das Relay bei Google Cloud Run in Zürich ein oder aktualisiert es. Gedacht für die Google Cloud Shell:
#   bash scripts/relay-deploy.sh <projekt-id>
# Der Dienst ist öffentlich erreichbar (Handys melden sich nicht an) und schläft, wenn niemand verbunden ist.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
PROJECT="${1:?Aufruf: bash scripts/relay-deploy.sh <projekt-id>}"
REGION=europe-west6
SERVICE=playground-relay
BUDGET=5 # in der Währung des Rechnungskontos; warnt nur, stoppt nichts
g() { gcloud --project "$PROJECT" --quiet "$@"; }

ACCOUNT="$(g billing projects describe "$PROJECT" --format='value(billingAccountName)')"
[[ -n "$ACCOUNT" ]] || { echo "Projekt $PROJECT hat noch kein Rechnungskonto: https://console.cloud.google.com/billing/linkedaccount?project=$PROJECT" >&2; exit 1; }
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com billingbudgets.googleapis.com

# Budget-Warnung vor dem Dienst, damit nie etwas ohne Warnung läuft
# (eine frisch eingeschaltete API antwortet erst nach einer Weile; ohne sichere Antwort wird nichts angelegt, sonst gäbe es das Budget doppelt)
for try in 1 2 3 4 5 6; do
  BUDGETS="$(g billing budgets list --billing-account="${ACCOUNT#billingAccounts/}" --filter="displayName=$SERVICE" --format='value(name)')" && break
  [[ $try -lt 6 ]] || { echo "Die Budget-API antwortet nicht. Bitte in ein paar Minuten noch einmal starten." >&2; exit 1; }
  sleep 10
done
if [[ -z "$BUDGETS" ]]; then
  g billing budgets create --billing-account="${ACCOUNT#billingAccounts/}" --display-name="$SERVICE" --budget-amount="$BUDGET" \
    --filter-projects="projects/$PROJECT" --threshold-rule=percent=0.5 --threshold-rule=percent=1.0
fi

# Neue Projekte dürfen aus dem Quellcode erst bauen, wenn das Standard-Dienstkonto diese Rolle hat
NUMBER="$(g projects describe "$PROJECT" --format='value(projectNumber)')"
g projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$NUMBER-compute@developer.gserviceaccount.com" \
  --role=roles/run.builder --condition=None >/dev/null

# Genau eine Instanz: die Räume liegen im Arbeitsspeicher. 3600 s ist die längste erlaubte Verbindung, danach verbinden sich beide neu.
g run deploy "$SERVICE" --source input/relay --region "$REGION" --allow-unauthenticated \
  --min-instances 0 --max-instances 1 --concurrency 400 --timeout 3600 --cpu 1 --memory 512Mi --cpu-throttling

URL="$(g run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')"
curl -fsS "$URL/health"
echo "Fertig. Diese Adresse an Claude schicken: $URL"
