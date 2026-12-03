# -*- coding: utf-8 -*-
"""调波盘「调波数」、龙盘「宫位口径」、重置盘「重置地点 · 纬度 / 经度」挂载齿轮的选项语义证(identity)。

齿轮值经挂载合并 → 无头请求体的同名键见 jest:westernChartOptionSemanticsDerived.test.js;这里证引擎收到该值后
出盘恰按标签的定义:调波 = 各点黄经 × H 取模 360;龙盘 = 各点减北交黄经,整宫随龙盘上升 / 本命宫头一起平移;
重置盘 = 出生时刻不变、只在新地点重算四轴与宫头(期望四轴由 Swiss Ephemeris 在新地点直接起宫另算)。
"""
import os

import pytest
import swisseph
from flatlib import const

from astrostudy.astroextra_parts.common import base_params
from astrostudy.astroextra_parts.progressions import build_draconic, build_harmonic, build_relocation
from astrostudy.perchart import PerChart

HERE = os.path.dirname(os.path.abspath(__file__))
JAVA_CTRL = os.path.abspath(os.path.join(HERE, '..', '..', 'astrostudysrv', 'astrostudy', 'src', 'main', 'java', 'spacex',
                                         'astrostudy', 'controller', 'AstroExtraController.java'))
BASE = dict(date='1975/02/10', time='21:15:00', zone='-08:00', lat='47n36', lon='122w20', hsys=3)
JD = swisseph.julday(1975, 2, 11, 5.25)
TEN = (const.SUN, const.MOON, const.MERCURY, const.VENUS, const.MARS, const.JUPITER, const.SATURN, const.URANUS, const.NEPTUNE, const.PLUTO)

NATAL = PerChart(base_params(BASE))
NATAL_LON = {name: NATAL.chart.getObject(name).lon for name in TEN + (const.NORTH_NODE,)}
NATAL_ANGLE = {a: NATAL.chart.getAngle(a).lon for a in (const.ASC, const.MC)}
NATAL_CUSPS = [h.lon for h in sorted(NATAL.chart.houses, key=lambda h: int(h.id[5:]))]


def gap(a, b):
    return abs((a - b + 180.0) % 360.0 - 180.0)


def chart_lon(chart_obj, name):
    for obj in chart_obj['chart']['objects']:
        if getattr(obj, 'id', None) == name or (isinstance(obj, dict) and obj.get('id') == name):
            return obj.lon if not isinstance(obj, dict) else obj['lon']
    raise AssertionError(name)


def houses_of(chart_obj):
    return sorted(chart_obj['chart']['houses'], key=lambda h: int(h.id[5:]))


def house_number(houses, name):
    for index, h in enumerate(houses):
        if name in (getattr(h, 'planets', []) or []):
            return index + 1
    return None


def test_java_whitelist_forwards_harmonic_draconic_and_relocation_keys():
    src = open(JAVA_CTRL, encoding='utf-8').read()
    block = src[src.index('OPTIONAL_KEYS'):src.index('};', src.index('OPTIONAL_KEYS'))]
    for key in ('harmonic', 'draconicHouses', 'relocLat', 'relocLon'):
        assert f'"{key}"' in block, key


@pytest.mark.parametrize('h', [1, 5, 7, 9, 13, 120, 360])
def test_harmonic_number_multiplies_every_longitude(h):
    result = build_harmonic(dict(BASE, harmonic=h))
    assert result['harmonic'] == h
    rows = {row['id']: row for row in result['positions']}
    for name in TEN:
        assert gap(rows[name]['lon'], NATAL_LON[name] * h) < 1e-6, name
        assert gap(chart_lon(result['chart'], name), NATAL_LON[name] * h) < 1e-6, name
    for angle in (const.ASC, const.MC):
        assert gap(rows[angle]['lon'], NATAL_ANGLE[angle] * h) < 1e-6
    # 调波后同度(合相)= 本命相距 360/H 的整数倍
    for c in result['conjunctions']:
        if c['a'] in TEN and c['b'] in TEN:
            diff = (NATAL_LON[c['a']] - NATAL_LON[c['b']]) * h
            assert gap(diff, 0.0) <= 2.0 + 1e-6


def test_harmonic_number_is_clamped_to_one_through_360():
    assert build_harmonic(dict(BASE, harmonic=0))['harmonic'] == 1
    assert build_harmonic(dict(BASE, harmonic=999))['harmonic'] == 360


