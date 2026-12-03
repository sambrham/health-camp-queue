& (Join-Path $PSScriptRoot "run_browser_test.ps1") -TestHtmlName "test_staff.html" -Port 18932 -BudgetMs 4500
exit $LASTEXITCODE

