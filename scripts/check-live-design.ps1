param([Parameter(Mandatory)][string]$AgreementId)
$ErrorActionPreference = 'Stop'
$vault = Join-Path $env:LOCALAPPDATA 'ArkhaiWorkAgreements-Testnet'
$secure = ConvertTo-SecureString (Get-Content -LiteralPath (Join-Path $vault 'payer.dpapi') -Raw).Trim()
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:ARKHAI_AGENT_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  & node (Join-Path $PSScriptRoot 'check-live-design.mjs') $AgreementId
  $result = $LASTEXITCODE
} finally {
  Remove-Item Env:ARKHAI_AGENT_KEY -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $secure.Dispose()
}
exit $result
