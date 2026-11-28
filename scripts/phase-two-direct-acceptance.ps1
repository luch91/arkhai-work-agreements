param([ValidateSet('a','c','expiry')][string]$Case = 'a', [string]$EvidenceCommit, [switch]$PrepareOnly, [string]$RunId)

$ErrorActionPreference = 'Stop'
$vault = Join-Path $env:LOCALAPPDATA 'ArkhaiWorkAgreements-Testnet'
$roles = @('payer', 'fulfiller', 'oracle')
$priorSystemCa = $env:NODE_USE_SYSTEM_CA
try {
  # Node 24 must use the same trusted Windows roots as the installed browser.
  $env:NODE_USE_SYSTEM_CA = '1'
  if ($RunId) { $env:THESMIA_LIVE_RUN = $RunId }
  foreach ($role in $roles) {
    $encrypted = Get-Content -LiteralPath (Join-Path $vault "$role.dpapi") -Raw
    $secure = ConvertTo-SecureString $encrypted.Trim()
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
      [Environment]::SetEnvironmentVariable("THESMIA_CASE_A_$role", [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer))
    } finally {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
      $secure.Dispose()
    }
  }
  $stage = if ($PrepareOnly) { 'prepare' } else { 'execute' }
  & node (Join-Path $PSScriptRoot 'phase-two-direct-acceptance.mjs') $vault $Case $stage $EvidenceCommit
  $result = $LASTEXITCODE
} finally {
  [Environment]::SetEnvironmentVariable('NODE_USE_SYSTEM_CA', $priorSystemCa)
  Remove-Item Env:THESMIA_LIVE_RUN -ErrorAction SilentlyContinue
  foreach ($role in $roles) { [Environment]::SetEnvironmentVariable("THESMIA_CASE_A_$role", $null) }
}
exit $result
