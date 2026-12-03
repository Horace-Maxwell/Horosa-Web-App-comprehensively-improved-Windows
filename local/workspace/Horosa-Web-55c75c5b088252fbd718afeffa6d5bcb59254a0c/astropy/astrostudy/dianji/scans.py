"""影印本页图:只认库里登记过的维基共享资源(Wikimedia Commons)文件;按页取缩略图,缓存在本机。

- 库里每本书的 ``scans`` 列着它的影印文件(文件名 + 页数 + 用途:primary = 只有影印本的书的正文,collation = 有文字的书的对校本)。
  只认登记过的文件名与页码范围,别的一律拒(不做任意网址的转发)。
- 维基共享资源对多页 PDF / DjVu 提供逐页缩略图;地址经 imageinfo 接口取(``iiurlparam=page{页}-{宽}px``),再取图 ——
  直接拼的缩略图地址容易被限流(维基媒体的建议)。``thumb_url`` 只留作离线测试的拼法。
  宽只取 960 / 1280 / 1920 三档(维基媒体的标准缩略图宽,非标准宽会被拒;也好让缓存复用)。
- 缓存在 ``~/Library/Caches/Horosa/dianji_scans``(``HOROSA_DATA_DIR`` 给出时放它下面);第二次翻同一页不联网。
"""

from __future__ import annotations

import hashlib
import json
import os
import ssl
import threading
import urllib.error
import urllib.parse
import urllib.request
from typing import Optional

from . import db

WIDTHS = (960, 1280, 1920)   # 维基媒体只认标准缩略图宽(非标准宽直接拒)
UA = "HorosaDianji/1.0 (desktop classics reader; facsimile page viewer)"
_LOCK = threading.Lock()
_ALLOWED: Optional[dict[str, int]] = None
_ALLOWED_PATH: Optional[str] = None


def _ssl_context():
    """桌面运行时自带的 Python 没有系统证书目录,裸 urlopen 打 https 必报 CERTIFICATE_VERIFY_FAILED(桌面运行时的通病):
    优先用运行时自带 certifi 的 CA 包,取不到再退回系统默认。"""
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:  # noqa: BLE001
        try:
            return ssl.create_default_context()
        except Exception:  # noqa: BLE001
            return None


# horosa_dianji_lazy_ssl_v1(Windows 侧性能;建议上游化):载入 CA 包建上下文约 140 ms(Windows 内嵌运行时实测),原在模块载入时做 ——
# 典籍服务随后台预热一起装载,这一段就压在预热链上。改为头一次真要联网取影印页时才建(那次请求本身是秒级),之后复用。
_SSL_CTX = None


def _ssl_ctx():
    global _SSL_CTX
    if _SSL_CTX is None:
        _SSL_CTX = _ssl_context()
    return _SSL_CTX


class ScanError(Exception):
    """code:dianji.scan.unknown_file / dianji.scan.bad_page / dianji.scan.offline / dianji.scan.upstream / dianji.scan.busy(来源限速)"""


def cache_root() -> str:
    base = os.environ.get("HOROSA_DATA_DIR")
    if not base and os.name == "nt" and os.environ.get("LOCALAPPDATA"):
        # horosa_win_dianji_data_dir_v1:Windows 上与桌面版其余本机数据同根(%LOCALAPPDATA%\HorosaDesktop),
        # 不在用户目录里另造 Library\… 一棵树(Python 在 Windows 上按 USERPROFILE 展开 ~),也不落到盘根 \tmp。
        base = os.path.join(os.environ["LOCALAPPDATA"], "HorosaDesktop")
    if not base:
        home = os.path.expanduser("~")
        base = os.path.join(home, "Library", "Caches", "Horosa") if home and home != "~" else "/tmp"
    p = os.path.join(base, "dianji_scans")
    try:
        os.makedirs(p, exist_ok=True)
    except Exception:  # noqa: BLE001
        p = "/tmp"
    return p


def allowed_files() -> dict[str, int]:
    """库里登记过的影印文件 → 页数(库换了就重读)。"""
    global _ALLOWED, _ALLOWED_PATH
    path = db.db_path()
    if _ALLOWED is not None and _ALLOWED_PATH == path:
        return _ALLOWED
    with _LOCK:
        out: dict[str, int] = {}
        for r in db.conn().execute("SELECT scans FROM book WHERE scans != '[]'"):
            for s in json.loads(r["scans"] or "[]"):
                if s.get("file"):
                    out[s["file"]] = int(s.get("pages") or 1)
        _ALLOWED, _ALLOWED_PATH = out, path
        return out


def reset_for_tests() -> None:
    global _ALLOWED, _ALLOWED_PATH
    with _LOCK:
        _ALLOWED, _ALLOWED_PATH = None, None


