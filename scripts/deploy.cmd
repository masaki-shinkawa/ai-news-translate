@echo off
setlocal

set DEPLOYMENT_ID=AKfycby6-yJbXLd4AEEWGrUgLkghwgavWXHlZoMlFPCjy3l1SpwFtQhp4mVSEk-dAKc246AIIw

call npm.cmd run verify
if errorlevel 1 exit /b %errorlevel%

call npx.cmd clasp push --force
if errorlevel 1 exit /b %errorlevel%

call npx.cmd clasp deploy --deploymentId %DEPLOYMENT_ID%
if errorlevel 1 exit /b %errorlevel%

call npx.cmd clasp deployments
