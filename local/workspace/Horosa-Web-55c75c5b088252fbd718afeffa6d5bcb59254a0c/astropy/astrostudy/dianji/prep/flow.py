"""自带标点、按网页章节整理的底本(维基文库一类)→ 阅读层块 + 底本层段。

底本目录里这类书是 Markdown:``## `` 分卷,``###`` 起是卷内篇名,段落之间空一行,歌诀每句一行、行首全角空格缩进,
``![图名](…)`` 是原书图(底本目录里的 ``images/<内容指纹>.<扩展名>`` 记成块上的 ``img``,供可选的图版包按它取图;别的写法只留图名),
``<!-- source-missing-figure … -->`` 是来源明说此处缺图。规整只动版式不动字:
- ``###`` / ``####`` / ``#####`` → 一 / 二 / 三级篇名;
- 一段里行首缩进的几行(两行以上)是歌诀 / 条目,按行排,保留相对缩进;缩进行前面不缩进的那行照常是段落;
- 缩进串的头一行很短、下一行更长 → 那一行是小标题;
- 行中连续两个以上全角空格压成一个(来源排版留下的空档,不是字)。
- 来源网页的残留(模板 ``{{…}}``、导航框「本篇目录」、「＆＆圖表＝…」占位、ASCII 画的表格线、《古今圖書集成》每卷卷首的目录页)
  不是原书文字:模板取其文字、占位换成图的记号、表格线换成按格排、卷首目录页不进阅读层(底本层照原样)。
- 来源繁简转换在干支 / 星名 / 引语处的系统误字(癸醜、天幹、吉兇、守鬥、傳不雲乎)按语境改回,改了几处记进注意事项。
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

from .kanripo import _HEAD_END, _cn_num
from .layers import NOTE_CLOSE, NOTE_OPEN

_H = re.compile(r"^(#{3,6})\s+(.*)$")
_FIG = re.compile(r"^!\[([^\]]*)\]\(([^)]*)\)\s*$")
# 图版包只认底本目录 images/ 下按内容指纹命名的图(别的路径不记,图版包里也不会有)
_FIG_IMG = re.compile(r"^images/([0-9a-f]{8,64}\.(?:png|jpe?g|gif|webp))$")


def fig_block(alt: str, path: str) -> dict[str, Any]:
    """``![图名](路径)`` → 图块;路径是底本目录的指纹图就记 ``img``(文件名),否则只留图名。"""
    b: dict[str, Any] = {"k": "f", "t": (alt or "").strip() or "原书图"}
    m = _FIG_IMG.match((path or "").strip())
    if m:
        b["img"] = m.group(1)
    return b
_MISSING = re.compile(r"^<!--\s*source-missing-figure:(.*?)-->\s*$", re.S)
_COMMENT = re.compile(r"<!--.*?-->", re.S)
_IND = re.compile(r"^[　 ]+")


def _ind(line: str) -> int:
    m = _IND.match(line)
    if not m:
        return 0
    return sum(1 if ch == "　" else 0.5 for ch in m.group(0))


def _tidy(line: str) -> str:
    s = line.strip("　 \t")
    return re.sub(r"　{2,}", "　", s)


_TEMPLATE = re.compile(r"\{\{(?:[^{}|]*\|)*([^{}|]*)\}\}")
_CHART_HOLDER = re.compile(r"＆＆[，,]?圖表＝[^：:\s]*[：:]?")
_NAV = re.compile(r"^(?:本篇目[录錄録]|本卷目[录錄録])[：:]")
_GJ_TOC = re.compile(r"^第[一二三四五六七八九十百千〇]+卷目[錄録录]$|^\S{1,4}典第[一二三四五六七八九十百千〇]+卷$")
_ASCII_RULE = re.compile(r"^[\s|:\-—─]+$")

# 来源繁简转换的系统误字(只在认得出的语境里改):(正则, 换成)
_CONV_FIXES = [
    (re.compile(r"(?<=[甲乙丙丁戊己庚辛壬癸子寅卯辰巳午未申酉戌亥])醜|醜(?=[時时年月日寅卯辰巳午未申酉戌亥宫宮])"), "丑"),
    (re.compile(r"(?<=[甲乙丙丁戊己庚辛壬癸天])幹|幹(?=支)"), "干"),
    (re.compile(r"兇"), "凶"),
    (re.compile(r"(?<=[南北守入犯在近離离出])鬥|鬥(?=[宿牛杓柄魁中])"), "斗"),
    (re.compile(r"(?<=[書诗詩又注或經訣诀歌賦论論記傳传語语諺谚])雲(?=[：:，,「『])|雲(?=乎)|(?<=人)雲(?=[：:，,「『])|(?<=所)雲"), "云"),
]


def fix_conversion(text: str) -> tuple[str, int]:
    """来源繁简转换误字按语境改回;回(改后文字, 改了几处)。"""
    n = 0
    for rx, to in _CONV_FIXES:
        text, k = rx.subn(to, text)
        n += k
    return text, n


def _clean_source(chunk: str) -> tuple[str, bool]:
    """去来源网页残留;回(清过的文字, 这里原有图表占位)。"""
    had_chart = bool(_CHART_HOLDER.search(chunk))
    chunk = _CHART_HOLDER.sub("", chunk)
    chunk = _TEMPLATE.sub(lambda m: m.group(1), chunk).replace("{{", "").replace("}}", "")
    chunk = re.sub(r"\??</?p>", "", chunk)
    chunk = chunk.replace("(待錄入)", "〔来源此处未录入〕").replace("（待錄入）", "〔来源此处未录入〕")
    lines = []
    for ln in chunk.split("\n"):
        if _NAV.match(ln.strip("\u3000 ")):
            break   # 导航框「本篇目录:」起到这一块末尾都是网页导航
        if "|" in ln:
            if _ASCII_RULE.match(ln):
                continue   # 表格分隔线
            ln = "\u3000".join(x.strip(" \u3000") for x in ln.strip().strip("|").split("|") if x.strip(" \u3000"))
        lines.append(ln)
    return "\n".join(lines), had_chart


def parse_body(body: str) -> list[dict[str, Any]]:
    """一卷 Markdown 正文 → 块。"""
    body = unicodedata.normalize("NFC", body).replace("\r\n", "\n")
    blocks: list[dict[str, Any]] = []
    for chunk in re.split(r"\n\s*\n", body):
        chunk, had_chart = _clean_source(chunk)
        if had_chart:
            blocks.append({"k": "f", "t": "原书图表"})
        first = chunk.strip().split("\n")[0].strip("　 ") if chunk.strip() else ""
        if _NAV.match(first) or (_GJ_TOC.match(first)):
            continue   # 导航框 / 集成卷首目录页:不是正文
        mm = _MISSING.match(chunk.strip())
        if mm:
            blocks.append({"k": "f", "t": "来源此处缺图", "missing": True})
            continue
        chunk = _COMMENT.sub("", chunk)
        lines = [ln for ln in chunk.split("\n") if ln.strip("　 \t")]
        if not lines:
            continue
        i = 0
        while i < len(lines):
            ln = lines[i]
            hm = _H.match(ln.strip())
            if hm:
                lv = min(3, len(hm.group(1)) - 2)
                blocks.append({"k": "h", "lv": lv, "t": _tidy(hm.group(2))})
                i += 1
                continue
            fm = _FIG.match(ln.strip())
            if fm:
                blocks.append(fig_block(fm.group(1), fm.group(2)))
                i += 1
                continue
            if _ind(ln) > 0:
                run = []
                while i < len(lines) and _ind(lines[i]) > 0 and not _H.match(lines[i].strip()) and not _FIG.match(lines[i].strip()):
                    run.append(lines[i])
                    i += 1
                if len(run) == 1:
                    blocks.append({"k": "p", "t": _tidy(run[0]), "ind": 1})
                    continue
                # 头一行很短、第二行更长:头一行是小标题
                if len(_tidy(run[0])) <= 6 and len(_tidy(run[1])) > len(_tidy(run[0])) and not re.search(r"[，。；：？！,]$", _tidy(run[0])):
                    blocks.append({"k": "h", "lv": 3, "t": _tidy(run[0])})
                    run = run[1:]
                if len(run) == 1:
                    blocks.append({"k": "p", "t": _tidy(run[0]), "ind": 1})
                    continue
                base = min(_ind(x) for x in run)
                blocks.append({"k": "v", "lines": ["　" * int(_ind(x) - base) + _tidy(x) for x in run]})
                continue
            # 不缩进的连续几行:一段(来源段内换行多是排版折行;歌诀在不缩进时也一行一句 → 行都很短且以句读收尾时按诗行)
            para = []
            while i < len(lines) and _ind(lines[i]) == 0 and not _H.match(lines[i].strip()) and not _FIG.match(lines[i].strip()):
                para.append(_tidy(lines[i]))
                i += 1
            para = [x for x in para if not _GJ_TOC.match(x)]
            if not para:
                continue
            # 头一行很短、没有标点、下面接着长行:是篇名(「审势篇」「奇门起例」)
            if len(para) >= 2 and len(para[0]) <= 12 and not re.search(r"[，。；：？！、,.;:?!「」]", para[0]) and len(para[1]) > 16:
                blocks.append({"k": "h", "lv": 3, "t": para[0]})
                para = para[1:]
            if len(para) >= 3 and all(len(x) <= 16 for x in para):
                blocks.append({"k": "v", "lines": para})
            elif all(len(x) > 16 for x in para[:-1]):
                # 长行是排版折行,连成一段;但行首是「X:」标签、上一行又收在句末的,是另一条
                cur = []
                for x in para:
                    if cur and re.match(r"^[^，。：:；\s]{1,6}[：:]", x) and re.search(r"[。！？」』]$", cur[-1]):
                        blocks.append({"k": "p", "t": "".join(cur)})
                        cur = []
                    cur.append(x)
                blocks.append({"k": "p", "t": "".join(cur)})
            else:
                # 一行一条的短行段:其中没有标点、以篇名常用字收尾的短行(「审势篇」)是篇名,把段从这里断开
                cur = []
                for x in para:
                    if len(para) > 1 and len(x) <= 8 and not re.search(r"[，。；：？！、,.;:?!「」]", x) and x[-1] in _HEAD_END:
                        if cur:
                            blocks.append({"k": "p", "t": "\n".join(cur)})
                            cur = []
                        blocks.append({"k": "h", "lv": 3, "t": x})
                        continue
                    cur.append(x)
                if cur:
                    blocks.append({"k": "p", "t": "\n".join(cur)})
    return _post(blocks)


_ANG = re.compile("\u3008([^\u3008\u3009]*)\u3009")


_GAN = "甲乙丙丁戊己庚辛壬癸"
_ZHI = "子丑寅卯辰巳午未申酉戌亥"


def _is_gz(x: str) -> bool:
    return len(x) == 2 and x[0] in _GAN and x[1] in _ZHI


def _row_tokens(t: str) -> list[str]:
    """一小段里的词:两组干支粘在一起的 4 字(来源表格导出时并了格)拆开。"""
    out = []
    for x in t.replace("|", "\u3000").split("\u3000"):
        x = x.strip()
        if len(x) == 4 and _is_gz(x[:2]) and _is_gz(x[2:]):
            out += [x[:2], x[2:]]
        elif x:
            out.append(x)
    return out


_ROW_HEAD = {"时日月年", "時日月年", "年月日时", "年月日時"}


def _post(blocks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """〈小注〉→ 夹注;整段(或连着几段)都是小注 → 注文段;连着几段都只有两三个字(四柱、干支排列)→ 并成一行。"""
    out: list[dict[str, Any]] = []
    in_note = False
    row: list[str] = []

    def flush_row():
        if not row:
            return
        toks = list(row)
        row.clear()
        if len(toks) >= 6 and all(_is_gz(x) for x in toks[:4]):
            out.append({"k": "v", "lines": ["\u3000".join(toks[:4]), "\u3000".join(toks[4:])]})
        else:
            out.append({"k": "p", "t": "\u3000".join(toks)})

    for b in blocks:
        if b.get("k") != "p":
            flush_row()
            out.append(b)
            continue
        t = b["t"]
        if in_note:
            flush_row()
            closes = t.endswith("\u3009") and t.count("\u3008") < t.count("\u3009") + 1
            out.append({"k": "n", "t": t[:-1] if t.endswith("\u3009") else t})
            in_note = not closes
            continue
        whole = _ANG.fullmatch(t)
        if whole:
            flush_row()
            out.append({"k": "n", "t": whole.group(1)})
            continue
        if t.startswith("\u3008") and "\u3009" not in t:
            flush_row()
            out.append({"k": "n", "t": t[1:]})
            in_note = True
            continue
        if len(t) <= 4 and "\n" not in t:
            if t in _ROW_HEAD and row:
                flush_row()   # 「时日月年」表头 = 下一个命造开始
            row.extend(_row_tokens(t))
            continue
        flush_row()
        out.append({**b, "t": _ANG.sub(lambda m: NOTE_OPEN + m.group(1) + NOTE_CLOSE, t)})
    flush_row()
    return out


def base_paragraphs(body: str) -> list[str]:
    """底本层:来源原貌(只去 HTML 注记),按空行分段。"""
    body = unicodedata.normalize("NFC", body).replace("\r\n", "\n")
    body = _COMMENT.sub("", body)
    return [p.strip("\n") for p in re.split(r"\n\s*\n", body) if p.strip()]


_NUM = r"[一二三四五六七八九十百千〇零]+"


def chapter_title(raw: str, book_title: str) -> str:
    """「张果星宗一」→「卷一」;「張果星宗 卷三」→「卷三」;其余原样。书名可能与卷名简繁不同,按等长前缀比。"""
    t = (raw or "").strip()
    n = len(book_title or "")
    if re.fullmatch(r"\d+", t):   # 来源只给了数字卷号(「1」「10」)
        k = int(t)
        return "卷首" if k == 0 else "卷" + _cn_num(k)
    if n and len(t) > n:
        rest = t[n:].strip()
        if re.fullmatch(_NUM, rest):
            return "卷" + rest
        if re.fullmatch(r"卷(?:之|第)?" + _NUM + r"|卷[上中下]|卷首|卷末", rest):
            return rest
        if re.fullmatch(r"\d+", rest):
            k = int(rest)
            return "卷首" if k == 0 else "卷" + _cn_num(k)
    return t
