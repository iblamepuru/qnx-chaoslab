"""Package the guided Raspberry Pi view as a local file with no server or CDN."""

import base64
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


def data_uri(mime, payload):
    return f"data:{mime};base64," + base64.b64encode(payload).decode("ascii")


def build():
    # Named imports keep embedded modules independent of the file:// origin.
    modules = {}
    for name in ("three", "pi-scene", "pi"):
        js = (WEB / (name + ".js")).read_text(encoding="utf-8")
        for key in modules:
            js = js.replace(f'from "./{key}.js"', f'from "{key}"')
        modules[name] = data_uri("text/javascript", js.encode("utf-8"))
    imports = json.dumps({"imports": modules})
    font = data_uri("font/woff2", (WEB / "manrope.woff2").read_bytes())
    css = (WEB / "style.css").read_text().replace("/manrope.woff2", font)
    sample = json.loads((ROOT / "evidence/bench-A.json").read_bytes())
    rows = json.dumps(sample["rows"]).replace("<", r"\u003c")
    licenses = html.escape(
        "\n\n".join(
            p.read_text()
            for p in [ROOT / "LICENSE", WEB / "OFL.txt", WEB / "THREE-LICENSE.txt"]
        )
    )
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ChaosLab · Raspberry Pi 4 walkthrough</title>
<link rel="icon" href="data:,">
<style>{css}</style>
<script type="importmap">{imports}</script>
</head>
<body>
<nav><div class="wrap flex"><div class="brand">ChaosLab</div>
<span class="grow"></span><span class="mono">Offline · QNX 8.0 target</span></div></nav>
<main class="wrap">
<article id="pi">Open this file in a current browser with JavaScript and WebGL 2 enabled.</article>
<details class="piInfo"><summary>How can I run a live test?</summary>
<p>On x86-64 Linux, launch the ChaosLab server with <code>make run</code> from the project directory after setup. Open <code>http://127.0.0.1:3000/#raspberry-pi</code> and select <b>Start live test</b> to run the compiled controller with a virtual sensor. This standalone file only plays recorded states.</p></details>
<details class="piInfo"><summary>Open-source licenses</summary><pre>{licenses}</pre></details>
</main>
<script type="module">
import {{ piWalkthrough }} from "pi";
piWalkthrough({{rows:{rows}}}, {{busy: () => false}})(true);
</script>
</body></html>
"""


if __name__ == "__main__":
    output = ROOT / "build/ChaosLab-Raspberry-Pi.html"
    output.parent.mkdir(exist_ok=True)
    output.write_text(build(), encoding="utf-8")
    print(output)
