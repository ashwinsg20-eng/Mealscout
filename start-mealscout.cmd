@echo off
rem Double-click to start MealScout and open it in the browser. Keep the windows it opens: closing them stops the app.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-mealscout.ps1"
pause
