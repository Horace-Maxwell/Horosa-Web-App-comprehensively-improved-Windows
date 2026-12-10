# -*- coding: utf-8 -*-
"""Chara 大运「第 9 座足性(BPHS 46)」档:期长按 BPHS 46.155–167 逐座另算。
  · 三座一足:白羊–双子、天秤–人马为奇足,其余为偶足;每座按**自身**足性数到座主(奇足顺、偶足逆),距离 − 1 = 年(主在本座 12 年);
  · 天蝎 / 水瓶双主:两主同在本座 12 年;一在本座、一在外 → 数到在外者;都在外 → 取强者;
  · 整序方向看上升起第 9 座的足性;主庙 +1、落 −1。
期望值在这里按规则手算,不调引擎的数法。"""
import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from flatlib import const
from astrostudy.india import dasha_extended as dx

SIGNS = list(const.LIST_SIGNS)
ODD_FOOT = {const.ARIES, const.TAURUS, const.GEMINI, const.LIBRA, const.SCORPIO, const.SAGITTARIUS}


def _count(from_sign, to_sign, forward):
    i, j = SIGNS.index(from_sign), SIGNS.index(to_sign)
    d = ((j - i) % 12) + 1 if forward else ((i - j) % 12) + 1
    return 12 if d - 1 <= 0 else d - 1


def test_each_sign_counts_by_its_own_foot():
    # 七政各落一座(无庙落):金牛(奇足)顺数到金星、巨蟹(偶足)逆数到月亮 —— 与「逐座奇偶象」档在金牛 / 狮子 / 天蝎 / 水瓶上数向相反
    ps = {const.SUN: const.ARIES, const.MOON: const.LEO, const.MERCURY: const.LIBRA, const.VENUS: const.CAPRICORN,
          const.MARS: const.GEMINI, const.JUPITER: const.AQUARIUS, const.SATURN: const.TAURUS,
          const.NORTH_NODE: const.VIRGO, const.SOUTH_NODE: const.PISCES}
    for sign in (const.TAURUS, const.LEO, const.CANCER, const.SAGITTARIUS):
        lord = dx.SIGN_LORDS[sign]
        want = _count(sign, ps[lord], sign in ODD_FOOT)
        got = dx.chara_period_years(sign, ps, dignity_rule='none', bphs=True)
        assert got == want, (sign, lord, got, want)
    # 判别:金牛(奇足、偶象)两档数向相反,年数不同
    assert dx.chara_period_years(const.TAURUS, ps, dignity_rule='none', bphs=True) != dx.chara_period_years(const.TAURUS, ps, dignity_rule='none')


def test_dual_lords_follow_bphs():
    base = {const.SUN: const.ARIES, const.MOON: const.LEO, const.MERCURY: const.LIBRA, const.VENUS: const.CAPRICORN,
            const.JUPITER: const.AQUARIUS, const.SATURN: const.TAURUS, const.NORTH_NODE: const.TAURUS}
    # 天蝎(奇足):计都、火星都在天蝎 → 12 年
    both = dict(base, **{const.MARS: const.SCORPIO, const.SOUTH_NODE: const.SCORPIO})
    assert dx.chara_period_years(const.SCORPIO, both, dignity_rule='none', bphs=True) == 12
    # 计都在天蝎、火星在外(双子)→ 数到火星。缺省档同样取在外的火星(此前取占座的计都给 12 年),
    # 只是数法按自身奇偶象:天蝎偶象逆数到双子 = 第 6 座 → 5 年
    ketu_in = dict(base, **{const.MARS: const.GEMINI, const.SOUTH_NODE: const.SCORPIO})
    assert dx.chara_period_years(const.SCORPIO, ketu_in, dignity_rule='none', bphs=True) == _count(const.SCORPIO, const.GEMINI, True)
    assert dx.chara_period_years(const.SCORPIO, ketu_in, dignity_rule='none') == 5
    # 火星在天蝎、计都在外(双鱼)→ 数到计都
    mars_in = dict(base, **{const.MARS: const.SCORPIO, const.SOUTH_NODE: const.PISCES})
    assert dx.chara_period_years(const.SCORPIO, mars_in, dignity_rule='none', bphs=True) == _count(const.SCORPIO, const.PISCES, True)


def test_ninth_foot_sets_direction_and_bphs_periods_reach_the_timeline():
    ps = {const.SUN: const.ARIES, const.MOON: const.LEO, const.MERCURY: const.LIBRA, const.VENUS: const.CAPRICORN,
          const.MARS: const.GEMINI, const.JUPITER: const.AQUARIUS, const.SATURN: const.TAURUS,
          const.NORTH_NODE: const.VIRGO, const.SOUTH_NODE: const.PISCES}
    for lagna in SIGNS:
        r = dx.chara_dasha(lagna, ps, direction_rule='ninth_foot', dignity_rule='none')
        ninth = SIGNS[(SIGNS.index(lagna) + 8) % 12]
        direction = 1 if ninth in ODD_FOOT else -1
        order = [SIGNS[(SIGNS.index(lagna) + direction * i) % 12] for i in range(12)]
        assert [m['rasi'] for m in r['mahadashas']] == order, lagna
        for m in r['mahadashas']:
            assert m['years'] == dx.chara_period_years(m['rasi'], ps, dignity_rule='none', bphs=True), (lagna, m['rasi'])


