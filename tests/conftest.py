"""Gemeinsames für alle Tests: Projektordner und ein lokaler Webserver für die Browser-Tests."""
import os
import socket
import subprocess
import sys
import time
import urllib.request

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def free_port():
    with socket.socket() as s:
        s.bind(("localhost", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="session")
def base_url():
    port = int(os.environ.get("TEST_PORT") or free_port())
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port)], cwd=ROOT,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    url = f"http://localhost:{port}"
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(f"{url}/index.html", timeout=1)
                break
            except OSError:
                time.sleep(0.2)
        else:
            pytest.fail("Testserver startet nicht")
        yield url
    finally:
        server.terminate()
