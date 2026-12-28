$ErrorActionPreference = 'Stop'
$InstallArguments = $args
$Root = Split-Path -Parent $PSScriptRoot
$Runtime = if ($env:PROMPT_LIBRARY_RUNTIME_DIR) { $env:PROMPT_LIBRARY_RUNTIME_DIR } else { Join-Path $env:LOCALAPPDATA 'PromptLibrary\runtime' }
$Node = Join-Path $Runtime 'node.exe'
$Arch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
if ($Arch -notin @('x64','arm64')) { throw 'Supported Windows architectures: x64 and arm64.' }
$Ready = $false
if (Test-Path $Node) { $Ready = ((& $Node -p 'process.versions.node.split(".")[0]') -eq '22') }
if (-not $Ready) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $Temporary = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString())
  New-Item -ItemType Directory -Path $Temporary | Out-Null
  try {
    $Base = 'https://nodejs.org/dist/latest-v22.x'
    $Checksums = (Invoke-WebRequest -UseBasicParsing "$Base/SHASUMS256.txt").Content
    $Pattern = "(?m)^([a-f0-9]{64})\s+(node-v22\.[0-9]+\.[0-9]+-win-$Arch\.zip)\s*$"
    $Match = [regex]::Match($Checksums, $Pattern)
    if (-not $Match.Success) { throw 'No compatible Node.js download found.' }
    $Archive = $Match.Groups[2].Value
    $Zip = Join-Path $Temporary $Archive
    Invoke-WebRequest -UseBasicParsing "$Base/$Archive" -OutFile $Zip
    if ((Get-FileHash -Algorithm SHA256 $Zip).Hash.ToLowerInvariant() -ne $Match.Groups[1].Value) { throw 'Node.js checksum mismatch.' }
    Expand-Archive -LiteralPath $Zip -DestinationPath $Temporary
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Runtime) | Out-Null
    if (Test-Path $Runtime) { Move-Item -LiteralPath $Runtime -Destination "$Runtime.previous.$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())" }
    Move-Item -LiteralPath (Join-Path $Temporary ($Archive -replace '\.zip$','')) -Destination $Runtime
  } finally { Remove-Item -LiteralPath $Temporary -Recurse -Force }
}
& $Node (Join-Path $Root 'install\local.mjs') @InstallArguments --node $Node
exit $LASTEXITCODE
