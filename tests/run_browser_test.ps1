param(
  [Parameter(Mandatory = $true)][string]$TestHtmlName,
  [int]$Port = 18931,
  [int]$BudgetMs = 4500
)

$ErrorActionPreference = "Stop"
$testsDir = $PSScriptRoot
$projectDir = Split-Path -Parent $testsDir
$testFile = Join-Path $testsDir $TestHtmlName

if (-not (Test-Path $testFile -PathType Leaf)) {
  Write-Error "Test file not found: $testFile"
  exit 1
}

$slug = [System.IO.Path]::GetFileNameWithoutExtension($TestHtmlName)
$profileDir = Join-Path $env:TEMP "hcq_chrome_$slug"
$outFile = Join-Path $env:TEMP "hcq_${slug}_out.txt"
$errFile = Join-Path $env:TEMP "hcq_${slug}_err.txt"

$sync = [hashtable]::Synchronized(@{ Stop = $false; Ready = $false; Err = "" })
$rs = [runspacefactory]::CreateRunspace()
$rs.Open()
$ps = [powershell]::Create()
$ps.Runspace = $rs
[void]$ps.AddScript({
  param($proj, $tDir, $p, $sync)
  $listener = New-Object System.Net.HttpListener
  $listener.Prefixes.Add("http://127.0.0.1:$p/")
  $mime = @{
    ".html" = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
  }
  try {
    $listener.Start()
    $sync.Ready = $true
    while (-not $sync.Stop) {
      $ar = $listener.BeginGetContext($null, $null)
      while (-not $ar.AsyncWaitHandle.WaitOne(150)) {
        if ($sync.Stop) { break }
      }
      if ($sync.Stop) { break }
      $ctx = $listener.EndGetContext($ar)
      $reqPath = $ctx.Request.Url.AbsolutePath.TrimStart("/")
      if (-not $reqPath) { $reqPath = "index.html" }
      $filePath = if ($reqPath -like "tests/*") {
        Join-Path $tDir ($reqPath.Substring(6))
      } else {
        Join-Path $proj $reqPath
      }
      if (Test-Path $filePath -PathType Leaf) {
        $ext = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
        $ctx.Response.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { "application/octet-stream" }
        $bytes = [System.IO.File]::ReadAllBytes($filePath)
        $ctx.Response.StatusCode = 200
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $ctx.Response.StatusCode = 404
      }
      $ctx.Response.Close()
    }
  } catch {
    $sync.Err = $_.Exception.Message
  } finally {
    if ($listener.IsListening) { $listener.Stop() }
    $listener.Close()
  }
}).AddArgument($projectDir).AddArgument($testsDir).AddArgument($Port).AddArgument($sync)

$async = $ps.BeginInvoke()

$waitCount = 0
while (-not $sync.Ready -and -not $sync.Err -and $waitCount -lt 30) {
  Start-Sleep -Milliseconds 100
  $waitCount++
}

try {
  if ($sync.Err) {
    Write-Output "SERVER_ERR=$($sync.Err)"
    exit 1
  }
  $args = @(
    "--headless=new",
    "--disable-gpu",
    "--dump-dom",
    "--virtual-time-budget=$BudgetMs",
    "`"--user-data-dir=$profileDir`"",
    "http://127.0.0.1:$Port/tests/$TestHtmlName"
  )
  $proc = Start-Process -FilePath "C:\Program Files\Google\Chrome\Application\chrome.exe" -ArgumentList $args -RedirectStandardOutput $outFile -RedirectStandardError $errFile -PassThru
  if (-not $proc.WaitForExit(20000)) {
    $proc.Kill()
    Write-Output "CHROME_TIMEOUT"
    exit 1
  }
  $dom = if (Test-Path $outFile) { Get-Content $outFile -Raw } else { "" }
  if ($dom -match '(?s)<pre id="results">(.*?)</pre>') {
    Write-Output $Matches[1]
    if ($Matches[1] -notmatch '^ALL TESTS PASSED') { exit 1 }
  } else {
    Write-Output "NO_RESULTS_FOUND"
    exit 1
  }
} finally {
  $sync.Stop = $true
  try { [void]$ps.EndInvoke($async) } catch {}
  $ps.Dispose()
  $rs.Close()
  $rs.Dispose()
}

