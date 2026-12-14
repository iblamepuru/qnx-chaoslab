"""Optional end-to-end check. See README for requirements."""

import json
import shutil
import sys
import threading
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from lab import Handler, ThreadingHTTPServer


def guide(page):
    expect(page.locator("#piScene canvas")).to_be_visible()
    page.locator('[data-phase="0"]').click()
    expect(page.locator("#piState")).to_have_text("Motor running")
    page.locator("#piCable").click()
    expect(page.locator("#piIn")).to_have_text("Cable disconnected")
    expect(page.locator("#piOut")).to_have_text("Red · Stopped")
    page.locator("#piCable").click()
    expect(page.locator("#piOut")).to_have_text("Amber · Stopped")
    expect(page.locator("#piState")).to_have_text("Checking 2/3")
    expect(page.locator("#piOut")).to_have_text("Green · Spinning", timeout=9000)


def run():
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=shutil.which("chromium"),
            args=["--enable-unsafe-swiftshader"],
        )
        page = browser.new_page(viewport={"width": 390, "height": 844}, offline=True)
        page.on("pageerror", lambda e: errors.append(e))
        page.set_content((ROOT / "build/ChaosLab-Raspberry-Pi.html").read_text())
        guide(page)
        expect(page.locator("#piLive")).to_be_hidden()
        assert page.evaluate("document.body.scrollWidth <= innerWidth")
        page.close()
        print("Offline mobile walkthrough passed", flush=True)

        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            server.remote = None
            threading.Thread(target=server.serve_forever, daemon=True).start()
            page = browser.new_page()
            page.on("pageerror", lambda e: errors.append(e))
            url = f"http://127.0.0.1:{server.server_port}/"
            page.goto(url)
            page.locator("#openPi").click()
            guide(page)
            page.locator("#piLive").click()
            expect(page.locator("#piSource")).to_contain_text("Live · Linux host")
            expect(page.locator("#piState")).to_have_text("Motor running")
            page.locator("#piCable").click()
            expect(page.locator("#piIn")).to_have_text("Cable disconnected")
            expect(page.locator("#piOut")).to_have_text("Red · Stopped")
            expect(page.locator("#piOut")).to_have_text(
                "Green · Spinning", timeout=9000
            )
            expect(page.locator("#piCable")).to_have_text("Inspect test", timeout=20000)
            print(page.locator(".piNarration").inner_text(), flush=True)
            page.locator("#piCable").click()
            expect(page.locator("#sourceTag")).to_contain_text("Live demo")
            with page.expect_download() as capture:
                page.locator("#export").click()
            result = json.loads(capture.value.path().read_text())
            assert len(result["rows"]) == 300
            missing = [r for r in result["rows"] if r["rx"] == -1]
            assert len(missing) == 60 and all(r["state"] == 0 for r in missing)
            assert result["summary"]["unsafe_motion"] == 0
            page.goto(url + "#raspberry-pi")
            page.reload()
            expect(page.locator("#piScene canvas")).to_be_visible()
            server.shutdown()
        browser.close()
        assert not errors, errors
        print(
            "Pi button, live disconnect, automatic recovery, export and direct link passed"
        )


if __name__ == "__main__":
    run()
