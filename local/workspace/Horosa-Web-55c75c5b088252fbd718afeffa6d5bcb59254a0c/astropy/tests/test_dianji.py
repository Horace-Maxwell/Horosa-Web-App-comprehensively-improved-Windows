"""典籍(dianji)内核 + web 服务的契约测试:书目 / 单书 / 分卷正文两层 / 全文检索 / 出处与许可。

用随仓的 ``astrostudy/dianji/data/dianji.sqlite``;生成器另用一份临时小底本验证(切卷、两层对齐、图注、可复现)。
"""

import json
import os
import sqlite3

import pytest

from astrostudy.dianji import build_db, db, queries as q


@pytest.fixture(autouse=True)
def _fresh():
    os.environ.pop("HOROSA_DIANJI_DB", None)
    db.reset_for_tests()
    q.reset_cache_for_tests()
    yield
    os.environ.pop("HOROSA_DIANJI_DB", None)
    db.reset_for_tests()
    q.reset_cache_for_tests()


def test_catalog_counts_come_from_the_data_not_constants():
    c = q.catalog()
    conn = sqlite3.connect(db.db_path())
    n_books = conn.execute("SELECT COUNT(*) FROM book").fetchone()[0]
    n_chapters = conn.execute("SELECT COUNT(*) FROM chapter").fetchone()[0]
    assert c["totals"]["books"] == n_books == len(c["books"]) > 0
    assert c["totals"]["chapters"] == n_chapters
    assert sum(x["count"] for x in c["categories"]) == n_books
    assert sum(x["count"] for x in c["providers"]) == n_books
    assert all(x["label"] for x in c["completeness"])
    b0 = c["books"][0]
    assert {"id", "title", "category", "completenessLabel", "charCount", "chapterCount", "provider"} <= set(b0)
    assert "reading" not in b0 and "chapters" not in b0   # 书目不带正文


def test_every_book_states_source_and_license():
    for b in q.catalog()["books"]:
        full = q.book(b["id"])
        assert full["source"]["provider"] in q.PROVIDERS, b["id"]
        assert full["source"]["url"].startswith("http"), b["id"]
        # 数字文本按 CC BY-SA 4.0;只有影印本的书是公有领域的扫描件
        assert full["source"]["license"] == ("公有领域" if full["source"]["provider"] == "commons" else "CC BY-SA 4.0"), b["id"]
        assert (full["layout"] == "scan") == (full["source"]["provider"] == "commons"), b["id"]
        assert len(full["chapters"]) == b["chapterCount"] > 0
    assert q.book("no-such-book") is None


def test_chapter_two_layers_align_and_navigation():
    b = q.catalog()["books"][0]
    first = q.chapter(b["id"], 0, "both")
    assert first["prev"] is None and first["idx"] == 0
    assert first["reading"] and first["base"] and len(first["blocks"]) == len(first["reading"])
    last = q.chapter(b["id"], b["chapterCount"] - 1)
    assert last["next"] is None and "base" not in last
    assert q.chapter(b["id"], b["chapterCount"]) is None
    assert q.chapter("no-such-book", 0) is None
    # 原书图只留图名,不留本地路径;夹注记号只在块里,纯文本里换成全角括号
    for ch in q._texts():
        for t in ch["paras"]:
            assert "](images/" not in t and "\u2985" not in t and "\u2986" not in t, ch["book"]


def test_columns_books_restore_structure_and_pages():
    """按原书行款转录的书:卷内有篇名(卷目两级)、正文按原书页码可回查;底本层给逐页原行。"""
    cols = [b for b in q.catalog()["books"] if b["layout"] == "columns"]
    assert cols and sum(b["headCount"] for b in cols) > 1000
    big = max(cols, key=lambda b: b["headCount"])
    full = q.book(big["id"])
    with_heads = [c for c in full["chapters"] if c["heads"]]
    assert with_heads and all(h["t"] and h["para"] >= 0 and 1 <= h["lv"] <= 3 for h in with_heads[0]["heads"])
    ch = q.chapter(big["id"], with_heads[0]["idx"], "both")
    assert ch["basePages"] and ch["basePages"][0]["id"] == ch["firstPage"]
    h = with_heads[0]["heads"][0]
    assert ch["blocks"][h["para"]]["k"] == "h" and ch["blocks"][h["para"]]["t"] == h["t"]
    pages = {p["id"] for p in ch["basePages"]}
    for blk in ch["blocks"]:
        for _off, pid in blk.get("pb") or []:
            assert pid in pages