def test_dignity_none_skips_the_plus_minus_one():
    # 「不施」档:座主庙旺 / 落陷都不加减(白羊→火星:摩羯庙 9 年、巨蟹落 3 年);缺省档同盘 10 / 2,两档可判别;并且到得了整条大运
    assert dx.chara_period_years(const.ARIES, {const.MARS: const.CAPRICORN}, dignity_rule='none') == 9
    assert dx.chara_period_years(const.ARIES, {const.MARS: const.CANCER}, dignity_rule='none') == 3
    assert dx.chara_period_years(const.ARIES, {const.MARS: const.CAPRICORN}) == 10
    assert dx.chara_period_years(const.ARIES, {const.MARS: const.CANCER}) == 2
    ps = {const.SUN: const.ARIES, const.MOON: const.LEO, const.MERCURY: const.LIBRA, const.VENUS: const.CAPRICORN,
          const.MARS: const.CAPRICORN, const.JUPITER: const.AQUARIUS, const.SATURN: const.TAURUS,
          const.NORTH_NODE: const.VIRGO, const.SOUTH_NODE: const.PISCES}
    plain = {m['rasi']: m['years'] for m in dx.chara_dasha(const.ARIES, ps, dignity_rule='none')['mahadashas']}
    dign = {m['rasi']: m['years'] for m in dx.chara_dasha(const.ARIES, ps)['mahadashas']}
    assert plain[const.ARIES] == 9 and dign[const.ARIES] == 10


def test_ninth_foot_antardashas_and_lords_follow_the_same_rule():
    # 上升白羊;计都在天蝎、火星在白羊 → BPHS 天蝎取在外的火星:座主显示火星,天蝎(奇足)顺数到白羊 6 − 1 = 5 年;
    # 中运各座的期长与大运同一数法(每座按自身足性数、双主按 BPHS),本座那一段 = 大运年数
    ps = {const.SUN: const.LEO, const.MOON: const.CANCER, const.MERCURY: const.VIRGO, const.VENUS: const.LIBRA,
          const.MARS: const.ARIES, const.JUPITER: const.PISCES, const.SATURN: const.CAPRICORN,
          const.NORTH_NODE: const.TAURUS, const.SOUTH_NODE: const.SCORPIO}
    r = dx.chara_dasha(const.ARIES, ps, direction_rule='ninth_foot')
    by = {m['rasi']: m for m in r['mahadashas']}
    assert by[const.SCORPIO]['lord'] == const.MARS and by[const.SCORPIO]['years'] == 5
    assert dx.chara_dasha(const.ARIES, ps)['mahadashas'][[m['rasi'] for m in dx.chara_dasha(const.ARIES, ps)['mahadashas']].index(const.SCORPIO)]['lord'] == const.MARS   # 缺省档「一在一外取在外者」同 BPHS
    for m in r['mahadashas']:
        for ad in m['antardashas']:
            assert ad['periodYears'] == dx.chara_period_years(ad['rasi'], ps, bphs=True), (m['rasi'], ad['rasi'])
        own = [ad for ad in m['antardashas'] if ad['rasi'] == m['rasi']][0]
        assert own['periodYears'] == m['years'], m['rasi']


def test_dual_lord_stronger_follows_the_strength_order_switch():
    # 天蝎两主都在外:计都在金牛(同座日 / 月 / 金,标准链按同座星数判它强),火星在狮子 29.5°(度数最高 = AK)
    # → 「强弱判据序 = 标准链」取计都,「AK 优先」取火星;页面开关经 build_extended_dashas 到得了,经典「取强」变体同口径
    ps = {const.SUN: const.TAURUS, const.MOON: const.TAURUS, const.VENUS: const.TAURUS, const.SOUTH_NODE: const.TAURUS,
          const.MARS: const.LEO, const.MERCURY: const.GEMINI, const.JUPITER: const.LIBRA, const.SATURN: const.CAPRICORN,
          const.NORTH_NODE: const.SCORPIO}
    lons = {const.SUN: 35.0, const.MOON: 40.0, const.VENUS: 45.0, const.SOUTH_NODE: 50.0, const.MARS: 149.5,
            const.MERCURY: 65.0, const.JUPITER: 190.0, const.SATURN: 280.0, const.NORTH_NODE: 230.0}
    # 罗睺在天蝎(本座)→ BPHS 取在外的火星,用不着取强;把罗睺挪出去造「两主都在外」
    ps[const.NORTH_NODE] = const.VIRGO
    lons[const.NORTH_NODE] = 170.0
    lord = lambda order: {m['rasi']: m['lord'] for m in dx.chara_dasha(const.ARIES, ps, lons, direction_rule='ninth_foot', strength_order=order)['mahadashas']}[const.SCORPIO]
    assert lord('standard') == const.SOUTH_NODE
    assert lord('ak_first') == const.MARS
    via = lambda order: {m['rasi']: m['lord'] for m in dx.build_extended_dashas({
        'lagna_sign': const.ARIES, 'planet_signs': ps, 'planet_lons': lons,
        'dashaVariants': {'charaDirection': 'ninth_foot', 'jaiminiStrengthOrder': order}})['chara']['mahadashas']}[const.SCORPIO]
    assert (via('standard'), via('ak_first')) == (const.SOUTH_NODE, const.MARS)
    yrs = lambda order: {m['rasi']: m['years'] for m in dx.chara_dasha(const.ARIES, ps, lons, direction_rule='ninth_foot', strength_order=order)['mahadashas']}[const.SCORPIO]
    assert yrs('standard') != yrs('ak_first')   # 数到的座主不同,年数随之
    # 经典口径的「取强」变体(缺省方向档 + variant='stronger')同样随判据序
    strong = lambda order: {m['rasi']: m['lord'] for m in dx.chara_dasha(const.ARIES, ps, lons, variant='stronger', strength_order=order)['mahadashas']}[const.SCORPIO]
    assert (strong('standard'), strong('ak_first')) == (const.SOUTH_NODE, const.MARS)
