@echo off
cd /d "%~dp0.."
echo Scoring step: grading the saved answers (about 5-15 min)...
node eval\judge.mjs
if errorlevel 1 (echo FAILED - check internet and try again) else (echo ALL DONE)
pause
