# -*- coding: utf-8 -*-
"""印度盘挂载齿轮的选项语义证:挂载分盘 / 附加分盘(Varga)、大运体系、大运起点、年长、交点、Chara Kāraka。

每档都按前端无头请求同形的请求体,在本进程直接调印占服务入口(webindiasrv.IndiaAstroSrv.chart),读回包判:
  · 分盘 D-N:回包各星所落星座 = 按 BPHS 分盘规则(本文件另写一份,D9 / D27 用「自白羊连续数」的等价式)由本命黄经推出的星座;
    标签 D 号 = 引擎分盘表 D 号,标签所注类象与 BPHS 各分盘主事一致;
  · 大运体系:各体系主星序与年数 = BPHS 原表(本文件手录),起运主星按 BPHS 数宿规则另算,首运余年 = 宿内余比 × 年数;
  · 大运起点:起运黄经 = 所选点(七曜 / 交点 / 上升直接取本命盘;日基五副星按 BPHS 偏移链、特殊上升按日出起算的
    ghaṭī 推进、Gulika / Maandi 按昼夜八分段土曜段的段中 / 段首上升,均在本文件另算),起运主星 = 该点所在宿的宿主;
  · 年长:每段大运天数 = 年数 × 所选年长;五档标签数值按定义复核(儒略 365¼、格里 365 + 97/400、回归年 / 恒星年由星历实测);
  · 交点:平 / 真 = 星历平交点 / 真交点减同一岁差;Chara Kāraka 7 / 8 = 七曜按座内度降序 / 另加罗睺(30° − 座内度)。
齿轮值经挂载合并 → 请求体同名键见 jest:westernChartOptionSemanticsIndia.test.js。
"""
import json
import math
import os
import re
from datetime import datetime

import cherrypy
import pytest
import swisseph

import websrv.webindiasrv as W
from astrostudy.india.varga import VARGA_DEFINITIONS, varga_position

HERE = os.path.dirname(os.path.abspath(__file__))
UI_SRC = os.path.abspath(os.path.join(HERE, '..', '..', 'astrostudyui', 'src'))
INDIA_OPTIONS = os.path.join(UI_SRC, 'constants', 'AstroConst', 'indiaOptions.js')

# 与前端 indiaChart/request.js fieldsToParams 同形(D1、Lahiri、整宫)
REQ = dict(date='1975/02/10', time='21:15:00', zone='-08:00', lat='47n36', lon='122w20', gpsLat=47.6, gpsLon=-122.3333,
           ad=1, hsys=0, indiaHsys=0, indiaAyanamsa='lahiri', ayanamsa='lahiri', siderealMode='lahiri', zodiacal=1,
           tradition=0, predictive=0, transitDate='2026/01/01', tajakaYear=2026)
GEO_LAT, GEO_LON = 47 + 36 / 60.0, -(122 + 20 / 60.0)
JD = swisseph.julday(1975, 2, 11, 5.25)
NAK = 360.0 / 27.0
VIM_LORDS = ('Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury')       # 宿主:自 Aśvinī 起循环
VIM_YEARS = {'Ketu': 7, 'Venus': 20, 'Sun': 6, 'Moon': 10, 'Mars': 7, 'Rahu': 18, 'Jupiter': 16, 'Saturn': 19, 'Mercury': 17}


def chart(**extra):
    cherrypy.request.json = dict(REQ, **extra)
    return json.loads(W.IndiaAstroSrv().chart())


def gap(a, b):
    return abs((a - b + 180.0) % 360.0 - 180.0)


def iso(text):
    return datetime.fromisoformat(text)


D1 = chart()
D1_LON = {o['id']: o['lon'] for o in D1['chart']['objects']}
AYAN = D1['params']['ayanamsaValue']


