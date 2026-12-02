@echo off
setlocal

set "releaseNode=node.exe"
if exist "%ProgramFiles%\nodejs\node.exe" set "releaseNode=%ProgramFiles%\nodejs\node.exe"
if exist "%ProgramW6432%\nodejs\node.exe" set "releaseNode=%ProgramW6432%\nodejs\node.exe"

if /i "%~1"=="signin" (
    "%releaseNode%" --env-file-if-exists="%~dp0..\.env" "%~dp0release-agent.mjs" --sign-in
    exit /b
)

"%releaseNode%" --env-file-if-exists="%~dp0..\.env" "%~dp0release-web.mjs"
exit /b
