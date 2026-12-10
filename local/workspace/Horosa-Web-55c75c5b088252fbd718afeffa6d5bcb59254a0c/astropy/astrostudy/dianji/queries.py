"""典籍查询:书目 / 单书 / 分卷正文 / 全文检索 / 影印页 / 出处与许可。

约定:
- 书的编号(``id``)是稳定的短名;卷按 0 起的序号(``idx``)取。
- 正文两层:``reading`` 阅读层(块结构,见 ``prep.layers``;另给每块的纯文本)/ ``base`` 底本层(来源转录原貌:
  按原书行款转录的书给逐页逐行,其余给原段落)。
- 段落编号 = 阅读层块序号,从 0 起数。引用写作「书 id / 卷序号 / 段序号」,同一份库里不变。
- 原书页码(半葉号,如 ``001-3a``)随块记在 ``pb`` 里;检索命中与引用都能落到页。
- 检索不建索引:阅读层全文首次检索时解压进内存,之后逐段直接找(六百万字量级,一次检索几十毫秒)。
"""

from __future__ import annotations

import json
import re
import threading
import itertools
import time
import zlib
from typing import Any, Iterable, Optional

from . import db
from .prep.layers import NOTE_CLOSE, NOTE_OPEN, block_text, notes_to_paren, strip_notes

LAYERS = ("reading", "base")
SNIPPET_BEFORE = 36
SNIPPET_AFTER = 60
SEARCH_LIMIT_MAX = 200
DEMOTE_WINDOW = 600   # 相关度排序里「同页多段依次降档」只看前这么多段
SEARCH_PER_BOOK_MAX = 50
QUERY_MAX_LEN = 60
ERAS = ["先秦两汉", "魏晋南北朝", "隋唐五代", "宋辽金元", "明", "清", "年代待考"]
SORTS = ("relevance", "era", "book")
ALSO_MAX = 4          # 「同一段里还得有」至多几组词
TEXTS_MAX = 800       # 关系图谱要的命中段原文:至多前这么多段
TEXT_WINDOW = 1200    # 每段至多回这么多字(长段取首处命中前后各一半)
# 小句之间的分界(与前端关系图谱 utils/dianjiGraph.js 的 CLAUSE_SPLIT 同一批字):截窗时首尾对齐到这里,不留半句
_CLAUSE_EDGE = re.compile(r"[，。；：！？、,.;:!?\n「」『』“”‘’（）()【】〔〕\s　⦅⦆]+")

COMPLETENESS_LABELS = {
    "complete": "全本",
    "complete-as-source": "按来源完整",
    "complete-as-anthology-witness": "类书辑录",
    "partial": "残本",
    "fragment": "片段",
    "scan-only": "影印本",
}
PROVIDERS = {
    "kanripo": {
        "name": "Kanseki Repository(漢籍リポジトリ)",
        "url": "https://www.kanripo.org/",
        "license": "CC BY-SA 4.0",
        "note": "数字文本多以四库本、四部丛刊本等为底本,保留原书行款与页码;本库保留来源地址与获取日期。",
    },
    "wikisource": {
        "name": "中文维基文库",
        "url": "https://zh.wikisource.org/",
        "license": "CC BY-SA 4.0",
        "note": "含《古今图书集成》相术、堪舆、选择诸部的转录;本库保留来源页面地址与获取日期。",
    },
    "commons": {
        "name": "维基共享资源(Wikimedia Commons)",
        "url": "https://commons.wikimedia.org/",
        "license": "公有领域",
        "note": "公藏机构公开的古籍影印本(原书年代久远,属公有领域);本库只记文件名与页数,翻阅时按页取图。",
    },
}
LICENSE_URL = "https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans"
LAYOUT_LABELS = {"columns": "按原书行款", "segments": "按来源分段", "flow": "按来源段落", "scan": "影印本"}

_LOCK = threading.Lock()
_TEXT_CACHE: Optional[list[dict[str, Any]]] = None
_TEXT_CACHE_PATH: Optional[str] = None


def _unpack(blob: bytes) -> Any:
    return json.loads(zlib.decompress(blob).decode("utf-8"))


def split_paragraphs(text: str) -> list[str]:
    """(兼容)一段纯文本按空行切段。"""
    return [p.strip("\n") for p in re.split(r"\n\s*\n", text) if p.strip()]


