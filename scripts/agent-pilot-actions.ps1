param(
  [Parameter(Mandatory)][ValidateSet('payer','fulfiller','oracle')][string]$Role,
  [Parameter(Mandatory)][string]$ActionsPath,
  [string]$Origin = 'https://arkhai-work-agreements.uhlor-metreome.workers.dev'
)

$ErrorActionPreference = 'Stop'
$vault = Join-Path $env:LOCALAPPDATA 'ArkhaiWorkAgreements-Testnet'
$encrypted = Get-Content -LiteralPath (Join-Path $vault "$Role.dpapi") -Raw
$secure = ConvertTo-SecureString $encrypted.Trim()
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:ARKHAI_AGENT_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  & node (Join-Path $PSScriptRoot 'agent-agreement-actions.mjs') $Origin `
    '6f61265a-56d1-4988-942b-ce976c56cba0' $ActionsPath
  $result = $LASTEXITCODE
} finally {
  Remove-Item Env:ARKHAI_AGENT_KEY -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $secure.Dispose()
}
exit $result
