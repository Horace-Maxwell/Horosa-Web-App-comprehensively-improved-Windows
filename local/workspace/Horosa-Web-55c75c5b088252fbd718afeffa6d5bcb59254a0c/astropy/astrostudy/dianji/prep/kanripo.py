"""Kanseki Repository 原始转录文件 → 阅读层块 + 底本层页。

原始文件(mandoku 格式)保留原书行款:一行 = 原书一行,行尾 ``¶``;``<pb:KR…_WYG_001-1a>`` 是换页(半葉);
双行小注写成 ``(右行/左行)``;篇名、题署靠行首全角空格缩进区分层级;``#`` 开头是转录者注记(不是原文)。

还原规则(都只看行款,不改字):
- 卷首的「欽定四庫全書」页眉、卷题行不进阅读层(卷题就是这一卷的标题);缩进很深的短行是题署。
- 不是小注、缩进 1–5 格的单独短行是篇名,缩进越深级别越低;连着三行以上缩进短行是歌诀。
- 正文行写满一行(达到全书最常见的满行宽)就接下一行;没写满 = 这一段到此为止。
- 整行都是小注的行合成一段独立注文;行内小注就地成夹注。
- 句读:已有阅读层(只插入 ,。;:?! 的机器句读)与原始字序逐字对齐,把插入的标点移到对应字后;对不上的卷不加句读。

输出与 ``layers`` 的块约定一致;底本层按页给原行(含缩进与小注原写法),界面据此竖排复原版式。
"""

from __future__ import annotations

import collections
import glob
import os
import re
import unicodedata
from typing import Any, Optional

from .layers import NOTE_CLOSE, NOTE_OPEN

PUNCT = set("，。；：？！")
_PB = re.compile(r"^<pb:([^>]+)>")
_HEAD_PROP = re.compile(r"^#\+PROPERTY:\s*(\w+)\s+(.*)$")
_ORG_HEAD = re.compile(r"^(\*+)\s+(.*)$")
class _NoteLineRule:
    """整行小注:去掉行首缩进后,整行由一个或几个「(…)」组成、括注之外没有正文。
    (只看首尾括号会把「(謀及乃心)自忖度(不離於道…)」这类夹着正文的行整行当成注文)"""

    @staticmethod
    def match(line: str) -> bool:
        s = (line or "").strip("\u3000 ")
        return s.startswith("(") and s.endswith(")") and not re.sub(r"\([^)]*\)", "", s).strip("\u3000 ")


_NOTE_LINE = _NoteLineRule()
_GAIJI = re.compile(r"&KR\d+;")


def _row_segments(s: str) -> list[str]:
    """一行里用全角空格隔开的几截(小注不算)。"""
    body = re.sub(r"\([^)]*\)?", "", (s or "").strip("\u3000 "))
    return [x for x in re.split(r"[\u3000 ]+", body) if x]


def _row_like(s: str, full: bool = False) -> bool:
    """一行是几截并列的短语(诗的上下句、表格的一行):两截以上、每截 2–9 字,且各截等长或有三截以上。
    这样的行一行就是一句 / 一条,不与上下行连成一段。写满一行的只认各截等长的(满行散文里也会有空格隔开的引文)。"""
    segs = _row_segments(s)
    if len(segs) < 2 or any(not 2 <= len(_GAIJI.sub("〓", x)) <= 9 for x in segs):
        return False
    lens = {len(_GAIJI.sub("〓", x)) for x in segs}
    return len(lens) == 1 or (len(segs) >= 3 and not full)


# 条目行的开头:「正月寅…」「子時…」「甲子…」—— 连着两行都这样开头,是一行一条的表 / 条目,不是一段折行
_ENTRY_HEAD = re.compile(r"^(?:[一二三四五六七八九十正冬臘閏]+月|[子丑寅卯辰巳午未申酉戌亥]時|[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])")


def _entry_pair(a: str, b: str) -> bool:
    return bool(_ENTRY_HEAD.match((a or "").strip("\u3000 "))) and bool(_ENTRY_HEAD.match((b or "").strip("\u3000 ")))


# 签题:「第五籤 上大吉」「巳時十四 小害無傷 中平」—— 签号 + 吉凶等第
_LOT_NO = re.compile(r"^(?:[子丑寅卯辰巳午未申酉戌亥]時)?第?[一二三四五六七八九十百〇]+(?:籤|簽|签)?$")
_LOT_GRADE = re.compile(r"^[上中下大小平吉凶]{1,4}$|(?:籤|簽|签)[上中下大小平吉凶]{1,4}$")


def _lot_title(s: str) -> bool:
    segs = _row_segments(s)
    return len(segs) >= 2 and bool(_LOT_NO.match(segs[0])) and any(_LOT_GRADE.search(x) for x in segs[1:3]) and any("籤" in x or "簽" in x or "签" in x or "時" in x for x in segs)
