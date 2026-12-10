"""典籍(玄学古籍书库)web 服务。

调本仓只读内核 ``astrostudy.dianji``(一个只读 SQLite:书目 + 分卷正文两层)。每端点从
``cherrypy.request.json`` 取参(兼容查询串),统一返 ``jsonpickle.encode(res, unpicklable=False)``,
异常回 ``{'err': str(e)}``。库只读,绝不写库;图版(可选数据)装在本机数据目录,只收库里登记过、内容指纹与文件名一致的图(见 ``astrostudy.dianji.figures``)。
"""

import json
import traceback
from urllib.parse import urlsplit

import cherrypy
import jsonpickle

from websrv.helper import enable_crossdomain

from astrostudy.dianji import queries as dj
from astrostudy.dianji import scans as dj_scans
from astrostudy.dianji import figures as dj_figures


def _params():
    """合并查询串参数与 JSON body(body 优先)。"""
    data = dict(cherrypy.request.params or {})
    body = getattr(cherrypy.request, "json", None)
    if isinstance(body, dict):
        data.update(body)
    return data


def _str(data, key, default=None):
    v = data.get(key)
    if v is None:
        return default
    s = str(v).strip()
    return s if s else default


def _int(data, key, default=None):
    v = data.get(key)
    if v is None or v == "":
        return default
    try:
        return int(v)
    except (TypeError, ValueError):
        return default


_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "tauri.localhost"}


def _local_origin_ok() -> bool:
    """会改本机文件的端点(装 / 卸图版)只认本机页面发来的:浏览器跨站请求必带 Origin,外网站点的一律拒
    (计算服务对所有来源回 Allow-Origin: *,单靠预检拦不住);不带 Origin 的(命令行 / 同源)照收。"""
    origin = (cherrypy.request.headers.get("Origin") or "").strip()
    if not origin:
        return True
    if origin == "null":
        return False
    try:
        u = urlsplit(origin)
    except ValueError:
        return False
    if u.scheme == "tauri":
        return True
    return u.scheme in ("http", "https") and (u.hostname or "") in _LOCAL_HOSTS


def _reply(fn):
    try:
        return jsonpickle.encode(fn(), unpicklable=False)
    except FileNotFoundError:
        return jsonpickle.encode({"err": "dianji.data.missing"}, unpicklable=False)
    except Exception as e:  # noqa: BLE001 - 端点统一把异常折成 {'err': …}
        traceback.print_exc()
        return jsonpickle.encode({"err": str(e)}, unpicklable=False)


def _reply_utf8(fn):
    """同 _reply,但汉字原样写出(不转成 \\uXXXX)、自己编成 UTF-8 字节并写明类型 —— 检索回包(带关系图谱要的原文)用。"""
    try:
        body = json.dumps(fn(), ensure_ascii=False)
    except FileNotFoundError:
        body = json.dumps({"err": "dianji.data.missing"})
    except Exception as e:  # noqa: BLE001 - 同 _reply
        traceback.print_exc()
        body = json.dumps({"err": str(e)}, ensure_ascii=False)
    cherrypy.response.headers["Content-Type"] = "application/json; charset=utf-8"
    return body.encode("utf-8")


