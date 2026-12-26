#!/usr/bin/env bash
# Run once in Google Cloud Shell as an administrator of this project.
# Creation deliberately stops on name conflicts. Never adopt an unknown identity.
set -euo pipefail
project=marvel-ops-4d6c2
number=106278506685
pool=marvel-gh
sa="marvel-rules@$project.iam.gserviceaccount.com"
role=marvelRulesPublisher
workflow='williamantonyy159/marvel-ops/.github/workflows/firestore-rules.yml@refs/heads/main'
condition="assertion.repository_id=='1505391609' && assertion.repository_owner_id=='371768102' && assertion.ref=='refs/heads/main' && assertion.workflow_ref=='$workflow' && (!('job_workflow_ref' in assertion) || assertion.job_workflow_ref=='$workflow') && assertion.event_name in ['push','workflow_dispatch']"
member="principalSet://iam.googleapis.com/projects/$number/locations/global/workloadIdentityPools/$pool/attribute.repository_id/1505391609"

[[ "$(gcloud projects describe "$project" --format='value(projectNumber)')" == "$number" ]] || {
  echo 'Could not verify the Marvel Ops project number.' >&2
  exit 1
}
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com firebaserules.googleapis.com --project="$project"
gcloud iam workload-identity-pools create "$pool" --project="$project" --location=global --display-name='Marvel Ops GitHub'
gcloud iam workload-identity-pools providers create-oidc github --project="$project" \
  --workload-identity-pool="$pool" --location=global \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id' \
  --attribute-condition="$condition"
gcloud iam roles create "$role" --project="$project" --title='Marvel Ops rules publisher' \
  --permissions=firebaserules.releases.get,firebaserules.releases.update,firebaserules.rulesets.create,firebaserules.rulesets.get --stage=GA
gcloud iam service-accounts create marvel-rules --project="$project" --display-name='Marvel Ops rules publisher'
# Newly created IAM identities can take a few minutes to propagate.
bind_rules() {
  gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$sa" \
    --role="projects/$project/roles/$role" --condition=None --format=none &&
  gcloud iam service-accounts add-iam-policy-binding "$sa" --project="$project" \
    --role=roles/iam.workloadIdentityUser --member="$member" --format=none
}
for delay in 0 5 10 20 40 60; do
  sleep "$delay"
  if bind_rules; then
    echo 'Marvel Ops federation configured. Allow five minutes for IAM propagation.'
    exit 0
  fi
done
echo 'IAM binding failed. Check permissions and the resources created before retrying.' >&2
exit 1
