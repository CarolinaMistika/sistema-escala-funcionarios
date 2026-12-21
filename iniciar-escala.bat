@echo off
rem ============================================================
rem  Escala de Funcionarios - Iniciar sistema
rem  Duplo clique neste arquivo para ligar o sistema.
rem  O backup diario e feito automaticamente neste momento.
rem  Para desligar, feche esta janela.
rem ============================================================

cd /d "%~dp0"

echo Iniciando o Sistema de Escala de Funcionarios...
echo.
echo Quando aparecer "Local: http://localhost:5173", abra o Google Chrome
echo nesse endereco. Para o celular ou outro computador, use o endereco
echo "Rede" que aparece na lista.
echo.

npm run dev:all

pause
