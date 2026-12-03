# -*- coding: utf-8 -*-
"""月空六口径逐时刻按定义另算(与引擎 isVOC 逐刻相同),且六口径两两分得开。
目标星 = 七政(不含月亮本身);主相位 = 合 / 六合 / 四分 / 三合 / 对分。定义:
  classic(1647):对目标星无「容许度内的入相 / 正合」即空(相位表同判:相位成立 = 任一方自有轨够到,再看入相 / 正合);
  by_orb:同上且 orb ≤ 12°30′ 才算;
  by_sign_perfect:月亮前进到某主相位精确点的弧 ≤ 本座余度 → 非空;
  by_sign_orb(16c):前进到「精确点 − 该对容许度(两星自有轨取大)」的弧 ≤ 本座余度 → 非空;
  kenodromia(Antiochus):前方 30° 内有任一主相位可完成 → 非空;
  exempt4:按 classic 判空后,月落金牛 / 巨蟹 / 射手 / 双鱼则不空。
前推弧 = 月亮追上精确点时自己所走的弧,按两星此刻实际速度算(黄经差 × 月速 ÷(月速 − 目标星速));
目标星在月亮追上前先出了那一座、合在下一座完成的,不算「本座内完成」。"""
import os
import sys
import itertools
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from flatlib import const, aspects
from astrostudy.perchart import PerChart

SEVEN = [const.SUN, const.MERCURY, const.VENUS, const.MARS, const.JUPITER, const.SATURN]
ANG = [0, 60, 90, 120, 180]
EXEMPT = (const.TAURUS, const.CANCER, const.SAGITTARIUS, const.PISCES)
MODES = ('classic', 'by_orb', 'by_sign_perfect', 'by_sign_orb', 'kenodromia', 'exempt4')


def _moments():
    # 2026-03-01 起每 7 小时一刻,共 200 刻(约 58 天,月亮走过两圈多)
    from datetime import datetime, timedelta
    t0 = datetime(2026, 3, 1, 0, 0)
    for i in range(200):
        t = t0 + timedelta(hours=7 * i)
        yield t.strftime('%Y/%m/%d'), t.strftime('%H:%M:00')


def _pc(date, time):
    pc = PerChart({'zone': '+00:00', 'lat': '51n30', 'lon': '0w07', 'hsys': 1, 'zodiacal': 0, 'date': date, 'time': time})
    pc.getChartObj()
    return pc


def _ahead(moon, other):
    out = []
    scale = moon.lonspeed / (moon.lonspeed - other.lonspeed)
    for a in ANG:
        for pt in ((other.lon - a) % 360.0, (other.lon + a) % 360.0):
            x = (pt - moon.lon) % 360.0
            if x > 1e-9:
                out.append(x * scale)
    return out


def _expected(pc):
    ch = pc.chart
    moon = ch.getObject(const.MOON)
    remain = 30.0 - moon.signlon
    table, table125, perfect, approach, keno, exact = False, False, False, False, False, False
    for pid in SEVEN:
        other = ch.getObject(pid)
        asp = aspects.getAspect(moon, other, const.MAJOR_ASPECTS)
        role = asp.getRole(moon.id)
        if asp.exists() and role['movement'] in (const.APPLICATIVE, const.EXACT):
            table = True
            if abs(asp.orb) <= 12.5:
                table125 = True
            if role['movement'] == const.EXACT:
                exact = True
        L = max(float(moon.orb()), float(other.orb())) * moon.lonspeed / (moon.lonspeed - other.lonspeed)
        for x in _ahead(moon, other):
            if x <= remain + 1e-9:
                perfect = True
            if x - L <= remain + 1e-9:
                approach = True
            if x <= 30.0 + 1e-9:
                keno = True
    classic = not table
    # 此刻正合 = 正在完成(精确点刚在身后,前推看不到);16c 另并入容许度内的入相 / 正合(本就已逼近)
    return {'classic': classic, 'by_orb': not table125, 'by_sign_perfect': not (perfect or exact),
            'by_sign_orb': not (approach or table), 'kenodromia': not (keno or exact),
            'exempt4': classic and moon.sign not in EXEMPT}


