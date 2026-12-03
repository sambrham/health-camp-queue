& (Join-Path $PSScriptRoot "run_browser_test.ps1") -TestHtmlName "test_token.html" -Port 18931 -BudgetMs 3500
exit $LASTEXITCODE

