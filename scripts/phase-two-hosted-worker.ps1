param([ValidatePattern('^[a-f0-9-]{36}$')][string]$AgreementId)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$vault = Join-Path $env:LOCALAPPDATA 'ArkhaiWorkAgreements-Testnet'
$persist = Join-Path $vault 'phase-two-hosted-worker'
$wrangler = Join-Path $root 'node_modules/wrangler/bin/wrangler.js'
$config = Get-Content -Raw -LiteralPath (Join-Path $root 'wrangler.jsonc') | ConvertFrom-Json -AsHashtable
$config.name = 'thesmia-hosted-order-local'
$config.main = Join-Path $root $config.main
$config.assets.directory = Join-Path $root $config.assets.directory
$config.d1_databases[0].migrations_dir = Join-Path $root $config.d1_databases[0].migrations_dir
$config.vars.REJECTION_REFUND_ENABLED = 'true'
$config.vars.SEPOLIA_RPC_URL = 'https://sepolia.gateway.tenderly.co'
$config.vars.STUDIO_NEXT_FUNDED_AGREEMENT = 'unconfigured'
$localConfig = Join-Path $vault 'phase-two-hosted-wrangler.json'

try {
  if ($AgreementId) {
    $config.vars.STUDIO_NEXT_FUNDED_AGREEMENT = $AgreementId
    $config.secrets = @{ required = @('STUDIO_NEXT_OPERATOR_KEY') }
    $encrypted = Get-Content -Raw -LiteralPath (Join-Path $vault 'studio-dev-signer.dpapi')
    $secure = ConvertTo-SecureString $encrypted.Trim()
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
      $env:STUDIO_NEXT_OPERATOR_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    } finally {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
      $secure.Dispose()
    }
  }
  $config | ConvertTo-Json -Depth 20 | Set-Content -Encoding utf8 -LiteralPath $localConfig
  & node $wrangler d1 migrations apply arkhai-work-agreements --config $localConfig --local --persist-to $persist
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  & node $wrangler dev --config $localConfig --local --persist-to $persist --ip 127.0.0.1 --port 8797 --show-interactive-dev-session false
  exit $LASTEXITCODE
} finally {
  Remove-Item Env:STUDIO_NEXT_OPERATOR_KEY -ErrorAction SilentlyContinue
}

