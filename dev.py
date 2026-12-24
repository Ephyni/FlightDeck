"""Local preview server for FlightDeck. Refreshes the page when a file is saved.

Run:  python3 dev.py        then open http://localhost:5173

Only for working on the site: the published site does not use this file.
"""
import os
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
WATCHED = (".html", ".css", ".js", ".json", ".png", ".jpg", ".webp", ".svg", ".glb", ".mp3")

# Added to the page on its way to the browser. The file on disk is not changed.
CLIENT = b"""<script>
  window.flightdeckDev = { resume: sessionStorage.getItem('fd-resume') === '1' };
  sessionStorage.removeItem('fd-resume');
  new EventSource('/__changes').onmessage = (e) => {
    if (e.data === 'css') {
      document.querySelectorAll('link[rel="stylesheet"][href^="css/"]').forEach((l) => {
        l.href = l.getAttribute('href').split('?')[0] + '?' + Date.now();
      });
      return;
    }
    if (!document.body.classList.contains('intro')) sessionStorage.setItem('fd-resume', '1');
    location.reload();
  };
</script>
"""


def snapshot():
    """Map each watched file to its last-saved time."""
    files = {}
    for folder, dirs, names in os.walk(ROOT):
        dirs[:] = [d for d in dirs if not d.startswith(".") and d not in ("node_modules", "__pycache__")]
        for name in names:
            if name.endswith(WATCHED):
                path = os.path.join(folder, name)
                try:
                    files[path] = os.stat(path).st_mtime_ns
                except FileNotFoundError:
                    pass
    return files


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        path = self.path.split("?")[0].split("#")[0]
        if path == "/__changes":
            return self.stream_changes()
        if path in ("/", "/index.html"):
            return self.send_page()
        return super().do_GET()

    def send_head(self):
        # Keep hidden files such as .git out of reach.
        relative = os.path.relpath(self.translate_path(self.path), ROOT)
        if any(part.startswith(".") and part != "." for part in relative.split(os.sep)):
            self.send_error(404)
            return None
        return super().send_head()

    def send_page(self):
        with open(os.path.join(ROOT, "index.html"), "rb") as f:
            page = f.read().replace(b"</head>", CLIENT + b"</head>", 1)
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(page)))
        self.end_headers()
        self.wfile.write(page)

    def stream_changes(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        seen, quiet = snapshot(), 0
        try:
            while True:
                time.sleep(0.4)
                now = snapshot()
                if now != seen:
                    time.sleep(0.15)  # let a multi-file save finish
                    now = snapshot()
                    changed = {p for p in now.keys() | seen.keys() if now.get(p) != seen.get(p)}
                    seen, quiet = now, 0
                    kind = "css" if all(p.endswith(".css") for p in changed) else "page"
                    self.wfile.write(f"data: {kind}\n\n".encode())
                    self.wfile.flush()
                elif quiet >= 12:
                    quiet = 0
                    self.wfile.write(b": still here\n\n")  # notices closed tabs
                    self.wfile.flush()
                else:
                    quiet += 1
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    # The page asks for many files at once; the default queue of 5 drops some of them.
    ThreadingHTTPServer.request_queue_size = 128
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    server.daemon_threads = True
    print(f"FlightDeck preview: http://localhost:{PORT} (Ctrl+C to stop)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
