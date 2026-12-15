# Exercise the actual NSIS installer on an ephemeral GitHub-hosted machine.
# Never install over a developer's app or inspect a real operator's profile.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or
    $env:RUNNER_OS -ne 'Windows' -or -not $IsWindows) {
    throw 'Run only on a fresh GitHub-hosted Windows runner.'
}

$version = (Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Unexpected version.' }
$stage = Join-Path (Get-Location).Path "releases\v$version"
$installer = Join-Path $stage "Switchboard-Desktop_$($version)_x64-setup.exe"
$install = Join-Path $env:LOCALAPPDATA 'Switchboard Desktop'
$profileDirectory = Join-Path $env:LOCALAPPDATA 'io.github.dylanopet.switchboard'
$database = Join-Path $profileDirectory 'switchboard.sqlite3'
if ((Test-Path -LiteralPath $profileDirectory) -or (Test-Path -LiteralPath $install)) {
    throw 'This check requires a clean app and a new local profile.'
}
$expected = (Get-Content -Raw -LiteralPath (Join-Path $stage 'SHA256SUMS.txt')).Trim()
$actual = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
if ($expected -cne "$actual *$(Split-Path -Leaf $installer)") { throw 'Checksum mismatch.' }

$setup = Start-Process -FilePath $installer -ArgumentList '/S','/NS' -WindowStyle Hidden -PassThru -Wait
if ($setup.ExitCode -ne 0) { throw 'Silent installation failed.' }
foreach ($file in 'switchboard.exe','LICENSE.txt','THIRD_PARTY_NOTICES.txt') {
    $payload = Join-Path $stage "unpacked\$file"
    $installed = Join-Path $install $file
    if ((Get-FileHash -LiteralPath $installed).Hash -ne (Get-FileHash -LiteralPath $payload).Hash) {
        throw "Unexpected installed payload for $file"
    }
}

$process = Start-Process -FilePath (Join-Path $install 'switchboard.exe') -WindowStyle Hidden -PassThru
try {
    $deadline = [DateTime]::UtcNow.AddSeconds(45)
    while (-not (Test-Path -LiteralPath $database)) {
        if ($process.HasExited -or [DateTime]::UtcNow -gt $deadline) {
            throw 'Switchboard did not initialize a local profile.'
        }
        Start-Sleep -Milliseconds 250
    }
    Start-Sleep -Seconds 3
    if ($process.HasExited) { throw 'Switchboard exited during startup.' }
    $check = @"
const {DatabaseSync} = require("node:sqlite");
const db = new DatabaseSync(process.argv[1], {readOnly:true});
const result = db.prepare("SELECT (SELECT count(*) FROM calls) + (SELECT count(*) FROM prefs) AS total").get();
db.close();
if (result.total !== 0) throw new Error("Unexpected data in the new profile.");
"@
    node -e $check $database
    if ($LASTEXITCODE -ne 0) { throw 'Startup check failed.' }
    Write-Output 'Windows install and startup passed. The fresh profile has no calls or saved settings.'
} finally {
    if (-not $process.HasExited) {
        $null = $process.CloseMainWindow()
        if (-not $process.WaitForExit(5000)) { $process.Kill() }
    }
}