def snap_width(w) -> int:
    try:
        w = int(w)
    except (TypeError, ValueError):
        return WIDTHS[1]
    return min(WIDTHS, key=lambda x: abs(x - w))


def thumb_url(file: str, page: int, width: int) -> str:
    name = file.replace(" ", "_")
    h = hashlib.md5(name.encode("utf-8")).hexdigest()
    q = urllib.parse.quote(name)
    if name.lower().endswith((".pdf", ".djvu", ".tif", ".tiff")):
        return f"https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{q}/page{page}-{width}px-{q}.jpg"
    return f"https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{q}/{width}px-{q}"


def page_image(file: str, page, width=1280, fetch=None) -> tuple[bytes, str]:
    """一页影印图(JPEG 字节, MIME)。fetch(url) -> bytes 可替换(测试用)。"""
    files = allowed_files()
    if file not in files:
        raise ScanError("dianji.scan.unknown_file")
    try:
        page = int(page)
    except (TypeError, ValueError):
        raise ScanError("dianji.scan.bad_page")
    if page < 1 or page > files[file]:
        raise ScanError("dianji.scan.bad_page")
    width = snap_width(width)
    key = hashlib.sha1(file.encode("utf-8")).hexdigest()[:20]
    cached = os.path.join(cache_root(), f"{key}-{page}-{width}.jpg")
    if os.path.exists(cached) and os.path.getsize(cached) > 0:
        with open(cached, "rb") as f:
            got = f.read()
        if _image_mime(got):
            return got, _image_mime(got)
        try:
            os.remove(cached)   # 坏缓存(不是图)丢掉重取
        except OSError:
            pass
    try:
        url = thumb_url(file, page, width) if fetch else _api_thumb_url(file, page, width)
        data = fetch(url) if fetch else _http_get(url)
    except urllib.error.HTTPError as e:
        raise ScanError("dianji.scan.upstream") from e
    except (urllib.error.URLError, OSError, TimeoutError) as e:
        raise ScanError("dianji.scan.offline") from e
    except (ValueError, UnicodeDecodeError) as e:   # 接口回的不是合法 JSON(维护页 / 网关错误页)
        raise ScanError("dianji.scan.upstream") from e
    mime = _image_mime(data)
    if not mime:   # 回来的不是图(错误页 / 空):不缓存
        raise ScanError("dianji.scan.upstream")
    tmp = cached + ".part"
    try:
        with open(tmp, "wb") as f:
            f.write(data)
        os.replace(tmp, cached)
    except OSError:
        pass
    return data, mime


def _image_mime(data) -> str:
    """按文件头认图:JPEG / PNG;别的(HTML 错误页等)回空。"""
    if not data:
        return ""
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    return ""


_NET_LOCK = threading.Lock()
_NET_LAST = [0.0]
NET_GAP = 0.35   # 往维基媒体的请求一次一个、间隔至少这么多秒(守它的限流规矩)


def _http_get(url: str) -> bytes:
    """取一个地址;串行 + 间隔;遇 429 / 503 按 Retry-After(至多 5 秒)等一次再试。"""
    import time
    for attempt in range(2):
        with _NET_LOCK:
            # 量间隔用单调时钟(与结果无关,也不受系统改时间影响)
            wait = NET_GAP - (time.monotonic() - _NET_LAST[0])
            if wait > 0:
                time.sleep(wait)
            _NET_LAST[0] = time.monotonic()
            try:
                req = urllib.request.Request(url, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=30, context=_ssl_ctx()) as r:
                    return r.read()
            except urllib.error.HTTPError as e:
                if e.code in (429, 503) and attempt == 0:
                    ra = e.headers.get("Retry-After") if e.headers else None
                    delay = min(5.0, float(ra)) if ra and ra.replace(".", "", 1).isdigit() else 2.0
                    time.sleep(delay)
                    continue
                if e.code in (429, 503):
                    raise ScanError("dianji.scan.busy") from e
                raise
    raise ScanError("dianji.scan.busy")


def _api_thumb_url(file: str, page: int, width: int) -> str:
    """按维基媒体的建议,经 imageinfo 接口取这一页的正式缩略图地址(直接拼的地址容易被限流)。"""
    q = urllib.parse.urlencode({"action": "query", "format": "json", "titles": "File:" + file, "prop": "imageinfo",
                                "iiprop": "url", "iiurlwidth": width, "iiurlparam": f"page{page}-{width}px"})
    data = json.loads(_http_get("https://commons.wikimedia.org/w/api.php?" + q).decode("utf-8"))
    for pg in ((data.get("query") or {}).get("pages") or {}).values():
        ii = (pg.get("imageinfo") or [{}])[0]
        if ii.get("thumburl"):
            return ii["thumburl"]
    raise urllib.error.HTTPError("", 404, "no thumb", None, None)
