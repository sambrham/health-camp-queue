$runners = @(
  "run_token_tests.ps1",
  "run_staff_tests.ps1",
  "run_display_tests.ps1",
  "run_e2e_tests.ps1",
  "run_server_tests.ps1",
  "run_multidevice_tests.ps1"
)

$failed = 0
foreach ($runner in $runners) {
  Write-Output "=== $runner ==="
  & (Join-Path $PSScriptRoot $runner)
  if ($LASTEXITCODE -ne 0) {
    $failed += 1
  }
}

if ($failed -gt 0) {
  Write-Error "$failed test suite(s) failed."
  exit 1
}
Write-Output "ALL SUITES PASSED."
exit 0
