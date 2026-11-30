@echo off
cd /d "%~dp0"
echo Esconde-Esconde multiplayer
echo Se esta for a primeira execucao, instale as dependencias com npm install
echo ou pnpm install. Depois, abra http://localhost:3000 em duas abas.
echo A janela precisa permanecer aberta enquanto o servidor estiver ativo.
node server/index.js
pause
