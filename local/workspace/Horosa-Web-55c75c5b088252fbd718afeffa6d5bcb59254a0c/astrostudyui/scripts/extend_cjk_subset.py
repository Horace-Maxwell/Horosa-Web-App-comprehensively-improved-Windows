#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""给矢量 PDF 内嵌的中文子集字体补字:public/fonts/HorosaCJK-subset.ttf 与 HorosaCJK-Bold-subset.ttf。

为什么要它:内嵌子集收的是通行字。古籍原文、兆辞、梵语音译、历代人名地名里的罕见字它没有,
也没有通行写法可换(src/data/pdfGlyphFallback.json 接不住)时,PDF 里印成方框,而 Word / TXT 用系统字体显示正常。
本脚本把「全库语料里出现、字体与对照表都接不住」的字从 Noto Sans CJK SC 源字体里取出来,追加进两份子集。

做法(与 build_cjk_bold_subset.py 的三条铁律一致):
  ① 产物仍是 TrueType(glyf):源字体是 CFF 轮廓,取出来的字形做 cubic → quadratic 转换后再并入;
  ② 只追加,不重排:原有字形、字形次序、度量一个字节不动(已出过的 PDF 版式不变),新字接在末尾;
  ③ 两份子集码位集合必须完全相同:末尾硬校验,不等就失败,不产出半成品。
只补基本平面的字(子集的 cmap 是 16 位那一种);扩展区的罕见字仍走 src/utils/rareChars.js 的拆字回退。

用法:
    python3 scripts/extend_cjk_subset.py --regular <NotoSansCJKsc-Regular.otf> --bold <NotoSansCJKsc-Bold.otf>
    python3 scripts/extend_cjk_subset.py --list            只列出要补的字(不要源字体,不改文件)