def _book_row(r) -> dict[str, Any]:
    scans = json.loads(r["scans"] or "[]")
    return {
        "id": r["id"], "title": r["title"], "author": r["author"], "dynasty": r["dynasty"], "era": r["era"], "category": r["category"],
        "completeness": r["completeness"], "completenessLabel": COMPLETENESS_LABELS.get(r["completeness"], r["completeness"] or ""),
        "charCount": r["char_count"], "chapterCount": r["chapter_count"], "provider": r["provider"],
        "figureCount": r["figure_count"], "missingFigureCount": r["missing_figure_count"],
        "layout": r["layout"], "headCount": r["head_count"], "scanPages": sum(int(s.get("pages") or 0) for s in scans),
        "edition": r["edition"],
    }


def meta() -> dict[str, str]:
    return {r["key"]: r["value"] for r in db.conn().execute("SELECT key, value FROM meta")}


def catalog() -> dict[str, Any]:
    """全部书的书目(轻量:不含正文),按门类次序;另给门类 / 时代 / 完整程度 / 来源的计数。"""
    rows = db.conn().execute("SELECT * FROM book ORDER BY sort").fetchall()
    books = [_book_row(r) for r in rows]

    def count(key: str) -> list[dict[str, Any]]:
        seen: dict[str, int] = {}
        for b in books:
            v = b.get(key) or ""
            seen[v] = seen.get(v, 0) + 1
        return [{"name": k, "count": n} for k, n in seen.items()]

    m = meta()
    eras = {x["name"]: x["count"] for x in count("era")}
    return {
        "books": books,
        "categories": count("category"),
        "eras": [{"name": e, "count": eras[e]} for e in ERAS if e in eras],
        "completeness": [{**c, "label": COMPLETENESS_LABELS.get(c["name"], c["name"])} for c in count("completeness")],
        "providers": [{**c, "label": (PROVIDERS.get(c["name"]) or {}).get("name", c["name"])} for c in count("provider")],
        "totals": {"books": len(books), "chapters": int(m.get("chapter_count") or 0), "chars": int(m.get("char_count") or 0)},
        "generated": m.get("generated") or "",
    }


def book(book_id: str) -> Optional[dict[str, Any]]:
    """一本书:书目信息 + 版本与可靠程度说明 + 两级卷目(卷 → 篇,不含正文)。没有这本书回 None。"""
    c = db.conn()
    r = c.execute("SELECT * FROM book WHERE id=?", (book_id,)).fetchone()
    if r is None:
        return None
    out = _book_row(r)
    prov = PROVIDERS.get(r["provider"]) or {}
    try:
        caveats = json.loads(r["caveats"] or "[]")
    except ValueError:
        caveats = []
    out.update({
        "source": {"provider": r["provider"], "name": prov.get("name", ""), "url": r["source_url"], "license": r["license"],
                   "licenseUrl": r["license_url"], "retrieved": r["retrieved"]},
        "editionNote": r["edition_note"], "caveats": caveats,
        "readingStatus": r["reading_status"], "punctuationStatus": r["punctuation_status"],
        "layoutLabel": LAYOUT_LABELS.get(r["layout"], ""),
        "scans": json.loads(r["scans"] or "[]"),
        "chapters": [{"idx": x["idx"], "title": x["title"], "charCount": x["char_count"], "heads": json.loads(x["heads"] or "[]"),
                      "firstPage": x["first_page"]}
                     for x in c.execute("SELECT idx, title, char_count, heads, first_page FROM chapter WHERE book_id=? ORDER BY idx", (book_id,))],
    })
    return out


def _base_texts(base: dict[str, Any]) -> list[str]:
    if "pages" in base:
        out = []
        for p in base["pages"]:
            body = "".join(ln.strip("　 ") for ln in p.get("lines") or [] if not ln.startswith("* "))
            out.append(body)
        return out
    return list(base.get("paras") or [])


