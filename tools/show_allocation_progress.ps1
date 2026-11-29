param([switch]$NoOpen, [string]$State = '')
$ErrorActionPreference = 'Stop'
$allocationRoot = Split-Path -Parent $PSScriptRoot
$allocationActive = Join-Path $allocationRoot 'docs/allocation-progress/active-goal-progress.json'
if (-not $State) {
    if (Test-Path -LiteralPath $allocationActive) {
        $State = [string](Get-Content -LiteralPath $allocationActive -Raw | ConvertFrom-Json).state
    } else { $State = 'docs/allocation-progress/final30-goal-state.json' }
}
$allocationState = [IO.Path]::GetFullPath((Join-Path $allocationRoot $State))
$allocationHealthPath = [IO.Path]::ChangeExtension($allocationState, '.health.json')
if (Test-Path -LiteralPath $allocationHealthPath) {
    $allocationHealth = Get-Content -LiteralPath $allocationHealthPath -Raw | ConvertFrom-Json
    $allocationExisting = Get-CimInstance Win32_Process -Filter "ProcessId=$($allocationHealth.pid)" -ErrorAction SilentlyContinue
    if ($allocationExisting -and $allocationExisting.CommandLine -like '*goal_progress.py*' -and $allocationHealth.state -eq $allocationState) {
        if (-not $NoOpen) {
            $allocationGoal = Get-Content -LiteralPath $allocationState -Raw | ConvertFrom-Json
            $allocationShell = New-Object -ComObject WScript.Shell
            $null = $allocationShell.AppActivate([string]$allocationGoal.title)
        }
        Write-Output "Native progress window already running (PID $($allocationHealth.pid))."
        return
    }
}
if ($NoOpen) { return }
$allocationPython = Join-Path $allocationRoot 'backend/.venv/Scripts/pythonw.exe'
if (-not (Test-Path -LiteralPath $allocationPython)) { $allocationPython = (Get-Command pythonw).Source }
$allocationScript = Join-Path $PSScriptRoot 'goal_progress.py'
$allocationProcess = Start-Process -FilePath $allocationPython -ArgumentList @('"' + $allocationScript + '"', '--state', '"' + $allocationState + '"') -WorkingDirectory $allocationRoot -PassThru
Write-Output "Native progress window started (launcher PID $($allocationProcess.Id))."
