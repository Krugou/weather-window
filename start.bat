@echo off
cd /d "%~dp0"
set PORT=5240
start "" /b powershell -NoProfile -Command "for($i=0;$i -lt 120;$i++){try{(New-Object Net.Sockets.TcpClient('localhost',%PORT%)).Close();Start-Process chrome '--app=http://localhost:%PORT%/';break}catch{Start-Sleep -Milliseconds 500}}"
python -m http.server %PORT% --bind 127.0.0.1
pause
