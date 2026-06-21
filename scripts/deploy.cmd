@echo off
setlocal

set DEPLOYMENT_ID=AKfycbzVi_3-7LnbHR0xyckS1hZnuFk9ZZ8ROJt-erhmQ14L-onaNMFbSLEVO8cuQ7C2nEQmYw

call npm.cmd run verify
if errorlevel 1 exit /b %errorlevel%

call npx.cmd clasp push --force
if errorlevel 1 exit /b %errorlevel%

call npx.cmd clasp deploy --deploymentId %DEPLOYMENT_ID%
if errorlevel 1 exit /b %errorlevel%

call npx.cmd clasp deployments
