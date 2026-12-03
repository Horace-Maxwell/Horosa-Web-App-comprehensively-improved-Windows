# -*- coding: utf-8 -*-
"""古典参数(星盘设置 ③)若干档位的选项语义证(xengine / identity):月交点真平、黑月真平、月亮站心、日出口径、燃烧上界 15°。

请求体与前端下发同形(classicalBackendOverrides:非缺省才发,缺省 = 引擎硬编码缺省),直接起 PerChart 读盘:
  · 月交点 平 / 真 = Swiss Ephemeris 平交点 / 真交点(南交恒对冲);
  · 黑月 平 / 真 = Swiss Ephemeris 平均远地点 / 密切(真实)远地点;
  · 月亮站心修正 关 / 开 = 地心月 / 以出生地为测站的站心月(星历站心标志另算);
  · 日出口径 日心不计折射 / 日面上缘含折射 = 星历升没求解(日心 + 关折射 / 星历缺省口径)另算的时刻;
  · 燃烧上界 15° = 与太阳黄经差 10.3° 的水星在 15° 档判燃烧,8°30′ / 8° 档只在日光束下。
前端下发与 Java 白名单见 jest:westernChartOptionSemanticsClassical.test.js。
"""
from datetime import datetime, timedelta

import pytest
import swisseph

from astrostudy.perchart import PerChart

BASE = dict(date='1975/02/10', time='21:15:00', zone='-08:00', lat='47n36', lon='122w20', hsys=3, ad=1, tradition=0, predictive=0, zodiacal=0)
GEO_LAT, GEO_LON = 47 + 36 / 60.0, -(122 + 20 / 60.0)
JD = swisseph.julday(1975, 2, 11, 5.25)
ZONE = timedelta(hours=-8)


def gap(a, b):
    return abs((a - b + 180.0) % 360.0 - 180.0)


def chart(**extra):
    return PerChart(dict(BASE, **extra))


@pytest.mark.parametrize('value, body', [('mean', swisseph.MEAN_NODE), ('true', swisseph.TRUE_NODE)])
def test_classical_west_node_type_takes_the_mean_or_true_node(value, body):
    p = chart(**({} if value == 'mean' else {'westNodeType': 'true'}))
    expected = swisseph.calc_ut(JD, body, swisseph.FLG_SWIEPH)[0][0]
    assert gap(p.chart.getObject('North Node').lon, expected) < 1e-6
    assert gap(p.chart.getObject('South Node').lon, expected + 180.0) < 1e-6
    other = swisseph.calc_ut(JD, swisseph.TRUE_NODE if value == 'mean' else swisseph.MEAN_NODE, swisseph.FLG_SWIEPH)[0][0]
    assert gap(other, expected) > 0.5           # 本盘真平交点相差约 0.75°,分得开


@pytest.mark.parametrize('value, body', [('mean', swisseph.MEAN_APOG), ('true', swisseph.OSCU_APOG)])
def test_classical_west_lilith_type_takes_the_mean_or_osculating_apogee(value, body):
    p = chart(**({} if value == 'mean' else {'westLilithType': 'true'}))
    expected = swisseph.calc_ut(JD, body, swisseph.FLG_SWIEPH)[0][0]
    assert gap(p.chart.getObject('Dark Moon').lon, expected) < 1e-6
    other = swisseph.calc_ut(JD, swisseph.OSCU_APOG if value == 'mean' else swisseph.MEAN_APOG, swisseph.FLG_SWIEPH)[0][0]
    assert gap(other, expected) > 0.3


@pytest.mark.parametrize('value', [0, 1])
def test_classical_topocentric_moon_uses_the_birthplace_as_station(value):
    p = chart(**({} if value == 0 else {'topocentricMoon': 1}))
    geo = swisseph.calc_ut(JD, swisseph.MOON, swisseph.FLG_SWIEPH)[0][0]
    swisseph.set_topo(GEO_LON, GEO_LAT, 0.0)
    topo = swisseph.calc_ut(JD, swisseph.MOON, swisseph.FLG_SWIEPH | swisseph.FLG_TOPOCTR)[0][0]
    moon = p.chart.getObject('Moon').lon
    assert gap(moon, topo if value else geo) < 1e-5
    assert gap(topo, geo) > 0.3                  # 月亮视差在本盘约 0.6°,两档分得开


