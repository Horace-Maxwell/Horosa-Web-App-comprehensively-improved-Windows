# -*- coding: utf-8 -*-
"""变换盘挂载齿轮(变换 / 基准星 / 宫位同转 / 对应宫头 / 口径)的选项语义证。

三段对上:
  ① 前端档位表(transformCharts.js 的 TRANSFORM_GROUPS:value / label / 用到哪些子选项,正则读原文)
     = 引擎能认的种类全集(transform_charts.TRANSFORMS + MOMENT_KINDS),每种变换的子选项 = 引擎真读的子选项(换值看盘变不变);
  ② 齿轮值经挂载合并 → 无头请求体的同名键(jest:westernChartOptionSemanticsDerived.test.js),Java 白名单放行这五键;
  ③ 每一档走完整入口 build_transform_chart,出盘恰是标签 / 说明写的那条定义 ——
     期望值由 Swiss Ephemeris 与球面天文公式在本文件里另算(赤经赤纬用星历自带赤道坐标、方位高度用时角公式、
     日心用星历日心标志),定义说不清的几种(行星根数五种、地方盘经典式、宫位类比)对 golden 值逐值核对。
"""
import math
import os
import re
from datetime import datetime, timedelta

import pytest
import swisseph
from flatlib import const

from astrostudy import transform_charts as T
from astrostudy.astroextra_parts.common import base_params
from astrostudy.perchart import PerChart

HERE = os.path.dirname(os.path.abspath(__file__))
UI_SRC = os.path.abspath(os.path.join(HERE, '..', '..', 'astrostudyui', 'src'))
TRANSFORM_JS = os.path.join(UI_SRC, 'utils', 'transformCharts.js')
JAVA_CTRL = os.path.abspath(os.path.join(HERE, '..', '..', 'astrostudysrv', 'astrostudy', 'src', 'main', 'java', 'spacex',
                                         'astrostudy', 'controller', 'AstroExtraController.java'))

# 1975-02-10 21:15 西八区 = 1975-02-11 05:15 UT;西经 122°20′、北纬 47°36′;Placidus(perchart.hsys[3])
BASE = dict(date='1975/02/10', time='21:15:00', zone='-08:00', lat='47n36', lon='122w20', hsys=3)
GEO_LAT = 47 + 36 / 60.0
GEO_LON = -(122 + 20 / 60.0)
JD = swisseph.julday(1975, 2, 11, 5.25)
EPS = swisseph.calc_ut(JD, swisseph.ECL_NUT)[0][0]
ZONE = timedelta(hours=-8)
EQ = swisseph.FLG_SWIEPH | swisseph.FLG_EQUATORIAL


