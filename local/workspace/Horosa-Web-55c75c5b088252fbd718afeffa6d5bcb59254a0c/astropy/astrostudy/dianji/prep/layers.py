"""阅读层的块结构约定(构建写、查询读、界面画,三处同一份)。

一卷阅读层 = 一串块(block),每块一个 dict:

- ``{"k": "h", "lv": 1..3, "t": 标题}``        篇名 / 节名(卷名不在块里,是卷的标题)
- ``{"k": "by", "t": 题署}``                    撰注者题署行(如「明 萬民英 撰」)
- ``{"k": "p", "t": 正文}``                     段落;正文里的双行小注用 ⦅ ⦆ 括起(界面排成小字夹注)
- ``{"k": "n", "t": 注文}``                     独立成段的注文(原书低格另起的小字)
- ``{"k": "v", "lines": [句, …]}``             歌诀 / 诗行,一行一句
- ``{"k": "f", "t": 图名}``                     原书的图(本库不带图版,只留图名)

每块可带 ``"pb": [[字位, 页号], …]``:原书换页落在这一块的第几个字前(字位按 ``t`` 计,含 ⦅⦆ 记号),
页号是来源的半葉号(如 ``001-3a``)。界面在页边标页码、对照时按页同步;检索与引用不看它。

纯文本形态(检索、AI 读取、引用摘录用):标题写成「### 标题」,题署原样,注文写成「(注文)」,诗行逐行换行。
"""

from __future__ import annotations

import re
from typing import Any

NOTE_OPEN = "⦅"   # ⦅
NOTE_CLOSE = "⦆"  # ⦆
_NOTE_RE = re.compile(NOTE_OPEN + "(.*?)" + NOTE_CLOSE, re.S)


def notes_to_paren(text: str) -> str:
    """⦅注⦆ → (注):纯文本形态里注文用全角圆括号。"""
    return _NOTE_RE.sub(lambda m: "（" + m.group(1) + "）", text or "")


def strip_notes(text: str) -> str:
    """去掉夹注,只留正文(检索「只搜正文」用)。"""
    return _NOTE_RE.sub("", text or "")


def block_text(b: dict[str, Any]) -> str:
    """一块的纯文本形态。"""
    k = b.get("k")
    if k == "h":
        return "### " + notes_to_paren(b.get("t") or "")
    if k == "v":
        return "\n".join(notes_to_paren(x) for x in b.get("lines") or [])
    if k == "n":
        return "（" + notes_to_paren(b.get("t") or "") + "）"
    if k == "f":
        return "〔图:" + (b.get("t") or "原书图") + "〕"
    return notes_to_paren(b.get("t") or "")


def blocks_to_paragraphs(blocks: list[dict[str, Any]]) -> list[str]:
    """块 → 段落纯文本列表(与块一一对应,段序号 = 块序号)。"""
    return [block_text(b) for b in blocks]


_FIG_HEAD = re.compile(r"^[圖图]\s*[0-9０-９]*$")


def outline(blocks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """卷内目录:每个标题块的级别、文字与块序号(来源里只写「圖」「圖11」的图题编号不进目录,正文里照留)。"""
    return [{"lv": b.get("lv") or 1, "t": b.get("t") or "", "para": i} for i, b in enumerate(blocks)
            if b.get("k") == "h" and not _FIG_HEAD.match((b.get("t") or "").strip())]
