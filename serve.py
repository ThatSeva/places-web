#!/usr/bin/env python3
"""Start Saved Places on your own computer (Linux or Windows). No installs needed.

Run:   python serve.py        (Windows: py serve.py)
Then it opens http://localhost:8765/ in your browser. In Chrome or Edge you can install it
as an app (the "Install app" button, or the install icon in the address bar).
Keep the address the same (always localhost:8765): your saved places belong to that address.
"""
import http.server
import os
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("PORT", 8765))   # keep the default: your places belong to this address
URL = f"http://localhost:{PORT}/"


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows can map .js to text/plain, which breaks ES modules. Set the types explicitly.
    extensions_map = {
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".html": "text/html",
        ".json": "application/json",
        ".webmanifest": "application/manifest+json",
        ".png": "image/png",
        ".svg": "image/svg+xml",
        "": "application/octet-stream",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    # On Windows, address reuse would let a second copy bind the same port.
    allow_reuse_address = sys.platform != "win32"


def main():
    try:
        server = Server(("127.0.0.1", PORT), Handler)
    except OSError:
        print(f"Port {PORT} is already in use, probably Saved Places is already running.\nOpening {URL}")
        webbrowser.open(URL)
        return
    print(f"Saved Places is running at {URL}\nPress Ctrl+C to stop.")
    threading.Timer(0.5, lambda: webbrowser.open(URL)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