def test_each_mode_matches_its_definition_and_modes_are_pairwise_distinct():
    rows = []
    for date, time in _moments():
        pc = _pc(date, time)
        want = _expected(pc)
        got = {m: bool(pc.dynchart.isVOC(const.MOON, m)) for m in MODES}
        assert got == want, (date, time, got, want)


def test_modes_are_pairwise_distinct():
    """六口径两两分得开(每一对至少在一个时刻判得不同;逐时扫描,各对都找到即停)。"""
    from datetime import datetime, timedelta
    pending = set(itertools.combinations(MODES, 2))
    t0 = datetime(2026, 1, 1, 0, 0)
    for i in range(24 * 200):
        t = t0 + timedelta(hours=i)
        pc = _pc(t.strftime('%Y/%m/%d'), t.strftime('%H:%M:00'))
        got = {m: bool(pc.dynchart.isVOC(const.MOON, m)) for m in MODES}
        pending = {(a, b) for a, b in pending if got[a] == got[b]}
        if not pending:
            break
    assert not pending, sorted(pending)


def test_classic_ignores_outer_planets_unless_included():
    """1647 没有三王星:只对外行星入相的月亮,classic 判空;「计外行星」开着才不空(且与 includeOuter 的几何口径一致)。"""
    seen = False
    for date, time in _moments():
        pc = _pc(date, time)
        if pc.dynchart.isVOC(const.MOON, 'classic') and not pc.dynchart.isVOC(const.MOON, 'classic', True):
            seen = True
            break
    assert seen


def test_vocModes_rides_on_the_chart_and_equals_isVOC():
    """盘面月亮对象随盘带六口径 ×(只计七政 / 加计三王星)的判空结果,逐口径逐刻 = isVOC(前端按自己那一档直接取)。"""
    seen = set()
    for date, time in itertools.islice(_moments(), 0, 200, 4):
        pc = _pc(date, time)
        moon = [o for o in pc.getChartObj()['objects'] if getattr(o, 'id', None) == const.MOON][0]
        vm = moon.vocModes
        assert sorted(vm) == sorted(MODES)
        for m in MODES:
            for i, outer in enumerate((False, True)):
                assert vm[m][i] == pc.dynchart.isVOC(const.MOON, m, outer), (date, time, m, outer)
        seen.add(tuple(vm[m][0] for m in MODES))
    assert len(seen) > 3   # 判别力:各刻的六口径组合确有不同


def test_classic_counts_an_aspect_only_the_other_planets_orb_reaches():
    """相位成立 = 任一方自有轨够到:伦敦 2026-03-22 12:00 月在金牛 17°44′ 入相太阳六合、偏离 14.13°,
    月轨 12° 够不到(月亮一侧 inOrb 为假,盘面月亮那一栏相位表里没有这一条)、太阳轨 15° 够得到 → 1647 判不空;
    同盘容许度法(12°30′ 以内才算)只剩天王星合相可解 → 只计七政时判空、加计三王星时不空。"""
    pc = _pc('2026/03/22', '12:00:00')
    moon, sun = pc.chart.getObject(const.MOON), pc.chart.getObject(const.SUN)
    asp = aspects.getAspect(moon, sun, const.MAJOR_ASPECTS)
    assert asp.type == 60 and 12.5 < abs(asp.orb) < 15 and asp.exists() and not asp.getRole(const.MOON)['inOrb']
    vm = pc.dynchart.vocAllModes(const.MOON)
    assert vm['classic'] == [False, False]
    assert vm['by_orb'] == [True, False]