不给源字体时从 Noto 官方仓库下载到临时目录(OFL-1.1,允许再分发与嵌入;见 THIRD_PARTY_NOTICES.md)。
补完后重跑 `npm run build:pdf-glyph-fallback`(对照表按字体重算),再跑 aiExportPdfVector 一组测试。
"""

import argparse
import json
import os
import sys
import tempfile
import unicodedata
import urllib.request

from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import Glyph

HERE = os.path.dirname(os.path.abspath(__file__))
UI_ROOT = os.path.dirname(HERE)
WEB_ROOT = os.path.dirname(UI_ROOT)
REGULAR = os.path.join(UI_ROOT, "public", "fonts", "HorosaCJK-subset.ttf")
BOLD = os.path.join(UI_ROOT, "public", "fonts", "HorosaCJK-Bold-subset.ttf")
FALLBACK = os.path.join(UI_ROOT, "src", "data", "pdfGlyphFallback.json")
SRC_URL = ("https://raw.githubusercontent.com/notofonts/noto-cjk/main/"
           "Sans/OTF/SimplifiedChinese/NotoSansCJKsc-%s.otf")

# 语料:前端源码与无头入口、Python 计算引擎、内置引擎的源码与数据、Java 后端源码与资源(都可能把字送进导出正文)
CORPUS_ROOTS = [
    os.path.join(UI_ROOT, "src"),
    os.path.join(UI_ROOT, "headless"),
    os.path.join(WEB_ROOT, "astropy"),
    os.path.join(WEB_ROOT, "vendor"),
    os.path.join(WEB_ROOT, "flatlib-ctrad2"),
    os.path.join(WEB_ROOT, "astrostudysrv"),
]
TEXT_EXT = (".js", ".jsx", ".json", ".py", ".txt", ".csv", ".tsv", ".md", ".java", ".properties", ".xml", ".yml", ".yaml", ".html")
SKIP_DIR = {"node_modules", "__tests__", "__pycache__", "dist", "dist-file", ".umi", ".umi-production", "target",
            "tests", "test", ".git", "swefiles", "fonts", "build", ".horosa-cache"}
MAX_FILE_BYTES = 60 * 1024 * 1024
MAX_ERR = 1.0          # cu2qu 允许误差(与 Bold 子集同)


def is_bmp_han(cp):
    # 统一汉字与扩展 A(不含 4DC0–4DFF 的六十四卦符号,那一段不是汉字)
    return 0x3400 <= cp <= 0x4DBF or 0x4E00 <= cp <= 0x9FFF


def codepoints_of(path):
    f = TTFont(path, lazy=True)
    cps = set(f.getBestCmap().keys())
    f.close()
    return cps


def scan_missing(have, fallback):
    """语料里出现、字体没有、对照表没有、兼容分解后也没有的基本平面汉字 → {字: [出现的文件(至多 3 个)]}"""
    found = {}
    for root in CORPUS_ROOTS:
        if not os.path.isdir(root):
            continue
        for dp, dns, fns in os.walk(root):
            dns[:] = sorted(d for d in dns if d not in SKIP_DIR)
            for fn in sorted(fns):
                if not fn.lower().endswith(TEXT_EXT):
                    continue
                p = os.path.join(dp, fn)
                try:
                    if os.path.getsize(p) > MAX_FILE_BYTES:
                        continue
                    text = open(p, encoding="utf-8", errors="ignore").read()
                except OSError:
                    continue
                for ch in set(text):
                    cp = ord(ch)
                    if not is_bmp_han(cp) or cp in have or ch in fallback:
                        continue
                    nk = unicodedata.normalize("NFKC", ch)
                    if nk != ch and all(ord(c) in have for c in nk):
                        continue
                    files = found.setdefault(ch, [])
                    if len(files) < 3:
                        files.append(os.path.relpath(p, WEB_ROOT))
    return found


def quadratic_glyphs(src_path, cps):
    """从源字体取这些码位的字形,转成 glyf 轮廓。返回 {码位: (字形的 glyf 二进制, 进宽, 左边距, yMax)}"""
    from fontTools import subset
    from fontTools.pens.cu2quPen import Cu2QuPen
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    font = TTFont(src_path, lazy=False)
    opts = subset.Options()
    opts.glyph_names = True
    opts.layout_features = []
    opts.notdef_outline = True
    opts.drop_tables += ["BASE", "JSTF", "DSIG", "EBDT", "EBLC", "GDEF", "GPOS", "GSUB", "vhea", "vmtx", "VORG"]
    sub = subset.Subsetter(options=opts)
    sub.populate(unicodes=cps)
    sub.subset(font)
    cmap = font.getBestCmap()
    glyph_set = font.getGlyphSet()
    hmtx = font["hmtx"]
    out = {}
    for cp in sorted(cps):
        name = cmap.get(cp)
        if not name:
            continue
        pen = TTGlyphPen(glyph_set)
        glyph_set[name].draw(Cu2QuPen(pen, MAX_ERR, reverse_direction=True))
        g = pen.glyph()
        g.recalcBounds(None)
        data = g.compile(None)
        out[cp] = (data, hmtx[name][0], getattr(g, "xMin", 0), getattr(g, "yMax", 0))
    font.close()
    return out


def append_glyphs(target, glyphs):
    """把字形追加进一份子集(原有字形与次序不动)。"""
    font = TTFont(target, lazy=False)
    order = list(font.getGlyphOrder())
    existing = set(order)
    glyf = font["glyf"]
    hmtx = font["hmtx"]
    vmtx = font["vmtx"] if "vmtx" in font else None
    ascent = font["hhea"].ascent
    added = []
    for cp in sorted(glyphs):
        data, adv, lsb, ymax = glyphs[cp]
        name = "uni%04X" % cp
        while name in existing:
            name += ".x"
        g = Glyph(data)
        glyf.glyphs[name] = g
        hmtx.metrics[name] = (adv, lsb)
        if vmtx is not None:
            vmtx.metrics[name] = (font["head"].unitsPerEm, max(0, ascent - ymax))
        order.append(name)
        existing.add(name)
        added.append((cp, name))
    font.setGlyphOrder(order)
    glyf.glyphOrder = order
    for table in font["cmap"].tables:
        if table.format in (4, 12) and table.isUnicode():
            for cp, name in added:
                table.cmap[cp] = name
    post = font["post"]
    if getattr(post, "formatType", 3.0) == 2.0:
        post.extraNames = []
        post.mapping = {}
        post.glyphOrder = order
    font.save(target)
    font.close()
    return len(added)


def source_font(given, weight, tmp):
    if given:
        return given
    dst = os.path.join(tmp, "NotoSansCJKsc-%s.otf" % weight)
    print("下载 %s 源字体 …" % weight)
    urllib.request.urlretrieve(SRC_URL % weight, dst)
    return dst


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--regular", default="", help="NotoSansCJKsc-Regular.otf 的路径")
    ap.add_argument("--bold", default="", help="NotoSansCJKsc-Bold.otf 的路径")
    ap.add_argument("--list", action="store_true", help="只列出要补的字,不改文件")
    args = ap.parse_args()

    have = codepoints_of(REGULAR)
    if have != codepoints_of(BOLD):
        sys.exit("❌ 两份子集的码位集合已经不一致,先用 build_cjk_bold_subset.py 重出 Bold")
    fallback = json.load(open(FALLBACK, encoding="utf-8"))
    missing = scan_missing(have, fallback)
    print("字体码位 %d;语料里接不住的基本平面汉字 %d 个" % (len(have), len(missing)))
    if args.list or not missing:
        for ch in sorted(missing):
            print("  U+%04X %s  %s" % (ord(ch), ch, missing[ch][0]))
        if not missing:
            print("✅ 没有要补的字")
        return

    with tempfile.TemporaryDirectory(prefix="horosa-cjk-src-") as tmp:
        src_r = source_font(args.regular, "Regular", tmp)
        src_b = source_font(args.bold, "Bold", tmp)
        want = {ord(ch) for ch in missing}
        gr = quadratic_glyphs(src_r, want)
        gb = quadratic_glyphs(src_b, want)
    both = set(gr) & set(gb)
    absent = sorted(want - both)
    if absent:
        print("源字体里也没有(仍会印方框)%d 个:%s" % (len(absent), "".join(chr(c) for c in absent)))
    if not both:
        print("没有可补的字")
        return
    before = {p: os.path.getsize(p) for p in (REGULAR, BOLD)}
    n1 = append_glyphs(REGULAR, {cp: gr[cp] for cp in both})
    n2 = append_glyphs(BOLD, {cp: gb[cp] for cp in both})

    # 硬校验:纯 glyf、两份码位相同、要补的都补上了、原有码位一个不少
    for p in (REGULAR, BOLD):
        chk = TTFont(p, lazy=True)
        ok = "glyf" in chk and "CFF " not in chk
        chk.close()
        if not ok:
            sys.exit("❌ %s 不是纯 TrueType(glyf)" % p)
    cr, cb = codepoints_of(REGULAR), codepoints_of(BOLD)
    if cr != cb:
        sys.exit("❌ 两份子集码位不一致(粗体段会出空白)")
    if not have <= cr or not both <= cr:
        sys.exit("❌ 码位有丢失")
    for p in (REGULAR, BOLD):
        print("%s:%d → %d 字节(+%.0f KB)" % (os.path.basename(p), before[p], os.path.getsize(p), (os.path.getsize(p) - before[p]) / 1024.0))
    print("✅ 两份子集各补 %d / %d 个字,码位 %d → %d;接着跑 npm run build:pdf-glyph-fallback" % (n1, n2, len(have), len(cr)))


if __name__ == "__main__":
    main()
