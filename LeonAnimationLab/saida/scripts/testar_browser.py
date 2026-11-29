"""Executa a página independente em Chromium/WebGL via HTTP local."""
import argparse
import functools
import http.server
import json
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def run(behavior=False, speech=False):
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(args=["--autoplay-policy=no-user-gesture-required", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
                page = browser.new_page(viewport={"width": 1140, "height": 780}, device_scale_factor=1)
                query = "?fala" if speech else "?comportamento" if behavior else ""
                page.goto(f"http://127.0.0.1:{server.server_port}/validacao/{query}", wait_until="domcontentloaded")
                page.wait_for_selector("body[data-result]", timeout=240000)
                status = page.locator("#status").inner_text()
                report = json.loads(page.locator("#result").inner_text())
                print(status, report, flush=True)
                if page.locator("body").get_attribute("data-result") != "ok":
                    raise RuntimeError(status)
                report["chromium"] = browser.version
                (ROOT / "validacao" / ("fala.json" if speech else "comportamento.json" if behavior else "resultado.json")).write_text(json.dumps(report, indent=2)+"\n")
                page.locator("#frames").screenshot(path=ROOT / "validacao" / ("fala.png" if speech else "olhar.png" if behavior else "piscada.png"))
                browser.close()
        finally:
            server.shutdown()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--comportamento", action="store_true")
    parser.add_argument("--fala", action="store_true")
    args = parser.parse_args()
    run(args.comportamento, args.fala)
