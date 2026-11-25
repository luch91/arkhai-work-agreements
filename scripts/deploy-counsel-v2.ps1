$ErrorActionPreference = 'Stop'
$vault = Join-Path $env:LOCALAPPDATA 'ArkhaiWorkAgreements-Testnet'
$encrypted = Get-Content -LiteralPath (Join-Path $vault 'studio-dev-signer.dpapi') -Raw
$secure = ConvertTo-SecureString $encrypted.Trim()
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:STUDIO_NEXT_OPERATOR_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  $env:STUDIO_NEXT_MAX_FEE = '1000000000000000'
  & node (Join-Path $PSScriptRoot 'deploy-counsel-v2.mjs')
  $result = $LASTEXITCODE
} finally {
  Remove-Item Env:STUDIO_NEXT_OPERATOR_KEY,Env:STUDIO_NEXT_MAX_FEE -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $secure.Dispose()
}
exit $result
