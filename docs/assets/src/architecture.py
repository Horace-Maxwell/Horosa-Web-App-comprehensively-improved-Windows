#!/usr/bin/env python3
"""README 架构图(两张:运行时架构 / 从源码到更新)× 中英 × 明暗 —— 单一来源。

按一套公开的技术图示规范画:单文件 HTML 内嵌 SVG,4px 网格,
正交连线(转角 r=8),每张图不超过 9 个节点 / 12 条连线 / 2 处强调,先画连线再画节点,图例横排在底部。
配色换成本目录 common.css 的金 / 黑(与横幅同一套),字体用系统字(README 里是图片,不加载网络字体)。

用法:
  python3 architecture.py --html <目录>        只生成 HTML(生成前先跑本文件的 check_geometry:连线横平竖直、端点在框边且离角 ≥ 8px、不穿别的框、标签不压框且离线 6–10px、接点间距、网格、预算)
  python3 architecture.py                      生成 HTML 到临时目录并用无头 Chrome 渲染 PNG 到上一级目录(docs/assets)
改了图的内容或配色,重跑本脚本,README 里的图随之更新。
"""
import argparse
import os
import pathlib
import subprocess
import sys
import tempfile

W, H = 960, 600          # doc-inline 画幅;高度按内容收(fit),各图见 RUNTIME_H / PIPELINE_H
RUNTIME_H, PIPELINE_H = 520, 556

# ── 配色(取自 common.css 的金 / 黑;语义角色:纸 / 墨 / 次要 / 弱 / 强调) ──
THEMES = {
    'light': dict(
        paper='#faf6ee', card='#ffffff', ink='#15130f', ink_rgb=(21, 19, 15),
        muted='#5a5346', muted_rgb=(90, 83, 70), soft='#6b6352', accent='#82601f', accent_rgb=(130, 96, 31),
    ),
    'dark': dict(
        paper='#15130f', card='#221e17', ink='#f4eee2', ink_rgb=(244, 238, 226),
        muted='#cfc5b3', muted_rgb=(207, 197, 179), soft='#a89f8c', accent='#e8c486', accent_rgb=(232, 196, 134),
    ),
}

SANS = "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Segoe UI', sans-serif"
MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace"
SERIF_ZH = "'Songti SC', STSong, 'Noto Serif SC', serif"
SERIF_EN = "'New York', 'Iowan Old Style', Georgia, serif"


def rgba(rgb, a):
    return 'rgba(%d,%d,%d,%s)' % (rgb[0], rgb[1], rgb[2], ('%.2f' % a).rstrip('0').rstrip('.'))


def _lum(hexcolor):
    h = hexcolor.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def contrast(a, b):
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def check_contrast():
    """文字色在纸色上 ≥ 4.5:1;不达标直接报错退出。"""
    bad = []
    for name, t in THEMES.items():
        for role in ('ink', 'muted', 'soft', 'accent'):
            r = contrast(t[role], t['paper'])
            if r < 4.5:
                bad.append('%s.%s %.2f' % (name, role, r))
        r = contrast(t['ink'], t['card'])
        if r < 4.5:
            bad.append('%s.ink/card %.2f' % (name, r))
    if bad:
        sys.exit('对比度不达标:' + ', '.join(bad))


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


