param(
  [string]$Region = "ap-south-1",
  [string]$StackName = "aushadh-radar",
  [string]$AlertEmail = "",
  [string]$DemoKey = "",
  [string]$ChemistCodes = "",
  [string]$AiEnabled = "true"
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Green }
function Check($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed (exit code $LASTEXITCODE)" } }

Step "Checking tools and AWS sign-in"
if (-not (Get-Command aws -ErrorAction SilentlyContinue)) { throw "AWS CLI not found. Install it from https://aws.amazon.com/cli/ and sign in first." }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js not found. Install Node.js 20 or newer." }
$account = aws sts get-caller-identity --query Account --output text; Check "AWS sign-in check"
Write-Host "AWS account $account, region $Region"

Step "Installing backend dependencies and running tests"
Push-Location backend
npm install --no-audit --no-fund; Check "npm install"
npm test; Check "Tests"
npm prune --omit=dev --no-audit --no-fund; Check "npm prune"
Pop-Location

Step "Copying the shared core into the website"
node scripts/sync-core.mjs; Check "Core sync"

Step "Preparing the deployment bucket"
$artifacts = "aushadh-radar-artifacts-$account-$Region"
$ErrorActionPreference = "Continue"
aws s3api head-bucket --bucket $artifacts 2>$null | Out-Null
$exists = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = "Stop"
if (-not $exists) {
  if ($Region -eq "us-east-1") { aws s3api create-bucket --bucket $artifacts --region $Region | Out-Null }
  else { aws s3api create-bucket --bucket $artifacts --region $Region --create-bucket-configuration LocationConstraint=$Region | Out-Null }
  Check "Create deployment bucket"
  aws s3api put-public-access-block --bucket $artifacts --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"; Check "Block public access"
}

Step "Packaging and deploying the stack"
aws cloudformation package --region $Region --template-file infra/template.yaml --s3-bucket $artifacts --output-template-file infra/packaged.yaml; Check "Package"
aws cloudformation deploy --region $Region --stack-name $StackName --template-file infra/packaged.yaml `
  --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --no-fail-on-empty-changeset `
  --parameter-overrides "AlertEmail=$AlertEmail" "AiEnabled=$AiEnabled" "DemoKey=$DemoKey" "ChemistCodes=$ChemistCodes"; Check "Deploy"

$outputs = aws cloudformation describe-stacks --region $Region --stack-name $StackName --query "Stacks[0].Outputs" --output json | ConvertFrom-Json
function Out($key) { ($outputs | Where-Object { $_.OutputKey -eq $key }).OutputValue }
$bucket = Out "SiteBucketName"; $url = Out "SiteUrl"

Step "Uploading the website"
aws s3 sync frontend "s3://$bucket" --delete --region $Region --exclude "*.html" --cache-control "public, max-age=300"; Check "Upload assets"
aws s3 cp frontend/index.html "s3://$bucket/index.html" --region $Region --content-type "text/html; charset=utf-8" --cache-control "no-cache"; Check "Upload page"

Step "Done"
Write-Host "Aushadh Radar is live at: $url" -ForegroundColor Cyan
if ($AlertEmail) { Write-Host "Check $AlertEmail and click 'Confirm subscription' to receive alerts." }
