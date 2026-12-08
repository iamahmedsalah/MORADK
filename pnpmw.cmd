@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "MORADK_PNPM_BIN=%TEMP%\moradk-pnpm-shim"

where.exe corepack.cmd >nul 2>&1
if errorlevel 1 (
  echo MORADK requires Node.js 24 with Corepack. 1>&2
  exit /b 1
)

if not exist "%MORADK_PNPM_BIN%\pnpm.cmd" (
  if not exist "%MORADK_PNPM_BIN%" mkdir "%MORADK_PNPM_BIN%"
  call corepack.cmd enable --install-directory "%MORADK_PNPM_BIN%" pnpm
  if errorlevel 1 exit /b 1
)

set "PATH=%MORADK_PNPM_BIN%;%PATH%"
pushd "%~dp0" || exit /b 1
call "%MORADK_PNPM_BIN%\pnpm.cmd" %*
set "MORADK_PNPM_EXIT=%ERRORLEVEL%"
popd
exit /b %MORADK_PNPM_EXIT%