def _local_hms(jd):
    y, m, d, h = swisseph.revjul(jd)
    t = datetime(y, m, d) + timedelta(hours=h) + ZONE
    return t


def _parse(text):
    hh, mm, ss = (int(x) for x in text.split(':'))
    return hh * 3600 + mm * 60 + ss


@pytest.mark.parametrize('value', ['center', 'apparent'])
def test_classical_sunrise_mode_is_disc_center_without_refraction_or_upper_limb_with_refraction(value):
    obj = chart(**({} if value == 'center' else {'sunriseMode': 'apparent'})).getChartObj()
    midnight = swisseph.julday(1975, 2, 10, 8.0)              # 当地 0 点 = UT 8 时
    flags = (swisseph.BIT_DISC_CENTER | swisseph.BIT_NO_REFRACTION) if value == 'center' else 0
    rise = swisseph.rise_trans(midnight, swisseph.SUN, swisseph.CALC_RISE | flags, (GEO_LON, GEO_LAT, 0.0))[1][0]
    sset = swisseph.rise_trans(rise, swisseph.SUN, swisseph.CALC_SET | flags, (GEO_LON, GEO_LAT, 0.0))[1][0]
    for text, jd in ((obj['sunRiseTime'], rise), (obj['sunSetTime'], sset)):
        t = _local_hms(jd)
        expected = t.hour * 3600 + t.minute * 60 + t.second
        assert abs(_parse(text) - expected) <= 15, f'{value}:{text} vs 星历 {t.time()}'
    # 两档之差:视口径日出早、日没晚(中纬约 5 分钟)
    other = chart(**({'sunriseMode': 'apparent'} if value == 'center' else {})).getChartObj()
    early = _parse(obj['sunRiseTime']) - _parse(other['sunRiseTime'])
    assert (early > 120) == (value == 'center')


def test_classical_combust_orb_fifteen_degrees_marks_a_ten_degree_planet_combust():
    date = '1975/02/12'       # 水星距日 10.3°:落在 8°30′ 与 15° 之间
    states = {}
    for orb in (None, 8, 15):
        p = chart(date=date, **({} if orb is None else {'combustOrb': orb}))
        p.getAspects()
        mercury = p.chart.getObject('Mercury')
        elong = gap(mercury.lon, p.chart.getObject('Sun').lon)
        assert 8.5 < elong < 15.0
        states[orb] = (getattr(mercury, 'sunPos', None), getattr(mercury, 'phase', None))
    assert states[15] == ('Combust', 'combust')
    assert states[None][0] == 'Sunbeams' and states[8][0] == 'Sunbeams'


SOUTH = dict(BASE, lat='33s52', lon='151e13', zone='+10:00')


def _lons(p):
    return {o.id: o.lon for o in list(p.chart.objects) + list(p.chart.angles)}


@pytest.mark.parametrize('value', [0, 1])
def test_southchart_turns_the_whole_zodiac_half_a_circle_only_on_southern_latitudes(value):
    """南半球星座读法(涵义星座):开 = 南纬盘全部黄经(星、四轴、宫头)转 180°;关 = 照常;北纬盘开了也不变。"""
    plain = PerChart(dict(SOUTH))
    p = PerChart(dict(SOUTH, **({'southchart': 1} if value else {})))
    shift = 180.0 if value else 0.0
    base, got = _lons(plain), _lons(p)
    for k in base:
        assert gap(got[k], base[k] + shift) < 1e-6, k
    houses_a = sorted(plain.chart.houses, key=lambda h: int(h.id[5:]))
    houses_b = sorted(p.chart.houses, key=lambda h: int(h.id[5:]))
    assert all(gap(b.lon, a.lon + shift) < 1e-6 for a, b in zip(houses_a, houses_b))
    north = _lons(PerChart(dict(BASE, **({'southchart': 1} if value else {}))))
    assert all(gap(v, _lons(PerChart(dict(BASE)))[k]) < 1e-9 for k, v in north.items())
