import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "executas" / "ai-deck-studio"))
from ai_deck_studio_plugin import invoke
from deck.tools import apply


class ToolTests(unittest.TestCase):
    def setUp(self):
        self.deck = apply("create_deck", {"deckId": "test"})
        self.slide = dict(slideId="s1", title="标题", layout="cover", blocks=["正文"])

    def args(self, method, deck, **changes):
        approved = dict(method=method, slideId="s1", title="标题", layout="cover", afterId=None)
        args = dict(deck=deck, slideId="s1", opId=method, approved=approved,
                    expectedRevision=deck["revision"])
        if method == "add_slide":
            args["afterId"] = None
        if method != "delete_slide":
            args["slide"] = self.slide
        return {**args, **changes}

    def test_composition(self):
        design = dict(bg="FFFFFF", art=[["ellipse", 640, 80, 200, 200, "FFBC45"]],
                      boxes=[[40, 50, 500, 130, 42, "132455", 1], [40, 220, 420, 210, 24, "132455", 0]])
        args = self.args("add_slide", self.deck, slide={**self.slide, "design": design})
        self.assertEqual(apply("add_slide", args)["slides"][0]["design"], design)
        for change in (dict(bg="url(example)"), dict(boxes=[]),
                       dict(art=[["rect", 940, 0, 80, 100, "000000"]]), dict(html="unknown")):
            with self.assertRaises(ValueError):
                apply("add_slide", self.args("add_slide", self.deck,
                      slide={**self.slide, "design": {**design, **change}}))

    def test_lifecycle(self):
        added = apply("add_slide", self.args("add_slide", self.deck))
        self.assertEqual(self.deck["slides"], [])
        repeated = apply("add_slide", self.args("add_slide", added, expectedRevision=0))
        self.assertEqual(added, repeated)
        edited = apply("update_slide", self.args("update_slide", added,
                       slide={**self.slide, "blocks": ["更新"]}))
        self.assertEqual(edited["slides"][0]["blocks"], ["更新"])
        deleted = apply("delete_slide", self.args("delete_slide", edited))
        self.assertEqual((deleted["revision"], deleted["slides"]), (3, []))

    def test_long_content_is_preserved(self):
        self.slide["blocks"] = ["远超旧限制的中文段落" * 80, "最后一段"]
        result = apply("add_slide", self.args("add_slide", self.deck))
        self.assertEqual(result["slides"][0]["blocks"], self.slide["blocks"])

    def test_invalid(self):
        for change in (dict(expectedRevision=1), dict(afterId="missing"),
                       dict(slide={**self.slide, "title": "越权"}),
                       dict(slide={**self.slide, "blocks": ["   "]})):
            self.assertFalse(invoke("add_slide", self.args("add_slide", self.deck, **change))["success"])
        self.assertFalse(invoke("delete_slide", self.args("delete_slide", self.deck))["success"])
        self.assertFalse(invoke("unknown", {})["success"])
