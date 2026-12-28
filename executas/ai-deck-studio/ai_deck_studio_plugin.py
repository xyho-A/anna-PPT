"""Anna stdio entry point for AI Deck Studio."""
import json
import sys

from deck import snapshots
from deck.tools import METHODS, apply, parameters

MANIFEST = {
    "name": "tool-dev-ai-deck-studio",
    "version": "0.1.0",
    "tools": [{"name": name, "description": description, "parameters": parameters(name)}
              for name, description in METHODS.items()] + [
        {"name": name, "description": snapshots.DESCRIPTIONS[name],
         "parameters": {"type": "object", "properties": {k: {"type": v} for k, v in fields.items()},
                        "required": list(fields), "additionalProperties": False}}
        for name, fields in snapshots.FIELDS.items()
    ],
}


def invoke(method: str, args: dict) -> dict:
    try:
        handler = snapshots.invoke if method in snapshots.FIELDS else apply
        return {"success": True, "data": handler(method, args)}
    except (KeyError, TypeError, ValueError) as error:
        return {"success": False, "error": str(error)}


def main() -> None:
    for line in sys.stdin:
        if not line.strip():
            continue
        req = {}
        try:
            req = json.loads(line)
            if req["method"] == "describe":
                result = MANIFEST
            elif req["method"] == "health":
                result = {"status": "ready"}
            elif req["method"] == "invoke":
                result = invoke(req["params"]["tool"], req["params"].get("arguments", {}))
            else:
                raise ValueError("unknown rpc")
            response = {"result": result}
        except Exception as error:
            response = {"error": {"code": -32601, "message": str(error)}}
        print(json.dumps({"jsonrpc": "2.0", "id": req.get("id") if isinstance(req, dict) else None,
                          **response}), flush=True)


if __name__ == "__main__":
    main()
