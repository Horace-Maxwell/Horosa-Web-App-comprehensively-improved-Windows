# -*- coding: utf-8 -*-
"""kin 系引擎共享·全年份域四柱回退。

sxtwl 在公元前/万年后越界(IndexError)或口径漂移;各 kin 引擎(太乙/奇门/金口/
皇极/五兆/…)的 gangzhi 家族在域外统一走本件——口径与主链(Java/前端/astrostudy)
完全一致:连续干支(公元 4 年甲子)、节气月柱(swe 太阳视黄经 15° 界,立春 315°)、
JDN 日柱(<1582-10-15 儒略)、五虎遁月干、五鼠遁时柱。域内(AD1~9999)各引擎
原路径零变(太乙 72 局等 golden 守恒)。
"""

_TG = "甲乙丙丁戊己庚辛壬癸"
_DZ = "子丑寅卯辰巳午未申酉戌亥"


def in_sxtwl_domain(year):
    return 1 <= year <= 9999


def _jdn(ay, m, d):
    a = (14 - m) // 12
    y4 = ay + 4800 - a
    m4 = m + 12 * a - 3
    if (ay, m, d) >= (1582, 10, 15):
        return d + (153 * m4 + 2) // 5 + 365 * y4 + y4 // 4 - y4 // 100 + y4 // 400 - 32045
    return d + (153 * m4 + 2) // 5 + 365 * y4 + y4 // 4 - 32083


def _before_lichun(ay, month, slon, zone_hours=8.0):
    """钟面那一刻是否还在本历年立春(太阳视黄经 315°)之前。
    不按「一、二月」判:儒略历相对季节每约 128 年漂一天,公元前 3200 年前后立春已漂到二月底以后,
    公元前 5000 年约三月中、公元前 12000 年约五月初;那些年份立春前的三~五月是上一年,远古一、二月里
    子 / 丑以外的月份也仍在立春前。太阳视黄经单调增,从本历年元旦零时(当地)起量:
    走过的角度小于元旦到 315° 的角度 = 尚未立春。立春全域都落在本历年第 18~130 天,下半年恒在立春之后;
    只在上半年比 —— 闰年 366 天长过一个回归年,十二月三十一日太阳走过的角度会超过 360° 绕回小角度。"""
    if month > 6:
        return False
    from flatlib.ephem import swe as _swe
    from flatlib import const as _const
    jd0 = _jdn(ay, 1, 1) - 0.5 - zone_hours / 24.0
    slon0 = _swe.sweObject(_const.SUN, jd0, _swe.SEDEFAULT_FLAG)['lon']
    return ((slon - slon0) % 360.0) < ((315.0 - slon0) % 360.0)


