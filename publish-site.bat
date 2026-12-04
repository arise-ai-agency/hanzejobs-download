@echo off
REM Publishes the download website (this folder) to github.com/arise-ai-agency/hanzejobs-download (GitHub Pages).
cd /d "%~dp0"
copy /y ..\logo.svg logo.svg >nul
copy /y ..\download\HanzeJobs.apk HanzeJobs.apk >nul || ( echo [X] APK not found - run mobile\build-apk.bat first & goto end )
if not exist .git (
  git init -b main >nul
  git remote add origin https://github.com/arise-ai-agency/hanzejobs-download.git
)
git add -A
git commit -m "Update HanzeJobs download page and APK %date%" >nul
git push -u origin main
echo.
echo Published. Site: https://arise-ai-agency.github.io/hanzejobs-download/
:end
pause