def chapter(book_id: str, idx: int, layer: str = "reading") -> Optional[dict[str, Any]]:
    """一卷正文。layer:reading / base / both(两层都给,供并排对照)。没有这一卷回 None。

    reading = 每块的纯文本(段序号 = 块序号);blocks = 块结构;outline = 卷内篇目;
    base = 底本层纯文本(按页或按段);basePages = 按原书行款转录的书的逐页原行。
    """
    c = db.conn()
    b = c.execute("SELECT id, title, chapter_count, layout FROM book WHERE id=?", (book_id,)).fetchone()
    if b is None:
        return None
    r = c.execute("SELECT * FROM chapter WHERE book_id=? AND idx=?", (book_id, int(idx))).fetchone()
    if r is None:
        return None
    want = LAYERS if layer == "both" else ((layer,) if layer in LAYERS else ("reading",))
    out: dict[str, Any] = {
        "bookId": b["id"], "bookTitle": b["title"], "idx": r["idx"], "title": r["title"], "charCount": r["char_count"],
        "chapterCount": b["chapter_count"], "layout": b["layout"], "prev": r["idx"] - 1 if r["idx"] > 0 else None,
        "next": r["idx"] + 1 if r["idx"] + 1 < b["chapter_count"] else None,
        "outline": json.loads(r["heads"] or "[]"), "firstPage": r["first_page"],
    }
    if "reading" in want:
        blocks = _unpack(r["reading"])
        out["blocks"] = blocks
        out["reading"] = [block_text(x) for x in blocks]
    if "base" in want:
        base = _unpack(r["base"])
        out["base"] = _base_texts(base)
        if "pages" in base:
            out["basePages"] = base["pages"]
    return out


def _texts() -> list[dict[str, Any]]:
    """阅读层全文(进程内缓存;库文件换了就重读)。每卷:书、卷、标题、逐段纯文本 / 去注文本 / 段首页码 / 段内换页 / 所属篇名。"""
    global _TEXT_CACHE, _TEXT_CACHE_PATH
    path = db.db_path()
    if _TEXT_CACHE is not None and _TEXT_CACHE_PATH == path:
        return _TEXT_CACHE
    with _LOCK:
        if _TEXT_CACHE is not None and _TEXT_CACHE_PATH == path:
            return _TEXT_CACHE
        rows = db.conn().execute("SELECT c.book_id, c.idx, c.title, c.reading, c.first_page FROM chapter c JOIN book b ON b.id=c.book_id ORDER BY b.sort, c.idx").fetchall()
        cache = []
        for r in rows:
            blocks = _unpack(r["reading"])
            paras, body, kinds, pages, pbs, heads, nums = [], [], [], [], [], [], []
            no = 0
            page = r["first_page"] or ""
            head = ""
            marks = []
            for blk in blocks:
                pb = blk.get("pb") or []
                if pb and pb[0][0] == 0:
                    page = pb[0][1]
                k = blk.get("k")
                t = block_text(blk)
                # marked = 与检索纯文本 t 逐字等长的「含记号原文」(⦅⦆ 与全角括号一一对应);页码字位都换算到它上面
                if k == "h":
                    t = notes_to_paren(blk.get("t") or "")
                    head = t
                    marked = blk.get("t") or ""
                elif k == "n":
                    marked = NOTE_OPEN + (blk.get("t") or "") + NOTE_CLOSE
                    pb = [[off + 1, pid] for off, pid in pb]
                elif k == "v":
                    lines = blk.get("lines") or []
                    marked = "\n".join(lines)
                    starts = []
                    acc = 0
                    for line in lines:
                        starts.append(acc)
                        acc += len(line) + 1
                    pb = [[starts[li] if li < len(starts) else acc, pid] for li, pid in pb]   # 歌诀块的换页记的是行号
                elif k == "p":
                    marked = blk.get("t") or ""
                else:
                    marked = t
                paras.append(t)
                body.append(strip_notes(marked).replace(NOTE_OPEN, "").replace(NOTE_CLOSE, ""))
                kinds.append(k)
                if k not in ("h", "by", "f"):
                    no += 1
                nums.append(no if k not in ("h", "by", "f") else 0)
                pages.append(page)
                pbs.append(pb)
                heads.append(head)
                marks.append(marked)
                if pb:
                    page = pb[-1][1]
            cache.append({"book": r["book_id"], "idx": r["idx"], "title": r["title"], "paras": paras, "body": body,
                          "kinds": kinds, "pages": pages, "pbs": pbs, "heads": heads, "marked": marks, "nums": nums})
        _TEXT_CACHE, _TEXT_CACHE_PATH = cache, path
        return cache


