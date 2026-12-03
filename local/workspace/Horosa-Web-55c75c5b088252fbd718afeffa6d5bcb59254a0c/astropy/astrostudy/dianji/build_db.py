"""由整理好的古籍底本生成 ``dianji.sqlite``(开发期工具)。

用法::

    python -m astrostudy.dianji.build_db --canon <底本目录> [--kanripo <Kanripo 原始文件缓存>] [--extra <补收清单>] [--out data/dianji.sqlite]

输入三路:
1. 底本目录(``--canon``):``catalog.json`` 列书;``books/<slug>/text.md`` 底本层、``reading.md`` 阅读层、``metadata.json``
   来源 / 版本 / 许可 / 完整程度。两层都以 ``## `` 分卷。
2. Kanripo 原始文件缓存(``--kanripo``,每部书一个目录,按 metadata 里记的 commit 钉住):有它的书从原始行款还原
   篇名、段落、双行小注与半葉页码(见 ``prep.kanripo``),句读按字对齐取自底本目录的阅读层;底本层存原书逐页逐行。
3. 补收清单(``--extra``,JSON):底本目录之外补收的书 —— Kanripo 原始文件(无句读)、整理成同样 Markdown 的维基文库书,
   以及只有影印本的书(只有原书页图,正文待录)。

阅读层存成块(见 ``prep.layers``);每卷另存卷内目录(篇名与所在段)。生成结果只含正文、书目与影印页的来源文件名,
不带图版、不带本地路径。同样的输入生成的库逐字节相同。
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import sys
import unicodedata
import zlib
from typing import Any, Optional

from .prep import flow, kanripo
from .prep.layers import outline

SCHEMA_VERSION = 2
_H2 = re.compile(r"^## (.+)$", re.M)
_SRC_COMMENT = re.compile(r"<!--.*?-->", re.S)

SCHEMA = """
CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE book(
  id TEXT PRIMARY KEY, sort INTEGER NOT NULL, title TEXT NOT NULL, author TEXT, dynasty TEXT, era TEXT NOT NULL, category TEXT NOT NULL,
  completeness TEXT, char_count INTEGER NOT NULL, chapter_count INTEGER NOT NULL,
  provider TEXT, source_url TEXT, license TEXT, license_url TEXT, retrieved TEXT,
  edition TEXT, edition_note TEXT, caveats TEXT, reading_status TEXT, punctuation_status TEXT,
  figure_count INTEGER NOT NULL DEFAULT 0, missing_figure_count INTEGER NOT NULL DEFAULT 0,
  layout TEXT NOT NULL, scans TEXT NOT NULL DEFAULT '[]', head_count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE chapter(
  book_id TEXT NOT NULL, idx INTEGER NOT NULL, title TEXT NOT NULL, char_count INTEGER NOT NULL,
  reading BLOB NOT NULL, base BLOB NOT NULL, heads TEXT NOT NULL, first_page TEXT NOT NULL DEFAULT '',
  PRIMARY KEY(book_id, idx)
) WITHOUT ROWID;
CREATE INDEX book_category ON book(category, sort);
"""

# 时代归组(与前端 dianjiText.eraOf 同一套规则;先出现的朝代字优先)
ERAS = ["先秦两汉", "魏晋南北朝", "隋唐五代", "宋辽金元", "明", "清", "年代待考"]
_ERA_RULES = [
    ("魏晋南北朝", re.compile(r"北周|北齊|北齐|北魏|南北朝|[晉晋魏]")),
    ("隋唐五代", re.compile(r"後周|后周|南唐|五代|[隋唐]")),
    ("宋辽金元", re.compile(r"[宋遼辽金元]")),
    ("明", re.compile(r"明")),
    ("清", re.compile(r"清")),
    ("先秦两汉", re.compile(r"[周秦漢汉]|先秦|戰國|战国|春秋")),
]


def era_of(dynasty: str) -> str:
    best = None
    for era, rx in _ERA_RULES:
        m = rx.search(dynasty or "")
        if m and (best is None or m.start() < best[1]):
            best = (era, m.start())
    return best[0] if best else "年代待考"


def _provider(name: str) -> str:
    n = (name or "").lower()
    if "kanseki" in n or "kanripo" in n:
        return "kanripo"
    if "wikisource" in n or "維基" in name or "维基" in name:
        return "wikisource"
    if "commons" in n:
        return "commons"
    return "other"


def _split_chapters(text: str) -> list[tuple[str, str]]:
    """按二级标题切卷;标题之前有正文时并成「卷首」。回 [(title, body)](body 保留来源注记,解析时再去)。"""
    text = unicodedata.normalize("NFC", text).replace("\r\n", "\n")
    parts = _H2.split(text)
    head = re.sub(r"^# .+$", "", _SRC_COMMENT.sub("", parts[0]), count=1, flags=re.M).strip()
    out = []
    if head:
        out.append(("卷首", parts[0]))
    for i in range(1, len(parts), 2):
        out.append((parts[i].strip(), parts[i + 1]))
    return out


def _chars_of_blocks(blocks: list[dict[str, Any]]) -> int:
    n = 0
    for b in blocks:
        t = b.get("t") or "".join(b.get("lines") or [])
        n += len(re.sub(r"[\s⦅⦆]", "", t))
    return n


def _pack(obj: Any) -> bytes:
    return zlib.compress(json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8"), 9)


def _drop_title_dup(title: str, blocks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """卷首几块里若有一块篇名就是卷名(去括号后相同),不重复显示(换页记号并给下一块)。"""
    norm = lambda t: re.sub(r"[《》〈〉()（）\s\u2985\u2986]", "", t or "")
    want = norm(title)
    for i, blk in enumerate(blocks[:4]):
        if blk.get("k") == "h" and want and norm(blk.get("t")) == want:
            rest = blocks[:i] + blocks[i + 1:]
            if blk.get("pb") and i < len(rest):
                nxt = dict(rest[i])
                nxt["pb"] = [[0, pid] for _o, pid in blk["pb"]] + list(nxt.get("pb") or [])
                rest[i] = nxt
            return rest
    return blocks


def _kanripo_chapters(book_dir: str, meta: dict[str, Any], reading_md: Optional[str], title: str) -> list[dict[str, Any]]:
    """Kanripo 原始文件 → 各卷(有底本目录阅读层时按它的分卷与句读)。"""
    juans = kanripo.read_raw(book_dir)
    width = kanripo.column_width(juans)
    byfile = {j["file"]: j for j in juans}
    out = []
    cms = ((meta.get("text") or {}).get("chapters")) or []
    if reading_md and cms:
        chs = _split_chapters(reading_md)
        for (raw_title, body), cm in zip(chs, cms):
            j = byfile.get(cm.get("sourceFile"))
            if j is None:
                continue
            if sum(1 for x in cms if x.get("sourceFile") == cm.get("sourceFile")) > 1:
                j = kanripo.slice_pages(j, (cm.get("sourcePageStart") or "").split("_")[-1], (cm.get("sourcePageEnd") or "").split("_")[-1])
            base_chars = kanripo._stream_chars(j)
            ins = kanripo.align_punctuation(base_chars, body)   # 带换页记号传进去:页末补的标点要认出来
            r = kanripo.build_juan(j, width, ins, kanripo.juan_title(raw_title, j.get("juan", ""), title))
            _check_chars(r, base_chars, raw_title)
            r["punctuated"] = ins is not None or (j.get("edition") or "").lower() == "tls"
            out.append(r)
        return out
    for n, j in enumerate(juans):
        jp = (j.get("juan") or "").strip()
        if re.fullmatch(r"\d+", jp):
            k = int(jp)
            t = "卷首" if k == 0 and len(juans) > 1 else ("卷" + kanripo._cn_num(max(1, k)))
        elif jp:
            t = kanripo.juan_title(jp, jp, title)
        elif len(juans) > 1 and n == 0 and any((x.get("juan") or "").strip() for x in juans[1:]):
            t = "卷首"   # 后面的文件都标了卷号、第一个没标:是卷首(序、目录)
        else:
            t = ("卷" + kanripo._cn_num(n + 1)) if len(juans) > 1 else "正文"
        r = kanripo.build_juan(j, width, None, t)
        _check_chars(r, kanripo._stream_chars(j), t)
        r["punctuated"] = (j.get("edition") or "").lower() == "tls"
        out.append(r)
    return out


def _note_conversion(rec: dict[str, Any], fixed: list) -> None:
    n = sum(fixed)
    if n:
        rec["caveats"] = list(rec.get("caveats") or []) + [
            f"来源的繁简转换在干支、星名、引语处有系统误字(如「癸醜」「天幹」「吉兇」「守鬥」「傳不雲乎」),阅读层已按语境改回 {n} 处;底本层保留来源原样"]


class CharCountError(ValueError):
    pass


def _check_notes(blocks: list[dict[str, Any]], where: str) -> None:
    """夹注记号必须成对且不嵌套:检索的「去注正文」与字位换算都依赖这一点。"""
    for b in blocks:
        for t in ([b.get("t")] if isinstance(b.get("t"), str) else []) + list(b.get("lines") or []):
            depth = 0
            for ch in t or "":
                if ch == "\u2985":
                    depth += 1
                    if depth > 1:
                        raise CharCountError(f"{where}: 夹注嵌套")
                elif ch == "\u2986":
                    depth -= 1
                    if depth < 0:
                        raise CharCountError(f"{where}: 夹注收尾多余")
            if depth:
                raise CharCountError(f"{where}: 夹注没有收尾")


def _check_chars(r: dict[str, Any], base_chars: list[str], where: str) -> None:
    """字数核对:原始转录的每个字(去空白)都恰好经过一次输出(句读只插不改;页眉卷题题署另算,也都经过)。
    少了或多了 = 解析规则吞字或重字,这卷不入库。"""
    if r.get("chars") != len(base_chars):
        raise CharCountError(f"{where}: 原字 {len(base_chars)} 个,整理时经过 {r.get('chars')} 个")


def _flow_chapters(text_md: str, title: str, fixed: Optional[list] = None) -> list[dict[str, Any]]:
    """fixed:传一个列表进来,收这部书改回的繁简转换误字处数(阅读层改,底本层照来源原样)。"""
    out = []
    for raw_title, body in _split_chapters(text_md):
        reading_body, n = flow.fix_conversion(body)
        if fixed is not None:
            fixed.append(n)
        blocks = flow.parse_body(reading_body)
        out.append({"title": flow.chapter_title(raw_title, title), "blocks": blocks,
                    "base": flow.base_paragraphs(body), "punctuated": True})
    return out


def _insert_book(conn: sqlite3.Connection, sort: int, rec: dict[str, Any], chapters: list[dict[str, Any]]) -> tuple[int, int]:
    # 有文字的书:整卷没有一段正文的卷(只有页眉卷题的「卷首」文件)不单列成卷,免得点开是空的
    if rec.get("layout") != "scan":
        kept = [ch for ch in chapters if _drop_title_dup(ch["title"], ch.get("blocks") or [])]
        if kept:
            chapters = kept
    chars = 0
    heads = 0
    rows = []
    for idx, ch in enumerate(chapters):
        blocks = _drop_title_dup(ch["title"], ch.get("blocks") or [])
        _check_notes(blocks, f"{rec['id']} {ch['title']}")
        ol = outline(blocks)
        heads += len(ol)
        if ch.get("pages") is not None:
            base = {"pages": ch["pages"]}
            first = ch["pages"][0]["id"] if ch["pages"] else ""
        else:
            base = {"paras": ch.get("base") or []}
            first = ""
        n = _chars_of_blocks(blocks)
        chars += n
        rows.append((rec["id"], idx, ch["title"], n, _pack(blocks), _pack(base), json.dumps(ol, ensure_ascii=False, separators=(",", ":")), first))
    conn.execute(
        "INSERT INTO book VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (rec["id"], sort, rec["title"], rec.get("author") or "", rec.get("dynasty") or "", rec.get("era") or era_of(rec.get("dynasty") or ""),
         rec.get("category") or "", rec.get("completeness") or "", chars, len(chapters),
         rec.get("provider") or "other", rec.get("sourceUrl") or "", rec.get("license") or "CC BY-SA 4.0",
         rec.get("licenseUrl") or "https://creativecommons.org/licenses/by-sa/4.0/", rec.get("retrieved") or "",
         rec.get("edition") or "", rec.get("editionNote") or "", json.dumps(rec.get("caveats") or [], ensure_ascii=False),
         rec.get("readingStatus") or "", rec.get("punctuationStatus") or "",
         int(rec.get("figureCount") or 0), int(rec.get("missingFigureCount") or 0),
         rec.get("layout") or "flow", json.dumps(rec.get("scans") or [], ensure_ascii=False, sort_keys=True), heads),
    )
    conn.executemany("INSERT INTO chapter VALUES(?,?,?,?,?,?,?,?)", rows)
    return chars, len(chapters)


def _canon_records(canon: str, kanripo_dir: Optional[str]) -> tuple[list[tuple[dict, list]], list[str]]:
    with open(os.path.join(canon, "catalog.json"), encoding="utf-8") as f:
        catalog = json.load(f)
    out, skipped = [], []
    for b in catalog["books"]:
        d = os.path.join(canon, "books", b["slug"])
        with open(os.path.join(d, "metadata.json"), encoding="utf-8") as f:
            m = json.load(f)
        src, ed, txt = m.get("source") or {}, m.get("editorial") or {}, m.get("text") or {}
        prov = _provider(src.get("provider") or "")
        rec = {
            "id": b["slug"], "title": b["title"], "author": b.get("author"), "dynasty": b.get("dynasty"), "category": b.get("category"),
            "completeness": b.get("completeness"), "provider": prov, "sourceUrl": src.get("url") or src.get("repository") or b.get("sourceUrl") or "",
            "licenseUrl": src.get("licenseUrl"), "retrieved": src.get("retrieved"),
            "edition": " · ".join(x for x in [b.get("baseEdition"), b.get("editionLabel"), b.get("witnessLabel")] if x),
            "editionNote": ed.get("editionNote"), "caveats": ed.get("caveats"), "readingStatus": b.get("readingStatus"),
            "punctuationStatus": b.get("punctuationStatus"), "figureCount": txt.get("imageCount"), "missingFigureCount": txt.get("missingFigureCount"),
            "scans": [],
        }
        repo = (src.get("repository") or "").rstrip("/").split("/")[-1] or b["slug"]
        raw_dir = os.path.join(kanripo_dir, repo) if kanripo_dir else ""
        with open(os.path.join(d, "text.md"), encoding="utf-8") as f:
            text_md = f.read()
        if prov == "kanripo" and raw_dir and os.path.isdir(raw_dir):
            with open(os.path.join(d, "reading.md"), encoding="utf-8") as f:
                reading_md = f.read()
            chapters = _kanripo_chapters(raw_dir, m, reading_md, b["title"])
            rec["layout"] = "segments" if (src.get("baseEdition") or "").lower() == "tls" else "columns"
            if not chapters:
                skipped.append(b["slug"])
                continue
        else:
            # 维基文库一类:来源自带标点,从底本层按原段落重排(阅读层只是它的重排,结构反不如底本)
            fixed: list = []
            chapters = _flow_chapters(text_md, b["title"], fixed)
            _note_conversion(rec, fixed)
            rec["layout"] = "flow"
            if not chapters:
                skipped.append(b["slug"])
                continue
        out.append((rec, chapters))
    return out, skipped, catalog


def _extra_records(extra_path: str, base_dir: str) -> tuple[list[tuple[dict, list]], list[str]]:
    with open(extra_path, encoding="utf-8") as f:
        spec = json.load(f)
    out, skipped = [], []
    for e in spec.get("books") or []:
        rec = dict(e)
        rec.setdefault("caveats", [])
        kind = e.get("kind")
        chapters: list[dict[str, Any]] = []
        if kind == "kanripo":
            d = os.path.join(base_dir, "kanripo", e.get("repo") or e["id"])
            if os.path.isdir(d):
                chapters = _kanripo_chapters(d, {}, None, e["title"])
            rec["layout"] = "columns"
            rec["provider"] = "kanripo"
        elif kind == "markdown":
            p = os.path.join(base_dir, "wikisource", e["id"], "text.md")
            if os.path.exists(p):
                with open(p, encoding="utf-8") as f:
                    fixed: list = []
                    chapters = _flow_chapters(f.read(), e["title"], fixed)
                    _note_conversion(rec, fixed)
            rec["layout"] = "flow"
            rec["provider"] = e.get("provider") or "wikisource"
        elif kind == "scan":
            rec["layout"] = "scan"
            rec["provider"] = "commons"
            chapters = [{"title": s.get("label") or f"第{i + 1}冊", "blocks": [], "base": [], "punctuated": False}
                        for i, s in enumerate(e.get("scans") or [])]
        if not chapters:
            skipped.append(e["id"])
            continue
        out.append((rec, chapters))
    return out, skipped


def build(canon: str, out: str, kanripo_dir: Optional[str] = None, extra: Optional[str] = None) -> dict:
    recs, skipped, catalog = _canon_records(canon, kanripo_dir)
    extra_cats: list[str] = []
    attach: dict[str, list] = {}
    fixes: dict[str, dict] = {}
    if extra:
        with open(extra, encoding="utf-8") as f:
            spec = json.load(f) or {}
        extra_cats = list(spec.get("categories") or [])
        attach = spec.get("attachScans") or {}
        fixes = spec.get("bookFixes") or {}
        more, sk2 = _extra_records(extra, os.path.dirname(os.path.abspath(kanripo_dir)) if kanripo_dir else os.path.dirname(extra))
        recs += more
        skipped += sk2
    # 已有文字的书挂上对校影印本
    for rec, _ch in recs:
        if rec["id"] in attach:
            rec["scans"] = list(rec.get("scans") or []) + list(attach[rec["id"]])
    # 著录订正(作者 / 朝代 / 时代 / 门类):来源著录有误或缺的,按四库提要与正文核过的改;改的依据写进注意事项
    for rec, _ch in recs:
        fx = fixes.get(rec["id"])
        if not fx:
            continue
        for k in ("author", "dynasty", "era", "category"):
            if k in fx:
                rec[k] = fx[k]
        if fx.get("authorSuffix") and not (rec.get("author") or "").endswith(fx["authorSuffix"]):
            rec["author"] = (rec.get("author") or "") + fx["authorSuffix"]   # 托名:在原著录的作者后标「舊題」
        if fx.get("why"):
            rec["caveats"] = list(rec.get("caveats") or []) + ["著录订正:" + fx["why"]]
    if os.path.exists(out):
        os.remove(out)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    conn = sqlite3.connect(out)
    conn.executescript("PRAGMA page_size=4096; PRAGMA journal_mode=DELETE;" + SCHEMA)
    order = {c: i for i, c in enumerate(list(catalog.get("categories") or []) + [c for c in extra_cats if c not in (catalog.get("categories") or [])])}
    ranked = sorted(recs, key=lambda x: (order.get(x[0].get("category"), 999), ERAS.index(x[0].get("era") or era_of(x[0].get("dynasty") or "")),
                                          x[0].get("title") or "", x[0]["id"]))
    total_chars = total_chapters = 0
    for sort, (rec, chapters) in enumerate(ranked):
        c, n = _insert_book(conn, sort, rec, chapters)
        total_chars += c
        total_chapters += n
    n_books = conn.execute("SELECT COUNT(*) FROM book").fetchone()[0]
    for k, v in (("schema_version", str(SCHEMA_VERSION)), ("generated", str(catalog.get("generated") or "")),
                 ("book_count", str(n_books)), ("chapter_count", str(total_chapters)), ("char_count", str(total_chars))):
        conn.execute("INSERT INTO meta VALUES(?,?)", (k, v))
    conn.commit()
    conn.execute("VACUUM")
    conn.close()
    return {"books": n_books, "chapters": total_chapters, "chars": total_chars, "skipped": skipped, "bytes": os.path.getsize(out)}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="生成典籍库 dianji.sqlite")
    ap.add_argument("--canon", required=True, help="整理好的底本目录(含 catalog.json 与 books/)")
    ap.add_argument("--kanripo", default=None, help="Kanripo 原始文件缓存目录(每部书一个子目录)")
    ap.add_argument("--extra", default=None, help="补收清单 JSON")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "data", "dianji.sqlite"))
    a = ap.parse_args(argv)
    r = build(a.canon, a.out, a.kanripo, a.extra)
    print(json.dumps(r, ensure_ascii=False))
    return 1 if r["skipped"] else 0


if __name__ == "__main__":
    sys.exit(main())