_BOILER = {"欽定四庫全書", "钦定四库全书"}
_SIKU_CLASS = re.compile(r"(術數|術数|易|天文算法|兵家|五行|雜家|類書|小說家|小説家|藝術|譜錄|醫家|農家|法家|儒家|道家)類[一二三四五六七八九十]")   # 四库提要页眉「書名 術數類三(…)」
_HEAD_START = "論论評评釋释總总附右凡第卷"
_HEAD_END = "篇論论說説歌訣诀法例圖图章門门格局宮宫式穴星占經经序義义解賦赋辨辯記记考"


def _sentence_like(s: str) -> bool:
    """缩进单行像一句注文而不像篇名:语气词收尾,或九字以上而首尾都不是篇名常用字。"""
    t = re.sub(r"\([^)]*\)?|[\u3000 ]", "", s)
    if len(t) >= 6 and t[-1] in "也矣焉哉乎耳云":
        return True
    if _ORDINAL_END.search(t):
        return False   # 「誓衆軍令篇第三十三」「月失行及偃仰二十三」:带序号收尾的是篇名
    return len(t) >= 9 and t[0] not in _HEAD_START and t[-1] not in _HEAD_END


_ORDINAL_END = re.compile(r"(?:第[一二三四五六七八九十百千〇]+|[一二三四五六七八九十百]{1,4})$")
_SAYS = re.compile(r"(?:詩|歌|彖|象|呪|咒|又|贊|讚|頌|訣|偈|辭)曰$|曰$")   # 「詩曰」「彖曰」「…書符呪曰」:引出下文的话头,不是篇名
_OFFICIAL = re.compile(r"^(?:總纂官|總校官|纂修官|分校官|校對官|詳校官|覆勘|謄錄|謄録|總校|校官)")   # 四库本卷末的校官衔名


_JUAN_END = re.compile(r"^[^\s(]{1,14}[卷巻](?:之|第)?[一二三四五六七八九十百上中下]+(?:終|终)?$")
_BYLINE_END = re.compile(r"(撰|註|注|解|著|輯|述|編|集|校|纂|錄|録|訂|疏|贊|賛|傳|譯|補|增|删|刪|定|學)$")


def _nfc(s: str) -> str:
    return unicodedata.normalize("NFC", s)


def _indent(line: str) -> int:
    n = 0
    for ch in line:
        if ch == "　":
            n += 1
        elif ch == " ":
            n += 0.5
        else:
            break
    return int(n)


def _cells(line: str) -> int:
    """一行在原书里占几格:正文一字一格,双行小注按两行里较长的一行算。"""
    s = _GAIJI.sub("〓", line.strip("　 "))   # 来源用编号代替的罕用字(&KR1234;)在原书只占一格
    n = 0
    i = 0
    while i < len(s):
        if s[i] == "(":
            j = s.find(")", i)
            if j < 0:
                j = len(s)
            inner = s[i + 1:j]
            a, _, b = inner.partition("/")
            n += max(len(a), len(b))
            i = j + 1
        else:
            n += 1
            i += 1
    return n


def _note_inner(s: str) -> str:
    """「(右行/左行)」→ 小注的阅读顺序文字(先右行后左行)。"""
    s = s.strip("　 ")
    out = []
    for m in re.finditer(r"\(([^)]*)\)?", s):
        a, _, b = m.group(1).partition("/")
        out.append(a + b)
    return "".join(out)


