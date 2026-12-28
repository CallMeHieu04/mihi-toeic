param([switch]$Install, [switch]$Scheduled)
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'MiHi-TOEIC'
$configFile = Join-Path $root 'neon.dpapi'
$taskName = 'MiHi TOEIC - Daily Neon Backup'
$node = 'C:\Program Files\nodejs\node.exe'
if ($Install) {
    if (!(Test-Path -LiteralPath $configFile)) { throw 'Missing protected connection.' }
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -File "' + $PSCommandPath + '" -Scheduled') -WorkingDirectory $PSScriptRoot
    $daily = New-ScheduledTaskTrigger -Daily -At '20:00'
    $login = New-ScheduledTaskTrigger -AtLogOn -User $user
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 30) -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($daily,$login) -Settings $settings -Principal $principal | Select-Object TaskName,State
    exit 0
}
$env:MIHI_BACKUP_DIR = $root
$env:MIHI_STATE_DIR = $root
$status = Join-Path $root 'status.log'
try {
    if ($Scheduled) {
        $now = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(7))
        $folder = Join-Path $root 'backups'
        $dates = @($now.ToString('yyyy-MM-dd'))
        if ($now.Hour -lt 20) { $dates += $now.AddDays(-1).ToString('yyyy-MM-dd') }
        foreach ($day in $dates) {
            if (Test-Path -Path "$folder\mihi-$day-*.json.gz" -PathType Leaf) { exit 0 }
        }
    }
    $secure = ConvertTo-SecureString (Get-Content -LiteralPath $configFile -Raw)
    $env:DATABASE_URL = [Net.NetworkCredential]::new('', $secure).Password
    & $node (Join-Path $PSScriptRoot 'backup-offsite.js')
    if ($LASTEXITCODE -ne 0) { throw 'Backup failed' }
    Add-Content -LiteralPath $status -Value ("{0:o} OK" -f (Get-Date))
} catch {
    Add-Content -LiteralPath $status -Value ("{0:o} FAILED" -f (Get-Date))
    exit 1
} finally {
    $env:DATABASE_URL = $null
}
