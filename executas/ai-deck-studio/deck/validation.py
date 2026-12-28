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


def check_design(design, count):
    def color(value):
        require(isinstance(value, str) and re.fullmatch(r"[a-fA-F0-9]{6}", value), "色值无效")

    def bounds(x, y, w, h):
        require(all(type(n) is int for n in (x, y, w, h)) and
                0 <= x < x+w <= 960 and 0 <= y < y+h <= 540, "元素超出画布")

    require(isinstance(design, dict) and set(design) == {"bg", "art", "boxes"}, "设计字段无效")
    color(design["bg"])
    art, boxes = design["art"], design["boxes"]
    require(isinstance(art, list) and len(art) <= 16, "装饰图形过多")
    require(isinstance(boxes, list) and len(boxes) == count+1 <= 13, "文字框与正文不匹配")
    for shape in art:
        require(isinstance(shape, list) and len(shape) == 6 and shape[0] in ("rect", "ellipse"), "图形无效")
        bounds(*shape[1:5])
        color(shape[5])
    for box in boxes:
        require(isinstance(box, list) and len(box) == 7, "文字框无效")
        bounds(*box[:4])
        color(box[5])
        require(type(box[4]) is int and 18 <= box[4] <= 112 and
                type(box[6]) is int and box[6] in (0, 1), "字号或字重无效")


def check_slide(slide):
    require(isinstance(slide, dict) and set(slide) - {"style", "design"} == {"slideId", "layout", "title", "blocks"},
            "页面字段有误")
    require(slide.get("style", "classic") in ("classic", "forest", "signal", "editorial"), "未知文稿风格")
    identifier(slide["slideId"])
    check_text(slide["title"])
    require(slide["layout"] in LAYOUTS, "未知布局")
    blocks = slide["blocks"]
    require(isinstance(blocks, list) and blocks, "页面缺少正文")
    for block in blocks:
        check_text(block)
    if "design" in slide:
        check_design(slide["design"], len(blocks))


def check_deck(deck):
    identifier(deck["deckId"])
    require(type(deck["revision"]) is int and deck["revision"] >= 0, "版本无效")
    require(isinstance(deck["slides"], list) and len(deck["slides"]) <= 20, "最多支持 20 个主题")
    for slide in deck["slides"]:
        check_slide(slide)
    ids = [s["slideId"] for s in deck["slides"]]
    require(len(ids) == len(set(ids)), "页面 ID 重复")
    return ids
