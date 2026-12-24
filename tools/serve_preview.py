#!/usr/bin/env python3
"""Local static preview server for Dawah (www/) with Cache-Control: no-store.
Binds to 0.0.0.0:4000 by default, falling back to 0.0.0.0:3000 if 4000 is unavailable.
"""

from __future__ import annotations

import functools
import http.server
import os
import socket
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WWW_DIR = ROOT / "www"


class NoStoreHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()


class ReusableThreadingHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True


def main() -> int:
    os.chdir(WWW_DIR)
    handler = functools.partial(NoStoreHTTPRequestHandler, directory=str(WWW_DIR))
    preferred_ports = [4000, 3000]
    server = None
    active_port = None
    for port in preferred_ports:
        try:
            server = ReusableThreadingHTTPServer(("0.0.0.0", port), handler)
            active_port = port
            break
        except OSError as exc:
            print(f"[preview] Port {port} unavailable ({exc}); trying fallback...", flush=True)

    if server is None or active_port is None:
        print("[preview] ERROR: Neither port 4000 nor 3000 could be bound.", file=sys.stderr, flush=True)
        return 1

    print(f"[preview] Serving {WWW_DIR} with Cache-Control: no-store on http://0.0.0.0:{active_port}/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