def extreme_pillars(year, month, day, hour, minute, after23=1, hour_gan_next=1, zone_hours=8.0):
    """显示年(BC 为负,无 0 年)→ (年柱, 月柱, 日柱, 时柱, 子时干支)。"""
    from flatlib.ephem import swe as _swe
    from flatlib import const as _const
    ay = year + 1 if year < 0 else year
    jdn = _jdn(ay, month, day)
    jd_ut = jdn - 0.5 + (hour + minute / 60.0) / 24.0 - zone_hours / 24.0
    slon = _swe.sweObject(_const.SUN, jd_ut, _swe.SEDEFAULT_FLAG)['lon']
    mz = (int(((slon - 315.0) % 360.0) // 30.0) + 2) % 12
    y_pillar = ay - 1 if _before_lichun(ay, month, slon, zone_hours) else ay
    yi = ((y_pillar - 4) % 60 + 60) % 60
    yTG = _TG[yi % 10] + _DZ[yi % 12]
    mg = ((yi % 10) % 5) * 2 + 2
    mTG = _TG[(mg + ((mz - 2) % 12)) % 10] + _DZ[mz]
    d_jdn = jdn + 1 if (hour == 23 and after23) else jdn
    di = ((d_jdn + 49) % 60 + 60) % 60
    dTG = _TG[di % 10] + _DZ[di % 12]
    hz = ((hour + 1) // 2) % 12
    if hour == 23:
        # hour_gan_next=0 = 时干用钟面当天(jdn,不进位)的日干起子时,与日柱开关完全独立;
        # 此前取 di(已按 after23 进位的日柱干)→ (1,0) 得 壬寅日 庚子时,与 Java BaZiHelper / 本地引擎(壬寅日 戊子时)分叉。
        h_day_tg = (((jdn + 1 + 49) % 60 + 60) % 60) % 10 if hour_gan_next else (((jdn + 49) % 60 + 60) % 60) % 10
        hTG = _TG[(h_day_tg % 5 * 2) % 10] + _DZ[0]
    else:
        hTG = _TG[((di % 10) % 5 * 2 + hz) % 10] + _DZ[hz]
    ziTG = _TG[((di % 10) % 5 * 2) % 10] + _DZ[0]
    return yTG, mTG, dTG, hTG, ziTG


def sun_year_month(year, month, day, hour, minute, zone_hours=8.0):
    """钟面那一刻的年柱、月柱(太阳视黄经定节气月,立春 315° 兼定年柱;算法与 extreme_pillars 同)。
    sxtwl 1900 年以前的日级月柱与其交节日对不上,域内 1900 年以前也走这里。"""
    from flatlib.ephem import swe as _swe
    from flatlib import const as _const
    ay = year + 1 if year < 0 else year
    jd_ut = _jdn(ay, month, day) - 0.5 + (hour + minute / 60.0) / 24.0 - zone_hours / 24.0
    slon = _swe.sweObject(_const.SUN, jd_ut, _swe.SEDEFAULT_FLAG)['lon']
    mz = (int(((slon - 315.0) % 360.0) // 30.0) + 2) % 12
    y_pillar = ay - 1 if _before_lichun(ay, month, slon, zone_hours) else ay
    yi = ((y_pillar - 4) % 60 + 60) % 60
    mg = ((yi % 10) % 5) * 2 + 2
    return _TG[yi % 10] + _DZ[yi % 12], _TG[(mg + ((mz - 2) % 12)) % 10] + _DZ[mz]


_JIE_EXACT = ('立春', '驚蟄', '清明', '立夏', '芒種', '小暑', '立秋', '白露', '寒露', '立冬', '大雪', '小寒')


def jie_exact_year_month(year, month, day, hour, minute, yTG, mTG):
    """域内(1900~9999)按起课的钟面时刻取年 / 月柱 → (年柱, 月柱)。

    sxtwl 的 getYearGZ / getMonthGZ 是日级:交「节」当日整天已算新月(立春当日整天已算新年),偶尔连交节前一整天
    也算进新月(交节刚过午夜:1917-12-08 00:00:59 大雪、1927-09-09 00:05 白露);各引擎 23 时把日柱进位次日时
    还会拿次日去取年月柱。这里一律按钟面那一天取,再经 jie_eve_fix 校正到交节时刻。
    1900 年以前各引擎改走 sun_year_month(钟面那一刻的太阳视黄经),不在此列;取不到时原样返回。
    """
    if not (1900 <= year <= 9999):
        return yTG, mTG
    try:
        from sxtwl import fromSolar as _fs
        sd = _fs(year, month, day)
        y_gz = _TG[sd.getYearGZ().tg] + _DZ[sd.getYearGZ().dz]
        m_gz = _TG[sd.getMonthGZ().tg] + _DZ[sd.getMonthGZ().dz]
    except Exception:
        return yTG, mTG
    return jie_eve_fix(year, month, day, hour, minute, y_gz, m_gz)


def jie_eve_fix(year, month, day, hour, minute, yTG, mTG):
    """域内(1900~9999)把已取好的年 / 月柱校正到精确交节时刻 → (年柱, 月柱)。

    钟面那一刻早于「下一个节」的交节时刻(当天交节而时刻在前,或明天 / 后天交节),月柱就不能已是那个节的月:
    若已是 → 退回上一月(那个节是立春则年柱同退)。管住 sxtwl 日级月柱的两种偏差 —— 交节当天整天算新月、
    偶尔交节前一整天也算新月(各引擎此前只修了前一种)。交节时刻取 sxtwl 的北京时间、带秒(秒向下取整),
    钟面 HH:MM 即 HH:MM:00;与各引擎时间口径一致。取不到时原样返回。
    """
    if not (1900 <= year <= 9999):
        return yTG, mTG
    try:
        from datetime import datetime as _dt
        from sxtwl import fromSolar as _fs, JD2DD as _jd2dd
        names = ['冬至'] + _JQMC[:-1]   # sxtwl 节气序:0 = 冬至
        sd = _fs(year, month, day)
        now = _dt(year, month, day, int(hour), int(minute or 0))
        # 钟面那一刻之后的第一个「节」:今天(交节时刻在后)/ 明天 / 后天。看到后天:23 点换日的引擎取的是明天的柱,
        # 而明天若恰是交节前一天(历法库已算进新月),它的「下一个节」在后天
        jd = None
        for k in range(3):
            cand = sd if k == 0 else sd.after(k)
            if not (cand.hasJieQi() and names[cand.getJieQi()] in _JIE_EXACT):
                continue
            if k == 0:
                t = _jd2dd(cand.getJieQiJD())
                crossing = _dt(t.Y, t.M, t.D, int(t.h), min(59, int(round(t.m))), int(t.s))
                if now >= crossing:
                    continue
            jd = cand
            break
        if jd is None:
            return yTG, mTG
        if mTG == _TG[jd.getMonthGZ().tg] + _DZ[jd.getMonthGZ().dz]:
            mTG = _prev_gz(mTG)
            if names[jd.getJieQi()] == '立春' and yTG == _TG[jd.getYearGZ().tg] + _DZ[jd.getYearGZ().dz]:
                yTG = _prev_gz(yTG)
        return yTG, mTG
    except Exception:
        return yTG, mTG


class _CivilDay(tuple):
    __slots__ = ()
    year = property(lambda self: self[0])
    month = property(lambda self: self[1])
    day = property(lambda self: self[2])


def next_civil_day(year, month, day):
    """民用历的次日 → 带 .year / .month / .day 的三元组(23 点换日、晚子时取次日干用)。

    按 sxtwl 的取日:1582 年 10 月 15 日以前是儒略历(与各引擎取日柱一致);标准库 date 是前推格里历,
    不认儒略闰日(1500-02-29 报错)、1500-02-28 的次日给成 03-01(儒略历应是 02-29)、1582-10-04 的次日给成 10-05
    (应是 10-15)。不存在的日子(2001-02-29、1582-10-10 之类)照旧报 ValueError,不悄悄挪到别的日子。
    """
    from sxtwl import fromSolar as _fs
    d = _fs(year, month, day)
    if (d.getSolarYear(), d.getSolarMonth(), d.getSolarDay()) != (year, month, day):
        raise ValueError('day is out of range for month: %d-%d-%d' % (year, month, day))
    n = d.after(1)
    return _CivilDay((n.getSolarYear(), n.getSolarMonth(), n.getSolarDay()))


def _prev_gz(gz):
    """六十甲子里的前一个(甲子的前一个是癸亥)。"""
    i = next(k for k in range(60) if _TG[k % 10] + _DZ[k % 12] == gz)
    return _TG[(i - 1) % 10] + _DZ[(i - 1) % 12]


_JQMC = ['小寒', '大寒', '立春', '雨水', '驚蟄', '春分', '清明', '穀雨', '立夏', '小滿', '芒種', '夏至',
         '小暑', '大暑', '立秋', '處暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至']


def solar_term_name(year, month, day, hour=0, minute=0, zone_hours=8.0):
    """域外「当前节气名」:swe 太阳视黄经直映射(小寒 285° 起每 15° 一名,繁体名与
    kin 系引擎 jqmc 逐字一致;口径=定气,与主链节气界相同)。"""
    from flatlib.ephem import swe as _swe
    from flatlib import const as _const
    ay = year + 1 if year < 0 else year
    jd_ut = _jdn(ay, month, day) - 0.5 + (hour + minute / 60.0) / 24.0 - zone_hours / 24.0
    slon = _swe.sweObject(_const.SUN, jd_ut, _swe.SEDEFAULT_FLAG)['lon']
    idx = int(((slon - 285.0) % 360.0) // 15.0)
    return _JQMC[idx]


def civil_moment(year, month, day, hour=0, minute=0, second=0):
    """kin 系引擎节气 / 干支层的民用历时刻承载(年份历史纪年;1582-10-15 以前儒略历)。

    sxtwl.fromSolar / JD2DD 收发的都是民用历标签(1582 以前儒略历),stdlib datetime 却是外推格里历:
    1500-02-29 这类儒略闰日直接抛错(太乙 / 奇门 / 皇极整盘起不了),跨 1582 的差值也按格里历算。
    恒返回 astrostudy.civil_calendar.CivilDateTime(同一类型才能互相比较、相减;1582-10-15 以后与
    stdlib datetime 逐位同算术),不存在的日期报错不改日。"""
    from astrostudy.civil_calendar import CivilDateTime
    return CivilDateTime(year, month, day, hour, minute, second)


def is_moment(value):
    """civil_moment 的产物或 stdlib datetime。"""
    import datetime as _datetime
    from astrostudy.civil_calendar import CivilDateTime
    return isinstance(value, (CivilDateTime, _datetime.datetime))
