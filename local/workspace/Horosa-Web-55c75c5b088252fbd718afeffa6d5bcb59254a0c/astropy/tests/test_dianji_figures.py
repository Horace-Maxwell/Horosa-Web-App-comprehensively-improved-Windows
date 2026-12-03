"""典籍图版(可选数据):阅读层图块记 img、图版包确定性、安装只收登记过且内容指纹一致的图、取图不做任意路径。"""

import hashlib
import json
import os
import sqlite3
import zipfile
import zlib

import pytest

from astrostudy.dianji import build_figures, db, figures
from astrostudy.dianji.prep.flow import fig_block, parse_body

PNG = b"\x89PNG\r\n\x1a\n" + b"fake-figure-bytes"
STEM = hashlib.sha256(PNG).hexdigest()[:20]
IMG = f"{STEM}.png"
OTHER = b"\x89PNG\r\n\x1a\n" + b"another"
OTHER_IMG = f"{hashlib.sha256(OTHER).hexdigest()[:20]}.png"


def _mini_db(path):
    c = sqlite3.connect(path)
    c.execute("CREATE TABLE chapter (book_id TEXT, idx INTEGER, title TEXT, char_count INTEGER, reading BLOB, base BLOB, heads TEXT, first_page TEXT)")
    blocks = [{"k": "p", "t": "正文"}, {"k": "f", "t": "幹水散氣", "img": IMG}, {"k": "f", "t": "没图的图名"}]
    c.execute("INSERT INTO chapter VALUES (?,?,?,?,?,?,?,?)", ("shuilong", 0, "卷一", 2, zlib.compress(json.dumps(blocks, ensure_ascii=False).encode()), None, "[]", None))
    c.execute("INSERT INTO chapter VALUES (?,?,?,?,?,?,?,?)", ("other-book", 0, "卷一", 0, zlib.compress(json.dumps([{"k": "f", "t": "乙", "img": OTHER_IMG}]).encode()), None, "[]", None))
    c.commit()
    c.close()


@pytest.fixture()
def env(tmp_path, monkeypatch):
    p = tmp_path / "mini.sqlite"
    _mini_db(str(p))
    monkeypatch.setenv("HOROSA_DIANJI_DB", str(p))
    monkeypatch.setenv("HOROSA_DATA_DIR", str(tmp_path / "data"))
    db.reset_for_tests()
    figures.reset_for_tests()
    yield tmp_path
    db.reset_for_tests()
    figures.reset_for_tests()


def test_flow_keeps_fingerprint_image_name_only():
    assert fig_block("圖一", f"images/{IMG}") == {"k": "f", "t": "圖一", "img": IMG}
    assert fig_block("圖一", "https://example.com/a.png") == {"k": "f", "t": "圖一"}   # 别的写法只留图名
    assert fig_block("", "images/../../etc.png") == {"k": "f", "t": "原书图"}
    blocks = parse_body(f"甲段。\n\n![枝水交界一](images/{IMG})\n\n乙段。")
    assert {"k": "f", "t": "枝水交界一", "img": IMG} in blocks


def test_registry_status_put_get_remove(env):
    assert figures.registry() == {"shuilong": {IMG}, "other-book": {OTHER_IMG}}
    assert figures.status()["installed"] == 0 and figures.status()["total"] == 2
    with pytest.raises(figures.FigureError, match="not_installed"):
        figures.get("shuilong", IMG)
    assert figures.put("shuilong", IMG, PNG) == {"written": True}
    assert figures.put("shuilong", IMG, PNG) == {"written": False}   # 已装过同一张:跳过
    data, mime = figures.get("shuilong", IMG)
    assert data == PNG and mime == "image/png"
    st = figures.status()
    assert st["installed"] == 1 and st["bytes"] == len(PNG) and st["complete"] is False
    assert figures.remove_all() == {"removed": 1}
    assert figures.status()["installed"] == 0


