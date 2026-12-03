# -*- coding: utf-8 -*-
"""映点 / 反映点接触表逐档语义证(映点容许度 0.5° / 1° / 1.5° / 2° / 3°)。
期望值独立算:映点 = 以巨蟹 0°—摩羯 0° 为轴的镜像(黄经 180° − λ),反映点 = 以白羊—天秤为轴(360° − λ);
星甲的映点与星乙(或四轴)的黄经角距 ≤ 容许度即成接触(闭区间,与前端择日映点、量化盘镜像同判),按黄经量(跨座界照算),同一对只记一次。
旧收集器的三处错由这里钉住:只认同一星座里的对(跨座界漏)、一颗星作过别人的伙伴就跳过自己整张表、
反映点角距拿映点去量。
"""
import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from flatlib import const
from astrostudy import perchart, astroextra

ORBS = (0.5, 1, 1.5, 2, 3)
CHARTS = (
    {'date': '1990/06/15', 'time': '10:30:00', 'zone': '+08:00', 'lat': '39N54', 'lon': '116E28'},
    {'date': '1975/02/03', 'time': '23:10:00', 'zone': '+08:00', 'lat': '31N14', 'lon': '121E28'},
    {'date': '2004/11/30', 'time': '06:45:00', 'zone': '+01:00', 'lat': '48N51', 'lon': '2E21'},
    {'date': '1962/07/14', 'time': '15:20:00', 'zone': '-05:00', 'lat': '40N43', 'lon': '74W00'},
    {'date': '1988/12/21', 'time': '04:05:00', 'zone': '+09:00', 'lat': '35N41', 'lon': '139E41'},
)


def _pc(chart, orb):
    data = {**chart, 'ad': 1, 'hsys': 1, 'antisciaOrb': orb}
    pc = perchart.PerChart(astroextra.base_params(data))
    pc.getChartObj()
    return pc


def _sep(a, b):
    d = abs(a - b) % 360.0
    return min(d, 360.0 - d)


def _expected(pc, orb):
    planets = const.LIST_OBJECTS_TRADITIONAL if pc.tradition else pc.objlists
    lon = {p: pc.chart.getObject(p).lon for p in planets}
    angles = {a: pc.chart.getAngle(a).lon for a in const.LIST_ANGLES}
    out = {}
    for kind, mirror in (('antiscia', lambda x: (180.0 - x) % 360.0), ('cantiscia', lambda x: (360.0 - x) % 360.0)):
        pairs = {}
        for p in planets:
            m = mirror(lon[p])
            for q in planets:
                if q != p and _sep(m, lon[q]) <= orb:
                    pairs.setdefault(frozenset((p, q)), _sep(m, lon[q]))
            for a, alon in angles.items():
                if _sep(m, alon) <= orb:
                    pairs.setdefault(frozenset((p, a)), _sep(m, alon))
        out[kind] = pairs
    return out


def _got(pc):
    res = pc.getChartObj()['antiscias']
    out = {}
    for kind in ('antiscia', 'cantiscia'):
        pairs = {}
        for a, b, d in res[kind]:
            key = frozenset((a, b))
            assert key not in pairs, f'{kind} 同一对记了两次:{a}/{b}'
            pairs[key] = d
        out[kind] = pairs
    return out


def test_antiscia_contacts_match_independent_mirror_every_orb():
    """五档容许度 × 五张盘:接触对集合与角距 = 独立镜像重算。"""
    for chart in CHARTS:
        for orb in ORBS:
            pc = _pc(chart, orb)
            want, got = _expected(pc, orb), _got(pc)
            for kind in ('antiscia', 'cantiscia'):
                assert set(got[kind]) == set(want[kind]), (chart['date'], orb, kind, set(got[kind]) ^ set(want[kind]))
                for k, d in want[kind].items():
                    assert abs(got[kind][k] - d) < 1e-9, (chart['date'], orb, kind, sorted(k), got[kind][k], d)


def test_antiscia_orb_tiers_are_distinguished():
    """档位彼此有别:五张盘合起来,每放宽一档都至少多出一对(档位不是摆设),且严格单调包含。"""
    totals = []
    for orb in ORBS:
        n = 0
        for chart in CHARTS:
            g = _got(_pc(chart, orb))
            n += len(g['antiscia']) + len(g['cantiscia'])
        totals.append(n)
    assert all(a < b for a, b in zip(totals, totals[1:])), totals


def test_cross_sign_contacts_are_counted():
    """跨座界的接触照算:五张盘 3° 档里至少有一对两端不在同一星座(旧收集器一律漏掉)。"""
    cross = 0
    for chart in CHARTS:
        pc = _pc(chart, 3)
        for kind, mirror in (('antiscia', lambda x: (180.0 - x) % 360.0), ('cantiscia', lambda x: (360.0 - x) % 360.0)):
            for a, b, _d in pc.getChartObj()['antiscias'][kind]:
                ma = mirror(pc.chart.getObject(a).lon)
                ob = pc.chart.getAngle(b) if b in const.LIST_ANGLES else pc.chart.getObject(b)
                if int(ma // 30) != int(ob.lon // 30):
                    cross += 1
    assert cross > 0


def test_orb_boundary_is_inclusive():
    """容许度是闭区间:角距恰好等于容许度的那一对照算(与前端择日映点、量化盘镜像的 ≤ 同判)。"""
    pc = _pc(CHARTS[0], 3)
    planets = const.LIST_OBJECTS_TRADITIONAL if pc.tradition else pc.objlists
    a, b = planets[0], planets[1]
    obj_a = pc.chart.getObject(a).copy()
    obj_a.relocate((180.0 - obj_a.lon) % 360.0)
    d = _sep(obj_a.lon, pc.chart.getObject(b).lon)
    pc._antisciaOrb = d                      # 容许度恰好等于这一对的角距
    hit = [x for x, dd in pc._antisciaContacts(planets, obj_a, a) if x.id == b]
    assert hit, (a, b, d)
    pc._antisciaOrb = d - 1e-9               # 小一丝就不算
    assert not [x for x, dd in pc._antisciaContacts(planets, obj_a, a) if x.id == b]
