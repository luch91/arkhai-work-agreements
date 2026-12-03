param([Parameter(Mandatory)][string]$Journal)

$ErrorActionPreference = 'Stop'
$vault = Join-Path $env:LOCALAPPDATA 'ArkhaiWorkAgreements-Testnet'
$resolved = (Resolve-Path -LiteralPath $Journal).Path
if (-not $resolved.StartsWith($vault + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Use a protected journal in the testnet vault.'
}
try {
  $encrypted = Get-Content -LiteralPath (Join-Path $vault 'oracle.dpapi') -Raw
  $secure = ConvertTo-SecureString $encrypted.Trim()
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { $env:SEPOLIA_OPERATOR_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
  finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    $secure.Dispose()
  }
  & node (Join-Path $PSScriptRoot 'replace-pending-hosted-payment.mjs') $resolved
  exit $LASTEXITCODE
} finally {
  Remove-Item Env:SEPOLIA_OPERATOR_KEY -ErrorAction SilentlyContinue
}
