"""Build and smoke-test the bundled tool on x86_64 Linux."""
import json
import os
import platform
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path


def main():
    if sys.platform != "linux" or platform.machine() != "x86_64":
        raise SystemExit("Run on Linux x86_64 (e.g. Ubuntu under WSL).")
    source = Path(__file__).resolve().parents[1] / "executas" / "ai-deck-studio"
    config = json.loads((source / "executa.json").read_text(encoding="utf-8"))
    artifact = config["distribution"]["profiles"]["binary"]["binary_artifacts"]["linux-x86_64"]
    output = source / artifact["path"].format(version=config["version"])
    output.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        name = artifact["entrypoint"]
        subprocess.run([sys.executable, "-m", "PyInstaller", "--onefile", "--name", name,
                        "--log-level", "WARN", "--paths", str(source),
                        str(source / "ai_deck_studio_plugin.py")],
                       check=True, cwd=tmp, env={**os.environ, "PYINSTALLER_CONFIG_DIR": tmp})
        program = Path(tmp) / "dist" / name
        requests = [{"id": 1, "method": "describe"}, {"id": 2, "method": "invoke",
                     "params": {"tool": "create_deck", "arguments": {"deckId": "smoke"}}}]
        payload = "".join(json.dumps(dict(r, jsonrpc="2.0"))+"\n" for r in requests)
        result = subprocess.run([str(program)], input=payload, text=True, stdout=subprocess.PIPE,
                                check=True, timeout=30, cwd=tmp, env={"PATH": os.defpath})
        description, created = map(json.loads, result.stdout.splitlines())
        if not description["result"]["tools"] or created["result"]["data"]["deckId"] != "smoke":
            raise RuntimeError("Tool check failed")
        with tarfile.open(output, "w:gz") as archive:
            archive.add(program, arcname=name)
    print(output)


if __name__ == "__main__":
    main()
