& (Join-Path $PSScriptRoot "run_browser_test.ps1") -TestHtmlName "test_display.html" -Port 18933 -BudgetMs 4500
exit $LASTEXITCODE

