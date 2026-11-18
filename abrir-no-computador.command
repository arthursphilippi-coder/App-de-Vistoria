#!/bin/bash
cd "$(dirname "$0")"
echo "App de Vistoria - teste no computador (feche esta janela para encerrar)"
(sleep 1; open "http://localhost:8080/index.html" 2>/dev/null || xdg-open "http://localhost:8080/index.html") &
python3 -m http.server 8080