class DianJiSrv:
    exposed = True

    def OPTIONS(self, *args, **kwargs):
        enable_crossdomain()

    @cherrypy.expose
    @cherrypy.tools.json_in()
    def catalog(self, **kwargs):
        """全部书的书目与各维度计数(不含正文)。"""
        if enable_crossdomain():
            return ""
        return _reply(dj.catalog)

    @cherrypy.expose
    @cherrypy.tools.json_in()
    def book(self, **kwargs):
        """一本书:书目信息、版本与可靠程度说明、卷目。"""
        if enable_crossdomain():
            return ""

        def run():
            d = _params()
            bid = _str(d, "id")
            if not bid:
                return {"err": "dianji.id.required"}
            res = dj.book(bid)
            return res if res is not None else {"err": "dianji.book.not_found"}
        return _reply(run)

    @cherrypy.expose
    @cherrypy.tools.json_in()
    def chapter(self, **kwargs):
        """一卷正文(layer:reading 阅读层 / base 底本层 / both 两层)。"""
        if enable_crossdomain():
            return ""

        def run():
            d = _params()
            bid = _str(d, "id")
            idx = _int(d, "idx", 0)
            if not bid:
                return {"err": "dianji.id.required"}
            res = dj.chapter(bid, idx, _str(d, "layer", "reading"))
            return res if res is not None else {"err": "dianji.chapter.not_found"}
        return _reply(run)

    @cherrypy.expose
    @cherrypy.tools.json_in()
    def search(self, **kwargs):
        """全文检索(阅读层):q 检索词,q_any 同一个词的其它写法(简繁 / 异体),任一命中即算。
        筛选 categories / eras / books(多选),body_only 只搜正文;sort = relevance / era / book;offset + limit 翻页;
        also = 同一段里还得有的词(每组 [词, 别的写法…]);texts = 另回前这么多段的原文(关系图谱用)。"""
        if enable_crossdomain():
            return ""

        def run():
            d = _params()
            return dj.search(_str(d, "q", ""), d.get("q_any"), category=_str(d, "category"), book_id=_str(d, "book"),
                             categories=d.get("categories"), eras=d.get("eras"), books=d.get("books"),
                             sort=_str(d, "sort", "relevance"), body_only=bool(d.get("body_only") or d.get("bodyOnly")),
                             offset=_int(d, "offset", 0), limit=_int(d, "limit", 60), per_book=_int(d, "per_book", _int(d, "perBook", 5)),
                             also=d.get("also"), texts=_int(d, "texts", 0))
        return _reply_utf8(run)

    @cherrypy.expose
    @cherrypy.tools.json_in()
    def scan(self, **kwargs):
        """影印本一页(JPEG):file 库里登记过的维基共享资源文件名,page 第几页(1 起),w 宽(960 / 1280 / 1920)。
        首次按页从维基共享资源取、缓存在本机;出错回 JSON {'err': …}(没登记 / 页码越界 / 没联网 / 来源没回)。"""
        if enable_crossdomain():
            return ""
        d = _params()
        try:
            data, mime = dj_scans.page_image(_str(d, "file", ""), d.get("page"), d.get("w") or 1280)
        except dj_scans.ScanError as e:
            # 类型写成 JSON 时 CherryPy 不替我们编码:自己编成字节
            cherrypy.response.headers["Content-Type"] = "application/json; charset=utf-8"
            return jsonpickle.encode({"err": str(e)}, unpicklable=False).encode("utf-8")
        except FileNotFoundError:
            cherrypy.response.headers["Content-Type"] = "application/json; charset=utf-8"
            return jsonpickle.encode({"err": "dianji.data.missing"}, unpicklable=False).encode("utf-8")
        cherrypy.response.headers["Content-Type"] = mime
        cherrypy.response.headers["Cache-Control"] = "max-age=31536000, immutable"
        return data

    @cherrypy.expose
    @cherrypy.tools.json_in()
    def about(self, **kwargs):
        """出处与许可。"""
        if enable_crossdomain():
            return ""
        return _reply(dj.about)

    # ── 图版(可选数据)──
    @cherrypy.expose
    @cherrypy.tools.json_in()
    def figures_status(self, **kwargs):
        """图版装了几张 / 应有几张 / 占多少字节。"""
        if enable_crossdomain():
            return ""
        return _reply(dj_figures.status)

    @cherrypy.expose
    @cherrypy.tools.json_in()
    def figure(self, **kwargs):
        """一张图(原字节):book 书 id,img 图文件名(库里登记过的);没装 / 没登记回 JSON {'err': …}。"""
        if enable_crossdomain():
            return ""
        d = _params()
        try:
            data, mime = dj_figures.get(_str(d, "book", ""), _str(d, "img", ""))
        except dj_figures.FigureError as e:
            cherrypy.response.headers["Content-Type"] = "application/json; charset=utf-8"
            return jsonpickle.encode({"err": str(e)}, unpicklable=False).encode("utf-8")
        except FileNotFoundError:
            cherrypy.response.headers["Content-Type"] = "application/json; charset=utf-8"
            return jsonpickle.encode({"err": "dianji.data.missing"}, unpicklable=False).encode("utf-8")
        cherrypy.response.headers["Content-Type"] = mime
        cherrypy.response.headers["Cache-Control"] = "max-age=31536000, immutable"
        return data

    @cherrypy.expose
    def figure_put(self, book=None, img=None, **kwargs):
        """装一张:请求体是图的原字节(application/octet-stream),book / img 在查询串;内容指纹与文件名不符 / 没登记 → {'err': …}。"""
        if enable_crossdomain():
            return ""
        if not _local_origin_ok():
            return jsonpickle.encode({"err": "dianji.figure.forbidden"}, unpicklable=False)
        def run():
            body = cherrypy.request.body.read() if cherrypy.request.body else b""
            return dj_figures.put(book or "", img or "", body)
        return _reply(run)

    @cherrypy.expose
    @cherrypy.tools.json_in()
    def figures_remove(self, **kwargs):
        """卸掉图版(只删登记过的图)。"""
        if enable_crossdomain():
            return ""
        if not _local_origin_ok():
            return jsonpickle.encode({"err": "dianji.figure.forbidden"}, unpicklable=False)
        return _reply(dj_figures.remove_all)