def _texts_joined_for_tests(book_id: str, idx: int) -> str:
    for ch in _texts():
        if ch["book"] == book_id and ch["idx"] == idx:
            return "\n\n".join(ch["paras"]).replace(" ", "")
    return ""


def reset_cache_for_tests() -> None:
    global _TEXT_CACHE, _TEXT_CACHE_PATH
    with _LOCK:
        _TEXT_CACHE, _TEXT_CACHE_PATH = None, None


def normalize_queries(q: Any, q_any: Any = None) -> list[str]:
    """检索词及其别的写法(简繁 / 异体由调用方给在 q_any 里):去空白、去重、每个至多 60 字、至多 8 个。"""
    out: list[str] = []
    for v in [q] + (list(q_any) if isinstance(q_any, (list, tuple)) else []):
        s = re.sub(r"\s+", "", str(v or ""))[:QUERY_MAX_LEN]
        if s and s not in out:
            out.append(s)
    return out[:8]


def normalize_also(also: Any) -> list[list[str]]:
    """「同一段里还得有」的词:每组 = [词, 它的别的写法…](也认单个字符串);组内任一写法在段里即算,组与组都得有。至多 ALSO_MAX 组。"""
    out: list[list[str]] = []
    for g in also if isinstance(also, (list, tuple)) else ([also] if also else []):
        words = list(g) if isinstance(g, (list, tuple)) else [g]
        qs = normalize_queries(words[0] if words else "", words[1:])
        if qs and qs not in out:
            out.append(qs)
    return out[:ALSO_MAX]


def _word_pattern(words: list[str]) -> "re.Pattern[str]":
    # 原书行内的分隔空格(诗的上下句、表格的格、引文之间)在阅读层保留为全角空格:词跨了它照样认(字与字之间可隔一个)
    return re.compile("|".join("\u3000?".join(re.escape(c) for c in x) for x in sorted(words, key=len, reverse=True)))


def _as_list(v: Any) -> list[str]:
    if v is None or v == "":
        return []
    if isinstance(v, (list, tuple)):
        return [str(x) for x in v if str(x)]
    return [str(v)]


def _in_note(marked: Optional[str], pos: int) -> bool:
    """纯文本里的字位 pos 是否落在夹注里(⦅⦆ 与全角括号等长,字位一一对应)。"""
    if not marked or pos >= len(marked):
        return False
    return marked.count(NOTE_OPEN, 0, pos + 1) > marked.count(NOTE_CLOSE, 0, pos + 1)


def _body_to_marked(marked: str, pos: int) -> int:
    """「去注正文」里的字位 → 含记号原文里的字位(跳过 ⦅…⦆)。"""
    depth = 0
    seen = 0
    for i, c in enumerate(marked or ""):
        if c == NOTE_OPEN:
            depth += 1
            continue
        if c == NOTE_CLOSE:
            depth = max(0, depth - 1)
            continue
        if depth == 0:
            if seen == pos:
                return i
            seen += 1
    return len(marked or "")


def _page_at(ch: dict[str, Any], i: int, pos: int) -> str:
    page = ch["pages"][i]
    for off, pid in ch["pbs"][i]:
        if off <= pos:
            page = pid
    return page


