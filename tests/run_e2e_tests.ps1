& (Join-Path $PSScriptRoot "run_browser_test.ps1") -TestHtmlName "test_e2e.html" -Port 18934 -BudgetMs 5000
exit $LASTEXITCODE
