#!/usr/bin/env bash
set -euo pipefail
REGION="${1:-ap-south-1}"
ALERT_EMAIL="${2:-}"
STACK="${3:-aushadh-radar}"
cd "$(dirname "$0")/.."
echo "==> Checking AWS sign-in"
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
(cd backend && npm install --no-audit --no-fund && npm test && npm prune --omit=dev --no-audit --no-fund)
node scripts/sync-core.mjs
ARTIFACTS="aushadh-radar-artifacts-$ACCOUNT-$REGION"
if ! aws s3api head-bucket --bucket "$ARTIFACTS" 2>/dev/null; then
  if [ "$REGION" = "us-east-1" ]; then aws s3api create-bucket --bucket "$ARTIFACTS" --region "$REGION" >/dev/null
  else aws s3api create-bucket --bucket "$ARTIFACTS" --region "$REGION" --create-bucket-configuration LocationConstraint="$REGION" >/dev/null; fi
  aws s3api put-public-access-block --bucket "$ARTIFACTS" --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"
fi
aws cloudformation package --region "$REGION" --template-file infra/template.yaml --s3-bucket "$ARTIFACTS" --output-template-file infra/packaged.yaml
aws cloudformation deploy --region "$REGION" --stack-name "$STACK" --template-file infra/packaged.yaml \
  --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --no-fail-on-empty-changeset \
  --parameter-overrides "AlertEmail=$ALERT_EMAIL" "DemoKey=${DEMO_KEY:-}" "ChemistCodes=${CHEMIST_CODES:-}" "RequireChemistCodes=${REQUIRE_CHEMIST_CODES:-no}"
out() { aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
BUCKET=$(out SiteBucketName); URL=$(out SiteUrl)
printf "window.AUSHADH_API_BASE = '';\n" > frontend/config.js
aws s3 sync frontend "s3://$BUCKET" --delete --region "$REGION" --exclude "*.html" --cache-control "public, max-age=300"
aws s3 cp frontend/index.html "s3://$BUCKET/index.html" --region "$REGION" --content-type "text/html; charset=utf-8" --cache-control "no-cache"
echo "Aushadh Radar is live at: $URL"