def test_search_groups_by_book_and_points_back_to_the_paragraph():
    r = q.search("羊刃", ["陽刃"], per_book=3, limit=30)
    assert r["totalHits"] >= sum(len(g["items"]) for g in r["books"]) > 0
    assert sum(g["hits"] for g in r["books"]) == r["totalHits"]
    g = r["books"][0]
    it = g["items"][0]
    para = q.chapter(g["id"], it["chapter"])["reading"][it["paragraph"]]
    assert it["match"] in para
    assert (it["before"] + it["match"] + it["after"]).replace(" ", "") in q._texts_joined_for_tests(g["id"], it["chapter"]).replace("\n", "")
    assert q.search("羊刃")["totalHits"] <= r["totalHits"]
    assert q.search("陽刃")["totalHits"] <= r["totalHits"]


def test_search_hits_facets_sort_and_paging():
    r = q.search("羊刃", ["陽刃"], limit=10)
    assert len(r["hits"]) == 10 and r["truncated"]
    h = r["hits"][0]
    assert {"bookId", "bookTitle", "chapter", "chapterTitle", "paragraph", "page", "head", "inNote", "match", "era"} <= set(h)
    assert q.chapter(h["bookId"], h["chapter"])["reading"][h["paragraph"]].find(h["match"]) >= 0
    # 一段一条:段数不多于处数;三组计数按段,不勾时各组之和都等于段数
    assert r["totalParas"] <= r["totalHits"] and all(x["count"] >= 1 for x in r["hits"])
    for k in ("category", "era", "book"):
        assert sum(x["count"] for x in r["facets"][k]) == r["totalParas"]
    # 勾一个时代:命中只剩这一时代;时代这一组自己的计数不随自己的勾选变(多选可用),门类组跟着变
    era = r["facets"]["era"][0]["name"]
    r2 = q.search("羊刃", ["陽刃"], eras=[era], limit=200)
    assert r2["totalParas"] == r["facets"]["era"][0]["count"] and all(x["era"] == era for x in r2["hits"])
    assert r2["facets"]["era"] == r["facets"]["era"]
    assert sum(x["count"] for x in r2["facets"]["category"]) == r2["totalParas"]
    # 翻页:第二页接着第一页,不重不漏
    p1 = q.search("羊刃", ["陽刃"], sort="book", limit=5)
    p2 = q.search("羊刃", ["陽刃"], sort="book", limit=5, offset=5)
    key = lambda x: (x["bookId"], x["chapter"], x["paragraph"])
    assert not ({key(x) for x in p1["hits"]} & {key(x) for x in p2["hits"]})
    # 按年代排:时代序不降
    e = q.search("羊刃", ["陽刃"], sort="era", limit=200)["hits"]
    idx = [q.ERAS.index(x["era"]) for x in e]
    assert idx == sorted(idx)
    # 只搜正文:不多于全搜,且命中都不在注里
    body = q.search("太極", body_only=True, limit=200)
    every = q.search("太極", limit=200)
    assert 0 < body["totalHits"] <= every["totalHits"] and not any(x["inNote"] for x in body["hits"])
    # 书名 / 作者里就有检索词的书单列
    assert any("三命" in x["title"] for x in q.search("三命")["titleHits"])


def test_search_filters_and_empty_query():
    assert q.search("")["totalHits"] == 0
    assert q.search("   ")["books"] == []
    all_hits = q.search("太乙")
    cat = q.search("太乙", category="太乙")
    assert 0 < cat["totalHits"] <= all_hits["totalHits"]
    assert all(g["category"] == "太乙" for g in cat["books"])
    one = q.search("太乙", book_id=cat["books"][0]["id"])
    assert one["bookHits"] == 1
    assert q.search("太乙", books=[cat["books"][0]["id"]])["totalHits"] == one["totalHits"]
    assert q.search("太乙", book_id="no-such-book")["totalHits"] == 0
    assert q.normalize_queries(" 羊 刃 ", ["陽刃", "羊刃", "", None]) == ["羊刃", "陽刃"]