def _read(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


def gap(a, b):
    return abs((a - b + 180.0) % 360.0 - 180.0)


def norm(v):
    return v % 360.0


def build(kind, **extra):
    return T.build_transform_chart(dict(BASE, transformKind=kind, **extra))


def pos(result):
    return {row['id']: row for row in result['positions']}


def cusps(result):
    houses = sorted(result['chart']['chart']['houses'], key=lambda h: int(h.id[5:]))
    return [h.lon for h in houses]


def house_planets(result):
    houses = sorted(result['chart']['chart']['houses'], key=lambda h: int(h.id[5:]))
    return [list(getattr(h, 'planets', []) or []) for h in houses]


NATAL = PerChart(base_params(BASE))
NATAL_CUSPS = [h.lon for h in sorted(NATAL.chart.houses, key=lambda h: int(h.id[5:]))]
NATAL_ASC = NATAL.chart.getAngle(const.ASC).lon
NATAL_MC = NATAL.chart.getAngle(const.MC).lon
NATAL_LON = {name: NATAL.chart.getObject(name).lon for name in T.TEN + (const.NORTH_NODE,)}
NATAL_LAT = {name: swisseph.calc_ut(JD, body, swisseph.FLG_SWIEPH)[0][1] for name, body in T.BODY_IDS.items()}
NATAL_RADEC = {name: swisseph.calc_ut(JD, body, EQ)[0][:2] for name, body in T.BODY_IDS.items()}


def moment_jd(text):
    """引擎回的起盘时刻是本盘时区的民用时(到秒)。"""
    local = datetime.strptime(text, '%Y-%m-%d %H:%M:%S')
    ut = local - ZONE
    return swisseph.julday(ut.year, ut.month, ut.day, ut.hour + ut.minute / 60.0 + ut.second / 3600.0)


# ---------------------------------------------------------------- ① 档位表 ↔ 引擎

_KIND_RE = re.compile(r"\{\s*value:\s*'([^']+)',\s*label:\s*'([^']+)',\s*desc:\s*'[^']*'(?:,\s*options:\s*\[([^\]]*)\])?\s*\}")


def frontend_kinds():
    src = _read(TRANSFORM_JS)
    block = src[src.index('export const TRANSFORM_GROUPS'):src.index('const KIND_LIST')]
    out = []
    for m in _KIND_RE.finditer(block):
        opts = tuple(re.findall(r"'([^']+)'", m.group(3) or ''))
        out.append((m.group(1), m.group(2), opts))
    return out


def _signature(result):
    """一张变换盘的实质:各点新黄经、宫头、起盘时刻(不含随基准星变的黄金分割表、随口径变的宫主表)。"""
    rows = tuple((row['id'], round(row['lon'], 6)) for row in result.get('positions', []))
    return rows, tuple(round(c, 6) for c in cusps(result)) if result.get('chart') else (), result.get('moment')


# 子选项 → 换哪两个值看引擎读不读
OPTION_PROBES = {
    'planet': ({'transformPlanet': 'Sun'}, {'transformPlanet': 'Mars'}),
    'shift': ({'transformShift': 0}, {'transformShift': 1}),
    'house': ({'transformHouse': 1}, {'transformHouse': 7}),
    'variant': ({'transformVariant': 'improved'}, {'transformVariant': 'classic'}),
}


def test_kind_table_equals_engine_kinds_and_sub_options_are_exactly_what_the_engine_reads():
    kinds = frontend_kinds()
    values = [v for v, _, _ in kinds]
    assert len(values) == 33 and len(set(values)) == 33
    assert set(values) == set(T.TRANSFORMS) | set(T.MOMENT_KINDS), '前端变换种类与引擎可认种类不同'
    for value, label, options in kinds:
        result = build(value)
        assert result['kind'] == value, f'{value}({label}) 进引擎后被换成了 {result["kind"]}'
        read = set()
        for name, (a, b) in OPTION_PROBES.items():
            if _signature(build(value, **a)) != _signature(build(value, **b)):
                read.add(name)
        assert read == set(options), f'{value}({label}):界面只给 {sorted(options)},引擎真读 {sorted(read)}'


def test_java_whitelist_forwards_the_five_transform_keys():
    src = _read(JAVA_CTRL)
    block = src[src.index('OPTIONAL_KEYS'):src.index('};', src.index('OPTIONAL_KEYS'))]
    for key in ('transformKind', 'transformPlanet', 'transformShift', 'transformHouse', 'transformVariant'):
        assert f'"{key}"' in block, f'Java 白名单缺 {key},请求会被静默丢弃'


# ---------------------------------------------------------------- ③ 旋转与翻转

def test_kind_inverted_turns_bodies_and_cusps_180_and_variant_decides_the_angles():
    improved, classic = build('inverted'), build('inverted', transformVariant='classic')
    for result in (improved, classic):
        rows = pos(result)
        for name in T.TEN:
            assert gap(rows[name]['lon'], NATAL_LON[name] + 180.0) < 1e-6, name
        assert all(gap(c, n + 180.0) < 1e-6 for c, n in zip(cusps(result), NATAL_CUSPS))
    assert gap(pos(improved)['Asc']['lon'], NATAL_ASC + 180.0) < 1e-6 and gap(pos(improved)['MC']['lon'], NATAL_MC + 180.0) < 1e-6
    assert gap(pos(classic)['Asc']['lon'], NATAL_ASC) < 1e-6 and gap(pos(classic)['MC']['lon'], NATAL_MC) < 1e-6


def test_kind_sun_rise_puts_the_sun_on_the_natal_ascendant():
    offset = norm(NATAL_ASC - NATAL_LON[const.SUN])
    improved, classic = build('sunRise'), build('sunRise', transformVariant='classic')
    for result in (improved, classic):
        rows = pos(result)
        assert gap(rows[const.SUN]['lon'], NATAL_ASC) < 1e-6
        for name in T.TEN:
            assert gap(rows[name]['lon'], NATAL_LON[name] + offset) < 1e-6, name
        assert all(gap(c, n + offset) < 1e-6 for c, n in zip(cusps(result), NATAL_CUSPS))
    assert gap(pos(improved)['Asc']['lon'], NATAL_ASC + offset) < 1e-6
    assert gap(pos(classic)['Asc']['lon'], NATAL_ASC) < 1e-6


@pytest.mark.parametrize('planet', list(T.TEN))
def test_kind_superimposed_turns_the_chosen_planet_onto_the_ascendant(planet):
    offset = norm(NATAL_ASC - NATAL_LON[planet])
    still, shifted = build('superimposed', transformPlanet=planet, transformShift=0), build('superimposed', transformPlanet=planet, transformShift=1)
    for result in (still, shifted):
        rows = pos(result)
        assert gap(rows[planet]['lon'], NATAL_ASC) < 1e-6
        for name in T.TEN:
            assert gap(rows[name]['lon'], NATAL_LON[name] + offset) < 1e-6, name
    # 不转:宫头与四轴不动;同转:宫头与四轴转同一个角
    assert all(gap(c, n) < 1e-6 for c, n in zip(cusps(still), NATAL_CUSPS))
    assert gap(pos(still)['Asc']['lon'], NATAL_ASC) < 1e-6
    assert all(gap(c, n + offset) < 1e-6 for c, n in zip(cusps(shifted), NATAL_CUSPS))
    assert gap(pos(shifted)['Asc']['lon'], NATAL_ASC + offset) < 1e-6


def test_kind_antiscia_mirrors_on_the_solstice_axis():
    result = build('antiscia')
    rows = pos(result)
    for name in T.TEN:
        assert gap(rows[name]['lon'], 180.0 - NATAL_LON[name]) < 1e-6, name
        assert gap(rows[name]['lon'] + NATAL_LON[name], 180.0) < 1e-6     # 两点关于巨蟹 / 摩羯 0° 轴对称
    assert gap(rows['Asc']['lon'], NATAL_ASC) < 1e-6
    assert all(gap(c, n) < 1e-6 for c, n in zip(cusps(result), NATAL_CUSPS))


def test_kind_contra_antiscia_mirrors_on_the_equinox_axis():
    result = build('contraAntiscia')
    rows = pos(result)
    for name in T.TEN:
        assert gap(rows[name]['lon'], -NATAL_LON[name]) < 1e-6, name
    assert gap(rows['Asc']['lon'], NATAL_ASC) < 1e-6
    assert all(gap(c, n) < 1e-6 for c, n in zip(cusps(result), NATAL_CUSPS))


# ---------------------------------------------------------------- ③ 分度重排

def _decan(lon):
    """每座三旬:第 k 旬(k = 0, 1, 2)取本座后第 4k 座(同元素三分)为头,旬内度 × 3。"""
    sign, within = divmod(norm(lon), 30.0)
    k = min(int(within // 10.0), 2)
    return norm(((int(sign) + 4 * k) % 12) * 30.0 + (within - 10.0 * k) * 3.0)


def test_kind_decanate_maps_each_decan_to_its_triplicity_sign():
    result = build('decanate')
    rows = pos(result)
    for name in T.TEN:
        assert gap(rows[name]['lon'], _decan(NATAL_LON[name])) < 1e-6, name
        # 新星座与本座同元素(相差 0 / 4 / 8 座)
        assert (int(rows[name]['lon'] // 30) - int(NATAL_LON[name] // 30)) % 4 == 0
    assert gap(rows['Asc']['lon'], _decan(NATAL_ASC)) < 1e-6 and gap(rows['MC']['lon'], _decan(NATAL_MC)) < 1e-6
    assert all(gap(c, n) < 1e-6 for c, n in zip(cusps(result), NATAL_CUSPS))     # 宫头不动


def test_kind_novien_is_nine_times_longitude_with_equal_houses_from_the_moon():
    nine = lambda lon: norm(9.0 * lon - 90.0)
    improved, classic = build('novien'), build('novien', transformVariant='classic')
    first = nine(NATAL_LON[const.MOON])
    for result in (improved, classic):
        rows = pos(result)
        for name in T.TEN:
            assert gap(rows[name]['lon'], nine(NATAL_LON[name])) < 1e-6, name
        assert all(gap(c, first + 30.0 * i) < 1e-6 for i, c in enumerate(cusps(result)))
    assert gap(pos(improved)['Asc']['lon'], first) < 1e-6
    assert gap(pos(classic)['Asc']['lon'], NATAL_ASC) < 1e-6


def test_kind_node_houses_count_houses_backwards_from_the_north_node():
    node = NATAL_LON[const.NORTH_NODE]
    improved, classic = build('nodeHouses'), build('nodeHouses', transformVariant='classic')
    for result in (improved, classic):
        rows = pos(result)
        for name in T.TEN:
            assert gap(rows[name]['lon'], NATAL_LON[name]) < 1e-6, name          # 星不动
        # 第 k 宫 = (北交 − 30k, 北交 − 30(k − 1)]:逐星按定义另数宫号,与盘上落宫一致
        planets = house_planets(result)
        for name in T.TEN:
            k = int(norm(node - NATAL_LON[name]) // 30.0) + 1
            assert name in planets[k - 1], f'{name} 应落第 {k} 宫'
    assert gap(pos(improved)['Asc']['lon'], node) < 1e-6
    assert gap(pos(classic)['Asc']['lon'], NATAL_ASC) < 1e-6


def _ecl_dec(lon, lat=0.0):
    return swisseph.cotrans((lon, lat, 1.0), -EPS)[1]


def test_kind_vertical_reads_longitude_back_from_declination():
    result = build('vertical')
    rows = pos(result)
    sin_eps = math.sin(math.radians(EPS))
    for name, body in T.BODY_IDS.items():
        dec = NATAL_RADEC[name][1]
        new = rows[name]['lon']
        if abs(math.sin(math.radians(dec)) / sin_eps) > 1.0:
            assert gap(new, NATAL_LON[name]) < 1e-6, f'{name} 出黄道带应照原值'
            continue
        # 新黄经是黄道上赤纬与本星相同的那一点
        assert abs(_ecl_dec(new) - dec) < 1e-6, name
        # 两解里按赤纬增减取:|赤纬| 次日变大 → 取 |赤纬| 随黄经增大的那一段
        later = abs(swisseph.calc_ut(JD + 1.0, body, EQ)[0][1])
        quadrant = int(new // 90.0)
        rising_quadrants = (0, 2)
        assert (quadrant in rising_quadrants) == (later >= abs(dec)), name
    assert gap(rows[const.SOUTH_NODE]['lon'], rows[const.NORTH_NODE]['lon'] + 180.0) < 1e-6


# ---------------------------------------------------------------- ③ 地方盘

def _ra_of_ecliptic(lon):
    return norm(swisseph.cotrans((lon, 0.0, 1.0), -EPS)[0])


def test_kind_geodetic_long_takes_the_east_longitude_as_the_mc_right_ascension():
    result = build('geodeticLong')
    rows = pos(result)
    for name in T.TEN:
        assert gap(rows[name]['lon'], NATAL_LON[name]) < 1e-6, name
    assert gap(_ra_of_ecliptic(rows['MC']['lon']), GEO_LON) < 1e-6
    _, angles = swisseph.houses_armc(norm(GEO_LON), GEO_LAT, EPS, b'P')
    assert gap(rows['Asc']['lon'], angles[0]) < 1e-6


def test_kind_geodetic_ra_takes_the_east_longitude_as_the_mc_longitude():
    result = build('geodeticRa')
    rows = pos(result)
    for name in T.TEN:
        assert gap(rows[name]['lon'], NATAL_LON[name]) < 1e-6, name
    assert gap(rows['MC']['lon'], GEO_LON) < 1e-6


@pytest.mark.parametrize('kind', ['localityArmc', 'localityMc'])
def test_kind_locality_classic_matches_reference_and_ignores_east_or_west(kind):
    import json
    golden = json.load(open(os.path.join(HERE, 'data', 'golden_transform_charts.json'), encoding='utf-8'))['B'][kind]
    result = build(kind)
    rows = pos(result)
    for name in T.TEN:
        assert gap(rows[name]['lon'], NATAL_LON[name]) < 1e-6, name
    assert all(gap(c, g) < 0.02 for c, g in zip(cusps(result), golden['cusps'])), '宫头与 golden 值不符'
    east = T.build_transform_chart(dict(BASE, lon='122e20', transformKind=kind))
    assert all(gap(a, b) < 1e-6 for a, b in zip(cusps(east), cusps(result))), '经典式应东经西经同盘'


# ---------------------------------------------------------------- ③ 换中心与换时刻

def _vector(body):
    lon, lat, dist = swisseph.calc_ut(JD, body, swisseph.FLG_SWIEPH)[0][:3]
    lo, la = math.radians(lon), math.radians(lat)
    return (dist * math.cos(la) * math.cos(lo), dist * math.cos(la) * math.sin(lo), dist * math.sin(la))


@pytest.mark.parametrize('center', list(T.TEN))
def test_kind_planet_centered_takes_longitudes_seen_from_the_chosen_planet(center):
    rows = pos(build('planetCentered', transformPlanet=center))
    assert center not in rows, '中心星不该列在位置表里'
    origin = _vector(T.BODY_IDS[center])
    for name, body in T.BODY_IDS.items():
        if name == center:
            continue
        x, y, _ = _vector(body)
        expected = norm(math.degrees(math.atan2(y - origin[1], x - origin[0])))
        assert gap(rows[name]['lon'], expected) < 1e-6, name
        if center == const.SUN:      # 选太阳 = 日心盘:与星历的日心坐标一致(差的只是光行时 / 光行差)
            helio = swisseph.calc_ut(JD, body, swisseph.FLG_SWIEPH | swisseph.FLG_HELCTR)[0][0]
            assert gap(rows[name]['lon'], helio) < 0.02, name


@pytest.mark.parametrize('planet', list(T.TEN))
def test_kind_persona_is_the_first_solar_arrival_at_the_chosen_planet(planet):
    result = build('persona', transformPlanet=planet)
    when = moment_jd(result['moment'])
    if planet == const.SUN:
        assert abs(when - JD) * 86400.0 < 1.5, '选太阳 = 出生那一刻'
        return
    assert JD < when <= JD + 366.0
    sun_then = swisseph.calc_ut(when, swisseph.SUN, swisseph.FLG_SWIEPH)[0][0]
    assert gap(sun_then, NATAL_LON[planet]) < 1e-3
    # 首次:出生到该时刻之间太阳没有更早到过这一点(太阳日行约 1°,中间不会再过同一点)
    assert (when - JD) * 0.9856 < 361.0
    assert gap(pos(result)[const.SUN]['lon'], NATAL_LON[planet]) < 1e-3


_EPOCH = {}


def _epoch(house):
    if house not in _EPOCH:
        _EPOCH[house] = moment_jd(build('epoch', transformHouse=house)['moment'])
    return _EPOCH[house]


_EPOCH_CANDIDATES = []


def _epoch_candidates():
    """独立扫出出生前 250–290 日里「上升 = 本命月亮」的全部时刻(不调引擎的选择函数)。
    上升一个恒星日扫过整圈且单调增,每天恰好过本命月亮一次:按 10 分钟一格找变号,割线 + 二分收到 0.1 秒。
    上升取 Placidus(b'P',与引擎用的 b'O' 不同宫制 —— 上升本身与宫制无关)。"""
    if not _EPOCH_CANDIDATES:
        moon_natal = NATAL_LON[const.MOON]
        f = lambda jd: (swisseph.houses_ex(jd, GEO_LAT, GEO_LON, b'P')[1][0] - moon_natal + 180.0) % 360.0 - 180.0
        step = 10.0 / 1440.0
        jd = JD - 290.0
        while jd < JD - 250.0 + 1.0 / 48.0:
            a, b = f(jd), f(jd + step)
            if a <= 0.0 < b and b - a < 90.0:          # 上升从下方越过本命月亮(另一头 ±180° 的跳变不算)
                lo, hi = jd, jd + step
                while (hi - lo) * 86400.0 > 0.1:
                    mid = (lo + hi) / 2.0
                    if f(mid) <= 0.0:
                        lo = mid
                    else:
                        hi = mid
                _EPOCH_CANDIDATES.append((lo + hi) / 2.0)
            jd += step
    return _EPOCH_CANDIDATES


@pytest.mark.parametrize('house', list(range(1, 13)))
def test_kind_epoch_rises_the_natal_moon_about_270_days_before_birth_nearest_the_chosen_cusp(house):
    when = _epoch(house)
    assert JD - 290.0 <= when <= JD - 250.0
    asc = swisseph.houses_ex(when, GEO_LAT, GEO_LON, b'O')[1][0]
    assert gap(asc, NATAL_LON[const.MOON]) < 1e-2, '受孕盘上升应等于本命月亮'
    moon = lambda jd: swisseph.calc_ut(jd, swisseph.MOON, swisseph.FLG_SWIEPH)[0][0]
    target = NATAL_CUSPS[house - 1]
    # 按定义独立选:全部候选里月亮离第 house 宫头最近的那一个。候选每天一个;40 天窗口月亮走过约一圈半,
    # 隔一个朔望月的两个候选可能只差零点几度 —— 仍远大于两边的数值误差(时刻到 1 秒 ≈ 月亮 0.0002°),这里要求差 > 0.01°
    cands = _epoch_candidates()
    assert 38 <= len(cands) <= 42, len(cands)           # 40 天窗口,每个恒星日一次
    ranked = sorted(cands, key=lambda jd: gap(moon(jd), target))
    assert gap(moon(ranked[1]), target) - gap(moon(ranked[0]), target) > 0.01, '判别盘上最近与次近的候选分不开'
    assert abs(when - ranked[0]) * 86400.0 < 2.0, f'第 {house} 宫:引擎选 {when},按定义应是 {ranked[0]}'
    # 死开关必红:引擎若不读 transformHouse,12 档会是同一个时刻;本盘按定义 12 档至少落在 6 个不同的时刻
    picks = {round(_epoch(h) * 86400.0 / 2.0) for h in range(1, 13)}
    want = {min(cands, key=lambda jd, t=NATAL_CUSPS[h - 1]: gap(moon(jd), t)) for h in range(1, 13)}
    assert len(want) >= 6 and len(picks) == len(want), (len(picks), len(want))


# ---------------------------------------------------------------- ③ 行星根数(对 golden 值)

@pytest.mark.parametrize('kind', ['planetNodes', 'planetNodesSouth', 'perihelion', 'aphelion', 'secondFocus'])
def test_kind_planet_elements_match_reference(kind):
    import json
    golden = json.load(open(os.path.join(HERE, 'data', 'golden_transform_charts.json'), encoding='utf-8'))['B'][kind]
    rows = pos(build(kind))
    checked = 0
    for index, name in enumerate(T.TEN):
        expected = golden['bodies'][index]
        if expected is None:
            continue
        assert gap(rows[name]['lon'], expected) < 0.02, name
        checked += 1
    assert checked >= 8
    if kind in ('planetNodes', 'planetNodesSouth'):
        mean_node = swisseph.calc_ut(JD, swisseph.MEAN_NODE, swisseph.FLG_SWIEPH)[0][0]
        assert gap(rows[const.MOON]['lon'], mean_node + (180.0 if kind == 'planetNodesSouth' else 0.0)) < 1e-6


# ---------------------------------------------------------------- ③ 坐标类比

def _analog_frame(result):
    """坐标类比:四轴固定在 0° / 270°,宫头 30° 一格。"""
    rows = pos(result)
    assert gap(rows['Asc']['lon'], 0.0) < 1e-6 and gap(rows['MC']['lon'], 270.0) < 1e-6
    assert all(gap(c, 30.0 * i) < 1e-6 for i, c in enumerate(cusps(result)))
    return rows


def _hour_angle(ra):
    lst = swisseph.sidtime(JD) * 15.0 + GEO_LON
    return math.radians(norm(lst - ra))


def _az_alt(name):
    """时角公式:方位从北向东量,真高度(不计折射)。"""
    ra, dec = NATAL_RADEC[name]
    h, d, phi = _hour_angle(ra), math.radians(dec), math.radians(GEO_LAT)
    alt = math.degrees(math.asin(math.sin(phi) * math.sin(d) + math.cos(phi) * math.cos(d) * math.cos(h)))
    az = math.degrees(math.atan2(-math.cos(d) * math.sin(h), math.sin(d) * math.cos(phi) - math.cos(d) * math.sin(phi) * math.cos(h)))
    return norm(az), alt


ANALOG_EXPECT = {
    'analogLatitude': lambda name: norm(NATAL_LAT[name]),
    'analogRightAscension': lambda name: norm(NATAL_RADEC[name][0]),
    'analogDeclination': lambda name: norm(NATAL_RADEC[name][1]),
    'analogDeclinationFold': lambda name: (int(NATAL_LON[name] // 90) * 90.0 + abs(NATAL_RADEC[name][1])),
    'analogDeclinationBack': lambda name: norm((180.0, 90.0, 360.0, 270.0)[int(NATAL_LON[name] // 90)] - abs(NATAL_RADEC[name][1])),
    'analogAzimuth': lambda name: _az_alt(name)[0],
    'analogAzimuthLocal': lambda name: norm(90.0 - _az_alt(name)[0]),
    'analogAltitude': lambda name: norm(_az_alt(name)[1]),
}


@pytest.mark.parametrize('kind', sorted(ANALOG_EXPECT))
def test_kind_coordinate_analogs_draw_the_named_coordinate_as_longitude(kind):
    rows = _analog_frame(build(kind))
    tol = 0.01 if kind in ('analogAzimuth', 'analogAzimuthLocal', 'analogAltitude') else 1e-5
    for name in T.TEN:
        assert gap(rows[name]['lon'], ANALOG_EXPECT[kind](name)) < tol, f'{kind} {name}'


def test_kind_declination_fold_back_matches_reference():
    import json
    golden = json.load(open(os.path.join(HERE, 'data', 'golden_transform_charts.json'), encoding='utf-8'))['B']['analogDeclinationBack']
    rows = pos(build('analogDeclinationBack'))
    for index, name in enumerate(T.TEN):
        assert gap(rows[name]['lon'], golden['bodies'][index]) < 0.02, name


@pytest.mark.parametrize('kind', ['housePlacidus', 'houseRegiomontanus', 'houseCampanus', 'houseTopocentric'])
def test_kind_house_position_analogs_match_reference(kind):
    import json
    golden = json.load(open(os.path.join(HERE, 'data', 'golden_transform_charts.json'), encoding='utf-8'))['B'][kind]
    rows = _analog_frame(build(kind))
    armc = swisseph.houses_ex(JD, GEO_LAT, GEO_LON, b'O')[1][2]
    for index, name in enumerate(T.TEN):
        assert gap(rows[name]['lon'], golden['bodies'][index]) < 0.02, name
        # 30° × (宫位值 − 1):宫位值取所标宫制(Swiss Ephemeris house_pos)
        hp = swisseph.house_pos(armc, GEO_LAT, EPS, (NATAL_LON[name], NATAL_LAT[name]), T.ANALOG_HOUSE_SYSTEMS[kind])
        assert gap(rows[name]['lon'], 30.0 * (hp - 1.0)) < 1e-5, name
