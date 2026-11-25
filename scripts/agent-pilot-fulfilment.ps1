param(
  [Parameter(Mandatory)][string]$JournalPath,
  [switch]$Inspect, [switch]$AddressOnly,
  [string]$SubmitRecord,
  [string]$SubmitRecordThroughD1,
  [switch]$RecoverBroadcast,
  [string]$Origin = 'https://arkhai-work-agreements.uhlor-metreome.workers.dev'
)

$ErrorActionPreference = 'Stop'
$vault = Join-Path $env:LOCALAPPDATA 'ArkhaiWorkAgreements-Testnet'
$encrypted = Get-Content -LiteralPath (Join-Path $vault 'fulfiller.dpapi') -Raw
$secure = ConvertTo-SecureString $encrypted.Trim()
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:ARKHAI_EXPECTED_FULFILLER = '0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09'
  $env:ARKHAI_ACCEPTANCE_ORIGIN = 'https://arkhai-work-agreements.uhlor-metreome.workers.dev'
  $env:SEPOLIA_MAX_GAS_WEI = '100000000000000'
  $env:SEPOLIA_RPC_URL = 'https://rpc.sepolia.ethpandaops.io'
  $env:SEPOLIA_VERIFY_RPC_URL = 'https://sepolia.gateway.tenderly.co'
  $env:SEPOLIA_OPERATOR_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  $script = if ($RecoverBroadcast) { 'recover-fulfilment-broadcast.mjs' }
    elseif ($SubmitRecordThroughD1) { 'agent-fulfilment-d1.mjs' } else { 'agent-fulfilment.mjs' }
  $arguments = @(
    (Join-Path $PSScriptRoot $script),
    $Origin,
    '6f61265a-56d1-4988-942b-ce976c56cba0',
    $JournalPath
  )
  if ($RecoverBroadcast) { $arguments = @((Join-Path $PSScriptRoot $script), $JournalPath) }
  elseif ($SubmitRecordThroughD1) { $arguments = @((Join-Path $PSScriptRoot $script), $SubmitRecordThroughD1, $JournalPath) }
  elseif ($AddressOnly) { $arguments += '--address-only' }
  elseif ($Inspect) { $arguments += '--inspect' }
  elseif ($SubmitRecord) { $arguments += '--submit-record', $SubmitRecord }
  & node @arguments
  $result = $LASTEXITCODE
} finally {
  Remove-Item Env:SEPOLIA_OPERATOR_KEY,Env:ARKHAI_EXPECTED_FULFILLER,Env:ARKHAI_ACCEPTANCE_ORIGIN,Env:SEPOLIA_MAX_GAS_WEI,Env:SEPOLIA_RPC_URL,Env:SEPOLIA_VERIFY_RPC_URL -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $secure.Dispose()
}
exit $result
