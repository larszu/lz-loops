@echo off
cd /d "%~dp0"
where ffmpeg >nul 2>nul || echo Hinweis: ffmpeg fehlt - Videos lassen sich dann nicht schreiben.
python server.py
pause
