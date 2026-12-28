"""Pure operations. The caller persists returned checkpoints after each step."""
from .validation import check_deck, check_slide, identifier, require

METHODS = {
    "create_deck": "新建空白演示文稿",
    "add_slide": "在指定页之后添加页面，空锚点表示开头",
    "update_slide": "替换目标页内容并保留页面 ID",
    "delete_slide": "删除指定页面",
}


def parameters(method):
    fields = {"deckId": "string"} if method == "create_deck" else {
        "deck": "object", "expectedRevision": "integer", "opId": "string",
        "approved": "object", "slideId": "string"}
    if method in ("add_slide", "update_slide"):
        fields["slide"] = "object"
    if method == "add_slide":
        fields["afterId"] = ["string", "null"]
    return {"type": "object", "properties": {k: {"type": v} for k, v in fields.items()},
            "required": list(fields), "additionalProperties": False}


def apply(method, args):
    require(method in METHODS, "未知工具")
    require(set(args) == set(parameters(method)["required"]), "工具参数不完整或包含额外字段")
    if method == "create_deck":
        return {"deckId": identifier(args["deckId"]), "revision": 0, "slides": [], "applied": []}

    deck = args["deck"]
    ids = check_deck(deck)
    op_id = identifier(args["opId"])
    target = identifier(args["slideId"])
    if op_id in deck["applied"]:
        return deck
    require(deck["revision"] == args["expectedRevision"], "文稿已变化，请重新规划")
    approved = args["approved"]
    require(approved["method"] == method and approved["slideId"] == target, "操作与批准范围不符")
    pages = deck["slides"].copy()
    if method != "delete_slide":
        slide = args["slide"]
        check_slide(slide)
        require(slide["slideId"] == target and slide["layout"] == approved["layout"]
                and slide["title"] == approved["title"], "页面与大纲不符")
    if method == "add_slide":
        anchor = args["afterId"]
        require(anchor == approved["afterId"] and (anchor is None or anchor in ids), "插入位置无效")
        require(target not in ids and len(ids) < 20, "页面已存在或超出 20 个主题")
        pages.insert(0 if anchor is None else ids.index(anchor) + 1, slide)
    else:
        require(target in ids, "目标页不存在")
        if method == "delete_slide":
            pages.pop(ids.index(target))
        else:
            pages[ids.index(target)] = slide
    return {**deck, "revision": deck["revision"] + 1, "slides": pages,
            "applied": [*deck["applied"][-63:], op_id]}
