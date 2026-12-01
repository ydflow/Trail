[CmdletBinding()]
param(
    [ValidateSet('Install', 'Start', 'Status', 'Stop')]
    [string]$Action = 'Start',
    [ValidateRange(1, 65535)]
    [int]$Port = 18881
)

$ErrorActionPreference = 'Stop'
$dataRoot = Join-Path $env:LOCALAPPDATA 'Trail\milvus-memory'
$venv = Join-Path $dataRoot '.venv'
$python = Join-Path $venv 'Scripts\python.exe'
$keyFile = Join-Path $dataRoot 'api-key'
$stateFile = Join-Path $dataRoot 'service.json'
$userSid = [Security.Principal.WindowsIdentity]::GetCurrent().User

function Invoke-Setup([string]$program, [string[]]$arguments, [datetime]$deadline) {
    $remaining = [int]($deadline - [DateTime]::UtcNow).TotalMilliseconds
    if ($remaining -le 0) { throw 'Local memory setup exceeded its 15-minute limit.' }
    $info = [Diagnostics.ProcessStartInfo]::new()
    $info.FileName = $program
    # These arguments are known flags and Windows paths (which cannot contain a quote).
    $info.Arguments = ($arguments | ForEach-Object { '"' + $_ + '"' }) -join ' '
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $setup = [Diagnostics.Process]::Start($info)
    try {
        if (-not $setup.WaitForExit($remaining)) {
            # A venv interpreter can be a launcher with a child interpreter.
            & "$env:SystemRoot\System32\taskkill.exe" /PID $setup.Id /T /F | Out-Null
            throw 'Local memory setup timed out. Run Install again to resume.'
        }
        if ($setup.ExitCode -ne 0) { throw "Local setup failed while running $([IO.Path]::GetFileName($program)) (exit $($setup.ExitCode))." }
    } finally { $setup.Dispose() }
}

function Initialize-Runtime {
    $deadline = [DateTime]::UtcNow.AddMinutes(15)
    [void][IO.Directory]::CreateDirectory($dataRoot)
    if (-not [IO.File]::Exists($keyFile)) {
        # Protect the new file before writing its random token.
        $file = [IO.File]::Create($keyFile)
        $file.Close()
        $acl = New-Object Security.AccessControl.FileSecurity
        $acl.SetAccessRuleProtection($true, $false)
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($userSid, 'FullControl', 'Allow'))
        Set-Acl -LiteralPath $keyFile -AclObject $acl
        $bytes = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        [IO.File]::WriteAllText($keyFile, [Convert]::ToBase64String($bytes))
    }
    if (-not ([IO.File]::ReadAllText($keyFile).Trim())) { throw "The existing api-key file is empty. Restore it before starting." }
    [void][IO.Directory]::CreateDirectory((Join-Path $dataRoot 'data'))
    $requirements = Join-Path $PSScriptRoot 'requirements.txt'
    $signature = (Get-FileHash -Algorithm SHA256 -LiteralPath $requirements).Hash
    $stampFile = Join-Path $venv 'trail-requirements.sha256'
    if (-not [IO.File]::Exists($python)) {
        $uv = (Get-Command uv -CommandType Application | Select-Object -First 1).Source
        # Prefer an installed interpreter. A missing interpreter is installed
        # under Trail's private runtime, without creating a global Python shim.
        # Windows PowerShell 5.1 treats redirected native stderr as an error
        # record. A missing interpreter is an expected result for this probe.
        $previousErrorPreference = $ErrorActionPreference
        try {
            $ErrorActionPreference = 'Continue'
            $interpreter = & $uv python find 3.12 --no-python-downloads 2>$null
            $foundInterpreter = $LASTEXITCODE -eq 0
        } finally { $ErrorActionPreference = $previousErrorPreference }
        if (-not $foundInterpreter) {
            $managed = Join-Path $dataRoot 'runtime'
            Invoke-Setup $uv @('python', 'install', '3.12', '--install-dir', $managed, '--no-bin') $deadline
            $interpreter = Get-ChildItem -LiteralPath $managed -Filter 'cpython-3.12*' -Directory |
                ForEach-Object { Join-Path $_.FullName 'python.exe' } | Where-Object { [IO.File]::Exists($_) } | Select-Object -First 1
            if (-not $interpreter) { throw 'Private Python installation is incomplete.' }
        }
        Invoke-Setup $uv @('venv', '--python', $interpreter, '--allow-existing', $venv) $deadline
    }
    if (-not [IO.File]::Exists($stampFile) -or [IO.File]::ReadAllText($stampFile) -ne $signature) {
        $uv = (Get-Command uv -CommandType Application | Select-Object -First 1).Source
        Invoke-Setup $uv @('pip', 'install', '--python', $python, '-r', $requirements) $deadline
        [IO.File]::WriteAllText($stampFile, $signature)
    }
    Invoke-Setup $python @((Join-Path $PSScriptRoot 'bootstrap_model.py'), '--model-dir', (Join-Path $dataRoot 'model')) $deadline
}