def test_search_also_words_and_paragraph_texts():
    """「同一段里还得有」(also)与关系图谱要的命中段原文(texts)。"""
    base = q.search("羊刃", ["陽刃"], limit=200)
    both = q.search("羊刃", ["陽刃"], also=[["飛刃", "飞刃"]], limit=200)
    # 只剩同段也有「飛刃」的段;计数、分面都按这批段算(与列出的一致)
    assert 0 < both["totalParas"] < base["totalParas"] and both["also"] == [["飛刃", "飞刃"]]
    for h in both["hits"]:
        whole = q.chapter(h["bookId"], h["chapter"])["reading"][h["paragraph"]]
        assert "飛刃" in whole or "飞刃" in whole
    for k in ("category", "era", "book"):
        assert sum(x["count"] for x in both["facets"][k]) == both["totalParas"]
    # 组组都得有;同段没有的词 → 零段,分面空
    none = q.search("羊刃", also=[["飛刃"], ["這幾個字書裏沒有"]])
    assert none["totalParas"] == 0 and none["facets"] == {"category": [], "era": [], "book": []}
    # 单个字符串也认;空组、重复组去掉;至多 ALSO_MAX 组
    assert q.normalize_also("飛刃") == [["飛刃"]] and q.normalize_also(None) == []
    assert q.normalize_also([["", "x"], ["甲"], ["甲"]]) == [["x"], ["甲"]]
    assert len(q.normalize_also([[str(i) * 2] for i in range(9)])) == q.ALSO_MAX
    # 不要原文时不多回;要时按列出的先后、至多 texts 段,长段截一窗(含首处命中)
    assert "paraTexts" not in base
    t = q.search("羊刃", ["陽刃"], limit=5, texts=30)
    assert len(t["paraTexts"]) == 30 and t["textsTruncated"] and t["hits"][0]["paragraph"] == t["paraTexts"][0]["paragraph"]
    for x in t["paraTexts"]:
        assert len(x["text"]) <= q.TEXT_WINDOW and ("羊刃" in x["text"] or "陽刃" in x["text"])
        assert isinstance(x["chapterTitle"], str)   # 图谱卡上写「出自哪卷」
    assert t["paraTexts"][0]["chapterTitle"] == t["hits"][0]["chapterTitle"]
    assert len(q.search("甲", limit=1, texts=10 ** 6)["paraTexts"]) == q.TEXTS_MAX
    # 原文固定按相关度取:换个排序,图谱数的是同一批段
    key = lambda r: [(x["bookId"], x["chapter"], x["paragraph"]) for x in r["paraTexts"]]
    rel = key(q.search("羊刃", ["陽刃"], limit=1, texts=40))
    assert key(q.search("羊刃", ["陽刃"], limit=1, texts=40, sort="book")) == key(q.search("羊刃", ["陽刃"], limit=1, texts=40, sort="era")) == rel
    # 每段带显示段号(篇名 / 题署 / 原书图不编号,其余 1、2、3…,与阅读器页边段号同一编法)、块类与所属篇名
    many = q.search("羊刃", ["陽刃"], limit=1, texts=300)
    for x in many["paraTexts"][:120]:
        blocks = q.chapter(x["bookId"], x["chapter"])["blocks"]
        no = 0
        want = 0
        for i, b in enumerate(blocks):
            if b.get("k") not in ("h", "by", "f"):
                no += 1
            if i == x["paragraph"]:
                want = no if b.get("k") not in ("h", "by", "f") else 0
                assert x["kind"] == b.get("k")
        assert x["no"] == want
        assert (x["head"] == "") if x["kind"] == "h" else isinstance(x["head"], str)
    # 长段截窗:首尾对齐到小句分界(不留半句),命中还在窗里
    t2 = q._text_window("甲乙丙丁," * 400 + "羊刃在此。" + "戊己庚辛," * 400, 2000)
    assert len(t2) <= q.TEXT_WINDOW and "羊刃在此" in t2 and t2.startswith("甲乙丙丁") and t2.endswith("戊己庚辛")
    assert q._text_window("短段羊刃", 2) == "短段羊刃"


