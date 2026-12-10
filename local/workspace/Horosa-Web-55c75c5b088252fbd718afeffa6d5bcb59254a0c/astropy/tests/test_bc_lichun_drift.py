# -*- coding: utf-8 -*-
"""远古年份的年柱 / 农历年:按本历年立春(太阳视黄经 315°)本身判,不写死「一、二月」。

儒略历相对季节约 128 年漂一天:公元前 3200 年前后立春漂到二月底以后,公元前 5000 年约三月中、
公元前 8000 年约四月初、公元前 12000 年约五月初。此前两处写死:
  · 术数引擎共享件 kin_year_domain:「一、二月且月支子 / 丑才算上一年」→ 立春前的三~五月被算成新的一年;
  · 农历月表 NongLi.computeYearGanZi:「月表前三项里的冬月 / 腊月归上一年」→ 立春前的腊月被标成下一年,
    经历法服务(/nongli)传到太乙等页的年柱。
期望值与 Java 八字 BaZiLichunWindowTest.farBcLichunDriftsPastFebruary 同一张表。
"""
import random

import kin_year_domain as K
from astrostudy.jieqi import NongLi as NL

FAR_BC = [
    ((-5000, 3, 5), "庚子", "己丑"), ((-5000, 3, 20), "辛丑", "庚寅"), ((-5000, 1, 10), "庚子", "丁亥"),
    ((-8000, 3, 25), "庚子", "己丑"), ((-8000, 6, 10), "辛丑", "壬辰"),
    ((-12000, 4, 20), "庚申", "己丑"), ((-12000, 5, 20), "辛酉", "庚寅"), ((-12000, 1, 15), "庚申", "丙戌"),
]


def test_far_bc_year_pillar_follows_lichun():
    for (y, m, d), year_gz, month_gz in FAR_BC:
        assert K.extreme_pillars(y, m, d, 12, 0)[:2] == (year_gz, month_gz), (y, m, d)
        assert K.sun_year_month(y, m, d, 12, 0) == (year_gz, month_gz), (y, m, d)


def _old_rule_year(y, m, d, h, mi):
    from flatlib.ephem import swe
    from flatlib import const
    ay = y + 1 if y < 0 else y
    slon = swe.sweObject(const.SUN, K._jdn(ay, m, d) - 0.5 + (h + mi / 60.0) / 24.0 - 8 / 24.0, swe.SEDEFAULT_FLAG)["lon"]
    mz = (int(((slon - 315.0) % 360.0) // 30.0) + 2) % 12
    return ay - 1 if (m <= 2 and mz in (0, 1)) else ay, slon, ay


def test_same_as_before_where_lichun_stays_in_february():
    # 公元前 2500 年到公元 9999 年立春都在一月下旬~二月:新判法与旧「一、二月」判法逐例相同(零回归)
    # 日子抽到月末(闰年十二月三十一日太阳走过的角度超过 360°,只取 1~28 日会漏掉)
    rnd = random.Random(20261209)
    month_end = {1: 31, 2: 28, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31}
    for _ in range(4000):
        y = rnd.randint(-2500, 9999) or 1
        m, h, mi = rnd.randint(1, 12), rnd.randint(0, 23), rnd.randint(0, 59)
        d = rnd.choice([1, month_end[m], rnd.randint(1, month_end[m])])
        old, slon, ay = _old_rule_year(y, m, d, h, mi)
        new = ay - 1 if K._before_lichun(ay, m, slon) else ay
        assert new == old, (y, m, d, h, mi)


def test_leap_year_december_31_stays_in_year():
    # 闰年 366 天长过一个回归年:十二月三十一日六点以后太阳自元旦走过的角度已过 360°,不能取模后当成「未立春」
    for y, expect in ((2024, "甲辰"), (1896, "丙申"), (1600, "庚子"), (-501, "庚子")):
        for h in (0, 6, 12, 23):
            assert K.extreme_pillars(y, 12, 31, h, 0)[0] == expect, (y, h)


def _months(year):
    res = NL.NongLi({"year": str(year), "zone": "+08:00", "lat": "39n54", "lon": "116e24"}).compute()
    return [(m["date"], m["name"], m.get("leap"), m["year"]) for m in res["months"]]


def test_lunar_year_label_starts_at_zhengyue():
    # 公元前 8000 年:腊月(03-19 朔)在立春前,属庚子年;此前标成辛丑
    rows = {r[0]: r for r in _months(-8000)}
    assert rows["-8000-03-19"][1:] == ("腊月", 0, "庚子")
    # 公元 1 年表里的腊月(公元 1 年 1 月)属公元前 1 年庚申(无 0 年);此前标成辛酉
    rows = {r[0]: r for r in _months(1)}
    assert rows["01-01-13"][1:] == ("腊月", 0, "庚申")
    # 现代不变:2026 年一月的腊月属乙巳、正月起丙午
    names = [(r[1], r[3]) for r in _months(2026)]
    assert ("腊月", "乙巳") in names and ("正月", "丙午") in names
    for name, gz in names:
        if name == "正月":
            break
        assert gz == "乙巳", names
