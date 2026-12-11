@echo off
cd /d "%~dp0\.."
echo Step 1/2: testing the live site (about 15 min)...
node eval\run-eval.mjs https://aura-career.vercel.app eval\tasks.json || goto :err
echo Step 2/2: baseline + automatic scoring (about 15 min)...
node eval\judge.mjs || goto :err
echo.
echo ALL DONE. Go back to Claude and type: done
pause
exit /b 0
:err
echo Something failed. Copy the message above and send it to Claude.
pause
