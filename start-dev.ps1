# start-dev.ps1 - PowerShell equivalent of start-dev.sh.
# Boots backend (FastAPI :8000), frontend (Vite :5173) and LiteLLM (:4000)
# as background Jobs, streams stdout to .logs\, and Ctrl+C stops all three.

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir   = $ScriptDir
$GptCcDir  = Resolve-Path (Join-Path $ScriptDir '..\gpt-cc') -ErrorAction SilentlyContinue
$LogDir    = Join-Path $RootDir '.logs'

if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir | Out-Null
}

if (-not $GptCcDir -or -not (Test-Path $GptCcDir)) {
    Write-Host "[start-dev] WARN: ..\gpt-cc not found - LiteLLM will be skipped." -ForegroundColor Yellow
    $GptCcDir = $null
}

$Jobs = @()

function Start-DevJob {
    param(
        [string]$Name,
        [string]$Cwd,
        [scriptblock]$Body
    )
    $logFile = Join-Path $LogDir "$Name.log"
    Write-Host "[start-dev] starting $Name (cwd=$Cwd, log=$logFile)"

    # Redirect stdout/stderr inside the job so logs land in the file.
    $job = Start-Job -Name $Name -ArgumentList $Cwd, $logFile, $Body -ScriptBlock {
        param($cwd, $log, $body)
        Set-Location $cwd
        & $body *>&1 | Tee-Object -FilePath $log
    }
    Write-Host ("[start-dev]   {0} jobId={1}" -f $Name, $job.Id)
    return $job
}

try {
    $Jobs += Start-DevJob -Name 'backend' -Cwd (Join-Path $RootDir 'backend') -Body {
        uv run uvicorn app.main:app --reload --port 8000
    }
    $Jobs += Start-DevJob -Name 'frontend' -Cwd (Join-Path $RootDir 'frontend') -Body {
        npm run dev
    }
    if ($GptCcDir) {
        $Jobs += Start-DevJob -Name 'litellm' -Cwd $GptCcDir -Body {
            # uv-run.sh requires bash; on Windows fall back to invoking uv directly.
            if ($IsWindows) {
                uv run litellm --config config.yaml
            } else {
                bash ./uv-run.sh
            }
        }
    }

    Write-Host ''
    Write-Host '[start-dev] backend  -> http://localhost:8000'
    Write-Host '[start-dev] frontend -> http://localhost:5173'
    if ($GptCcDir) {
        Write-Host '[start-dev] litellm  -> http://localhost:4000'
    }
    Write-Host '[start-dev] press Ctrl+C to stop all.'

    # Stream job output live until Ctrl+C / a job exits.
    while ($true) {
        foreach ($j in $Jobs) {
            Receive-Job -Job $j -ErrorAction SilentlyContinue | Out-Host
        }
        Start-Sleep -Milliseconds 500
        if ($Jobs | Where-Object { $_.State -ne 'Running' }) {
            # If something has stopped, drain it but keep looping so other jobs
            # remain visible. The user can Ctrl+C to exit.
        }
    }
}
finally {
    Write-Host ''
    Write-Host '[start-dev] stopping background jobs...'
    foreach ($j in $Jobs) {
        if ($j -and $j.State -eq 'Running') {
            Stop-Job -Job $j -ErrorAction SilentlyContinue
        }
        Remove-Job -Job $j -Force -ErrorAction SilentlyContinue
    }
    Write-Host '[start-dev] done.'
}