function Get-Listener([int]$servicePort) {
    @(Get-NetTCPConnection -State Listen -LocalPort $servicePort -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalAddress -in '127.0.0.1', '0.0.0.0', '::', '::1' }) | Select-Object -First 1
}

function Get-RecordedLauncher($record) {
    if (-not $record.launcherPid -or -not $record.startedUtcTicks) { return }
    $instance = Get-Process -Id ([int]$record.launcherPid) -ErrorAction SilentlyContinue
    if ($instance -and $instance.Path -eq $python -and
        [string]$instance.StartTime.ToUniversalTime().Ticks -eq $record.startedUtcTicks) { return $instance }
}

function Get-VerifiedService($listener, [int]$servicePort, $record) {
    if (-not $listener -or $listener.LocalAddress -ne '127.0.0.1' -or -not [IO.File]::Exists($keyFile)) { return }
    $launcher = Get-RecordedLauncher $record
    if (-not $launcher) { return }
    $process = Get-CimInstance Win32_Process -Filter ("ProcessId=" + [int]$listener.OwningProcess)
    if (-not $process -or ($process.ProcessId -ne $launcher.Id -and $process.ParentProcessId -ne $launcher.Id)) { return }
    # Windows venv launchers may delegate to their base python.exe. A base
    # process is accepted only with the exact uvicorn arguments and module path.
    $config = Join-Path $venv 'pyvenv.cfg'
    if (-not [IO.File]::Exists($config)) { return }
    $base = (Select-String -LiteralPath $config -Pattern '^home\s*=\s*(.+)$').Matches.Groups[1].Value.Trim()
    $expectedBase = Join-Path $base 'python.exe'
    if ($process.ExecutablePath -notin $python, $expectedBase) { return }
    $argsPattern = '\s-m\s+uvicorn\s+server:app\s+--app-dir\s+"?' + [regex]::Escape($record.source) + '"?\s+--host\s+127\.0\.0\.1\s+--port\s+' + $servicePort + '\s*$'
    if ($process.CommandLine -notmatch $argsPattern) { return }
    $headers = @{ 'X-API-Key' = [IO.File]::ReadAllText($keyFile).Trim() }
    try {
        $health = Invoke-RestMethod -UseBasicParsing -Uri "http://127.0.0.1:$servicePort/health" -Headers $headers -TimeoutSec 3 -MaximumRedirection 0
        if ($health.service -eq 'trail-milvus-memory' -and $health.backend -eq 'milvus') { return $process }
    } catch { return }
}

function Save-State([int]$servicePort, $process) {
    $record = @{ port = $servicePort; source = $PSScriptRoot; launcherPid = $process.Id; startedUtcTicks = [string]$process.StartTime.ToUniversalTime().Ticks }
    $json = $record | ConvertTo-Json -Compress
    $tmp = "$stateFile.tmp"
    [IO.File]::WriteAllText($tmp, $json)
    if ([IO.File]::Exists($stateFile)) { [IO.File]::Replace($tmp, $stateFile, [NullString]::Value) }
    else { [IO.File]::Move($tmp, $stateFile) }
    return $record
}