def test_put_rejects_unregistered_mismatch_traversal_and_oversize(env):
    with pytest.raises(figures.FigureError, match="unknown"):
        figures.put("shuilong", OTHER_IMG, OTHER)   # 登记在别的书下
    with pytest.raises(figures.FigureError, match="bad"):
        figures.put("shuilong", IMG, OTHER)   # 内容与文件名指纹对不上
    for book, img in (("../shuilong", IMG), ("shuilong", f"../{IMG}"), ("Shuilong", IMG), ("shuilong", "x.png")):
        with pytest.raises(figures.FigureError, match="unknown"):
            figures.put(book, img, PNG)
    with pytest.raises(figures.FigureError, match="bad"):
        figures.put("shuilong", IMG, b"")
    big = b"x" * (figures.MAX_BYTES + 1)
    with pytest.raises(figures.FigureError, match="bad"):
        figures.put("shuilong", IMG, big)
    assert not os.path.exists(os.path.join(figures.root(), "..", IMG))


def test_pack_is_deterministic_and_verified(env):
    canon = env / "canon"
    for book, img, data in (("shuilong", IMG, PNG), ("other-book", OTHER_IMG, OTHER)):
        d = canon / "books" / book / "images"
        d.mkdir(parents=True)
        (d / img).write_bytes(data)
    items = build_figures.collect(str(canon))
    assert [(x["book"], x["img"]) for x in items] == [("other-book", OTHER_IMG), ("shuilong", IMG)]
    a = build_figures.write_pack(items, str(env / "a.zip"))
    b = build_figures.write_pack(items, str(env / "b.zip"))
    assert a["count"] == 2 and (env / "a.zip").read_bytes() == (env / "b.zip").read_bytes()
    with zipfile.ZipFile(env / "a.zip") as zf:
        names = zf.namelist()
        man = json.loads(zf.read("manifest.json"))
    assert names == ["manifest.json", f"figures/other-book/{OTHER_IMG}", f"figures/shuilong/{IMG}"]
    assert man["format"] == build_figures.PACK_FORMAT and man["count"] == 2
    # 底本缺图 / 指纹不符:报错,不出包
    (canon / "books" / "shuilong" / "images" / IMG).write_bytes(OTHER)
    with pytest.raises(ValueError, match="指纹不符"):
        build_figures.collect(str(canon))
    os.remove(canon / "books" / "shuilong" / "images" / IMG)
    with pytest.raises(ValueError, match="底本缺图"):
        build_figures.collect(str(canon))


def test_shipped_db_registers_all_figures():
    """随包的库:每个带 img 的图块文件名都是指纹写法,总数与书目记的图数一致。"""
    db.reset_for_tests()
    figures.reset_for_tests()
    os.environ.pop("HOROSA_DIANJI_DB", None)
    reg = figures.registry()
    total = sum(len(v) for v in reg.values())
    fig_count = db.conn().execute("SELECT SUM(figure_count) FROM book").fetchone()[0]
    assert total == fig_count == 1222
    assert all(figures._IMG_RE.match(img) for v in reg.values() for img in v)


def test_write_endpoints_only_accept_local_pages(monkeypatch):
    """装 / 卸图版只认本机页面:外网站点的跨站请求拒;不带 Origin(命令行 / 同源)照收;不回本机路径。"""
    cherrypy = pytest.importorskip("cherrypy")
    from websrv import webdianjisrv as srv

    class Req:
        def __init__(self, origin):
            self.headers = {"Origin": origin} if origin is not None else {}

    cases = {
        None: True, "http://127.0.0.1:53211": True, "http://localhost:8000": True, "tauri://localhost": True,
        "http://tauri.localhost": True, "https://evil.example.com": False, "null": False, "http://127.0.0.1.evil.com": False,
    }
    for origin, ok in cases.items():
        monkeypatch.setattr(cherrypy, "request", Req(origin))
        assert srv._local_origin_ok() is ok, origin


def test_status_does_not_expose_local_path(env):
    assert "dir" not in figures.status()