def nak_of(lon):
    i = int((lon % 360.0) // NAK)
    return i, 1.0 - ((lon % 360.0) - i * NAK) / NAK          # 0 起宿序、宿内余比


def _read(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


# ---------------------------------------------------------------- 分盘 Varga

def frontend_vargas():
    src = _read(INDIA_OPTIONS)
    block = src[src.index('export const INDIA_MOUNT_VARGA_OPTIONS'):src.index('export function indiaMountVargaLabel')]
    return [(int(v), label) for v, label in re.findall(r"\{\s*value:\s*(\d+),\s*label:\s*'([^']+)'\s*\}", block)]


# BPHS 各分盘主事(标签类象)
VARGA_MATTER = {1: '命盘', 2: '财', 3: '兄', 4: '资', 7: '子', 9: '合作', 10: '事业', 12: '父', 16: '座驾', 20: '灵',
                24: '教育', 27: '生命', 30: '厄', 40: '母', 45: '父', 60: '业'}


def bphs_varga_sign(lon, n):
    """BPHS 分盘规则(0 = 白羊)。奇座 = 白羊 / 双子 / 狮子…;动 / 定 / 变 = 座序模 3。"""
    lon %= 360.0
    s, d = int(lon // 30) % 12, lon % 30.0
    odd = s % 2 == 0
    k = min(int(d / (30.0 / n) + 1e-9), n - 1)
    kind = s % 3                                   # 0 动 · 1 定 · 2 变
    if n == 1:
        return s
    if n == 2:                                     # Horā:奇座先日(狮子)后月(巨蟹),偶座反之
        return (4 if d < 15 else 3) if odd else (3 if d < 15 else 4)
    if n == 3:                                     # 本座 / 第 5 座 / 第 9 座
        return (s + 4 * k) % 12
    if n == 4:                                     # 本座 / 第 4 / 7 / 10 座
        return (s + 3 * k) % 12
    if n == 7:                                     # 奇座自本座、偶座自第 7 座
        return (s + (0 if odd else 6) + k) % 12
    if n == 9:                                     # 等价:全周 108 段自白羊连续数
        return int(lon / (30.0 / 9.0) + 1e-9) % 12
    if n == 10:                                    # 奇座自本座、偶座自第 9 座
        return (s + (0 if odd else 8) + k) % 12
    if n == 12:
        return (s + k) % 12
    if n in (16, 45):                              # 动自白羊、定自狮子、变自射手
        return ((0, 4, 8)[kind] + k) % 12
    if n == 20:                                    # 动自白羊、定自射手、变自狮子
        return ((0, 8, 4)[kind] + k) % 12
    if n == 24:                                    # 奇座自狮子、偶座自巨蟹
        return ((4 if odd else 3) + k) % 12
    if n == 27:                                    # 等价:全周 324 段自白羊连续数(火自白羊、土自巨蟹、风自天秤、水自摩羯)
        return int(lon / (30.0 / 27.0) + 1e-9) % 12
    if n == 30:                                    # 奇座 火5 土5 木8 水7 金5;偶座 金5 水7 木8 土5 火5
        bands = ((5, 0), (10, 10), (18, 8), (25, 2), (30, 6)) if odd else ((5, 1), (12, 5), (20, 11), (25, 9), (30, 7))
        return next(sign for end, sign in bands if d < end)
    if n == 40:                                    # 奇座自白羊、偶座自天秤
        return ((0 if odd else 6) + k) % 12
    if n == 60:
        return (s + k) % 12
    raise AssertionError(n)


SIGNS = ('Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces')
BODIES = ('Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'North Node', 'South Node', 'Asc')


def test_varga_table_is_the_engine_table_with_bphs_matters():
    fe = frontend_vargas()
    assert [n for n, _ in fe] == [1, 2, 3, 4, 7, 9, 10, 12, 16, 20, 24, 27, 30, 40, 45, 60]
    for n, label in fe:
        assert n in VARGA_DEFINITIONS and label.startswith(f'D{n} ') and VARGA_DEFINITIONS[n]['label'].startswith(f'D{n} ')
        assert VARGA_MATTER[n] in label, f'D{n} 标签 {label!r} 与 BPHS 主事不符'


@pytest.mark.parametrize('n', [1, 2, 3, 4, 7, 9, 10, 12, 16, 20, 24, 27, 30, 40, 45, 60])
def test_varga_chartnum_places_every_body_by_the_bphs_rule(n):
    result = chart(chartnum=n)
    assert result['params']['chartnum'] == n and result['params']['varga']['chartnum'] == n
    got = {o['id']: o for o in result['chart']['objects']}
    for body in BODIES:
        expected = bphs_varga_sign(D1_LON[body], n)
        assert got[body]['sign'] == SIGNS[expected], f'D{n} {body}:本命 {D1_LON[body]:.3f}° 应落 {SIGNS[expected]}'
    # 全周扫:避开段界的 1 万个黄经,引擎分盘函数与 BPHS 规则逐点同座
    for i in range(10000):
        lon = (i * 0.036 + 0.0123) % 360.0
        assert int(varga_position(lon, n) // 30) % 12 == bphs_varga_sign(lon, n), (n, lon)


def test_varga_navamsa_vargottama_ranges_are_the_classical_ones():
    """D9 同座(vargottama):动座首 3°20′、定座中 13°20′–16°40′、变座末 26°40′–30°。"""
    for s in range(12):
        lo, hi = ((0.0, 10 / 3.0), (40 / 3.0, 50 / 3.0), (80 / 3.0, 30.0))[s % 3]
        for d in (lo + 0.01, (lo + hi) / 2.0, hi - 0.01):
            assert int(varga_position(s * 30 + d, 9) // 30) == s
        for d in (lo - 0.5, hi + 0.5):
            if 0.0 <= d < 30.0:
                assert int(varga_position(s * 30 + d, 9) // 30) != s


# ---------------------------------------------------------------- 大运体系

# BPHS 原表:(主星序, 各主年数, 起运规则);起运规则 = 函数(本命宿 1 起序) → 首主在序中的位置
def _count_from(start, n):
    return lambda j: (j - start) % n


CONDITIONAL_BPHS = {
    'shodashottari': ((('Sun', 11), ('Mars', 12), ('Jupiter', 13), ('Saturn', 14), ('Ketu', 15), ('Moon', 16), ('Mercury', 17), ('Venus', 18)), 116, _count_from(8, 8)),
    'dvadashottari': ((('Sun', 7), ('Jupiter', 9), ('Ketu', 11), ('Mercury', 13), ('Rahu', 15), ('Mars', 17), ('Saturn', 19), ('Moon', 21)), 112, lambda j: (27 - j) % 8),
    'panchottari': ((('Sun', 12), ('Mercury', 13), ('Saturn', 14), ('Mars', 15), ('Venus', 16), ('Moon', 17), ('Jupiter', 18)), 105, _count_from(17, 7)),
    'shatabdika': ((('Sun', 5), ('Moon', 5), ('Venus', 10), ('Mercury', 10), ('Jupiter', 20), ('Mars', 20), ('Saturn', 30)), 100, _count_from(27, 7)),
    'chaturashitiSama': ((('Sun', 12), ('Moon', 12), ('Mars', 12), ('Mercury', 12), ('Jupiter', 12), ('Venus', 12), ('Saturn', 12)), 84, _count_from(15, 7)),
    'dwisaptatiSama': ((('Sun', 9), ('Moon', 9), ('Mars', 9), ('Mercury', 9), ('Jupiter', 9), ('Venus', 9), ('Saturn', 9), ('Rahu', 9)), 72, _count_from(19, 8)),
    'shashtihayani': ((('Jupiter', 10), ('Sun', 10), ('Mars', 10), ('Moon', 6), ('Mercury', 6), ('Venus', 6), ('Saturn', 6), ('Rahu', 6)), 60, None),
    'shattrimshaSama': ((('Moon', 1), ('Sun', 2), ('Jupiter', 3), ('Mars', 4), ('Mercury', 5), ('Saturn', 6), ('Venus', 7), ('Rahu', 8)), 36, _count_from(22, 8)),
}
YOGINI_BPHS = (('Moon', 1), ('Sun', 2), ('Jupiter', 3), ('Mars', 4), ('Mercury', 5), ('Saturn', 6), ('Venus', 7), ('Rahu', 8))
ASHTOTTARI_BPHS = (('Sun', 6), ('Moon', 15), ('Mars', 8), ('Mercury', 17), ('Saturn', 10), ('Jupiter', 19), ('Rahu', 12), ('Venus', 21))
# Ārdrādi:自 Ārdrā 起 28 宿(含 Abhijit)按 4 / 3 / 4 / 3 … 分给上表八主
ASHTOTTARI_GROUPS = ((6, 7, 8, 9), (10, 11, 12), (13, 14, 15, 16), (17, 18, 19), (20, 21, 22), (23, 24, 25), (26, 27, 1, 2), (3, 4, 5))


def _key(lord):
    return lord['key'] if isinstance(lord, dict) else lord


MOON_NAK, MOON_REMAIN = nak_of(D1_LON['Moon'])            # 本盘月在 Dhaniṣṭhā(第 23 宿)


def _rotation(table, first_index, count):
    return [table[(first_index + i) % len(table)][0] for i in range(count)]


def test_dasha_system_vimshottari_follows_the_bphs_table():
    v = chart(dashaSystem='vimshottari')['jyotish']['dasha']['vimshottari']
    first = VIM_LORDS[MOON_NAK % 9]
    assert _key(v['firstLord']) == first
    seq = [_key(m['lord']) for m in v['mahadashas']]
    start = VIM_LORDS.index(first)
    assert seq[:9] == [VIM_LORDS[(start + i) % 9] for i in range(9)]
    assert [m['years'] for m in v['mahadashas'][:9]] == [VIM_YEARS[k] for k in seq[:9]]
    assert sum(VIM_YEARS.values()) == 120
    assert abs(v['firstBalanceYears'] - VIM_YEARS[first] * MOON_REMAIN) < 1e-6
    assert 'antardashas' in v['mahadashas'][0], '选中的体系要展开到中运'


def test_dasha_system_tribhagi_is_vimshottari_divided_by_three():
    v = chart(dashaSystem='tribhagi')['jyotish']['dasha']['tribhagi']
    first = VIM_LORDS[MOON_NAK % 9]
    assert _key(v['firstLord']) == first
    rows = v['mahadashas']
    start = VIM_LORDS.index(first)
    for i, m in enumerate(rows[:27]):
        lord = VIM_LORDS[(start + i) % 9]
        assert _key(m['lord']) == lord and abs(m['years'] - VIM_YEARS[lord] / 3.0) < 1e-9
    assert abs(sum(VIM_YEARS[VIM_LORDS[(start + i) % 9]] / 3.0 for i in range(27)) - 120.0) < 1e-9   # 三遍 × 40 年
    assert abs(v['firstBalanceYears'] - VIM_YEARS[first] / 3.0 * MOON_REMAIN) < 1e-6


def test_dasha_system_yogini_follows_the_bphs_table():
    v = chart(dashaSystem='yogini')['jyotish']['dasha']['yogini']
    first_index = (MOON_NAK + 1 + 3) % 8 - 1                # 本命宿序 + 3,除 8 取余:1 Maṅgalā … 0 = 8 Saṅkaṭā
    first = YOGINI_BPHS[first_index]
    assert _key(v['firstLord']) == first[0] and v['totalYears'] == 36 == sum(y for _, y in YOGINI_BPHS)
    seq = [_key(m['lord']) for m in v['mahadashas']]
    assert seq[:8] == _rotation(YOGINI_BPHS, first_index, 8)
    assert abs(v['firstBalanceYears'] - first[1] * MOON_REMAIN) < 1e-6


def test_dasha_system_ashtottari_follows_the_bphs_table():
    v = chart(dashaSystem='ashtottari')['jyotish']['dasha']['ashtottari']
    group = next(i for i, g in enumerate(ASHTOTTARI_GROUPS) if MOON_NAK + 1 in g)
    assert _key(v['firstLord']) == ASHTOTTARI_BPHS[group][0] and v['totalYears'] == 108 == sum(y for _, y in ASHTOTTARI_BPHS)
    seq = [(_key(m['lord']), m['years']) for m in v['mahadashas'][:8]]
    assert [s for s, _ in seq] == _rotation(ASHTOTTARI_BPHS, group, 8)
    assert [y for _, y in seq] == [dict(ASHTOTTARI_BPHS)[s] for s, _ in seq]


@pytest.mark.parametrize('system', sorted(CONDITIONAL_BPHS))
def test_dasha_system_conditional_follows_the_bphs_table(system):
    lords, total, seed = CONDITIONAL_BPHS[system]
    block = chart(dashaSystem=system)['jyotish']['extendedDashas']['conditional'][system]
    assert block['totalYears'] == total == sum(y for _, y in lords)
    assert [(_key(x), x['years']) for x in block['lords']] == list(lords)
    first = _key(block['firstLord'])
    if seed is not None:
        assert first == lords[seed(MOON_NAK + 1)][0], f'{system} 起运主星应按 BPHS 数宿规则'
    start = [k for k, _ in lords].index(first)
    rows = block['mahadashas']
    assert [_key(m['lord']) for m in rows] == _rotation(lords, start, len(lords))
    assert abs(rows[0]['years'] - dict(lords)[first] * MOON_REMAIN) < 1e-6        # 首运余年 = 宿内余比 × 年数
    assert all(m['years'] == dict(lords)[_key(m['lord'])] for m in rows[1:])


SIGN_LORD = {'Aries': 'Mars', 'Taurus': 'Venus', 'Gemini': 'Mercury', 'Cancer': 'Moon', 'Leo': 'Sun', 'Virgo': 'Mercury', 'Libra': 'Venus',
             'Scorpio': 'Mars', 'Sagittarius': 'Jupiter', 'Capricorn': 'Saturn', 'Aquarius': 'Saturn', 'Pisces': 'Jupiter'}
EXALT = {'Sun': 'Aries', 'Moon': 'Taurus', 'Mars': 'Capricorn', 'Mercury': 'Virgo', 'Jupiter': 'Cancer', 'Venus': 'Pisces', 'Saturn': 'Libra'}
DEBIL = {p: SIGNS[(SIGNS.index(s) + 6) % 12] for p, s in EXALT.items()}


def test_dasha_system_chara_counts_signs_from_the_lagna_to_each_lord():
    result = chart(dashaSystem='chara')
    ch = result['jyotish']['extendedDashas']['chara']
    planet_sign = {o['id']: o['sign'] for o in D1['chart']['objects']}
    lagna = planet_sign['Asc']
    direction = 1 if SIGNS.index(lagna) % 2 == 0 else -1          # 缺省口径:上升奇座顺行、偶座逆行
    assert ch['seed'] == lagna and ch['direction'] == ('forward' if direction == 1 else 'reverse')
    assert ch['order'] == [SIGNS[(SIGNS.index(lagna) + direction * i) % 12] for i in range(12)]
    for m in ch['mahadashas']:
        sign = m['rasi']
        lord = SIGN_LORD[sign]
        node = {'Scorpio': 'South Node', 'Aquarius': 'North Node'}.get(sign)
        if node:                                                    # 双主:一在本座一在外取在外者,同在 / 都不在取传统主
            in_trad, in_node = planet_sign.get(lord) == sign, planet_sign.get(node) == sign
            if in_trad and not in_node:
                lord = node
        at = planet_sign[lord]
        step = 1 if SIGNS.index(sign) % 2 == 0 else -1              # 奇座顺数、偶座逆数到主星所在座,减一为年
        years = ((SIGNS.index(at) - SIGNS.index(sign)) * step) % 12
        years = years or 12
        if EXALT.get(lord) == at:
            years += 1
        elif DEBIL.get(lord) == at:
            years -= 1
        assert m['years'] == max(1, min(12, years)), sign


# ---------------------------------------------------------------- 年长

@pytest.mark.parametrize('days', [365.25, 365.2425, 360.0, 365.2422, 365.2563])
def test_dasha_year_length_scales_every_period(days):
    extra = {} if days == 365.25 else {'dashaYearLength': days}       # 缺省档前端不下发,引擎缺省即 365.25
    j = chart(**extra)['jyotish']
    v = j['dasha']['vimshottari']
    assert v['yearLengthDays'] == days
    for m in v['mahadashas']:
        span = (iso(m['endIso']) - iso(m['startIso'])).total_seconds() / 86400.0
        assert abs(span - m['years'] * days) < 1e-4, m['lord']
    y = j['dasha']['yogini']
    for m in y['mahadashas'][:8]:
        assert abs((iso(m['endIso']) - iso(m['startIso'])).total_seconds() / 86400.0 - m['years'] * days) < 1e-4
    assert j['extendedDashas']['conditional']['shodashottari']['yearLengthDays'] == days


def test_dasha_year_length_labels_carry_the_defined_lengths():
    labels = dict((float(v), l) for v, l in re.findall(r"\{\s*value:\s*([\d.]+),\s*label:\s*'([^']+)'\s*\}",
                  _read(INDIA_OPTIONS).split('export const INDIA_DASHA_YEAR_OPTIONS')[1].split('];')[0]))
    assert set(labels) == {365.25, 365.2425, 360.0, 365.2422, 365.2563}
    assert '儒略' in labels[365 + 1 / 4] and '格里' in labels[365 + 97 / 400] and 'Savana' in labels[360.0]
    # 回归年:相邻两次春分的间隔;恒星年:太阳回到同一恒星黄经的间隔(星历实测)
    e1 = swisseph.solcross_ut(0.0, swisseph.julday(2000, 3, 1, 0.0))
    e2 = swisseph.solcross_ut(0.0, swisseph.julday(2010, 3, 1, 0.0))
    assert '回归' in labels[365.2422] and abs((e2 - e1) / 10.0 - 365.2422) < 2e-3
    swisseph.set_sid_mode(swisseph.SIDM_LAHIRI)
    s1 = swisseph.solcross_ut(10.0, swisseph.julday(2000, 3, 1, 0.0), swisseph.FLG_SIDEREAL)
    s2 = swisseph.solcross_ut(10.0, swisseph.julday(2010, 3, 1, 0.0), swisseph.FLG_SIDEREAL)
    swisseph.set_sid_mode(swisseph.SIDM_FAGAN_BRADLEY)
    assert '恒星' in labels[365.2563] and abs((s2 - s1) / 10.0 - 365.2563) < 2e-3


# ---------------------------------------------------------------- 大运起点

def _sunrise_before(jd):
    return swisseph.rise_trans(jd - 1.0, swisseph.SUN, swisseph.CALC_RISE, (GEO_LON, GEO_LAT, 0.0))[1][0]


def _sun_sid(jd):
    return swisseph.calc_ut(jd, swisseph.SUN, swisseph.FLG_SWIEPH)[0][0] - AYAN


def _asc_sid(jd):
    return (swisseph.houses_ex(jd, GEO_LAT, GEO_LON, b'W')[1][0] - AYAN) % 360.0


def _expected_seed_lons():
    sun = D1_LON['Sun']
    dhuma = (sun + 133 + 20 / 60.0) % 360.0                        # BPHS:Dhūma = 日 + 133°20′,其后链式
    vyatipata = (360.0 - dhuma) % 360.0
    parivesha = (vyatipata + 180.0) % 360.0
    indrachapa = (360.0 - parivesha) % 360.0
    upaketu = (indrachapa + 16 + 40 / 60.0) % 360.0
    sr = _sunrise_before(JD)
    ghatis = (JD - sr) * 1440.0 / 24.0                            # 1 ghaṭī = 24 分
    s0 = _sun_sid(sr) % 360.0
    moon = D1_LON['Moon']
    # Gulika / Maandi:夜生(日没 → 次日出八等分);周一夜首段 = 自月起第 5 曜(金),土为第 2 段
    ss = swisseph.rise_trans(sr, swisseph.SUN, swisseph.CALC_SET, (GEO_LON, GEO_LAT, 0.0))[1][0]
    nsr = swisseph.rise_trans(ss, swisseph.SUN, swisseph.CALC_RISE, (GEO_LON, GEO_LAT, 0.0))[1][0]
    assert ss < JD < nsr
    night = ['Venus', 'Saturn', 'Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', None]
    seg = night.index('Saturn')
    span = nsr - ss
    return {
        'sun': sun, 'mars': D1_LON['Mars'], 'mercury': D1_LON['Mercury'], 'jupiter': D1_LON['Jupiter'], 'venus': D1_LON['Venus'],
        'saturn': D1_LON['Saturn'], 'rahu': D1_LON['North Node'], 'ketu': D1_LON['South Node'], 'asc': D1_LON['Asc'], 'moon': moon,
        'dhuma': dhuma, 'vyatipata': vyatipata, 'parivesha': parivesha, 'indrachapa': indrachapa, 'upaketu': upaketu,
        'bhavaLagna': (s0 + ghatis / 5.0 * 30.0) % 360.0,          # 每 5 ghaṭī 一座
        'horaLagna': (s0 + ghatis / 2.5 * 30.0) % 360.0,           # 每 2.5 ghaṭī 一座
        'ghatikaLagna': (s0 + ghatis * 30.0) % 360.0,              # 每 ghaṭī 一座
        'sreeLagna': (D1_LON['Asc'] + ((moon % NAK) / NAK) * 360.0) % 360.0,   # 上升 + 月在本宿进度 × 360°
        'gulika': _asc_sid(ss + (seg + 0.5) / 8.0 * span),          # 土段段中升起的上升点
        'maandi': _asc_sid(ss + seg / 8.0 * span),                  # 土段段首升起的上升点
    }


SEED_TOL = {'bhavaLagna': 0.05, 'horaLagna': 0.1, 'ghatikaLagna': 0.25, 'gulika': 0.25, 'maandi': 0.25}
SEEDS = ['moon', 'sun', 'mars', 'mercury', 'jupiter', 'venus', 'saturn', 'rahu', 'ketu', 'asc', 'bhavaLagna', 'horaLagna',
         'ghatikaLagna', 'sreeLagna', 'gulika', 'maandi', 'dhuma', 'vyatipata', 'parivesha', 'indrachapa', 'upaketu']


@pytest.mark.parametrize('seed', SEEDS)
def test_dasha_seed_starts_the_dasha_from_the_chosen_point(seed):
    expected = _expected_seed_lons()[seed]
    extra = {} if seed == 'moon' else {'dashaSeed': seed}              # 缺省档前端不下发,引擎缺省即月亮
    v = chart(**extra)['jyotish']['dasha']['vimshottari']
    assert gap(v['moonLongitude'], expected) < SEED_TOL.get(seed, 1e-3), f'{seed}:起运点 {v["moonLongitude"]:.4f}° ≠ 另算 {expected:.4f}°'
    i, remain = nak_of(v['moonLongitude'])
    assert int((expected % 360.0) // NAK) == i, f'{seed} 另算点与起运点不在同一宿'
    first = VIM_LORDS[i % 9]
    assert _key(v['firstLord']) == first
    assert abs(v['firstBalanceYears'] - VIM_YEARS[first] * remain) < 1e-6


# ---------------------------------------------------------------- 交点 / Chara Kāraka

@pytest.mark.parametrize('node_type, body', [('mean', swisseph.MEAN_NODE), ('true', swisseph.TRUE_NODE)])
def test_node_type_takes_the_mean_or_true_node(node_type, body):
    result = chart(**({} if node_type == 'mean' else {'nodeType': 'true'}))
    assert result['params']['nodeType'] == node_type
    lon = {o['id']: o['lon'] for o in result['chart']['objects']}
    expected = swisseph.calc_ut(JD, body, swisseph.FLG_SWIEPH)[0][0] - AYAN
    # 引擎按恒星黄道直接取(岁差含章动);这里减的是回包岁差值(平),两者差不到 0.01°
    assert gap(lon['North Node'], expected) < 0.01
    assert gap(lon['South Node'], expected + 180.0) < 0.01
    other = swisseph.calc_ut(JD, swisseph.TRUE_NODE if node_type == 'mean' else swisseph.MEAN_NODE, swisseph.FLG_SWIEPH)[0][0] - AYAN
    assert gap(other, expected) > 0.05            # 本盘平 / 真交点确实分得开


SEVEN = ('Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn')


@pytest.mark.parametrize('scheme', ['8', '7'])
def test_karaka_scheme_ranks_planets_by_degree_in_sign(scheme):
    j = chart(**({} if scheme == '8' else {'karakaScheme': '7'}))['jyotish']['jaimini']
    rows = j['charaKarakas']
    deg = {p: D1_LON[p] % 30.0 for p in SEVEN}
    if scheme == '8':
        deg['Rahu'] = 30.0 - D1_LON['North Node'] % 30.0           # 罗睺逆行:取 30° − 座内度
        roles = ['AK', 'AmK', 'BK', 'MK', 'PiK', 'PK', 'GK', 'DK']
    else:
        roles = ['AK', 'AmK', 'BK', 'MK', 'PK', 'GK', 'DK']
    order = sorted(deg, key=lambda p: -deg[p])
    got = [('Rahu' if r['planet'] in ('Rahu', 'North Node') else r['planet']) for r in rows]
    assert got == order and len(rows) == int(scheme)
    assert [r['karakaLabel'] for r in rows] == roles
