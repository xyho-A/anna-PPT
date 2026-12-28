import sys
import unittest
from copy import deepcopy
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "executas" / "ai-deck-studio"))
from ai_deck_studio_plugin import invoke, MANIFEST


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.deck = dict(deckId="a", revision=1, applied=["first"], slides=[
            dict(slideId="p1", layout="cover", title="路线", blocks=["正文"])])
        self.snap = invoke("create_snapshot", dict(deck=self.deck, source="手动新增"))["data"]
        self.args = dict(revision=1, snapshot=self.snap, digest=self.snap["digest"])

    def test_isolated_copy_and_validation(self):
        self.deck["slides"][0]["title"] = "后来修改"
        self.assertEqual(self.snap["slides"][0]["title"], "路线")
        result = invoke("read_snapshot", dict(self.args, deckId="a"))
        self.assertTrue(result["success"])
        result["data"]["slides"].clear()
        self.assertEqual(len(self.snap["slides"]), 1)
        self.assertFalse(invoke("read_snapshot", dict(self.args, deckId="b"))["success"])
        self.assertFalse(invoke("read_snapshot", dict(self.args, deckId="a", revision=2))["success"])
        self.snap["slides"][0]["title"] = "损坏"
        self.assertFalse(invoke("read_snapshot", dict(self.args, deckId="a"))["success"])

    def test_restore_advances_revision_without_rewinding_operations(self):
        before = deepcopy(self.snap)
        current = dict(deckId="a", revision=4, applied=["latest"], slides=[])
        args = dict(self.args, deck=current, expectedRevision=4, opId="restore")
        restored = invoke("restore_snapshot", args)["data"]
        self.assertEqual(restored["revision"], 5)
        self.assertEqual(restored["slides"], before["slides"])
        self.assertEqual(restored["applied"], ["latest", "restore"])
        self.assertEqual(self.snap, before)
        self.assertEqual(current["slides"], [])
        self.assertEqual(invoke("restore_snapshot", dict(args, deck=restored))["data"], restored)
        for change in (dict(expectedRevision=3), dict(digest="broken"),
                       dict(deck=dict(current, deckId="another")), dict(deck=self.deck, expectedRevision=1)):
            self.assertFalse(invoke("restore_snapshot", {**args, **change})["success"])

    def test_invalid_source_and_duplicate_slide(self):
        self.assertFalse(invoke("create_snapshot", dict(deck=self.deck, source=""))["success"])
        self.deck["slides"] *= 2
        self.assertFalse(invoke("create_snapshot", dict(deck=self.deck, source="AI"))["success"])
        self.assertTrue({"create_snapshot", "restore_snapshot", "read_snapshot"}.issubset(
            {tool["name"] for tool in MANIFEST["tools"]}))
