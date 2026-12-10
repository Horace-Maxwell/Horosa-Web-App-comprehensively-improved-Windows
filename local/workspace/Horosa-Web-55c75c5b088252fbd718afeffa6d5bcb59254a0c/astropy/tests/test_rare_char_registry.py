# -*- coding: utf-8 -*-
"""太玄字典(首辞 / 赞辞)里的罕见字(CJK 扩展 B 及以后)必须全部登记了界面回退写法。

这些字多数系统字体没有字形,界面上会画成带纹方块;前端 astrostudyui/src/utils/rareChars.js 的 RARE_CHARS 给每个字
登记「通行写法 / 拆字说明」,画不出时换上。字典换版多出新字而没登记 → 这里红(前端自己的数据由 rareChars.test.js 看)。
"""
import os
import pickle
import re

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.abspath(os.path.join(HERE, '..', '..'))
DICT = os.path.join(WEB, 'vendor', 'taixuanshifa', 'data', 'taixuandict.p')
TABLE = os.path.join(WEB, 'astrostudyui', 'src', 'utils', 'rareChars.js')
RARE = re.compile('[\U00020000-\U0003FFFF]')


def _strings(node):
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for k, v in node.items():
            yield from _strings(k)
            yield from _strings(v)
    elif isinstance(node, (list, tuple, set)):
        for v in node:
            yield from _strings(v)


def test_every_rare_char_in_the_taixuan_dictionary_has_a_fallback():
    with open(DICT, 'rb') as fh:
        data = pickle.load(fh)
    used = set()
    for s in _strings(data):
        used.update(RARE.findall(s))
    assert len(used) >= 15, used          # 判别力:字典里确实有这些字
    with open(TABLE, encoding='utf-8') as fh:
        src = fh.read()
    body = src[src.index('export const RARE_CHARS'):src.index('};', src.index('export const RARE_CHARS'))]
    registered = set(re.findall(r"^\s*'(.)':\s*\{", body, re.M))
    assert registered, '没读到登记表'
    missing = sorted('%s U+%X' % (c, ord(c)) for c in used - registered)
    assert not missing, '太玄字典里有未登记回退写法的罕见字: %s' % missing


FONT_LIST = os.path.join(WEB, 'astrostudyui', 'src', 'utils', 'rareFontChars.js')
DIANJI_DB = os.path.join(WEB, 'astropy', 'astrostudy', 'dianji', 'data', 'dianji.sqlite')


def _bundled_font_chars():
    with open(FONT_LIST, encoding='utf-8') as fh:
        src = fh.read()
    m = re.search(r"export const RARE_FONT_CHARS = '([^']*)';", src)
    assert m, '没读到收字清单'
    return set(m.group(1))


def test_bundled_rare_font_covers_the_classics_library_and_taixuan_dictionary():
    """软件自带的罕见字字体要收齐典籍书库正文与太玄字典里出现的扩展区字;漏了 = 重跑 astrostudyui/scripts/build-rare-font.py。"""
    import sqlite3
    import zlib
    used = set()
    con = sqlite3.connect('file:%s?mode=ro' % DIANJI_DB, uri=True)
    try:
        for (table,) in con.execute("select name from sqlite_master where type='table'"):
            for row in con.execute('select * from "%s"' % table):
                for v in row:
                    if isinstance(v, str):
                        used.update(RARE.findall(v))
                    elif isinstance(v, (bytes, bytearray)):
                        try:
                            used.update(RARE.findall(zlib.decompress(v).decode('utf-8')))
                        except (zlib.error, UnicodeDecodeError):
                            pass
    finally:
        con.close()
    assert len(used) >= 100, len(used)    # 判别力:章节正文是压缩块,确实解开读到了
    with open(DICT, 'rb') as fh:
        for s in _strings(pickle.load(fh)):
            used.update(RARE.findall(s))
    missing = sorted('%s U+%X' % (c, ord(c)) for c in used - _bundled_font_chars())
    assert not missing, '自带罕见字字体漏收: %s' % missing
