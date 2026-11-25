param(
  [Parameter(Mandatory)][ValidateSet('arbitrate','collect')][string]$Step,
  [string]$Origin = 'https://arkhai-work-agreements.uhlor-metreome.workers.dev'
)

$ErrorActionPreference = 'Stop'
$role = if ($Step -eq 'arbitrate') { 'oracle' } else { 'fulfiller' }
$vault = Join-Path $env:LOCALAPPDATA 'ArkhaiWorkAgreements-Testnet'
$journal = Join-Path $vault "pilot-$Step-journal.json"
$encrypted = Get-Content -LiteralPath (Join-Path $vault "$role.dpapi") -Raw
$secure = ConvertTo-SecureString $encrypted.Trim()
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:SEPOLIA_OPERATOR_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  $env:SEPOLIA_MAX_GAS_WEI = '100000000000000'
  $env:SEPOLIA_RPC_URL = 'https://ethereum-sepolia-rpc.publicnode.com'
  $env:SEPOLIA_VERIFY_RPC_URL = 'https://sepolia.gateway.tenderly.co'
  & node (Join-Path $PSScriptRoot 'agent-payment.mjs') $Origin `
    '6f61265a-56d1-4988-942b-ce976c56cba0' $Step $journal
  $result = $LASTEXITCODE
} finally {
  Remove-Item Env:SEPOLIA_OPERATOR_KEY,Env:SEPOLIA_MAX_GAS_WEI,Env:SEPOLIA_RPC_URL,Env:SEPOLIA_VERIFY_RPC_URL -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $secure.Dispose()
}
exit $result
