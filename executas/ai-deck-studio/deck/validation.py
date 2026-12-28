"""Validation shared by the stateless slide tools."""
import re

LAYOUTS = {"cover", "points", "compare", "closing"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def identifier(value):
    require(isinstance(value, str) and re.fullmatch(r"[\w:-]{1,96}", value), "标识无效")
    return value


def check_text(value):
    require(isinstance(value, str) and value.strip()
            and not re.search(r"[\x00-\x1f]", value), "文字为空或包含无效控制字符")


def check_slide(slide):
    require(isinstance(slide, dict) and set(slide) == {"slideId", "layout", "title", "blocks"},
            "页面字段有误")
    identifier(slide["slideId"])
    check_text(slide["title"])
    require(slide["layout"] in LAYOUTS, "未知布局")
    blocks = slide["blocks"]
    require(isinstance(blocks, list) and blocks, "页面缺少正文")
    for block in blocks:
        check_text(block)


def check_deck(deck):
    identifier(deck["deckId"])
    require(type(deck["revision"]) is int and deck["revision"] >= 0, "版本无效")
    require(isinstance(deck["slides"], list) and len(deck["slides"]) <= 20, "最多支持 20 个主题")
    for slide in deck["slides"]:
        check_slide(slide)
    ids = [s["slideId"] for s in deck["slides"]]
    require(len(ids) == len(set(ids)), "页面 ID 重复")
    return ids
