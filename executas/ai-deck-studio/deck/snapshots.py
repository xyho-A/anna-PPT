"""Immutable, content-checked slide snapshots. Storage belongs to the host."""
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json

from .validation import check_deck, identifier, require

FIELDS = {
    "create_snapshot": {"deck": "object", "source": "string"},
    "read_snapshot": {"snapshot": "object", "deckId": "string", "revision": "integer", "digest": "string"},
    "restore_snapshot": {"snapshot": "object", "deck": "object", "expectedRevision": "integer",
                         "revision": "integer", "digest": "string", "opId": "string"},
}
DESCRIPTIONS = {
    "create_snapshot": "生成只读演示文稿快照",
    "read_snapshot": "校验快照并返回只读文稿",
    "restore_snapshot": "将已校验的历史快照恢复为新版本",
}


def digest(payload):
    encoded = json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def create(deck, source):
    check_deck(deck)
    require(isinstance(source, str) and source.strip() and len(source) <= 120, "版本来源无效")
    body = {"deckId": deck["deckId"], "revision": deck["revision"],
            "slides": deepcopy(deck["slides"]), "source": source,
            "createdAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds")}
    return {**body, "digest": digest(body)}


def verify(snapshot, deck_id, revision, expected):
    require(isinstance(snapshot, dict) and set(snapshot) == {
        "deckId", "revision", "slides", "createdAt", "source", "digest"}, "快照格式无效")
    require(snapshot["deckId"] == deck_id and snapshot["revision"] == revision, "快照不属于此文稿或版本")
    body = {key: value for key, value in snapshot.items() if key != "digest"}
    require(digest(body) == snapshot["digest"] == expected, "快照完整性校验失败")
    check_deck(snapshot)
    return deepcopy(snapshot)


def invoke(method, args):
    require(set(args) == set(FIELDS[method]), "快照参数不完整或包含额外字段")
    if method == "create_snapshot":
        return create(args["deck"], args["source"])
    if method == "read_snapshot":
        return verify(args["snapshot"], args["deckId"], args["revision"], args["digest"])
    deck = args["deck"]
    check_deck(deck)
    op_id = identifier(args["opId"])
    if op_id in deck["applied"]:
        return deck
    require(deck["revision"] == args["expectedRevision"], "文稿已有新修改，请重新选择版本")
    snapshot = verify(args["snapshot"], deck["deckId"], args["revision"], args["digest"])
    require(snapshot["revision"] < deck["revision"], "只能恢复早于当前文稿的版本")
    return {"deckId": deck["deckId"], "slides": snapshot["slides"], "revision": deck["revision"] + 1,
            "applied": [*deck["applied"][-63:], op_id]}
