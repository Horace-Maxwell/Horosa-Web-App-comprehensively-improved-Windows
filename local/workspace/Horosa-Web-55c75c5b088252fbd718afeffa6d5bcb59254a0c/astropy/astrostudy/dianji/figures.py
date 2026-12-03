"""典籍图版(可选数据):原书里的图(《古今圖書集成》辑录本等,清代图版属公有领域),按阅读层图块上的 ``img`` 取。

- 图版不随安装包(图版包约 139 MB),另做一件「图版包」(``build_figures`` 生成:``manifest.json`` + ``figures/<书>/<图>``),
  用户在典籍页选包安装;没装时阅读页照旧写「原书此处有图:某某(图版未安装)」。
- 安装 = 前端解包后逐张交给 ``put``:只收库里登记过的 (书, 图),且图的内容指纹(SHA-256 前缀)就是文件名 —— 内容与名字对不上的一律拒,
  不信任包里的清单;同一张已装过就跳过。写入先写临时文件再改名(半截文件不会被当成图)。
- 取图(``get``)只认登记过的 (书, 图),路径由书 id 与文件名拼出,两者都先按白名单校验 —— 不做任意路径。
- 存放:``~/Library/Application Support/Horosa/dianji_figures``(``HOROSA_DATA_DIR`` 给出时放它下面)。可重装的数据,不进备份。
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import threading
import zlib
from typing import Optional

from . import db

_BOOK_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,80}$")
_IMG_RE = re.compile(r"^([0-9a-f]{8,64})\.(png|jpe?g|gif|webp)$")
MIME = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp"}
MAX_BYTES = 8 * 1024 * 1024   # 单张上限(包里最大的一张约 1 MB;防误传大文件)

_LOCK = threading.Lock()
_REG: Optional[dict[str, set]] = None
_REG_PATH: Optional[str] = None


class FigureError(Exception):
    """code:dianji.figure.unknown(库里没登记)/ dianji.figure.bad(内容与指纹对不上 / 太大)/ dianji.figure.not_installed"""


def root() -> str:
    base = os.environ.get("HOROSA_DATA_DIR")
    if not base and os.name == "nt" and os.environ.get("LOCALAPPDATA"):
        # horosa_win_dianji_data_dir_v1:Windows 上与桌面版其余本机数据同根(%LOCALAPPDATA%\HorosaDesktop),
        # 不在用户目录里另造 Library\… 一棵树(Python 在 Windows 上按 USERPROFILE 展开 ~),也不落到盘根 \tmp。
        base = os.path.join(os.environ["LOCALAPPDATA"], "HorosaDesktop")
    if not base:
        home = os.path.expanduser("~")
        base = os.path.join(home, "Library", "Application Support", "Horosa") if home and home != "~" else "/tmp"
    return os.path.join(base, "dianji_figures")


def _decode(blob) -> list:
    if blob is None:
        return []
    raw = blob
    if isinstance(blob, (bytes, bytearray)):
        try:
            raw = zlib.decompress(blob).decode("utf-8")
        except zlib.error:
            raw = bytes(blob).decode("utf-8", "ignore")
    try:
        data = json.loads(raw)
    except (TypeError, ValueError):
        return []
    return data if isinstance(data, list) else []


def registry() -> dict[str, set]:
    """库里登记的图:{书 id: {图文件名…}}(阅读层图块上的 img;按库文件路径缓存,换库即重读)。"""
    global _REG, _REG_PATH
    path = db.db_path()
    with _LOCK:
        if _REG is not None and _REG_PATH == path:
            return _REG
        reg: dict[str, set] = {}
        for book_id, blob in db.conn().execute("SELECT book_id, reading FROM chapter ORDER BY book_id, idx"):
            for b in _decode(blob):
                if isinstance(b, dict) and b.get("k") == "f" and b.get("img"):
                    reg.setdefault(book_id, set()).add(str(b["img"]))
        _REG, _REG_PATH = reg, path
        return reg


def reset_for_tests() -> None:
    global _REG, _REG_PATH
    with _LOCK:
        _REG, _REG_PATH = None, None


def _check(book: str, img: str) -> tuple[str, str]:
    book = str(book or "").strip()
    img = str(img or "").strip()
    if not _BOOK_RE.match(book) or not _IMG_RE.match(img) or img not in registry().get(book, set()):
        raise FigureError("dianji.figure.unknown")
    return book, img


def _file(book: str, img: str) -> str:
    return os.path.join(root(), book, img)


def status() -> dict:
    """装了几张(只数库里登记过、文件在的);总共应有几张。"""
    reg = registry()
    total = sum(len(v) for v in reg.values())
    have = 0
    size = 0
    for book, imgs in reg.items():
        for img in imgs:
            p = _file(book, img)
            try:
                st = os.stat(p)
            except OSError:
                continue
            have += 1
            size += st.st_size
    # 不回本机路径(含用户名;任何来源的页面都读得到这个端点)
    return {"installed": have, "total": total, "bytes": size, "complete": total > 0 and have == total}


def put(book: str, img: str, data: bytes) -> dict:
    """装一张:登记过、内容指纹与文件名一致才写;已装过(文件在且指纹对)跳过。回 {written: bool}。"""
    book, img = _check(book, img)
    if not isinstance(data, (bytes, bytearray)) or not data or len(data) > MAX_BYTES:
        raise FigureError("dianji.figure.bad")
    stem = _IMG_RE.match(img).group(1)
    if not hashlib.sha256(bytes(data)).hexdigest().startswith(stem):
        raise FigureError("dianji.figure.bad")
    dest = _file(book, img)
    if os.path.exists(dest):
        try:
            with open(dest, "rb") as fh:
                if hashlib.sha256(fh.read()).hexdigest().startswith(stem):
                    return {"written": False}
        except OSError:
            pass
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    tmp = f"{dest}.part"
    with open(tmp, "wb") as fh:
        fh.write(bytes(data))
    os.replace(tmp, dest)
    return {"written": True}


def get(book: str, img: str) -> tuple[bytes, str]:
    """取一张(字节, MIME);没装 → dianji.figure.not_installed。"""
    book, img = _check(book, img)
    try:
        with open(_file(book, img), "rb") as fh:
            data = fh.read()
    except OSError as e:
        raise FigureError("dianji.figure.not_installed") from e
    ext = _IMG_RE.match(img).group(2)
    return data, MIME.get(ext, "application/octet-stream")


def remove_all() -> dict:
    """卸掉图版(只删本目录下登记过的图与空目录;别的文件不碰)。回 {removed: 张数}。"""
    removed = 0
    for book, imgs in registry().items():
        d = os.path.join(root(), book)
        for img in imgs:
            for p in (os.path.join(d, img), os.path.join(d, f"{img}.part")):
                try:
                    os.remove(p)
                    removed += 1 if not p.endswith(".part") else 0
                except OSError:
                    pass
        try:
            os.rmdir(d)
        except OSError:
            pass
    return {"removed": removed}
