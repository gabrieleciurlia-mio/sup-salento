#!/bin/bash
# Doppio clic su questo file per aprire la pagina.
# Serve un server locale: i moduli JavaScript non si caricano aprendo il file
# direttamente dal Finder (i browser lo bloccano per sicurezza).
cd "$(dirname "$0")" || exit 1
PORTA=8777
if ! curl -s -o /dev/null "http://localhost:$PORTA"; then
  python3 ../scripts/server.py "$PORTA" >/dev/null 2>&1 &
  sleep 1
fi
IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null)
echo "SUP Salento e' aperta nel browser."
[ -n "$IP" ] && echo "Dal telefono, sullo stesso Wi-Fi:  http://$IP:$PORTA"
open "http://localhost:$PORTA/index.html"
