"""Validation shared by the stateless slide tools."""
import re

CAPACITY = {"cover": (1, 1, 52), "points": (2, 4, 46),
            "compare": (2, 2, 56), "closing": (1, 2, 46)}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def identifier(value):
    require(isinstance(value, str) and re.fullmatch(r"[\w:-]{1,96}", value), "标识无效")
    return value


def check_text(value, limit):
    require(isinstance(value, str) and value.strip() and len(value) <= limit
            and not re.search(r"[\x00-\x1f]", value), f"文字为空或超过 {limit} 字，请精简或拆页")


def check_slide(slide):
    require(isinstance(slide, dict) and set(slide) == {"slideId", "layout", "title", "blocks"},
            "页面字段有误")
    identifier(slide["slideId"])
    check_text(slide["title"], 26)
    require(slide["layout"] in CAPACITY, "未知布局")
    low, high, limit = CAPACITY[slide["layout"]]
    blocks = slide["blocks"]
    require(isinstance(blocks, list) and low <= len(blocks) <= high, "内容数量与布局不匹配")
    for block in blocks:
        check_text(block, limit)


def check_deck(deck):
    identifier(deck["deckId"])
    require(type(deck["revision"]) is int and deck["revision"] >= 0, "版本无效")
    require(isinstance(deck["slides"], list) and len(deck["slides"]) <= 20, "最多支持 20 页")
    for slide in deck["slides"]:
        check_slide(slide)
    ids = [s["slideId"] for s in deck["slides"]]
    require(len(ids) == len(set(ids)), "页面 ID 重复")
    return ids