def _text_window(t: str, at: int) -> str:
    """长段截一窗(首处命中前后各一半);截断处对齐到最近的小句分界,首尾不留半句(半句里碰巧同有两个词会被当成「同一小句」)。"""
    if len(t) <= TEXT_WINDOW:
        return t
    a = max(0, min(len(t) - TEXT_WINDOW, at - TEXT_WINDOW // 2))
    seg = t[a:a + TEXT_WINDOW]
    edge = TEXT_WINDOW // 4   # 只在窗首尾这一截里找分界(命中在窗中间,不会被截掉)
    if a > 0:
        m = _CLAUSE_EDGE.search(seg, 0, edge)
        seg = seg[m.end():] if m else seg[edge:]
    if a + TEXT_WINDOW < len(t):
        last = None
        for m in _CLAUSE_EDGE.finditer(seg, max(0, len(seg) - edge)):
            last = m
        seg = seg[:last.start()] if last else seg[:len(seg) - edge]
    return seg


def search(q: Any, q_any: Any = None, *, category: Optional[str] = None, book_id: Optional[str] = None,
           categories: Any = None, eras: Any = None, books: Any = None, sort: str = "relevance", body_only: bool = False,
           offset: int = 0, limit: int = 60, per_book: int = 5, also: Any = None, texts: int = 0) -> dict[str, Any]:
    """全文检索(阅读层)。任一写法命中即算。

    筛选:categories / eras / books(多选;category、book_id 是单选的旧写法,照认);body_only = 只搜正文不搜小注与注文段。
    回:hits = 按 sort 排好、从 offset 起至多 limit 段(一段一条:首处的前后文、段内共几处 count,另带书、卷、段、页码、所属篇名、是否在注里);
        totalHits = 命中处数,totalParas = 命中段数;facets = 门类 / 时代 / 书 三组的段数(每组按「其余两组的筛选已生效」算,勾选时数字可信);
        titleHits = 书名或作者里就有检索词的书;books = 按书归组的前几条(旧接口,每本至多 per_book 条)。
    also = 同一段里还得有的词(每组任一写法即算,组组都得有;计数、分面、列出的段都只算这样的段)。
    texts = 另回相关度排在前面的这么多段的原文 paraTexts(至多 TEXTS_MAX 段;不随 sort 变 —— 换个排序图谱不该跟着变;
        长段截首处命中前后一窗、首尾对齐到标点),给关系图谱数「同段一起出现」;每段带显示段号 no(篇名 / 题署 / 原书图为 0)、
        块类 kind 与所属篇名 head(与阅读器页边段号同一编法);textsTruncated = 命中段比回的多。
    """
    queries = normalize_queries(q, q_any)
    t0 = time.perf_counter()
    limit = max(1, min(SEARCH_LIMIT_MAX, int(limit or 60)))
    offset = max(0, int(offset or 0))
    per_book = max(1, min(SEARCH_PER_BOOK_MAX, int(per_book or 5)))
    sort = sort if sort in SORTS else "relevance"
    want_texts = max(0, min(TEXTS_MAX, int(texts or 0)))   # 下面 texts 改指全库正文
    empty = {"queries": [], "totalHits": 0, "bookHits": 0, "books": [], "hits": [], "facets": {"category": [], "era": [], "book": []},
             "titleHits": [], "truncated": False, "offset": 0, "elapsedMs": 0}
    if not queries:
        return empty
    c = db.conn()
    meta_rows = {r["id"]: r for r in c.execute("SELECT id, sort, title, category, era, dynasty, author FROM book")}
    want_cat = set(_as_list(categories)) | ({category} if category else set())
    want_era = set(_as_list(eras))
    want_book = set(_as_list(books)) | ({book_id} if book_id else set())
    pattern = _word_pattern(queries)
    also_groups = normalize_also(also)
    also_pats = [_word_pattern(g) for g in also_groups]
    primary = queries[0]
    raw: list[tuple] = []   # (book, cat, era, chIdx, paraIdx, start, end, score)
    texts = _texts()
    for ci, ch in enumerate(texts):
        b = meta_rows.get(ch["book"])
        if b is None:
            continue
        src = ch["body"] if body_only else ch["paras"]
        for pi, t in enumerate(src):
            if not t:
                continue
            found = pattern.finditer(t)
            first = next(found, None)
            if first is None or (also_pats and not all(ap.search(t) for ap in also_pats)):
                continue
            for m in itertools.chain((first,), found):
                score = 1.0
                if ch["kinds"][pi] == "h" and (body_only or not _in_note(ch["marked"][pi], m.start())):
                    score += 3   # 命中在篇名正文(篇名里的小注不算)
                if m.group(0) == primary:
                    score += 0.5
                score += min(1.0, 40.0 / max(40, len(t)))
                raw.append((ch["book"], b["category"], b["era"], ci, pi, m.start(), m.end(), score))

    def keep(x, skip: str = "") -> bool:
        return ((skip == "category" or not want_cat or x[1] in want_cat)
                and (skip == "era" or not want_era or x[2] in want_era)
                and (skip == "book" or not want_book or x[0] in want_book))

    # 一段只列一条(段内几处一并标出,写明「此段几处」);三组筛选的数按段计,与列出的条数一致
    paras: dict[tuple, list] = {}
    order_p: list[tuple] = []
    for x in raw:
        k = (x[3], x[4])
        if k not in paras:
            paras[k] = [x, 0, 0.0]
            order_p.append(k)
        paras[k][1] += 1
        paras[k][2] = max(paras[k][2], x[7])
    praw = [(paras[k][0], paras[k][1], paras[k][2]) for k in order_p]   # (首处, 段内处数, 段的分)

    def pkeep(p, skip: str = "") -> bool:
        return keep(p[0], skip)

    def facet(idx: int, skip: str) -> dict[str, int]:
        cnt: dict[str, int] = {}
        for p in praw:
            if pkeep(p, skip):
                cnt[p[0][idx]] = cnt.get(p[0][idx], 0) + 1
        return cnt

    fc, fe, fb = facet(1, "category"), facet(2, "era"), facet(0, "book")
    hits = [x for x in raw if keep(x)]
    plist = [p for p in praw if pkeep(p)]
    if sort == "relevance":
        plist.sort(key=lambda p: (-(p[2] + 0.3 * min(5, p[1])), meta_rows[p[0][0]]["sort"], p[0][3], p[0][4]))
        # 同一卷同一页上的多段依次降一档(结果分散:别让一页上的几条小注占满第一屏);只调先后,不丢条目
        # 只调排在前面的一批(再往后的没人翻到;全量算页码会让高频字检索慢一半以上)
        head, tail = plist[:DEMOTE_WINDOW], plist[DEMOTE_WINDOW:]
        seen: dict[tuple, int] = {}
        adj = []
        for p in head:
            x = p[0]
            ch = texts[x[3]]
            pos = _body_to_marked(ch["marked"][x[4]], x[5]) if body_only else x[5]
            k = (x[3], _page_at(ch, x[4], pos) or x[4])
            n = seen.get(k, 0)
            seen[k] = n + 1
            adj.append((p[2] + 0.3 * min(5, p[1]) - 1.0 * n, p))
        plist = [p for _, p in sorted(adj, key=lambda a: (-a[0], meta_rows[a[1][0][0]]["sort"], a[1][0][3], a[1][0][4]))] + tail
    elif sort == "era":
        plist.sort(key=lambda p: (ERAS.index(p[0][2]) if p[0][2] in ERAS else 99, meta_rows[p[0][0]]["sort"], p[0][3], p[0][4]))
    else:
        plist.sort(key=lambda p: (meta_rows[p[0][0]]["sort"], p[0][3], p[0][4]))

    def item(x) -> dict[str, Any]:
        ch = texts[x[3]]
        t = (ch["body"] if body_only else ch["paras"])[x[4]]
        s, e = x[5], x[6]
        b = meta_rows[x[0]]
        return {
            "bookId": x[0], "bookTitle": b["title"], "category": b["category"], "era": b["era"], "dynasty": b["dynasty"], "author": b["author"],
            "chapter": ch["idx"], "chapterTitle": ch["title"], "paragraph": x[4], "head": ch["heads"][x[4]] if ch["kinds"][x[4]] != "h" else "",
            "page": _page_at(ch, x[4], _body_to_marked(ch["marked"][x[4]], s) if body_only else s),
            "inNote": (not body_only) and (ch["kinds"][x[4]] == "n" or _in_note(ch["marked"][x[4]], s)),
            "inHeading": ch["kinds"][x[4]] == "h",
            "before": t[max(0, s - SNIPPET_BEFORE):s].replace("\n", " "), "match": t[s:e], "after": t[e:e + SNIPPET_AFTER].replace("\n", " "),
        }

    page_items = [{**item(p[0]), "count": p[1]} for p in plist[offset:offset + limit]]
    # 旧接口:按书归组(按书序),每本前 per_book 条,总共至多 limit 条
    groups: dict[str, dict[str, Any]] = {}
    order: list[str] = []
    returned = 0
    for x in sorted(hits, key=lambda x: (meta_rows[x[0]]["sort"], x[3], x[4], x[5])):
        g = groups.get(x[0])
        if g is None:
            b = meta_rows[x[0]]
            g = {"id": x[0], "title": b["title"], "category": b["category"], "era": b["era"], "dynasty": b["dynasty"], "author": b["author"], "hits": 0, "items": []}
            groups[x[0]] = g
            order.append(x[0])
        g["hits"] += 1
        if len(g["items"]) < per_book and returned < limit:
            it = item(x)
            g["items"].append({"chapter": it["chapter"], "chapterTitle": it["chapterTitle"], "paragraph": it["paragraph"], "page": it["page"],
                               "head": it["head"], "inNote": it["inNote"], "before": it["before"], "match": it["match"], "after": it["after"]})
            returned += 1
    title_hits = [{"id": k, "title": r["title"], "author": r["author"], "dynasty": r["dynasty"], "category": r["category"]}
                  for k, r in sorted(meta_rows.items(), key=lambda kv: kv[1]["sort"])
                  if any(qq in (r["title"] or "") or qq in (r["author"] or "") for qq in queries)]
    book_order = sorted(fb.items(), key=lambda kv: (-kv[1], meta_rows[kv[0]]["sort"]))
    para_texts = []
    by_rel = sorted(plist, key=lambda p: (-(p[2] + 0.3 * min(5, p[1])), meta_rows[p[0][0]]["sort"], p[0][3], p[0][4])) if want_texts else []
    for p in by_rel[:want_texts]:
        x = p[0]
        ch = texts[x[3]]
        para_texts.append({"bookId": x[0], "chapter": ch["idx"], "chapterTitle": ch["title"], "paragraph": x[4],
                           "no": ch["nums"][x[4]], "kind": ch["kinds"][x[4]], "head": ch["heads"][x[4]] if ch["kinds"][x[4]] != "h" else "",
                           "text": _text_window((ch["body"] if body_only else ch["paras"])[x[4]], x[5])})
    extra = {"paraTexts": para_texts, "textsTruncated": len(plist) > len(para_texts)} if want_texts else {}
    return {
        "queries": queries, "totalHits": len(hits), "totalParas": len(plist), "bookHits": len(order), "offset": offset, "sort": sort, "bodyOnly": bool(body_only),
        "hits": page_items, "books": [groups[k] for k in order],
        "facets": {
            "category": [{"name": k, "count": v} for k, v in sorted(fc.items(), key=lambda kv: -kv[1])],
            "era": [{"name": e, "count": fe[e]} for e in ERAS if e in fe],
            "book": [{"id": k, "title": meta_rows[k]["title"], "count": v} for k, v in book_order],
        },
        "titleHits": title_hits,
        "also": also_groups,
        "truncated": offset + len(page_items) < len(plist), "elapsedMs": int((time.perf_counter() - t0) * 1000),
        **extra,
    }


def about() -> dict[str, Any]:
    """出处与许可:开放来源、各自收了多少本、许可与署名要求。"""
    c = db.conn()
    counts = {r["provider"]: r["n"] for r in c.execute("SELECT provider, COUNT(*) AS n FROM book GROUP BY provider")}
    m = meta()
    return {
        "license": "CC BY-SA 4.0",
        "licenseUrl": LICENSE_URL,
        "statement": "古籍原作属公版;本库的数字文本取自下列开放来源,按「署名—相同方式共享 4.0」许可使用:转载或再加工这些文本时须署名来源,并以同样的许可共享。这一许可只针对这些文本,不涉及软件本身。影印本取自公有领域的扫描件。",
        "providers": [{"key": k, **v, "books": counts.get(k, 0)} for k, v in PROVIDERS.items() if counts.get(k, 0) or k in ("kanripo", "wikisource")],
        "readingLayerNote": "阅读层在底本上整理了版式:按原书行款转录的书还原了篇名、段落与双行小注。句读各书不同:来源自带标点的照原样按段落重排;来源没有标点的,一部分由机器初步插入句读(只加标点、不改字),一部分仍是白文;只有影印本的书正文尚未录入。每本书是哪一种,见该书详情。未经逐字人工校对,引用时请对照底本层。",
        "totals": {"books": int(m.get("book_count") or 0), "chapters": int(m.get("chapter_count") or 0), "chars": int(m.get("char_count") or 0)},
        "generated": m.get("generated") or "",
    }


def iter_books(ids: Optional[Iterable[str]] = None) -> list[dict[str, Any]]:
    rows = db.conn().execute("SELECT * FROM book ORDER BY sort").fetchall()
    want = set(ids) if ids is not None else None
    return [_book_row(r) for r in rows if want is None or r["id"] in want]
