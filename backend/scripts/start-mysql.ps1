$mysqld = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe'
$dataDir = Join-Path $PSScriptRoot '..\..\mysql-data' | Resolve-Path -ErrorAction SilentlyContinue
$baseDir = 'C:\Program Files\MySQL\MySQL Server 8.4'

if (-not $dataDir) {
  Write-Error "mysql-data not found. Run MySQL initialize first (see README)."
  exit 1
}

$existing = Get-Process mysqld -ErrorAction SilentlyContinue
if ($existing) {
  Write-Host "mysqld already running (PID $($existing.Id -join ', '))"
  exit 0
}

Write-Host "Starting MySQL with datadir $dataDir ..."
Start-Process -FilePath $mysqld -ArgumentList @(
  "--datadir=$dataDir",
  "--basedir=$baseDir",
  "--port=3306",
  "--bind-address=127.0.0.1",
  "--lc-messages-dir=$baseDir\share"
) -WindowStyle Hidden

Start-Sleep -Seconds 5
& "$baseDir\bin\mysqladmin.exe" --host=127.0.0.1 --port=3306 -uroot ping
