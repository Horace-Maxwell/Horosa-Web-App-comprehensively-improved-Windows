# 容许度体系批双向量锚(flatlib aspects 请求级 orb 政策)。
from astrostudy.perchart import PerChart, push_classical_request, pop_classical_request
from flatlib import aspects as fasp

BASE = {'date': '1991/08/21', 'time': '14:30:00', 'zone': '+08:00', 'lat': '31n14', 'lon': '121e28'}


def _aspect_pairs(data):
    """主相位对集合(id×id×asp)。真链路语义:端点在复合临界区内构造+取相位,
    测试同构地以 push_classical_request 包裹(直接裸构造=政策未生效,不代表线上行为)。"""
    tokens = push_classical_request(dict(data))
    try:
        pc = PerChart(dict(data))
        res = pc.getAspects()
    finally:
        pop_classical_request(tokens)
    pairs = set()
    for a, cat in res.items():
        for k in ('Exact', 'Applicative', 'Separative'):
            for o in cat.get(k, []):
                if o.get('asp') in (0, 60, 90, 120, 180):
                    pairs.add((a, o['id'], o['asp']))
    return pairs


def test_push_pop_pairing_and_default():
    t = push_classical_request(dict(BASE))
    assert t[6] is None   # 默认 perObject+0 加成 → 不 push
    pop_classical_request(t)
    t2 = push_classical_request({**BASE, 'orbSystem': 'byAspect'})
    assert t2[6] is not None
    assert fasp._orbPolicy['mode'] == 'byAspect'
    pop_classical_request(t2)
    assert fasp._orbPolicy['mode'] == 'perObject'   # 还原锚


def test_by_aspect_tightens():
    p0 = _aspect_pairs(dict(BASE))
    p1 = _aspect_pairs({**BASE, 'orbSystem': 'byAspect'})
    # 按相位名封顶(8/4°)严于星体轨(日15/月12):对集必 ⊆ 且真收紧
    assert p1 <= p0
    assert len(p1) < len(p0), (len(p0), len(p1))


def test_whole_sign_changes_set():
    p0 = _aspect_pairs(dict(BASE))
    p1 = _aspect_pairs({**BASE, 'orbSystem': 'wholeSign'})
    assert p0 != p1   # 整星座位相=跨界宽入/出界剔除,集合必变
    p2 = _aspect_pairs({**BASE, 'orbSystem': 'wholeSignMoiety'})
    assert p2 <= p1   # 半距和收紧是 wholeSign 的子集


def test_luminary_bonus_expands():
    p0 = _aspect_pairs(dict(BASE))
    p1 = _aspect_pairs({**BASE, 'luminaryOrbBonus': 30})
    assert p0 <= p1   # 只放大不收缩


def test_default_vector_parity():
    a = _aspect_pairs(dict(BASE))
    b = _aspect_pairs({**BASE, 'orbSystem': 'perObject', 'luminaryOrbBonus': 0})
    assert a == b


def test_luminary_bonus_scales_only_sun_moon_own_orb():
    """发光体轨加成只放大日、月自身轨;上升 / 天顶没有自身轨(orb = -1),加成不碰它们 ——
    曾把它们列进放大名单,-1 × 1.3 = -1.3 让整星座半距和 / 简单相位的中值轨反被收紧。"""
    from flatlib.datetime import Datetime
    from flatlib.geopos import GeoPos
    from flatlib.chart import Chart
    c = Chart(Datetime('1991/08/21', '14:30', '+08:00'), GeoPos('31n14', '121e28'))
    sun, moon, mars, asc, mc = (c.get(i) for i in ('Sun', 'Moon', 'Mars', 'Asc', 'MC'))
    assert asc.orb() < 0 and mc.orb() < 0   # 前提:四轴无自身轨
    for mode in ('perObject', 'wholeSignMoiety'):
        tok = fasp.push_request_orb_policy(mode, 30)
        try:
            assert abs(fasp._effOrb(sun) - sun.orb() * 1.3) < 1e-9
            assert abs(fasp._effOrb(moon) - moon.orb() * 1.3) < 1e-9
            assert fasp._effOrb(mars) == mars.orb()
            assert fasp._effOrb(asc) == asc.orb() and fasp._effOrb(mc) == mc.orb()
        finally:
            fasp.pop_request_orb_policy(tok)


def test_luminary_bonus_only_expands_under_moiety():
    """整星座半距和下加成也只放大不收缩(多张盘逐对核)。"""
    for date in ('1991/08/21', '1975/02/03', '2004/11/30', '1962/07/14'):
        base = {**BASE, 'date': date, 'orbSystem': 'wholeSignMoiety'}
        assert _aspect_pairs(base) <= _aspect_pairs({**base, 'luminaryOrbBonus': 30}), date


def test_luminary_bonus_each_tier_through_request_path():
    """四档(0 / 10 / 20 / 30%)走请求级政策真路径:日、月有效轨 = 自身轨 ×(1 + 档值),别的星与四轴原值;
    多盘合起来成相的星对随档单调包含、且每升一档至少多出一对(档位彼此分得开)。
    比星对不比相位名:轨放宽后同一对可能改判成另一个相位(取第一个落入容许度的相位),那是相位匹配的事,不是加成。"""
    from flatlib.datetime import Datetime
    from flatlib.geopos import GeoPos
    from flatlib.chart import Chart
    c = Chart(Datetime('1991/08/21', '14:30', '+08:00'), GeoPos('31n14', '121e28'))
    objs = {i: c.get(i) for i in ('Sun', 'Moon', 'Venus', 'Saturn', 'Asc', 'MC')}
    for b in (0, 10, 20, 30):
        tokens = push_classical_request({**BASE, 'luminaryOrbBonus': b})
        try:
            for i, o in objs.items():
                want = o.orb() * (1 + b / 100.0) if i in ('Sun', 'Moon') else o.orb()
                assert abs(fasp._effOrb(o) - want) < 1e-9, (b, i)
        finally:
            pop_classical_request(tokens)
    dates = ('1991/08/21', '1975/02/03', '2004/11/30', '1962/07/14', '1988/12/21', '1999/03/09', '2011/10/27', '1983/05/30')
    totals = []
    prev = None
    for b in (0, 10, 20, 30):
        cur = [{frozenset((x, y)) for x, y, _asp in _aspect_pairs({**BASE, 'date': d, 'luminaryOrbBonus': b})} for d in dates]
        if prev is not None:
            assert all(p <= q for p, q in zip(prev, cur)), b
        totals.append(sum(len(x) for x in cur))
        prev = cur
    assert all(a < b for a, b in zip(totals, totals[1:])), totals