def read_raw(book_dir: str) -> list[dict[str, Any]]:
    """一部书的原始文件 → [{file, juan, lines:[(kind, text, page)]}](kind: pb / line / org / ann)。"""
    out = []
    bid = os.path.basename(book_dir.rstrip("/"))
    for f in sorted(glob.glob(os.path.join(book_dir, f"{bid}_*.txt"))):
        props = {}
        lines = []
        page = ""
        with open(f, encoding="utf-8") as fh:
            for raw in fh:
                raw = _nfc(raw.rstrip("\n").rstrip("\r"))
                m = _HEAD_PROP.match(raw)
                if m:
                    props[m.group(1)] = m.group(2).strip()
                    continue
                if raw.startswith("#"):
                    if raw.startswith(("#+", "# -*-")):
                        continue
                    lines.append(("ann", raw[1:].strip(), page, True))
                    continue
                pm = _PB.match(raw)
                if pm:
                    pid = pm.group(1)
                    page = pid.split("_")[-1] if "_" in pid else pid
                    lines.append(("pb", page, page, True))
                    continue
                ended = raw.endswith("¶")
                line = raw.rstrip("¶")
                if re.fullmatch(r":[A-Z_]+:.*", line.strip()):
                    lines.append(("ann", line.strip(), page, True))   # 转录格式的属性行(如「:JUAN:」),不是原文
                    continue
                om = _ORG_HEAD.match(line)
                if om:
                    lines.append(("org", om.group(2).strip(), page, True))
                    continue
                lines.append(("line", line, page, ended))
        body = [x for x in lines if x[0] == "line" and x[1].strip("\u3000 ")]
        pil = bool(body) and sum(1 for x in body if not x[3]) >= max(3, len(body) // 20)
        out.append({"file": os.path.basename(f), "juan": props.get("JUAN", ""), "edition": props.get("BASEEDITION", "").strip(), "lines": lines, "pilcrow": pil})
    return out


def column_width(juans: list[dict[str, Any]]) -> int:
    """全书正文行最常见的格数 = 满行宽;行款不固定(如 TLS 自由排)回 0。"""
    c: collections.Counter = collections.Counter()
    total = 0
    for j in juans:
        for kind, text, _p, _e in j["lines"]:
            if kind != "line" or not text.strip() or _indent(text) > 0:
                continue
            c[_cells(text)] += 1
            total += 1
    if total:
        w, n = c.most_common(1)[0]
        if n / total >= 0.35 and w >= 10:
            return w
    c2: collections.Counter = collections.Counter()
    for j in juans:
        for kind, text, _p, _e in j["lines"]:
            if kind == "line" and text.strip() and not _NOTE_LINE.match(text):
                c2[_cells(text) + _indent(text)] += 1
    if not c2:
        return 0
    w2, n2 = c2.most_common(1)[0]
    return w2 if w2 >= 10 and n2 / sum(c2.values()) >= 0.2 else 0


def _stream_chars(juan: dict[str, Any]) -> list[str]:
    """一卷的原文字序(去换行、去空白、不含转录注记)——与已有阅读层对齐用。"""
    out = []
    for kind, text, _p, _e in juan["lines"]:
        if kind in ("line", "org"):
            out.extend(ch for ch in text if not ch.isspace())
    return out


SOFT = "\x01"   # 软标点记号:原阅读层按页分段时在页末补的标点(段落跨页接着写时去掉,段落真在这里结束才留)
_PAGE_MARK = re.compile(r"<!--\s*source-page:[^>]*-->")


def align_punctuation(base_chars: list[str], reading_text: str) -> Optional[dict[int, str]]:
    """已有阅读层(底本字序 + 插入的标点)与底本字序逐字对齐 → {底本字位: 字后插入的标点}。对不上回 None。
    阅读层里紧挨在换页记号(source-page 注释)前的标点是按页分段时补的,值前加软标点记号 SOFT。"""
    text = _PAGE_MARK.sub("\x00", _nfc(reading_text))
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    r = [ch for ch in text if not ch.isspace()]
    ins: dict[int, str] = {}
    i = j = 0
    miss = 0
    while i < len(r) and j < len(base_chars):
        if r[i] == "\x00":
            i += 1
            continue
        if r[i] == base_chars[j]:
            i += 1
            j += 1
        elif r[i] in PUNCT:
            if j > 0:
                soft = i + 1 < len(r) and r[i + 1] == "\x00"
                ins[j - 1] = ins.get(j - 1, "") + (SOFT if soft else "") + r[i]
            i += 1
        else:
            miss += 1
            if miss > 20:
                return None
            # 小范围重新同步:底本多出的字(阅读层删过的转录记号)跳过
            if j + 1 < len(base_chars) and r[i] == base_chars[j + 1]:
                j += 1
            elif i + 1 < len(r) and r[i + 1] == base_chars[j]:
                i += 1
            else:
                i += 1
                j += 1
    while i < len(r) and (r[i] in PUNCT or r[i] == "\x00"):
        if r[i] != "\x00":
            ins[len(base_chars) - 1] = ins.get(len(base_chars) - 1, "") + r[i]
        i += 1
    if len(base_chars) - j > 5:
        return None
    return ins


_SENT_END = set("。？！；：」』")


def _ends_sentence(t: str) -> bool:
    """段落文字收在句末:去掉末尾的夹注与软标点记号后,最后一字是句末标点。"""
    t = re.sub(NOTE_OPEN + "[^" + NOTE_CLOSE + "]*" + NOTE_CLOSE + "$", "", (t or "").replace(SOFT, "")).rstrip(NOTE_CLOSE + "\u3000")
    return bool(t) and t[-1] in _SENT_END


_JUAN_TITLE = re.compile(r"[卷巻](?:第)?[一二三四五六七八九十百千〇零\d]+|[卷巻]之[一二三四五六七八九十百千〇零]+|[卷巻][上中下]|[卷巻]首|[卷巻]末|提要|目錄|目録|序")


def build_segments(juan: dict[str, Any], title_hint: str) -> dict[str, Any]:
    """来源自带标点、按段落而不是按原书页切分的转录(如 TLS 本):一个分段锚点 = 一段,org 标题 = 篇名。"""
    blocks: list[dict[str, Any]] = []
    pages: list[dict[str, Any]] = []
    cur: Optional[dict[str, Any]] = None
    pos = 0
    for kind, text, page, _e in juan["lines"]:
        if kind == "pb":
            pages.append({"id": text, "lines": []})
            cur = None
            continue
        if kind == "ann":
            continue
        if pages:
            pages[-1]["lines"].append(text if kind == "line" else ("* " + text))
        t = "".join(ch for ch in text if not ch.isspace())
        pos += len(t)
        if not t:
            continue
        if kind == "org":
            blocks.append({"k": "h", "lv": 1, "t": t})
            cur = None
            continue
        if cur is None:
            cur = {"k": "p", "t": ""}
            if pages:
                cur["pb"] = [[0, pages[-1]["id"]]]
            blocks.append(cur)
        cur["t"] += t
    return {"title": title_hint, "blocks": blocks, "pages": pages, "chars": pos}


def build_juan(juan: dict[str, Any], width: int, punct: Optional[dict[int, str]], title_hint: str) -> dict[str, Any]:
    """一卷 → {title, blocks, pages}。"""
    if (juan.get("edition") or "").lower() == "tls":
        return build_segments(juan, title_hint)
    blocks: list[dict[str, Any]] = []
    pages: list[dict[str, Any]] = []
    pos = 0   # 底本字位(与 _stream_chars 同序)
    cur_page = ""
    para: Optional[dict[str, Any]] = None   # 正在接的段
    pending_pb: list[str] = []              # 还没落进块的换页
    seen_title = False
    lines = juan["lines"]

    def emit_chars(text: str, note: bool = False) -> str:
        """逐字输出(去空白),按字位插句读;小注的 / 去掉、括号换成 ⦅⦆。
        正文里落单的「)」(前面没有「(」)是专名号一类的转录记号,不输出(字位照算,句读对齐不受影响)。"""
        nonlocal pos
        out = []
        gap = False
        for ch in text:
            if ch.isspace():
                gap = bool(out)
                continue
            if gap and out and out[-1] not in PUNCT and out[-1] not in (NOTE_OPEN, "\u3000") and ch not in ("/", ")"):
                out.append("\u3000")
            gap = False
            here = pos
            pos += 1
            if ch == "/" and note:
                pass
            elif ch == "(":
                out.append(NOTE_OPEN)
            elif ch == ")" and not note:
                pass
            elif ch == ")":
                out.append(NOTE_CLOSE)
            else:
                out.append(ch)
            if punct and here in punct:
                out.append(punct[here])
        return "".join(out)

    def plain(text: str) -> str:
        nonlocal punct
        saved = punct
        punct = None
        try:
            return inline(text)
        finally:
            punct = saved

    open_note = False   # 行内小注写到行尾还没收(下一行接着写)

    def inline(text: str) -> str:
        """一行正文(可含行内小注;小注可跨行)→ 阅读文字。"""
        nonlocal open_note
        res = []
        i = 0
        s = text
        if open_note:
            j = s.find(")")
            if j < 0:
                return emit_chars(s, note=True)
            res.append(emit_chars(s[:j + 1], note=True))
            open_note = False
            i = j + 1
        while i < len(s):
            if s[i] == "(":
                j = s.find(")", i)
                if j < 0:
                    res.append(emit_chars(s[i:], note=True))
                    open_note = True
                    break
                res.append(emit_chars(s[i:j + 1], note=True))
                i = j + 1
            else:
                k = s.find("(", i)
                k = len(s) if k < 0 else k
                res.append(emit_chars(s[i:k]))
                i = k
        return "".join(res)

    def new_block(b: dict[str, Any]) -> dict[str, Any]:
        nonlocal pending_pb
        if pending_pb:
            b["pb"] = [[0, p] for p in pending_pb]
            pending_pb = []
        blocks.append(b)
        return b

    def add_pb_inside(b: dict[str, Any], page: str) -> None:
        b.setdefault("pb", []).append([len(b.get("t") or ""), page])

    pil = bool(juan.get("pilcrow"))
    # 这一卷的正文是不是多半低格写(顶格留给篇名):写满的行里一半以上有缩进
    full_ind = [_indent(t) for kd, t, _p, _e in lines if kd == "line" and t.strip("\u3000 ") and width and _cells(t) + _indent(t) >= width and not _NOTE_LINE.match(t)]
    low_body = len(full_ind) >= 10 and sum(1 for x in full_ind if x >= 1) > len(full_ind) / 2
    body_ind = collections.Counter(x for x in full_ind if x >= 1).most_common(1)[0][0] if low_body else 0
    # 顶格短行是「名目」(協紀「驛馬」「天馬」)还是「经文」(葬書「水泉砂礫」):经注体的经文多半被句读断开,
    # 这一卷的顶格短行里一半以上后面有句读的,就都当经文,不升篇名
    if low_body and punct:
        acc = 0
        cand = tagged = 0
        for kd, t, _p, _e in lines:
            if kd in ("line", "org"):
                acc += sum(1 for ch in t if not ch.isspace())
            if kd != "line" or not t.strip("\u3000 ") or _indent(t) != 0 or _cells(t) > 12 or _NOTE_LINE.match(t):
                continue
            cand += 1
            tagged += bool(acc and punct.get(acc - 1))
        if cand and tagged * 2 > cand:
            names_ok = False
        else:
            names_ok = True
    else:
        names_ok = False

    def _next_indent(k: int) -> int:
        """第 k 行之后下一行正文的缩进(没有回 -1)。"""
        k += 1
        while k < len(lines) and lines[k][0] in ("pb", "ann"):
            k += 1
        if k >= len(lines) or lines[k][0] != "line" or not lines[k][1].strip("\u3000 "):
            return -1
        return _indent(lines[k][1])

    def line_continues(text: str, ended: bool, ind: int) -> bool:
        """这一行之后段落还接着吗:写满一行就接着;段末才写 ¶ 的格式另看 ¶(没写 ¶ 也接着);
        差一格写满、有句读而这一行收在句中(末字后没有句末标点)的也接着 —— 一句话不会在半中间分段。"""
        segs = _row_segments(text)
        full = bool(width) and _cells(text) + ind >= width
        k = i + 1
        while k < len(lines) and lines[k][0] in ("pb", "ann"):
            k += 1
        nxt_line = lines[k][1] if k < len(lines) and lines[k][0] == "line" else ""
        if ind > 0 and nxt_line and _indent(nxt_line) == ind and _entry_pair(text, nxt_line) and not pil:
            return False   # 低格的表:「正月寅…」下一行「二月卯…」,一行一条
        if len(segs) >= 2 and all(len(_GAIJI.sub("〓", x)) <= 9 for x in segs):
            # 表格一行 / 「書名卷N 朝代 作者 撰」:一行就是一条。例外:写满、有句读而行尾一个标点都没有 = 散文写到行尾还没完
            tail = (para.get("t") or "") if para is not None else ""
            if full and punct and tail and tail[-1] not in PUNCT and tail[-1] != NOTE_CLOSE and not _ends_sentence(tail):
                return True
            return bool(pil) and not ended
        if pil:
            return (not ended) or full
        if full:
            return True
        # 行尾是「(缺)」:原书此处缺字,下一行用空格占着缺的格子接着写 —— 同一段
        if para is not None and re.search(NOTE_OPEN + "[缺闕阙][^" + NOTE_CLOSE + "]{0,3}" + NOTE_CLOSE + "$", para.get("t") or ""):
            k = i + 1
            while k < len(lines) and lines[k][0] in ("pb", "ann"):
                k += 1
            return k < len(lines) and lines[k][0] == "line" and bool(lines[k][1].strip("\u3000 ")) and not _NOTE_LINE.match(lines[k][1])
        # 差一两格没写满(有的本子行宽不齐、空格占格不一),但有句读、这一行收在句中,下一行又不比它缩得深:一句话接着写
        if len(segs) >= 2 or not (width and punct and para is not None and _cells(text) + ind >= width - 3 and not _ends_sentence(para.get("t") or "")):
            return False
        k = i + 1
        while k < len(lines) and lines[k][0] in ("pb", "ann"):
            k += 1
        if k >= len(lines) or lines[k][0] != "line":
            return False
        nxt = lines[k][1]
        return bool(nxt.strip("\u3000 ")) and not _NOTE_LINE.match(nxt) and _indent(nxt) <= ind

    def _line_has_punct(text: str) -> bool:
        """这一行(还没输出)的字后面有没有机器句读。"""
        n = sum(1 for ch in text if not ch.isspace())
        return any(punct.get(k) for k in range(pos, pos + n)) if punct else False

    def _heading_between(text: str, ind: int, para_ind: int) -> bool:
        """缩得更深的短行夹在两段之间 = 篇名,不是上一段的悬挂续行:
        带序号收尾(「填星犯織女十一」),或(有句读时)这一行一个标点都没有、下一行又回到原段的缩进。"""
        short = (_cells(text) + ind <= width - 3) if width else _cells(text) <= 16
        if not short:
            return False
        flat = re.sub(r"\([^)]*\)?|[\u3000 ]", "", text)
        if _ORDINAL_END.search(flat) and not _sentence_like(text.strip("\u3000 ")):
            return True
        return bool(punct) and not _line_has_punct(text) and -1 < _next_indent(i) <= para_ind

    def grow(t: str) -> None:
        """接一行到当前段:上一行以小注收尾、这一行以小注开头 = 同一条注跨行,合成一条。"""
        if para["t"].endswith(NOTE_CLOSE) and t.startswith(NOTE_OPEN):
            cut = len(para["t"]) - 1
            para["t"] = para["t"][:-1] + t[1:]
            for x in para.get("pb") or []:
                if x[0] > cut:
                    x[0] -= 1
        else:
            para["t"] += t
        para["_n"] = para.get("_n", 1) + 1

    def close_para() -> None:
        nonlocal para, open_note
        if para is not None and open_note:
            para["t"] += NOTE_CLOSE   # 段落收了小注还开着:补上收尾,别让记号漏到别处
        open_note = False
        para = None

    i = 0
    while i < len(lines):
        kind, text, page, ended = lines[i]
        if kind == "pb":
            cur_page = text
            pages.append({"id": text, "lines": []})
            if para is not None:
                add_pb_inside(para, text)
            else:
                pending_pb.append(text)
            i += 1
            continue
        if kind == "ann":
            i += 1
            continue
        if pages:
            pages[-1]["lines"].append(text if kind == "line" else ("* " + text))
        if kind == "org":
            close_para()
            t = plain(text)
            new_block({"k": "h", "lv": 1, "t": t})
            i += 1
            continue
        stripped = text.strip("　 ")
        pre_t = None
        if not stripped:
            close_para()
            i += 1
            continue
        ind = _indent(text)
        # 卷首页眉与卷题
        if stripped in _BOILER or stripped.startswith(("欽定四庫全書", "钦定四库全书")) or (not blocks and para is None and _SIKU_CLASS.search(stripped)):
            emit_chars(stripped)
            i += 1
            continue
        if not seen_title and not blocks and ind <= 2 and _cells(text) <= 16 and _JUAN_TITLE.search(stripped):
            emit_chars(stripped)
            seen_title = True
            i += 1
            continue
        # 整行小注:连着的几行。上一行正文以小注收尾(注文跨行接着写)→ 并进那一段做夹注;否则另成一段注文
        if _NOTE_LINE.match(text):
            joins = para is not None and para.get("t", "").endswith(NOTE_CLOSE)
            if not joins:
                close_para()
            parts = []
            b = para if joins else new_block({"k": "n", "t": ""})
            base_len = len(b.get("t") or "")
            first = True
            def note_next(k: int) -> bool:
                """第 k 行起(跳过换页)是不是还是整行小注。"""
                while k < len(lines) and lines[k][0] == "pb":
                    k += 1
                return k < len(lines) and lines[k][0] == "line" and bool(_NOTE_LINE.match(lines[k][1]))
            while i < len(lines) and ((lines[i][0] == "pb" and note_next(i)) or (lines[i][0] == "line" and _NOTE_LINE.match(lines[i][1]))):
                k2, t2, _p2, _e2 = lines[i]
                if k2 == "pb":
                    cur_page = t2
                    pages.append({"id": t2, "lines": []})
                    # 接在原夹注后面时,最终文字是「原文去掉收尾⦆ + 新注文 + ⦆」:换页落在「原长 − 1 + 已接注文长」处
                    off = base_len - (1 if joins else 0) + len("".join(parts))
                    b.setdefault("pb", []).append([off, t2])
                else:
                    if pages and not first:
                        pages[-1]["lines"].append(t2)
                    first = False
                    s2 = emit_chars(t2.strip("\u3000 "), note=True)
                    parts.append(s2.replace(NOTE_OPEN, "").replace(NOTE_CLOSE, ""))
                i += 1
            if joins:
                # 接在原夹注后面:去掉原来的收尾括号,接上再收
                b["t"] = b["t"][:-1] + "".join(parts) + NOTE_CLOSE
            else:
                b["t"] = "".join(parts)
            continue
        # 上一行的小注还没收:这一行不论缩进都接着那一段
        if para is not None and open_note:
            grow(inline(stripped))
            if not line_continues(text, ended, para.get("_ind") or 0):
                close_para()
            i += 1
            continue
        # 签题(签号 + 吉凶等第):一签的标题,进目录好按签号找
        if _lot_title(stripped):
            close_para()
            new_block({"k": "h", "lv": 2, "t": plain(stripped)})
            i += 1
            continue
        # 几截并列的行(诗的上下句、表格一行):连着的同缩进并列行成一块,一行一句
        full_line = bool(width) and _cells(text) + ind >= width
        if _row_like(stripped, full_line):
            close_para()
            run = []
            wrap = set()   # 接在上一行后面的折行(上一行写满、这一行各截与诗句同长):并回上一句
            seg_len = {len(_GAIJI.sub("〓", x)) for x in _row_segments(stripped)}
            k = i
            while k < len(lines) and lines[k][0] in ("line", "pb"):
                if lines[k][0] == "line":
                    t3 = lines[k][1]
                    s3 = t3.strip("\u3000 ")
                    if not s3 or _indent(t3) != ind or _NOTE_LINE.match(t3) or _lot_title(s3):
                        break
                    if not _row_like(s3, bool(width) and _cells(t3) + _indent(t3) >= width):
                        prev = lines[run[-1]][1] if run else ""
                        if run and len(seg_len) == 1 and width and _cells(prev) + _indent(prev) >= width \
                                and {len(_GAIJI.sub("〓", x)) for x in _row_segments(s3)} == seg_len:
                            run.append(k)
                            wrap.add(k)
                        break
                    run.append(k)
                k += 1
            b = new_block({"k": "v", "lines": []})
            for x in range(i, run[-1] + 1):
                kx, tx, _px, _ex = lines[x]
                if kx == "pb":
                    cur_page = tx
                    pages.append({"id": tx, "lines": []})
                    b.setdefault("pb", []).append([len(b["lines"]) - (1 if x + 1 in wrap else 0), tx])
                    continue
                if x != i and pages:
                    pages[-1]["lines"].append(tx)
                if x in wrap and b["lines"]:
                    b["lines"][-1] += "\u3000" + inline(tx.strip("\u3000 "))
                else:
                    b["lines"].append(inline(tx.strip("\u3000 ")))
            i = run[-1] + 1
            continue
        # 悬挂缩进:一段写满一行(段还开着),接下来缩得比段首行深的行是它的续行(条目、表列常这样排);
        # 有句读时,上一行收在句末、这一行又是短行的,是新的一块(篇名 / 条目),不接
        if para is not None and ind > (para.get("_ind") or 0) and not _NOTE_LINE.match(text) \
                and not (punct and _ends_sentence(para.get("t") or "") and ((_cells(text) + ind <= width - 3) if width else _cells(text) <= 16)) \
                and not _heading_between(text, ind, para.get("_ind") or 0):
            grow(inline(stripped))
            if not line_continues(text, ended, ind):
                close_para()
            i += 1
            continue
        # 低一格接着写的正文(引文 / 按语)
        if para is not None and ind > 0 and para.get("_ind") == ind:
            grow(inline(stripped))
            if not line_continues(text, ended, ind):
                close_para()
            i += 1
            continue
        # 缩进行:题署 / 篇名 / 歌诀 / 低格正文
        if ind > 0 and pil and not ended:
            close_para()
            para = new_block({"k": "p", "t": inline(stripped), "_ind": ind})
            i += 1
            continue
        if ind > 0:
            run = []
            k = i
            while k < len(lines) and lines[k][0] in ("line", "pb"):
                if lines[k][0] == "line":
                    t3 = lines[k][1]
                    if not t3.strip("\u3000 ") or _indent(t3) == 0 or _NOTE_LINE.match(t3):
                        break
                    run.append(k)
                k += 1
            close_para()
            # 短行:连缩进在内离满行还差三格以上(缩进很深、字写满的是低格整段,不是短行)
            short = (_cells(text) + ind <= width - 3) if width else _cells(text) <= 16
            if (ind >= 3 and _cells(text) <= 14 and _BYLINE_END.search(stripped)) or _OFFICIAL.match(stripped):
                segs = [x for x in re.split(r"[\u3000 ]+", stripped) if x]
                new_block({"k": "by", "t": " ".join(plain(x) for x in segs)})
                i += 1
                continue
            # 「詩曰」「彖曰」这类引出下文的话头:不是篇名
            if short and _SAYS.search(re.sub(r"\([^)]*\)?|[\u3000 ]", "", stripped)):
                para = new_block({"k": "p", "t": inline(stripped), "_ind": ind})
                close_para()
                i += 1
                continue
            # 一串缩进行里头一行缩得比下一行浅 = 这一串的标题
            if short and len(run) >= 2 and _indent(lines[run[0]][1]) < _indent(lines[run[1]][1]) and not _sentence_like(stripped):
                new_block({"k": "h", "lv": min(3, max(1, ind)), "t": plain(stripped)})
                i += 1
                continue
            if len(run) >= 3 and all(((_cells(lines[x][1]) + _indent(lines[x][1]) <= width - 2) if width else _cells(lines[x][1]) <= 16) for x in run):
                b = new_block({"k": "v", "lines": []})
                for x in range(i, run[-1] + 1):
                    kx, tx, _px, _ex = lines[x]
                    if kx == "pb":
                        cur_page = tx
                        pages.append({"id": tx, "lines": []})
                        b.setdefault("pb", []).append([len(b["lines"]), tx])
                        continue
                    if x != i and pages:
                        pages[-1]["lines"].append(tx)
                    rel = _indent(tx) - min(_indent(lines[y][1]) for y in run)
                    b["lines"].append("\u3000" * max(0, rel) + inline(tx.strip("\u3000 ")))
                i = run[-1] + 1
                continue
            # 卷首 / 卷尾题(「三命通會卷三」):不进阅读层
            if _JUAN_END.match(re.sub(r"[\u3000 ]", "", stripped)):
                emit_chars(stripped)
                i += 1
                continue
            # 像一句话的单行(语气词收尾,或长而首尾都不像篇名):是低一格的注文,不是篇名
            if short and not _NOTE_LINE.match(text) and _sentence_like(stripped):
                para = new_block({"k": "p", "t": inline(stripped), "_ind": ind})
                if not line_continues(text, ended, ind):
                    close_para()
                i += 1
                continue
            if short and low_body and ind == body_ind:
                para = new_block({"k": "p", "t": inline(stripped), "_ind": ind})
                close_para()
                i += 1
                continue
            if short and len(re.sub(r"\([^)]*\)?|[\u3000 ]", "", stripped)) == 1 and blocks and blocks[-1].get("k") == "p":
                blocks[-1]["t"] += inline(stripped)   # 单独一个字的行是上一段的尾字(句读断错时会落到这里),不是篇名
                i += 1
                continue
            if short:
                new_block({"k": "h", "lv": min(3, max(1, ind)), "t": plain(stripped)})
                i += 1
                continue
            # 缩进但写得满:低格正文,下面同缩进的行接着它
            para = new_block({"k": "p", "t": inline(stripped), "_ind": ind})
            if not line_continues(text, ended, ind):
                close_para()
            i += 1
            continue
        if para is None and ind == 0:
            flat = re.sub(r"[\u3000 ]", "", stripped)
            if _JUAN_END.match(flat) and _cells(text) <= 16:
                emit_chars(stripped)   # 顶格写的卷首 / 卷尾题
                i += 1
                continue
            if _OFFICIAL.match(stripped):
                segs = [x for x in re.split(r"[\u3000 ]+", stripped) if x]
                new_block({"k": "by", "t": " ".join(plain(x) for x in segs)})
                i += 1
                continue
            if low_body and names_ok and _cells(text) <= 12 and not _sentence_like(stripped) and not _SAYS.search(flat) and _next_indent(i) >= 1:
                pre_t = inline(stripped)
                # 句读在它后面没加标点 = 一个名目(「驛馬」「天馬」);加了的是一句经文(「水泉砂礫,」),照正文
                if pre_t and pre_t[-1] not in PUNCT and pre_t[-1] != SOFT and pre_t.rstrip(NOTE_CLOSE)[-1:] not in PUNCT:
                    new_block({"k": "h", "lv": 1, "t": pre_t})
                    i += 1
                    continue
        # 正文行。首行缩进的段:低格的只写了一行(写满)、下一行顶格 = 同一段接着写(不是低格整段)
        t = pre_t if pre_t is not None else inline(stripped)
        first_line_indent = para is not None and para.get("_ind") and (para.get("_fl") or (para.get("_n", 1) == 1 and not (punct and _ends_sentence(para.get("t") or ""))))
        if para is None or (para.get("_ind") and not first_line_indent):
            para = new_block({"k": "p", "t": t})
        else:
            grow(t)
            if first_line_indent:
                para["_fl"] = True
        if not line_continues(text, ended, 0):
            close_para()
        i += 1
    # 页里没内容的空页也留着(来源本就是空页)
    title = title_hint
    for blk in blocks:
        _settle_soft(blk)
    out_blocks = []
    for blk in blocks:
        blk.pop("_n", None)
        if blk.pop("_fl", None):
            blk.pop("_ind", None)   # 首行缩进的普通段,不是低格段
        ind = blk.pop("_ind", None)
        if ind:
            blk["ind"] = 1   # 低一格(原书低格写的注 / 按语 / 引文)
        if blk.get("t") or blk.get("lines"):
            out_blocks.append(blk)
    return {"title": title, "blocks": out_blocks, "pages": pages, "chars": pos}


_VARIANT_FOLD = str.maketrans({"祕": "秘", "巻": "卷", "經": "経", "臺": "台", "靈": "灵"})


def juan_title(raw_title: str, juan_prop: str, book_title: str) -> str:
    """卷名规整:「三命通會 卷一」→「卷一」;「太玄經 1」→「卷一」;「太玄經 0」→「卷首」;已是篇名的原样。"""
    t = (raw_title or "").strip()
    fold = lambda x: x.translate(_VARIANT_FOLD)   # 卷名与书名用字异体不同(祕 / 秘)也认得出书名前缀
    if book_title and fold(t).startswith(fold(book_title)):
        t = t[len(book_title):].strip()
    m = re.fullmatch(r"(\d+)", t)
    if m:
        n = int(m.group(1))
        return "卷首" if n == 0 else "卷" + _cn_num(n)
    return t or raw_title


_DIG = "〇一二三四五六七八九"


def _cn_num(n: int) -> str:
    if n < 10:
        return _DIG[n]
    if n < 20:
        return "十" + (_DIG[n % 10] if n % 10 else "")
    if n < 100:
        return _DIG[n // 10] + "十" + (_DIG[n % 10] if n % 10 else "")
    if n < 1000:
        h, r = divmod(n, 100)
        if r == 0:
            return _DIG[h] + "百"
        return _DIG[h] + "百" + ("〇" + _DIG[r] if r < 10 else _cn_num(r) if r >= 20 else "一" + _cn_num(r))
    return str(n)


def slice_pages(juan: dict[str, Any], start: str, end: str) -> dict[str, Any]:
    """一个来源文件里按页码范围取一段(一个文件拆成几章时用;页码是半葉号如 001-1a)。"""
    out = []
    on = False
    for kind, text, page, ended in juan["lines"]:
        if kind == "pb":
            if text == start:
                on = True
            elif on and _page_after(text, end):
                break
        if on or (not out and kind != "pb" and not start):
            out.append((kind, text, page, ended))
    return {**juan, "lines": out}


def _page_key(p: str):
    m = re.match(r"(\d+)-(\d+)([ab])", p or "")
    return (int(m.group(1)), int(m.group(2)), m.group(3)) if m else (0, 0, "")


def _page_after(p: str, end: str) -> bool:
    return bool(end) and _page_key(p) > _page_key(end)


def _settle_text(text: str) -> tuple[str, list[int]]:
    """软标点落定:段落在它后面就结束(只剩收尾记号)才留,后面还有字就去掉。回(新文字, 旧字位 → 新字位 表)。"""
    out: list[str] = []
    idx: list[int] = []
    i = 0
    n = len(text)
    while i < n:
        idx.append(len(out))
        ch = text[i]
        if ch == SOFT:
            rest = text[i + 2:]
            keep = not rest.replace(NOTE_CLOSE, "")
            idx.append(len(out))
            if keep and i + 1 < n:
                out.append(text[i + 1])
            i += 2
            continue
        out.append(ch)
        i += 1
    idx.append(len(out))
    return "".join(out), idx


def _settle_soft(blk: dict[str, Any]) -> None:
    if isinstance(blk.get("t"), str) and SOFT in blk["t"]:
        t, idx = _settle_text(blk["t"])
        if blk.get("pb"):
            blk["pb"] = [[idx[min(off, len(idx) - 1)], pid] for off, pid in blk["pb"]]
        blk["t"] = t
    if isinstance(blk.get("lines"), list):
        blk["lines"] = [_settle_text(x)[0] if SOFT in x else x for x in blk["lines"]]
