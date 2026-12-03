# -*- coding: utf-8 -*-
"""Windows 侧回归(gotcha #119):只读库按百分号编码的 file: URI 打开;典籍图版 / 影印缓存在 Windows 上的缺省目录。

horosa_sqlite_uri_safe_v1:路径含 '#'(会被当片段截掉)或 '%xx'(会被当转义解码)时,直接拼 "file:" + path 打开的是另一个
(不存在的)文件 —— Windows 用户名可含这两个字符,装在用户目录下即中。典籍与玄学史两个只读库都走同一个写法。
horosa_win_dianji_data_dir_v1:没给 HOROSA_DATA_DIR 时,Windows 上落 %LOCALAPPDATA%\\HorosaDesktop,不在用户目录里造 Library 树。
"""
import os
import sqlite3

import pytest

from astrostudy.dianji import db as dianji_db
from astrostudy.dianji import figures, scans
from astrostudy.xuanshi import db as xuanshi_db

SPECIAL_DIRS = ["a#b", "p%20q", "pct%zz", "星阙 中文", "amp&x;y"]


def _make_db(path):
    c = sqlite3.connect(path)
    c.execute("create table t(x)")
    c.execute("insert into t values (42)")
    c.commit()
    c.close()


@pytest.mark.parametrize("name", SPECIAL_DIRS)
def test_ro_uri_opens_special_paths(tmp_path, name):
    d = tmp_path / name
    d.mkdir()
    p = str(d / "lib.sqlite")
    _make_db(p)
    for helper in (dianji_db._ro_uri, xuanshi_db._ro_uri):
        c = sqlite3.connect(helper(p), uri=True)
        try:
            assert c.execute("select x from t").fetchone()[0] == 42
            with pytest.raises(sqlite3.OperationalError):
                c.execute("insert into t values (1)")   # 只读真的生效
        finally:
            c.close()
    assert sorted(os.listdir(d)) == ["lib.sqlite"]       # immutable=1:不留 -shm / -wal 边车


def test_dianji_conn_follows_special_path(tmp_path, monkeypatch):
    d = tmp_path / "user#1"
    d.mkdir()
    p = str(d / "dianji.sqlite")
    _make_db(p)
    monkeypatch.setenv("HOROSA_DIANJI_DB", p)
    dianji_db.reset_for_tests()
    try:
        assert dianji_db.conn().execute("select x from t").fetchone()[0] == 42
    finally:
        dianji_db.reset_for_tests()


def test_xuanshi_open_readonly_special_path(tmp_path):
    d = tmp_path / "p%20q"
    d.mkdir()
    p = str(d / "public_data.sqlite")
    _make_db(p)
    c = xuanshi_db._open_readonly(p)
    try:
        assert c.execute("select x from t").fetchone()[0] == 42
    finally:
        c.close()


def test_data_dir_env_wins(tmp_path, monkeypatch):
    monkeypatch.setenv("HOROSA_DATA_DIR", str(tmp_path))
    assert figures.root() == os.path.join(str(tmp_path), "dianji_figures")
    assert scans.cache_root() == os.path.join(str(tmp_path), "dianji_scans")


@pytest.mark.skipif(os.name != "nt", reason="Windows 缺省目录")
def test_windows_default_data_dir(tmp_path, monkeypatch):
    monkeypatch.delenv("HOROSA_DATA_DIR", raising=False)
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    base = os.path.join(str(tmp_path), "HorosaDesktop")
    assert figures.root() == os.path.join(base, "dianji_figures")
    assert scans.cache_root() == os.path.join(base, "dianji_scans")
    assert os.path.isdir(os.path.join(base, "dianji_scans"))
    assert "Library" not in figures.root()
