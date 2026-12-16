@echo off
cd /d "%~dp0"
echo Starting Tripura TET-II History App at http://localhost:8765 ...
start "" http://localhost:8765/index.html
python -m http.server 8765
pause
