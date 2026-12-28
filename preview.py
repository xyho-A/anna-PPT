"""Local-only preview. No SDK or model connection."""
import json
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "executas" / "ai-deck-studio"))
from ai_deck_studio_plugin import invoke


class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "bundle"), **kwargs)

    def do_POST(self):
        if self.path != "/tools" or self.headers.get_content_type() != "application/json":
            return self.send_error(404)
        size = int(self.headers.get("Content-Length", 0))
        if not 0 < size <= 1000000:
            return self.send_error(413)
        try:
            request = json.loads(self.rfile.read(size))
            data = json.dumps(invoke(request["method"], request["args"])).encode()
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    with ThreadingHTTPServer(("127.0.0.1", port), Preview) as server:
        print(f"Offline preview: http://127.0.0.1:{port}", flush=True)
        server.serve_forever()
