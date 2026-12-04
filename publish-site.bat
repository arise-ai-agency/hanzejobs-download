@echo off
REM Publishes the download website + the web app (site\app) to github.com/arise-ai-agency/hanzejobs-download (GitHub Pages).
cd /d "%~dp0"
copy /y ..\logo.svg logo.svg >nul
copy /y ..\download\HanzeJobs.apk HanzeJobs.apk >nul || ( echo [X] APK not found - run mobile\build-apk.bat first & goto end )
echo Copying the web app into app\ ...
if exist app rmdir /s /q app
mkdir app
for %%F in (index.html job.html logo.svg) do copy /y "..\%%F" app\ >nul
for %%D in (css js data vendor) do xcopy /e /i /q /y "..\%%D" "app\%%D" >nul
if not exist .git (
  git init -b main >nul
  git remote add origin https://github.com/arise-ai-agency/hanzejobs-download.git
)
git add -A
git commit -m "Update HanzeJobs download page, web app and APK %date%" >nul
git push -u origin main
echo.
echo Published. Site: https://arise-ai-agency.github.io/hanzejobs-download/
echo Web app:        https://arise-ai-agency.github.io/hanzejobs-download/app/
:end
pause