def test_about_lists_open_sources():
    a = q.about()
    assert a["license"] == "CC BY-SA 4.0"
    assert {"kanripo", "wikisource"} <= {p["key"] for p in a["providers"]}
    assert sum(p["books"] for p in a["providers"]) == a["totals"]["books"]


def _mini_canon(root, kanripo=None):
    """一部维基文库式小书(demo);给 kanripo 目录时再加一部按原书行款转录的小书(KR9z0001)。"""
    os.makedirs(os.path.join(root, "books", "demo"))
    books = [{"slug": "demo", "title": "示例書", "author": "佚名", "dynasty": "明", "category": "八字", "completeness": "complete",
              "readingStatus": "source-punctuation-reflowed", "punctuationStatus": "source-punctuation-preserved", "sourceUrl": "https://example.org/demo"}]
    meta = {"source": {"provider": "Chinese Wikisource / 維基文庫", "url": "https://example.org/demo", "retrieved": "2026-01-01",
                       "snapshotFile": "../../_sources/x.epub"}, "editorial": {"editionNote": "示例", "caveats": ["缺一圖"]},
            "text": {"imageCount": 1, "missingFigureCount": 1}}
    with open(os.path.join(root, "books", "demo", "metadata.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False)
    base = ("# 示例書\n\n## 示例書一\n<!-- source-section: a.xhtml -->\n### 論甲\n\n甲乙，丙丁。\n\n"
            "\u3000\u3000變曜\n\u3000\u3000甲火乙孛丙屬木，\n\u3000\u3000丁是金星戊上求。\n\n"
            "〈原注：此是注文。〉\n\n![太極圖](images/a.png)\n\n## 示例書二\n戊己，庚辛。\n")
    with open(os.path.join(root, "books", "demo", "text.md"), "w", encoding="utf-8") as f:
        f.write(base)
    with open(os.path.join(root, "books", "demo", "reading.md"), "w", encoding="utf-8") as f:
        f.write(base)
    if kanripo:
        bid = "KR9z0001"
        os.makedirs(os.path.join(root, "books", "kr9z0001"))
        books.append({"slug": "kr9z0001", "title": "測試經", "author": "某", "dynasty": "宋", "category": "八字", "completeness": "complete-as-source",
                      "readingStatus": "machine-punctuated-initial", "punctuationStatus": "machine-initial-insert-only"})
        km = {"source": {"provider": "Kanseki Repository / 漢籍 Repository", "repository": "https://github.com/kanripo/" + bid,
                         "baseEdition": "WYG", "retrieved": "2026-01-01"},
              "text": {"chapters": [{"title": "測試經 卷一", "sourceFile": bid + "_001.txt", "sourcePageStart": bid + "_WYG_001-1a", "sourcePageEnd": bid + "_WYG_001-1b"}]}}
        with open(os.path.join(root, "books", "kr9z0001", "metadata.json"), "w", encoding="utf-8") as f:
            json.dump(km, f, ensure_ascii=False)
        # 满行宽 10(写满的行最多):写满一行就接下一行;題署、篇名、整行小注各一
        raw = ("#+PROPERTY: BASEEDITION WYG\n#+PROPERTY: JUAN 卷一\n<pb:KR9z0001_WYG_001-1a>¶\n欽定四庫全書¶\n\u3000測試經卷一¶\n"
               "\u3000\u3000\u3000\u3000\u3000\u3000宋\u3000某\u3000撰¶\n\u3000論天¶\n天者陽也地者陰也天動¶\n而地靜¶\n"
               "\u3000(此注天地/之義也)¶\n<pb:KR9z0001_WYG_001-1b>¶\n日月(日陽/月陰)行焉星辰列宿¶\n布焉¶\n")
        os.makedirs(os.path.join(kanripo, bid))
        with open(os.path.join(kanripo, bid, bid + "_001.txt"), "w", encoding="utf-8") as f:
            f.write(raw)
        txt = "# 測試經\n\n## 測試經 卷一\n\n<!-- source-page: x -->\n\n欽定四庫全書　測試經卷一　　　　　　宋　某　撰　論天天者，陽也。地者，陰也。天動而地靜。(此注天地/之義也)日月(日陽/月陰)行焉，星辰列宿布焉。\n"
        for name in ("text.md", "reading.md"):
            with open(os.path.join(root, "books", "kr9z0001", name), "w", encoding="utf-8") as f:
                f.write(txt)
    cat = {"generated": "2026-01-01", "categories": ["八字"], "books": books}
    with open(os.path.join(root, "catalog.json"), "w", encoding="utf-8") as f:
        json.dump(cat, f, ensure_ascii=False)


def _use(path):
    os.environ["HOROSA_DIANJI_DB"] = path
    db.reset_for_tests(); q.reset_cache_for_tests()


def test_builder_flow_layout_and_is_reproducible(tmp_path):
    canon = str(tmp_path / "canon")
    _mini_canon(canon)
    out1, out2 = str(tmp_path / "a.sqlite"), str(tmp_path / "b.sqlite")
    r = build_db.build(canon, out1)
    build_db.build(canon, out2)
    assert r["books"] == 1 and r["chapters"] == 2 and r["skipped"] == []
    assert open(out1, "rb").read() == open(out2, "rb").read()   # 同样的输入,库逐字节相同
    raw = open(out1, "rb").read()
    assert b"_sources" not in raw and b"snapshotFile" not in raw   # 不带底本目录里的本地路径
    _use(out1)
    ch = q.chapter("demo", 0, "both")
    assert ch["title"] == "卷一"                                    # 「示例書一」规整成「卷一」
    kinds = [b["k"] for b in ch["blocks"]]
    assert kinds == ["h", "p", "h", "v", "n", "f"]
    assert ch["blocks"][3]["lines"] == ["甲火乙孛丙屬木，", "丁是金星戊上求。"] and ch["blocks"][2]["t"] == "變曜"
    assert ch["reading"][0] == "### 論甲" and ch["reading"][4] == "（原注：此是注文。）" and ch["reading"][5] == "〔图:太極圖〕"
    assert ch["outline"] == [{"lv": 1, "t": "論甲", "para": 0}, {"lv": 3, "t": "變曜", "para": 2}]
    assert ch["base"] and "basePages" not in ch
    b = q.book("demo")
    assert b["source"]["provider"] == "wikisource" and b["caveats"] == ["缺一圖"] and b["layout"] == "flow" and b["era"] == "明"
    assert b["chapters"][0]["heads"][0]["t"] == "論甲"
    assert q.search("庚辛")["books"][0]["items"][0]["chapterTitle"] == "卷二"


def test_builder_restores_columns_layout_and_moves_punctuation(tmp_path):
    canon, kr = str(tmp_path / "canon"), str(tmp_path / "kanripo")
    _mini_canon(canon, kanripo=kr)
    out = str(tmp_path / "k.sqlite")
    r = build_db.build(canon, out, kanripo_dir=kr)
    assert r["books"] == 2 and r["skipped"] == []
    _use(out)
    ch = q.chapter("kr9z0001", 0, "both")
    assert ch["title"] == "卷一" and ch["layout"] == "columns"
    bl = ch["blocks"]
    assert [b["k"] for b in bl] == ["by", "h", "p", "n", "p"]
    assert bl[0]["t"] == "宋 某 撰" and bl[1]["t"] == "論天"
    assert bl[2]["t"] == "天者，陽也。地者，陰也。天動而地靜。"           # 写满一行接下一行;句读按字对齐移过来
    assert bl[3]["t"] == "此注天地之義也"                                   # 整行小注:先右行后左行,去掉分行记号
    assert bl[4]["t"] == "日月\u2985日陽月陰\u2986行焉，星辰列宿布焉。" and bl[4]["pb"] == [[0, "001-1b"]]
    assert ch["reading"][4] == "日月（日陽月陰）行焉，星辰列宿布焉。"
    assert [p["id"] for p in ch["basePages"]] == ["001-1a", "001-1b"] and ch["basePages"][0]["lines"][0] == "欽定四庫全書"
    # 只加标点不改字:去掉标点与记号后与原始字序一致
    strip = lambda t: "".join(c for c in t if c not in "，。；：？！\u2985\u2986 ")
    assert strip("".join(b.get("t", "") for b in bl[1:])) == "論天天者陽也地者陰也天動而地靜此注天地之義也日月日陽月陰行焉星辰列宿布焉"
    assert q.search("陽月", body_only=True)["totalHits"] == 0 and q.search("陽月")["hits"][0]["inNote"]


@pytest.fixture()
def srv():
    import cherrypy
    from websrv import webdianjisrv

    class _Req:
        method = "POST"
        params = {}
        json = None

    cherrypy.serving.request = _Req()
    return webdianjisrv.DianJiSrv(), _Req


def test_service_endpoints_and_error_shape(srv):
    s, req = srv
    cat = json.loads(s.catalog())
    assert cat["totals"]["books"] > 0
    bid = cat["books"][0]["id"]
    req.json = {"id": bid}
    assert json.loads(s.book())["id"] == bid
    req.json = {"id": bid, "idx": 0, "layer": "both"}
    assert json.loads(s.chapter())["base"]
    req.json = {"q": "羊刃", "q_any": ["陽刃"], "per_book": 1, "limit": 3}
    got = json.loads(s.search())
    assert got["totalHits"] > 0 and sum(len(g["items"]) for g in got["books"]) <= 3
    req.json = {"q": "羊刃", "q_any": ["陽刃"], "limit": 3, "also": [["飛刃"]], "texts": 5}
    got = json.loads(s.search())
    assert got["also"] == [["飛刃"]] and 0 < len(got["paraTexts"]) <= 5
    req.json = {"id": "nope"}
    assert json.loads(s.book()) == {"err": "dianji.book.not_found"}
    req.json = {}
    assert json.loads(s.book()) == {"err": "dianji.id.required"}
    assert json.loads(s.about())["license"] == "CC BY-SA 4.0"
    req.json = None


def test_service_reports_missing_data_file_plainly(srv, tmp_path):
    s, _req = srv
    os.environ["HOROSA_DIANJI_DB"] = str(tmp_path / "missing.sqlite")
    db.reset_for_tests(); q.reset_cache_for_tests()
    assert json.loads(s.catalog()) == {"err": "dianji.data.missing"}


def test_scan_pages_only_for_registered_files_and_cached(tmp_path, monkeypatch):
    """影印页:只认库里登记过的文件与页码;第一次按页取、存本机缓存,之后不联网。"""
    from astrostudy.dianji import scans
    monkeypatch.setenv("HOROSA_DATA_DIR", str(tmp_path))
    scans.reset_for_tests()
    cat = q.catalog()
    scan_book = next(b for b in cat["books"] if b["layout"] == "scan")
    full = q.book(scan_book["id"])
    assert full["scans"] and all(s["role"] == "primary" and s["pages"] >= 1 for s in full["scans"])
    assert len(full["chapters"]) == len(full["scans"]) and scan_book["scanPages"] == sum(s["pages"] for s in full["scans"])
    f = full["scans"][0]["file"]
    calls = []
    fake = lambda url: calls.append(url) or b"\xff\xd8\xff-jpeg"
    data, mime = scans.page_image(f, 1, 1200, fetch=fake)
    assert data.startswith(b"\xff\xd8") and mime == "image/jpeg" and len(calls) == 1
    assert "/page1-1280px-" in calls[0]                      # 宽度贴到维基媒体的标准缩略图宽
    scans.page_image(f, 1, 1200, fetch=fake)
    assert len(calls) == 1                                    # 第二次读本机缓存
    for bad, code in (((f, 0), "dianji.scan.bad_page"), ((f, full["scans"][0]["pages"] + 1), "dianji.scan.bad_page"), (("not-registered.pdf", 1), "dianji.scan.unknown_file")):
        with pytest.raises(scans.ScanError) as e:
            scans.page_image(*bad, fetch=fake)
        assert str(e.value) == code
    # 回来的不是图(维护页 / 错误页):报上游错误、不进缓存;接口回非 JSON 同样归为上游错误
    html = lambda url: b"<!DOCTYPE html><html>busy</html>"
    with pytest.raises(scans.ScanError) as e:
        scans.page_image(f, 2, 1200, fetch=html)
    assert str(e.value) == "dianji.scan.upstream"
    assert not any(n.endswith("-2-1280.jpg") for n in os.listdir(scans.cache_root()))
    def bad_json(url):
        raise ValueError("Expecting value")
    with pytest.raises(scans.ScanError) as e:
        scans.page_image(f, 3, 1200, fetch=bad_json)
    assert str(e.value) == "dianji.scan.upstream"
    # 有文字的书可挂对校影印本
    assert any(s["role"] == "collation" for b in cat["books"] if b["scanPages"] and b["layout"] != "scan" for s in q.book(b["id"])["scans"])
    scans.reset_for_tests()




def _juan(rows, page="001-1a"):
    """行款小样:rows = 原书各行(全角空格表示缩进 / 隔开);写 PB:页号 表示换页。"""
    lines = []
    for r in rows:
        if r.startswith("PB:"):
            page = r[3:]
            lines.append(("pb", page, page, True))
        else:
            lines.append(("line", r, page, True))
    return {"lines": lines, "pilcrow": False, "edition": "WYG"}


def test_kanripo_rows_lot_titles_and_wrapped_verse():
    """签题(签号 + 吉凶)升篇名;空格隔开的诗句一行一句、保留原书的空格;写满后折到下一行的半句并回上一句。"""
    from astrostudy.dianji.prep import kanripo
    J = _juan(["　　第五籤　　上大吉", "　閒步前途慢　好將舟楫度", "　一輪明月滿　萬里雲衢天",
               "　　子時第七　重疊有喜　上上", "　蓮幕既初開　重登錦上臺", "　傑出間生才"])
    r = kanripo.build_juan(J, 12, None, "卷一")
    b = r["blocks"]
    assert [x["k"] for x in b] == ["h", "v", "h", "v"]
    assert b[0]["t"] == "第五籤　上大吉" and b[0]["lv"] == 2
    assert b[1]["lines"] == ["閒步前途慢　好將舟楫度", "一輪明月滿　萬里雲衢天"]
    assert b[3]["lines"] == ["蓮幕既初開　重登錦上臺　傑出間生才"]       # 上一行写满,同长的半句是折行
    assert r["chars"] == sum(len(x.replace("　", "")) for x in ["第五籤上大吉", "閒步前途慢好將舟楫度", "一輪明月滿萬里雲衢天",
                                                                   "子時第七重疊有喜上上", "蓮幕既初開重登錦上臺", "傑出間生才"])


def test_kanripo_continuation_rules():
    """首行缩进的段接到底;跨行的同一条小注合成一条;行尾「(缺)」后用空格占位的续行接回;句中没写满(差一两格)的行接着写。"""
    from astrostudy.dianji.prep import kanripo
    # 满行宽 10:首行低两格写满,后两行顶格
    r = kanripo.build_juan(_juan(["　　青嚢經云江南龍來", "江北望江西龍去望江東", "南北相望"]), 10, None, "卷一")
    assert [x["k"] for x in r["blocks"]] == ["p"] and r["blocks"][0]["t"] == "青嚢經云江南龍來江北望江西龍去望江東南北相望"
    assert "ind" not in r["blocks"][0]                                  # 首行缩进的普通段,不是低格段
    r = kanripo.build_juan(_juan(["天地之道(天陽地陰/尊卑有)", "(序之義也/)陰陽之理"]), 8, None, "卷一")   # 第一行写满 8 格
    assert r["blocks"][0]["t"] == "天地之道⦅天陽地陰尊卑有序之義也⦆陰陽之理"   # 不是「⦆⦅」两条
    r = kanripo.build_juan(_juan(["　已上皆凶葬之則(缺/)", "　　　而已", "夫葬以左為青龍"]), 10, None, "卷一")
    assert [x["k"] for x in r["blocks"]] == ["p", "p"] and r["blocks"][0]["t"].endswith("⦅缺⦆而已")
    # 有句读时:差一格没写满、收在句中 → 接着;收在句末 → 分段
    J = _juan(["日為之變見道不明", "徳薄日為之無光", "又曰國有女喪"])
    base = kanripo._stream_chars(J)
    punct = {base.index("見"): "，", base.index("光"): "。"}
    r = kanripo.build_juan(J, 10, punct, "卷一")
    assert [x["t"] for x in r["blocks"]] == ["日為之變見，道不明徳薄日為之無光。", "又曰國有女喪"]


def test_kanripo_heading_rules():
    """带序号收尾的是篇名;「詩曰」这类话头不是篇名;卷尾题(巻)不进正文;校官衔名是题署。"""
    from astrostudy.dianji.prep import kanripo
    assert not kanripo._sentence_like("誓衆軍令篇第三十三") and not kanripo._sentence_like("月失行及偃仰二十三")
    r = kanripo.build_juan(_juan(["　　詩曰", "　　陰陽配合", "　　太乙金鏡式經巻九", "總纂官(臣/)紀昀"]), 12, None, "卷九")
    ks = [(x["k"], x.get("t") or x.get("lines")) for x in r["blocks"]]
    assert ("p", "詩曰") in ks and not any(k == "h" and t == "詩曰" for k, t in ks)
    assert not any("巻九" in str(t) for _k, t in ks)
    assert ks[-1][0] == "by"


def test_kanripo_review_round2_rules():
    """悬挂续行不吞夹在两段之间的篇名;低格表的同构行一行一条;签题的吉凶可在第二截;检索跨行内空格。"""
    from astrostudy.dianji.prep import kanripo
    # 上一行写满、下一行是缩得更深的带序号短行、再下一行回到原缩进 → 篇名,不并进上一段
    J = _juan(["王者有憂天下兵起大亂無日", "　　填星犯織女十一", "黄帝占曰填星犯守織女"])
    r = kanripo.build_juan(J, 12, None, "卷一")   # 满行宽 12:第一行写满
    assert [x["k"] for x in r["blocks"]] == ["p", "h", "p"] and r["blocks"][1]["t"] == "填星犯織女十一"
    # 低格表:「正月寅…」下一行「二月卯…」,即使写满也一行一条
    J = _juan(["　　正月寅已土七日丙火", "　　二月卯乙十八日甲九", "　　三月辰戊十八日"])
    r = kanripo.build_juan(J, 12, None, "卷一")
    assert [x["t"] for x in r["blocks"]][:2] == ["正月寅已土七日丙火", "二月卯乙十八日甲九"]
    assert kanripo._lot_title("第二十一籤　大吉　鯤化爲鵬")
    hits = q.search("人多遷徙行秋令")["totalHits"]
    assert hits >= 1                                              # 原文「人多遷徙　行秋令」


def test_concurrent_reads_from_many_threads_all_succeed():
    """CherryPy 线程池并发读同一本书:每次都要拿到同一卷,不许随机报错或把存在的卷查成「没有」。
    (曾经全进程共用一条连接,8 线程并发 80 次有约一成失败。)"""
    import threading
    from concurrent.futures import ThreadPoolExecutor

    first = q.catalog()["books"][0]
    want = q.chapter(first["id"], 0)
    assert want is not None
    errors: list = []

    def read(_):
        try:
            got = q.chapter(first["id"], 0)
            if got is None or got.get("title") != want.get("title"):
                errors.append("mismatch")
            q.book(first["id"])
        except Exception as e:  # noqa: BLE001 — 任何异常都算失败,收集起来一起报
            errors.append(repr(e))

    barrier = threading.Barrier(8)

    def burst(i):
        barrier.wait()
        for j in range(10):
            read(i * 10 + j)

    with ThreadPoolExecutor(max_workers=8) as ex:
        list(ex.map(burst, range(8)))
    assert errors == []