def test_draconic_whole_houses_follow_the_draconic_ascendant_sign():
    node = NATAL_LON[const.NORTH_NODE]
    result = build_draconic(dict(BASE, draconicHouses='whole'))
    chart = result['chart']
    assert chart['params']['draconicHouses'] == 'whole'
    for name in TEN:
        assert gap(chart_lon(chart, name), NATAL_LON[name] - node) < 1e-6, name
    assert gap(chart_lon(chart, const.NORTH_NODE), 0.0) < 1e-6        # 北交落白羊 0°
    asc = (NATAL_ANGLE[const.ASC] - node) % 360.0
    houses = houses_of(chart)
    first = int(asc // 30) * 30.0
    assert all(gap(h.lon, first + 30.0 * i) < 1e-6 for i, h in enumerate(houses)), '整宫应从龙盘上升所在座 0° 起'


def test_draconic_shift_houses_keep_every_planet_in_its_natal_house():
    node = NATAL_LON[const.NORTH_NODE]
    chart = build_draconic(dict(BASE, draconicHouses='shift'))['chart']
    assert chart['params']['draconicHouses'] == 'shift'
    houses = houses_of(chart)
    assert all(gap(h.lon, c - node) < 1e-6 for h, c in zip(houses, NATAL_CUSPS)), '宫头应为本命宫头减北交'
    natal_houses = sorted(NATAL.chart.houses, key=lambda h: int(h.id[5:]))
    for name in TEN:
        assert gap(chart_lon(chart, name), NATAL_LON[name] - node) < 1e-6
        assert house_number(houses, name) == house_number(natal_houses, name), f'{name} 平移后应与本命同宫'
    # 本命宫头不等宽(Placidus):平移后宫宽照旧,不是整宫
    widths = {round((houses[(i + 1) % 12].lon - houses[i].lon) % 360.0, 3) for i in range(12)}
    assert len(widths) > 1


@pytest.mark.parametrize('lat, lon, lat_deg, lon_deg', [
    ('35n41', '139e41', 35 + 41 / 60.0, 139 + 41 / 60.0),
    ('33s52', '151e13', -(33 + 52 / 60.0), 151 + 13 / 60.0),
    ('51n30', '0w07', 51.5, -7 / 60.0),
])
def test_relocation_place_recomputes_angles_at_the_new_place_and_keeps_the_planets(lat, lon, lat_deg, lon_deg):
    result = build_relocation(dict(BASE, relocLat=lat, relocLon=lon))
    chart = result['chart']
    assert (result['relocLat'], result['relocLon']) == (lat, lon)
    for name in TEN:
        assert gap(chart_lon(chart, name), NATAL_LON[name]) < 1e-6, f'{name} 出生时刻不变,黄经不变'
    cusps, angles = swisseph.houses_ex(JD, lat_deg, lon_deg, b'P')
    houses = houses_of(chart)
    assert len(houses) == 12 and all(gap(h.lon, c) < 1e-4 for h, c in zip(houses, cusps[:12])), '宫头应按新地点重算'
    # 四轴在 objects 里(盘对象没有单独的 angles 键):按新地点重算,下降 / 天底与上升 / 天顶正对
    asc, mc = chart_lon(chart, const.ASC), chart_lon(chart, const.MC)
    assert gap(asc, angles[0]) < 1e-4, f'上升 {asc} 应为新地点的 {angles[0]}'
    assert gap(mc, angles[1]) < 1e-4, f'天顶 {mc} 应为新地点的 {angles[1]}'
    assert gap(chart_lon(chart, const.DESC), asc + 180.0) < 1e-6 and gap(chart_lon(chart, const.IC), mc + 180.0) < 1e-6
    # 判别:新地点的四轴与出生地的不同(换了地方四轴真变了,不是照抄本命)
    assert gap(asc, NATAL_ANGLE[const.ASC]) > 1.0 and gap(mc, NATAL_ANGLE[const.MC]) > 1.0


def test_relocation_only_one_coordinate_keeps_the_birth_value_of_the_other():
    only_lat = build_relocation(dict(BASE, relocLat='35n41'))
    assert (only_lat['relocLat'], only_lat['relocLon']) == ('35n41', BASE['lon'])
    only_lon = build_relocation(dict(BASE, relocLon='139e41'))
    assert (only_lon['relocLat'], only_lon['relocLon']) == (BASE['lat'], '139e41')
    cusps, _ = swisseph.houses_ex(JD, 47 + 36 / 60.0, 139 + 41 / 60.0, b'P')
    assert all(gap(h.lon, c) < 1e-4 for h, c in zip(houses_of(only_lon['chart']), cusps[:12]))
