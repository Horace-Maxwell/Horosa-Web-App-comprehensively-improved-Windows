"""典籍只读数据访问底座。

``data/dianji.sqlite`` 随模块发布,运行期只读打开(``mode=ro&immutable=1``:安装目录不可写时
也打得开、不留 -shm / -wal 边车);每个线程各一条连接,适配 CherryPy 线程池并发。
"""

from __future__ import annotations

import os
import sqlite3
import threading
import urllib.parse
from typing import Optional

_DATA_DIR = os.path.join(os.path.dirname(__file__), "data")
DB_PATH = os.path.join(_DATA_DIR, "dianji.sqlite")

_LOCK = threading.Lock()
# 每个线程一条只读连接。不能全进程共用一条:sqlite3 的同一连接被多个线程同时 execute 会撞成
# 「bad parameter or other API misuse」、解压出错,甚至把存在的卷查成「没有」(CherryPy 是线程池并发处理请求)。
# Python 文档《sqlite3 — threadsafety》:同一连接跨线程共用须由调用方串行化;这里按线程各开一条,读不互等。
_TLS = threading.local()
_GEN = 0   # reset 一次加一,各线程见代数变了就重开(旧连接随线程局部量换掉而回收,线程退出时也随之回收)


def _file_uri(path: str) -> str:
    """file: URI(不带查询串)。horosa_sqlite_uri_safe_v1(Windows 侧修;建议上游化):路径按 RFC 3986 百分号编码 ——
    把路径原样接在 file: 前缀后面时,路径里的 '#' 会被当成片段截掉、'%xx' 会被当成转义解码,SQLite 于是去开另一个
    (不存在的)文件,页面报「没有数据」。Windows 用户名可含这两个字符,装在用户目录下即中(实测)。
    盘符路径写成 file:///C:/…(SQLite 在 Windows 上去掉盘符前那道 /),UNC 写成 file:////server/share/…(空 authority)。"""
    p = os.path.abspath(path).replace(os.sep, "/")
    if not p.startswith("/"):
        p = "/" + p
    return "file://" + urllib.parse.quote(p, safe="/:")


def _ro_uri(path: str) -> str:
    """只读 file: URI(与 conn() 用的同一串:路径编码 + 只读不可变两个开关)。"""
    return _file_uri(path) + "?mode=ro&immutable=1"


def db_path() -> str:
    """库文件路径(可用环境变量 HOROSA_DIANJI_DB 指到别处,测试与开发用)。"""
    return os.environ.get("HOROSA_DIANJI_DB") or DB_PATH


def available() -> bool:
    return os.path.exists(db_path())


def conn() -> sqlite3.Connection:
    """本线程的只读连接(按线程缓存;路径变了或 reset 过就重开)。库文件不在时抛 FileNotFoundError。"""
    path = db_path()
    c = getattr(_TLS, "conn", None)
    if c is not None and getattr(_TLS, "path", None) == path and getattr(_TLS, "gen", -1) == _GEN:
        return c
    if not os.path.exists(path):
        raise FileNotFoundError(f"dianji data not found: {path}")
    if c is not None:
        c.close()   # 本线程上一条(路径换了 / reset 过):只读连接,关重复的关也不抛
    # 两个开关写在连接这一行(上游的源码形态用例读本函数源码找它们);路径那一半走 _file_uri 的百分号编码
    c = sqlite3.connect(_file_uri(path) + "?mode=ro&immutable=1", uri=True)
    c.row_factory = sqlite3.Row
    _TLS.conn, _TLS.path, _TLS.gen = c, path, _GEN
    return c


def reset_for_tests() -> None:
    global _GEN
    with _LOCK:
        _GEN += 1
    c = getattr(_TLS, "conn", None)
    if c is not None:
        try:
            c.close()
        except Exception:
            pass
        _TLS.conn = None
