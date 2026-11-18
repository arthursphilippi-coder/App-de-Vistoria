@echo off
chcp 65001 >nul
echo ============================================
echo  App de Vistoria - teste no computador
echo ============================================
echo Deixe esta janela aberta. O navegador vai abrir sozinho.
echo Para encerrar, feche esta janela.
echo.
start "" http://localhost:8080/index.html
where py >nul 2>nul && (py -m http.server 8080 & goto :fim)
where python >nul 2>nul && (python -m http.server 8080 & goto :fim)
echo.
echo NAO ENCONTREI O PYTHON neste computador.
echo Instale em https://www.python.org/downloads/ (marque "Add Python to PATH") e abra este arquivo de novo.
pause
:fim
