#!/usr/bin/env python3
"""Server locale per la pagina, senza cache e raggiungibile dal telefono.

Due cose che `python3 -m http.server` non fa:
1. dice al browser di non tenere nulla in cache — senza, dopo una modifica si finisce
   con HTML nuovo e JavaScript vecchio, che esplode con "Cannot read properties of null";
2. ascolta su tutta la rete locale, cosi' la pagina si apre anche dal telefono
   collegato allo stesso Wi-Fi (stampa l'indirizzo da digitare).

Serve solo dentro casa: nessun dato sensibile, ma resta comunque una cartella
esposta a chi e' sulla stessa rete.

Uso: python3 scripts/server.py [porta]
"""
import functools
import http.server
import os
import socket
import sys


class SenzaCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, *args):
        pass


def indirizzo_locale():
    """L'IP del Mac sulla rete di casa, quello da digitare sul telefono."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(('8.8.8.8', 80))   # non invia nulla: serve solo a scegliere l'interfaccia
            return s.getsockname()[0]
    except OSError:
        return None


if __name__ == '__main__':
    porta = int(sys.argv[1]) if len(sys.argv) > 1 else 8777
    radice = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
    handler = functools.partial(SenzaCache, directory=os.path.abspath(radice))
    print(f'Su questo Mac:  http://localhost:{porta}')
    ip = indirizzo_locale()
    if ip:
        print(f'Dal telefono:   http://{ip}:{porta}   (stesso Wi-Fi)')
    print('ctrl-C per fermare')
    http.server.ThreadingHTTPServer(('0.0.0.0', porta), handler).serve_forever()
