@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js LTS em https://nodejs.org ou abra a versao online.
  pause
  exit /b 1
)
echo.
echo Esconde-Esconde
echo Abra http://localhost:4173 no navegador.
echo Mantenha esta janela aberta enquanto joga. Ctrl+C encerra o servidor.
echo.
node tools/serve.mjs
pause
