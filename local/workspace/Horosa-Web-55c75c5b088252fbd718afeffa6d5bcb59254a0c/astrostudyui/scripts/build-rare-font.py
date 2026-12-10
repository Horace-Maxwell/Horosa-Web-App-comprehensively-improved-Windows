"""重建随软件带的罕见字字体(src/assets/horosa-rare-cjk.woff2)与它的收字清单(src/utils/rareFontChars.js)。

用法(在 astrostudyui 目录下):
    python3 scripts/build-rare-font.py <Jigmo 字体目录>
Jigmo 字体目录里要有 Jigmo.ttf / Jigmo2.ttf / Jigmo3.ttf(CC0 1.0,字形源自 GlyphWiki)。需要 fontTools 与 brotli。

收字范围 = 软件里实际出现的 CJK 扩展 B 及以后(U+20000..U+3FFFF)的字:
  典籍书库正文(各表文本列,章节正文是 zlib 压缩块)+ 前端源码与数据(src 下 js/json,测试除外)+ 后端数据(astropy 下 json/py/txt)。
典籍书库或数据里新进了扩展区的字,重跑本脚本;前端测试 rareFontCoverage 会在漏收时判红。
"""
import json
import os
import re
import sqlite3
import shutil
import sys
import tempfile
import zlib

from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
UI = os.path.dirname(HERE)
WEB = os.path.dirname(UI)
RARE = re.compile('[\U00020000-\U0003FFFF]')
FAMILY = 'HorosaRareCJK'


def collect():
    found = set()
    db = os.path.join(WEB, 'astropy/astrostudy/dianji/data/dianji.sqlite')
    con = sqlite3.connect('file:%s?mode=ro' % db, uri=True)
    for (table,) in con.execute("select name from sqlite_master where type='table'"):
        for row in con.execute('select * from "%s"' % table):
            for v in row:
                if isinstance(v, str):
                    found.update(RARE.findall(v))
                elif isinstance(v, (bytes, bytearray)):
                    for decode in (lambda b: zlib.decompress(b).decode('utf8'), lambda b: b.decode('utf8')):
                        try:
                            found.update(RARE.findall(decode(v)))
                            break
                        except Exception:
                            pass
    con.close()
    for base, exts in ((os.path.join(UI, 'src'), ('.js', '.json')), (os.path.join(WEB, 'astropy'), ('.json', '.py', '.txt'))):
        for dp, _dn, fn in os.walk(base):
            if any(seg in dp for seg in ('node_modules', '__tests__', os.sep + 'tests', os.sep + '.umi')):
                continue
            for f in fn:
                if f.endswith(exts) and f != 'rareFontChars.js':
                    try:
                        with open(os.path.join(dp, f), encoding='utf8') as fh:
                            found.update(RARE.findall(fh.read()))
                    except (UnicodeDecodeError, OSError):
                        pass
    return sorted(found, key=ord)


def build(jdir, chars, out_font, work):
    cps = [ord(c) for c in chars]
    covered, parts = set(), []
    for name in ('Jigmo.ttf', 'Jigmo2.ttf', 'Jigmo3.ttf'):
        src = os.path.join(jdir, name)
        f = TTFont(src, lazy=True)
        cmap = f.getBestCmap()
        f.close()
        have = [cp for cp in cps if cp in cmap and cp not in covered]
        if not have:
            continue
        opts = subset.Options()
        opts.layout_features = []
        opts.name_IDs = [0, 1, 2, 3, 4, 5, 6]
        opts.notdef_outline = True
        opts.hinting = False
        opts.desubroutinize = True
        font = subset.load_font(src, opts)
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=have)
        sub.subset(font)
        tmp = os.path.join(work, 'part-' + name)
        font.save(tmp)
        parts.append(tmp)
        covered.update(have)
    merged = TTFont(parts[0]) if len(parts) == 1 else Merger().merge(parts)
    for rec in merged['name'].names:
        if rec.nameID in (1, 4, 16):
            rec.string = FAMILY
        elif rec.nameID == 6:
            rec.string = FAMILY + '-Regular'
    # 时间戳钉死(字体头表的建立 / 修改时间取字体源的建立时间):同样的输入产出逐字节相同的字体
    merged.recalcTimestamp = False
    merged['head'].modified = merged['head'].created
    merged.flavor = 'woff2'
    merged.save(out_font)
    return sorted((chr(cp) for cp in covered), key=ord)


def write_list(chars, missing):
    lines = [
        '// 随软件带的罕见字字体(assets/horosa-rare-cjk.woff2,family「HorosaRareCJK」)收了哪些字 —— 由 scripts/build-rare-font.py 生成,勿手改。',
        '// 字形取自 Jigmo(CC0 1.0,字形源自 GlyphWiki),只截取软件里实际出现的扩展 B 及以后的字(典籍书库正文 + 前端数据 + 罕见字登记表)。',
        '// 这些字在带了这款字体的字体栈里一定画得出;登记表里有、这里没有的字仍走本机探测与回退写法。',
        "export const RARE_FONT_FAMILY = '%s';" % FAMILY,
        "export const RARE_FONT_CHARS = '%s';" % ''.join(chars),
        '',
    ]
    if missing:
        lines.insert(3, '// 字体源里没有字形、未收入的字:%s' % ''.join(missing))
    with open(os.path.join(UI, 'src/utils/rareFontChars.js'), 'w', encoding='utf8') as fh:
        fh.write('\n'.join(lines))


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    chars = collect()
    out_font = os.path.join(UI, 'src/assets/horosa-rare-cjk.woff2')
    work = tempfile.mkdtemp(prefix='horosa-rare-font-')   # 分字体子集的中间文件放临时目录,出错也不留在 src 里
    try:
        got = build(sys.argv[1], chars, out_font, work)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    missing = [c for c in chars if c not in set(got)]
    write_list(got, missing)
    print(json.dumps({'wanted': len(chars), 'bundled': len(got), 'missing': missing, 'bytes': os.path.getsize(out_font)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