$sha = [Security.Cryptography.SHA256]::Create()
try {
    $partition = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes([IO.Path]::GetFullPath($dataRoot).ToUpperInvariant()))).Replace('-', '')
} finally { $sha.Dispose() }
$mutex = [Threading.Mutex]::new($false, ('Local\Trail-Milvus-Memory-' + $userSid.Value + '-' + $partition))
$owned = $false
try {
    try { $owned = $mutex.WaitOne(30000) } catch [Threading.AbandonedMutexException] { $owned = $true }
    if (-not $owned) { throw 'Another Trail memory operation is still running.' }
    $state = if ([IO.File]::Exists($stateFile)) { [IO.File]::ReadAllText($stateFile) | ConvertFrom-Json }
    if ($state -and -not $PSBoundParameters.ContainsKey('Port')) { $Port = [int]$state.port }
    if ($state -and $Port -ne [int]$state.port -and (Get-Listener ([int]$state.port))) {
        throw "Stop the service on its recorded port before choosing a different port."
    }
    $listener = Get-Listener $Port
    if ($listener) {
        $service = Get-VerifiedService $listener $Port $state
        if (-not $service) { throw "Port $Port is in use, but its listener could not be verified as this Trail memory service." }
        if ($Action -eq 'Stop') {
            $headers = @{ 'X-API-Key' = [IO.File]::ReadAllText($keyFile).Trim() }
            $null = Invoke-RestMethod -UseBasicParsing -Method Post -Uri "http://127.0.0.1:$Port/shutdown" -Headers $headers -TimeoutSec 5 -MaximumRedirection 0
            $stopping = Get-Process -Id $service.ProcessId -ErrorAction SilentlyContinue
            if ($stopping -and -not $stopping.WaitForExit(30000)) { throw 'The service did not finish shutting down in time.' }
            Write-Output 'Trail memory stopped.'
        } else {
            Write-Output "Trail memory is running at http://127.0.0.1:$Port."
        }
        return
    }
    if (Get-RecordedLauncher $state) { throw 'The recorded Trail memory process is still starting or shutting down.' }
    if ($Action -in 'Status', 'Stop') { Write-Output 'Trail memory is stopped.'; return }
    Initialize-Runtime
    if ($Action -eq 'Install') { Write-Output 'Trail memory is installed.'; return }
    $serviceEnv = @{
        TRAIL_MEM0_API_KEY = [IO.File]::ReadAllText($keyFile).Trim()
        TRAIL_MILVUS_DATA_DIR = Join-Path $dataRoot 'data'
        TRAIL_MILVUS_MODEL_DIR = Join-Path $dataRoot 'model'
    }
    $previous = @{}
    try {
        foreach ($name in $serviceEnv.Keys) {
            $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
            [Environment]::SetEnvironmentVariable($name, $serviceEnv[$name], 'Process')
        }
        $launchArgs = '-m uvicorn server:app --app-dir "' + $PSScriptRoot + '" --host 127.0.0.1 --port ' + $Port
        $started = Start-Process -FilePath $python -ArgumentList $launchArgs -WorkingDirectory $dataRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $dataRoot 'stdout.log') -RedirectStandardError (Join-Path $dataRoot 'stderr.log')
        $state = Save-State $Port $started
    } finally {
        foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
    }
    $deadline = [DateTime]::UtcNow.AddSeconds(120)
    do {
        if ($started.HasExited) { throw "The service exited during startup. See $dataRoot\stderr.log." }
        $listener = Get-Listener $Port
        if ($listener -and (Get-VerifiedService $listener $Port $state)) { Write-Output "Trail memory is ready at http://127.0.0.1:$Port."; return }
        Start-Sleep -Milliseconds 400
    } until ([DateTime]::UtcNow -gt $deadline)
    throw "Startup was not confirmed within two minutes. See $dataRoot\stderr.log."
} finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