def test_exact_aspect_now_is_not_void_and_16c_void_implies_1647_void_under_every_orb_system():
    """伦敦 2026-04-17 12:00 月在白羊 27°34′、与太阳正合(已过 0.08°):1647 不空,本座内须完成 / 出座前逼近容许度 / 30° 法
    也都不空(此刻就在完成;此前前推看不到身后的精确点 → 三档误判空)。另:五种容许度判据下逐刻「16c 判空 ⇒ 1647 判空」。"""
    from astrostudy.perchart import push_classical_request, pop_classical_request
    pc = _pc('2026/04/17', '12:00:00')
    vm = pc.dynchart.vocAllModes(const.MOON)
    assert [vm[m][0] for m in ('classic', 'by_sign_perfect', 'by_sign_orb', 'kenodromia')] == [False, False, False, False]
    policies = [{}, {'luminaryOrbBonus': 50}, {'orbSystem': 'byAspect'}, {'orbSystem': 'wholeSign'}, {'orbSystem': 'wholeSignMoiety', 'luminaryOrbBonus': 30}]
    for pol in policies:
        for date, time in itertools.islice(_moments(), 0, 200, 5):
            d = {'zone': '+00:00', 'lat': '51n30', 'lon': '0w07', 'hsys': 1, 'zodiacal': 0, 'date': date, 'time': time, **pol}
            tok = push_classical_request(d)
            try:
                vm = PerChart(d).dynchart.vocAllModes(const.MOON)
            finally:
                pop_classical_request(tok)
            for i in (0, 1):
                assert not (vm['by_sign_orb'][i] and not vm['classic'][i]), (pol, date, time, i)


def test_16c_pair_orb_follows_each_orb_system_independently():
    """「出座前逼近容许度」的该对容许度按定义另算(不调被测函数):星体轨 = 两星有效轨取大(日月 × (1 + 发光体加成)),
    按相位名 = 该相位的轨(合 / 冲 / 刑 / 三合 8°、六合 4°),整星座两档 = 0;逐刻与引擎比,并要求每种判据下确有与缺省判法不同的时刻。"""
    from astrostudy.perchart import push_classical_request, pop_classical_request
    BY_ASPECT = {0: 8.0, 180: 8.0, 90: 8.0, 120: 8.0, 60: 4.0}
    LUM = (const.SUN, const.MOON)

    def pair_orb(moon, other, a, pol):
        mode = pol.get('orbSystem') or 'perObject'
        if mode in ('wholeSign', 'wholeSignMoiety'):
            return 0.0
        if mode == 'byAspect':
            return BY_ASPECT[a]
        bonus = float(pol.get('luminaryOrbBonus') or 0) / 100.0
        eff = lambda o: float(o.orb()) * ((1.0 + bonus) if o.id in LUM else 1.0)
        return max(eff(moon), eff(other))

    def expected(pc, pol):
        ch = pc.chart
        moon = ch.getObject(const.MOON)
        remain = 30.0 - moon.signlon
        table, approach = False, False
        for pid in SEVEN:
            other = ch.getObject(pid)
            asp = aspects.getAspect(moon, other, const.MAJOR_ASPECTS)
            if asp.exists() and asp.getRole(moon.id)['movement'] in (const.APPLICATIVE, const.EXACT):
                table = True
            for a in ANG:
                L = pair_orb(moon, other, a, pol)
                for pt in ((other.lon - a) % 360.0, (other.lon + a) % 360.0):
                    x = (pt - moon.lon) % 360.0
                    if x > 1e-9 and x - L <= remain + 1e-9:
                        approach = True
        return not (table or approach)

    policies = [{'luminaryOrbBonus': 50}, {'orbSystem': 'byAspect'}, {'orbSystem': 'wholeSign'}]
    base = {}
    for date, time in itertools.islice(_moments(), 0, 200, 2):
        base[(date, time)] = _pc(date, time).dynchart.isVOC(const.MOON, 'by_sign_orb')
    for pol in policies:
        differs = 0
        for date, time in itertools.islice(_moments(), 0, 200, 2):
            d = {'zone': '+00:00', 'lat': '51n30', 'lon': '0w07', 'hsys': 1, 'zodiacal': 0, 'date': date, 'time': time, **pol}
            tok = push_classical_request(d)
            try:
                pc = PerChart(d)
                got = bool(pc.dynchart.isVOC(const.MOON, 'by_sign_orb'))
                want = expected(pc, pol)
            finally:
                pop_classical_request(tok)
            assert got == want, (pol, date, time, got, want)
            differs += int(got != base[(date, time)])
        assert differs > 0, pol   # 判别力:这种判据下确有与缺省判法不同的时刻