# ── 图元 ──
class Svg:
    def __init__(self, theme, lang, height=H):
        self.h = height
        self.t = THEMES[theme]
        self.lang = lang
        self.zones, self.arrows, self.labels, self.nodes, self.extra = [], [], [], [], []
        self.g_nodes, self.g_arrows, self.g_plates, self.g_accent, self.g_text = [], [], [], 0, []
        self.g_zone_plates = []

    def zone(self, x, y, w, h, label, at=None):
        """at = 区域名底板左缘的 x(缺省贴区域左上角;有连线穿过区域上缘时挪开)。"""
        t = self.t
        lw = text_w(label, 12, 0.56) + 16
        lx = x + 12 if at is None else at
        self.g_zone_plates.append(((lx, y - 7, lw, 14), label))
        self.zones.append(
            '<rect x="%d" y="%d" width="%d" height="%d" rx="8" fill="%s" stroke="%s" stroke-width="0.8"/>'
            % (x, y, w, h, rgba(t['ink_rgb'], 0.02), rgba(t['ink_rgb'], 0.14))
            + '<rect x="%d" y="%d" width="%d" height="14" rx="2" fill="%s"/>' % (lx, y - 7, lw, t['paper'])
            + '<text x="%d" y="%d" fill="%s" font-size="12" font-weight="500" font-family="%s" text-anchor="middle">%s</text>'
            % (lx + lw // 2, y + 4, t['soft'], SANS, esc(label)))

    def arrow(self, d, kind='call', label=None, lx=None, ly=None):
        t = self.t
        if kind == 'accent':
            stroke, width, marker, dash = t['accent'], '1.4', 'arrow-accent', ''
        elif kind == 'async':
            stroke, width, marker, dash = t['muted'], '1', 'arrow', ' stroke-dasharray="5,4"'
        else:
            stroke, width, marker, dash = t['muted'], '1.2', 'arrow', ''
        self.arrows.append('<path d="%s" fill="none" stroke="%s" stroke-width="%s"%s marker-end="url(#%s)"/>'
                           % (d, stroke, width, dash, marker))
        segs = path_segments(d)
        self.g_arrows.append(segs)
        self.g_accent += kind == 'accent'
        if label:
            w = int(round(len(label) * 0.62 * 8 + 0.06 * 8 * len(label))) + 10
            w += w % 2
            self.g_plates.append(((lx - w // 2, ly - 9, w, 12), segs, label))
            color = t['accent'] if kind == 'accent' else t['soft']
            self.labels.append(
                '<rect x="%d" y="%d" width="%d" height="12" rx="2" fill="%s"/>' % (lx - w // 2, ly - 9, w, t['paper'])
                + '<text x="%d" y="%d" fill="%s" font-size="8" font-family="%s" text-anchor="middle" letter-spacing="0.06em">%s</text>'
                % (lx, ly, color, MONO, esc(label)))

    def node(self, x, y, w, h, kind, tag, name, sub):
        t = self.t
        if kind == 'focal':
            fill, stroke, tagc = rgba(t['accent_rgb'], 0.10), t['accent'], t['accent']
        elif kind == 'backend':
            fill, stroke, tagc = t['card'], t['ink'], t['ink']
        elif kind == 'store':
            fill, stroke, tagc = rgba(t['ink_rgb'], 0.05), t['muted'], t['muted']
        elif kind == 'external':
            fill, stroke, tagc = rgba(t['ink_rgb'], 0.03), rgba(t['ink_rgb'], 0.32), t['soft']
        elif kind == 'input':
            fill, stroke, tagc = rgba(t['muted_rgb'], 0.10), t['soft'], t['soft']
        else:  # gate
            fill, stroke, tagc = rgba(t['accent_rgb'], 0.04), rgba(t['accent_rgb'], 0.55), t['accent']
        dash = ' stroke-dasharray="4,4"' if kind == 'gate' else ''
        tw = max(28, int(round(len(tag) * 0.62 * 7 + 0.08 * 7 * len(tag))) + 10)
        tw += tw % 2
        cx = x + w // 2
        self.g_nodes.append((x, y, w, h, name))
        self.g_accent += kind == 'focal'
        self.g_text.append((name, text_w(name, 12), sub, int(round(len(sub) * 0.62 * 9)), tw, w))
        self.nodes.append(
            '<rect x="%d" y="%d" width="%d" height="%d" rx="6" fill="%s"/>' % (x, y, w, h, t['paper'])
            + '<rect x="%d" y="%d" width="%d" height="%d" rx="6" fill="%s" stroke="%s" stroke-width="1"%s/>'
            % (x, y, w, h, fill, stroke, dash)
            + '<rect x="%d" y="%d" width="%d" height="12" rx="2" fill="transparent" stroke="%s" stroke-opacity="0.45" stroke-width="0.8"/>'
            % (x + 8, y + 6, tw, tagc)
            + '<text x="%d" y="%d" fill="%s" font-size="7" font-family="%s" text-anchor="middle" letter-spacing="0.08em">%s</text>'
            % (x + 8 + tw // 2, y + 15, tagc, MONO, esc(tag))
            + '<text x="%d" y="%d" fill="%s" font-size="12" font-weight="600" font-family="%s" text-anchor="middle">%s</text>'
            % (cx, y + h // 2 + 6, t['ink'], SANS, esc(name))
            + '<text x="%d" y="%d" fill="%s" font-size="9" font-family="%s" text-anchor="middle">%s</text>'
            % (cx, y + h // 2 + 21, t['muted'], MONO, esc(sub)))

    def callout(self, x, y, lines):
        t = self.t
        zh = self.lang == 'zh'
        fam, style = (SERIF_ZH, '') if zh else (SERIF_EN, ' font-style="italic"')
        for i, line in enumerate(lines):
            self.extra.append('<text x="%d" y="%d" fill="%s" font-size="14" font-family="%s"%s>%s</text>'
                              % (x, y + i * 22, t['muted'], fam, style, esc(line)))

    def legend(self, items):
        t = self.t
        y = self.h - 52
        out = ['<line x1="32" y1="%d" x2="%d" y2="%d" stroke="%s" stroke-width="0.8"/>'
               % (y - 12, W - 32, y - 12, rgba(t['ink_rgb'], 0.12))]
        x = 32
        for kind, text in items:
            if kind.startswith('line-'):
                k = kind[5:]
                stroke = t['accent'] if k == 'accent' else t['muted']
                dash = ' stroke-dasharray="5,4"' if k == 'async' else ''
                marker = 'arrow-accent' if k == 'accent' else 'arrow'
                out.append('<line x1="%d" y1="%d" x2="%d" y2="%d" stroke="%s" stroke-width="1.2"%s marker-end="url(#%s)"/>'
                           % (x, y + 6, x + 28, y + 6, stroke, dash, marker))
                x += 36
            else:
                fill, stroke, dash = {
                    'focal': (rgba(t['accent_rgb'], 0.10), t['accent'], ''),
                    'backend': (t['card'], t['ink'], ''),
                    'store': (rgba(t['ink_rgb'], 0.05), t['muted'], ''),
                    'external': (rgba(t['ink_rgb'], 0.03), rgba(t['ink_rgb'], 0.32), ''),
                    'input': (rgba(t['muted_rgb'], 0.10), t['soft'], ''),
                    'gate': (rgba(t['accent_rgb'], 0.04), rgba(t['accent_rgb'], 0.55), ' stroke-dasharray="3,2"'),
                }[kind]
                out.append('<rect x="%d" y="%d" width="16" height="12" rx="2" fill="%s" stroke="%s" stroke-width="1"%s/>'
                           % (x, y, fill, stroke, dash))
                x += 22
            fs = 12 if self.lang == 'zh' else 11
            out.append('<text x="%d" y="%d" fill="%s" font-size="%d" font-weight="500" font-family="%s">%s</text>'
                       % (x, y + 10, t['muted'], fs, SANS, esc(text)))
            x += text_w(text, fs, 0.56) + 24
        self.extra.extend(out)

    def render(self, slug, title, desc):
        t = self.t
        marker = ('<marker id="%s" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">'
                  '<polygon points="0 0, 8 3, 0 6" fill="%s"/></marker>')
        defs = '<defs>' + marker % ('arrow', t['muted']) + marker % ('arrow-accent', t['accent']) + '</defs>'
        body = ''.join(self.zones + self.arrows + self.labels + self.nodes + self.extra)
        return ('<svg viewBox="0 0 %d %d" width="%d" height="%d" xmlns="http://www.w3.org/2000/svg" role="img" '
                'aria-labelledby="%s-title %s-desc"><title id="%s-title">%s</title><desc id="%s-desc">%s</desc>%s'
                '<rect width="100%%" height="100%%" rx="8" fill="%s"/>%s</svg>'
                % (W, self.h, W, self.h, slug, slug, slug, esc(title), slug, esc(desc), defs, t['paper'], body))


def path_segments(d):
    """把本文件用到的 M / H / V / Q(直角转角)路径拆成线段;Q 的控制点就是转角,当作两条线段算。"""
    tok = d.replace(',', ' ').split()
    i, cur, segs = 0, None, []
    while i < len(tok):
        c = tok[i]
        if c == 'M':
            cur = (float(tok[i + 1]), float(tok[i + 2])); i += 3
        elif c == 'H':
            nxt = (float(tok[i + 1]), cur[1]); segs.append((cur, nxt)); cur = nxt; i += 2
        elif c == 'V':
            nxt = (cur[0], float(tok[i + 1])); segs.append((cur, nxt)); cur = nxt; i += 2
        elif c == 'Q':
            k = (float(tok[i + 1]), float(tok[i + 2])); nxt = (float(tok[i + 3]), float(tok[i + 4]))
            segs += [(cur, k), (k, nxt)]; cur = nxt; i += 5
        else:
            raise ValueError('不认识的路径命令 %r' % c)
    return segs


def _on_edge(pt, r):
    """pt 落在矩形 r 的哪条边上(离角 ≥ 8px 才算);不在边上回 None。"""
    x, y, w, h = r[:4]
    px, py = pt
    if px in (x, x + w) and y + 8 <= py <= y + h - 8:
        return ('L' if px == x else 'R', py)
    if py in (y, y + h) and x + 8 <= px <= x + w - 8:
        return ('T' if py == y else 'B', px)
    return None


def _seg_hits_rect(a, b, r, pad=0):
    x, y, w, h = r[:4]
    (x1, y1), (x2, y2) = a, b
    lo_x, hi_x, lo_y, hi_y = min(x1, x2), max(x1, x2), min(y1, y2), max(y1, y2)
    return lo_x < x + w - pad and hi_x > x + pad and lo_y < y + h - pad and hi_y > y + pad


def _rects_overlap(a, b):
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


def _seg_rect_gap(seg, r):
    (x1, y1), (x2, y2) = seg
    x, y, w, h = r
    dx = max(x - max(x1, x2), 0, min(x1, x2) - (x + w))
    dy = max(y - max(y1, y2), 0, min(y1, y2) - (y + h))
    return max(dx, dy) if (dx == 0 or dy == 0) else (dx * dx + dy * dy) ** 0.5


def check_geometry(svg, tag):
    """图示硬规则逐条机检(连线六条 + 网格 + 预算 + 字放得下)。返回问题清单。"""
    errs = []
    N, A = svg.g_nodes, svg.g_arrows
    if len(N) > 9: errs.append('节点 %d > 9' % len(N))
    if len(A) > 12: errs.append('连线 %d > 12' % len(A))
    if svg.g_accent > 2: errs.append('强调 %d > 2' % svg.g_accent)
    for n in N:
        if any(v % 4 for v in n[:4]): errs.append('%s 不在 4px 网格上' % n[4])
        if n[0] < 0 or n[1] < 0 or n[0] + n[2] > W or n[1] + n[3] > svg.h - 80: errs.append('%s 出界或离图例太近' % n[4])
    for i in range(len(N)):
        for j in range(i + 1, len(N)):
            if _rects_overlap(N[i], N[j]): errs.append('节点重叠:%s / %s' % (N[i][4], N[j][4]))
    ports = {}
    for k, segs in enumerate(A):
        for a, b in segs:
            if a[0] != b[0] and a[1] != b[1]: errs.append('连线 %d 有斜线 %s→%s' % (k, a, b))
        start, end = segs[0][0], segs[-1][1]
        src = [(n, _on_edge(start, n)) for n in N if _on_edge(start, n)]
        dst = [(n, _on_edge(end, n)) for n in N if _on_edge(end, n)]
        if len(src) != 1: errs.append('连线 %d 起点 %s 不在某个节点的边上(或离角 < 8px)' % (k, start))
        if len(dst) != 1: errs.append('连线 %d 终点 %s 不在某个节点的边上(或离角 < 8px)' % (k, end))
        ends = [x[0] for x in src + dst]
        for e in src + dst:
            ports.setdefault((e[0][4], e[1][0]), []).append(e[1][1])
        for n in N:
            if n in ends:
                continue
            for a, b in segs:
                if _seg_hits_rect(a, b, n): errs.append('连线 %d 穿过非端点节点 %s' % (k, n[4]))
    for key, pos in ports.items():
        pos = sorted(pos)
        for p, q in zip(pos, pos[1:]):
            if q - p < 12: errs.append('%s 的 %s 边上两个接点相距 %d < 12' % (key[0], key[1], q - p))
    for i in range(len(A)):
        for j in range(i + 1, len(A)):
            for a, b in A[i]:
                for c, d in A[j]:
                    if a[0] == b[0] == c[0] == d[0] and max(min(a[1], b[1]), min(c[1], d[1])) < min(max(a[1], b[1]), max(c[1], d[1])):
                        errs.append('连线 %d / %d 竖段重叠' % (i, j))
                    if a[1] == b[1] == c[1] == d[1] and max(min(a[0], b[0]), min(c[0], d[0])) < min(max(a[0], b[0]), max(c[0], d[0])):
                        errs.append('连线 %d / %d 横段重叠' % (i, j))
    for plate, segs, label in svg.g_plates:
        for n in N:
            if _rects_overlap(plate, n[:4]): errs.append('标签 %s 的底板压到节点 %s' % (label, n[4]))
        gap = min(_seg_rect_gap(sg, plate) for sg in segs)
        if not 6 <= gap <= 10: errs.append('标签 %s 离自己的线 %.0fpx(应 6–10)' % (label, gap))
        for k, other in enumerate(A):
            if other is segs:
                continue
            for a, b in other:
                if _seg_hits_rect(a, b, plate): errs.append('标签 %s 被连线 %d 穿过' % (label, k))
    for plate, label in svg.g_zone_plates:
        for k, segs in enumerate(A):
            for a, b in segs:
                if _seg_hits_rect(a, b, plate): errs.append('区域名 %s 被连线 %d 穿过' % (label, k))
        for p2, segs, l2 in svg.g_plates:
            if _rects_overlap(plate, p2): errs.append('区域名 %s 与标签 %s 相叠' % (label, l2))
    for name, nw, sub, sw, tw, w in svg.g_text:
        if nw > w - 16: errs.append('%s 名字放不下(%d > %d)' % (name, nw, w - 16))
        if sw > w - 16: errs.append('%s 副标放不下(%d > %d)' % (sub, sw, w - 16))
        # 类型标签占 y+6..y+18 一行;名字基线 y+h/2+6,字顶约在基线上 0.9em —— 两者竖向至少留 4px
        if (64 // 2 + 6) - 0.9 * 12 < 18 + 4: errs.append('%s 的名字顶到类型标签' % name)
    return ['[%s] %s' % (tag, e) for e in errs]


def text_w(s, size, latin=0.6):
    """宽字符记 1em,其余记 0.6em(放得下的检查用它)。
    区域名与图例的排布用 latin=0.56(系统无衬线体的拉丁字实测更窄,按 0.6 排间距会忽大忽小)。"""
    import unicodedata
    return int(round(sum(size if unicodedata.east_asian_width(ch) in 'WF' else size * latin for ch in s)))


# ── 图一:运行时架构 ──
RUNTIME = {
    'zh': dict(
        title='星阙 Horosa 运行时架构', desc='桌面外壳托管界面,界面经本机 Java 业务后端与 Python 计算引擎排盘;外部智能体经 MCP / REST 接入,更新从 GitHub Releases 差量下载。',
        zoneA='星阙 App', zoneB='本机服务(随安装包附带)',
        agent='外部智能体', gh='GitHub Releases', shell='原生外壳', ui='界面', java='业务后端', py='计算引擎', data='随包数据', ai='AI 模型接口',
        callout=['排盘与推运全在本机计算,', '断网也能用。'],
        legend=[('focal', '核心'), ('backend', '本机组件'), ('store', '数据'), ('external', '外部服务'), ('input', '外部调用方'),
                ('line-accent', '主计算路径'), ('line-call', '调用'), ('line-async', '下载更新')],
    ),
    'en': dict(
        title='Horosa runtime architecture', desc='A native shell hosts the interface, which computes charts through a local Java backend and Python engine; external agents connect over MCP / REST, and updates arrive as differential downloads from GitHub Releases.',
        zoneA='Horosa app', zoneB='Local services (bundled)',
        agent='External agents', gh='GitHub Releases', shell='Native shell', ui='Interface', java='Backend', py='Compute engine', data='Bundled data', ai='AI model APIs',
        callout=['Every chart and progression is computed', 'on this PC — works offline.'],
        legend=[('focal', 'Core'), ('backend', 'Local part'), ('store', 'Data'), ('external', 'External'), ('input', 'Caller'),
                ('line-accent', 'Compute path'), ('line-call', 'Call'), ('line-async', 'Update')],
    ),
}


def draw_runtime(theme, lang):
    L = RUNTIME[lang]
    s = Svg(theme, lang, RUNTIME_H)
    # 区域(先画)
    s.zone(240, 144, 448, 128, L['zoneA'])
    s.zone(240, 312, 688, 128, L['zoneB'], at=704)
    # 连线
    s.arrow('M 344,104 V 176', 'async', 'Ed25519', 378, 128)                       # GitHub → 外壳
    s.arrow('M 176,208 H 256', 'call', 'MCP · REST', 216, 198)                     # 智能体 → 外壳
    s.arrow('M 432,208 H 496', 'call', 'IPC', 464, 198)                            # 外壳 → 界面
    s.arrow('M 552,240 V 280 Q 552,288 544,288 H 352 Q 344,288 344,296 V 344', 'call', 'RSA · :9999', 448, 278)  # 界面 → Java
    s.arrow('M 616,240 V 344', 'call')                                              # 界面 → Python(术数引擎直连)
    s.arrow('M 432,376 H 496', 'accent', ':8899', 464, 366)                         # Java → Python
    s.arrow('M 672,376 H 736', 'call')                                              # Python → 数据
    s.arrow('M 256,376 H 208', 'call', 'HTTPS', 232, 366)                           # Java → AI
    # 节点(后画)
    s.node(256, 40, 176, 64, 'external', 'EXT', L['gh'], 'latest.yml · installer')
    s.node(32, 176, 144, 64, 'input', 'EXT', L['agent'], 'Claude · Cursor · Codex')
    s.node(256, 176, 176, 64, 'backend', 'NODE', L['shell'], 'Electron')
    s.node(496, 176, 176, 64, 'backend', 'WEB', L['ui'], 'React 17 · UMI 3')
    s.node(256, 344, 176, 64, 'backend', 'API', L['java'], 'Java 17 · Spring Boot')
    s.node(496, 344, 176, 64, 'focal', 'CORE', L['py'], 'Python · Swiss Ephemeris')
    s.node(736, 344, 176, 64, 'store', 'DATA', L['data'], 'ephemeris · classics')
    s.node(32, 344, 176, 64, 'external', 'EXT', L['ai'], 'Anthropic · OpenAI · Gemini')
    s.callout(496, 64, L['callout'])
    s.legend(L['legend'])
    return s, s.render('horosa-runtime-%s' % lang, L['title'], L['desc'])


# ── 图二:从源码到更新 ──
PIPELINE = {
    'zh': dict(
        title='星阙 Horosa 从源码到更新', desc='三块源码过发布自检后打成离线安装包、差量索引与更新签名,发到 GitHub Releases;App 内更新只下载变了的数据块,验签通过才安装。',
        zoneS='源码', zoneR='发布', zoneM='你的电脑',
        fe='前端', be='业务后端', py='计算引擎', gate='发布自检', pkg='安装包', comp='差量索引', gh='GitHub Releases', upd='App 内更新',
        callout=['验签不通过就不安装;', '差量下载不成时自动改下完整安装包。'],
        legend=[('focal', '用户端'), ('input', '源码'), ('gate', '闸门'), ('backend', '发布产物'), ('external', '发布平台'),
                ('line-accent', '增量更新'), ('line-call', '构建 / 上传')],
    ),
    'en': dict(
        title='Horosa from source to update', desc='Three source trees pass the release gate, then ship as an offline installer plus a block map and an update signature on GitHub Releases; the in-app updater downloads only changed blocks and installs only after the signature verifies.',
        zoneS='Source', zoneR='Release', zoneM='Your PC',
        fe='Frontend', be='Backend', py='Compute engine', gate='Release gate', pkg='Installer', comp='Block map', gh='GitHub Releases', upd='In-app updater',
        callout=['An update is installed only after its signature verifies;', 'if the differential download fails, the full installer is fetched.'],
        legend=[('focal', 'On your PC'), ('input', 'Source'), ('gate', 'Gate'), ('backend', 'Release artifact'), ('external', 'Host'),
                ('line-accent', 'Incremental update'), ('line-call', 'Build / upload')],
    ),
}


def draw_pipeline(theme, lang):
    L = PIPELINE[lang]
    s = Svg(theme, lang, PIPELINE_H)
    s.zone(24, 40, 200, 288, L['zoneS'])
    s.zone(248, 56, 448, 256, L['zoneR'])
    s.zone(712, 344, 224, 128, L['zoneM'])
    # 源码 → 自检(右缘三点扇入)
    s.arrow('M 208,96 H 232 Q 240,96 240,104 V 160 Q 240,168 248,168 H 272', 'call')
    s.arrow('M 208,184 H 272', 'call')
    s.arrow('M 208,272 H 232 Q 240,272 240,264 V 208 Q 240,200 248,200 H 272', 'call')
    # 自检 → 安装包 / 增量部件
    s.arrow('M 432,168 H 448 Q 456,168 456,160 V 128 Q 456,120 464,120 H 496', 'call')
    s.arrow('M 432,200 H 448 Q 456,200 456,208 V 240 Q 456,248 464,248 H 496', 'call')
    # 安装包 / 增量部件 → GitHub Releases
    s.arrow('M 672,120 H 696 Q 704,120 704,128 V 160 Q 704,168 712,168 H 736', 'call')
    s.arrow('M 672,248 H 696 Q 704,248 704,240 V 208 Q 704,200 712,200 H 736', 'call')
    # Releases → App 内更新
    s.arrow('M 824,216 V 376', 'accent', 'CHANGED ONLY', 872, 298)
    # 节点
    s.node(48, 64, 160, 64, 'input', 'SRC', L['fe'], 'astrostudyui')
    s.node(48, 152, 160, 64, 'input', 'SRC', L['be'], 'astrostudysrv')
    s.node(48, 240, 160, 64, 'input', 'SRC', L['py'], 'astropy')
    s.node(272, 152, 160, 64, 'gate', 'GATE', L['gate'], 'tests · preflight')
    s.node(496, 88, 176, 64, 'backend', 'EXE', L['pkg'], 'Setup.exe · NSIS')
    s.node(496, 216, 176, 64, 'backend', 'DIFF', L['comp'], 'blockmap · Ed25519')
    s.node(736, 152, 176, 64, 'external', 'EXT', L['gh'], 'latest.yml · assets')
    s.node(736, 376, 176, 64, 'focal', 'APP', L['upd'], 'verify · install · relaunch')
    s.callout(48, 392, L['callout'])
    s.legend(L['legend'])
    return s, s.render('horosa-pipeline-%s' % lang, L['title'], L['desc'])


def page(svg, title):
    return ('<!DOCTYPE html><html lang="zh"><head><meta charset="UTF-8"><title>%s</title>'
            '<style>*{margin:0;padding:0}html,body{background:transparent}svg{display:block}</style></head>'
            '<body>%s</body></html>' % (esc(title), svg))


DIAGRAMS = [('runtime', draw_runtime, RUNTIME, RUNTIME_H), ('pipeline', draw_pipeline, PIPELINE, PIPELINE_H)]


def write_html(out):
    out = pathlib.Path(out)
    out.mkdir(parents=True, exist_ok=True)
    files, errs = [], []
    for key, fn, spec, height in DIAGRAMS:
        for lang in ('zh', 'en'):
            for theme in ('light', 'dark'):
                obj, svg = fn(theme, lang)
                errs += check_geometry(obj, '%s-%s-%s' % (key, lang, theme))
                f = out / ('architecture-%s-%s-%s.html' % (key, lang, theme))
                f.write_text(page(svg, spec[lang]['title']), encoding='utf-8')
                files.append((f, height))
    if errs:
        sys.exit('版面检查不过:\n  ' + '\n  '.join(errs))
    return files


def render_png(files, dest):
    chrome = os.environ.get('CHROME', r'C:\Program Files\Google\Chrome\Application\chrome.exe')
    for f, height in files:
        png = pathlib.Path(dest) / (f.stem + '.png')
        subprocess.run([chrome, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2',
                        '--default-background-color=00000000', '--window-size=%d,%d' % (W, height),
                        '--allow-file-access-from-files', '--virtual-time-budget=1000',
                        '--screenshot=%s' % png, f.as_uri()], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        print('rendered', png.name)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--html', help='只把 HTML 写到这个目录')
    a = ap.parse_args()
    check_contrast()
    if a.html:
        for f, _ in write_html(a.html):
            print(f)
        return
    here = pathlib.Path(__file__).resolve().parent
    with tempfile.TemporaryDirectory() as tmp:
        render_png(write_html(tmp), here.parent)


if __name__ == '__main__':
    main()
