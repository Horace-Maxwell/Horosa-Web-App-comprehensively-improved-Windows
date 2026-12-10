# -*- coding: utf-8 -*-
"""
Created on Tue May  9 20:32:01 2023

@author: kentang
"""

import re
import math
import datetime
from itertools import cycle, repeat
import  sxtwl
from sxtwl import fromSolar
import ephem
from ephem import Sun, Date, Ecliptic, Equatorial
from . import config


jqmc = ['小寒', '大寒', '立春', '雨水', '驚蟄', '春分', '清明', '穀雨', '立夏', '小滿', '芒種', '夏至', '小暑', '大暑', '立秋', '處暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至']
tian_gan = '甲乙丙丁戊己庚辛壬癸'
di_zhi = '子丑寅卯辰巳午未申酉戌亥'

#%% 甲子平支
# horosa_kin_jiazi_const_v1:六十甲子/刻表是编译期常量,原实现每次调用重建
# (60 次 lambda+format / 每刻表 144 键 dict)。copy-return(list(_C)/dict(cached))与逐次
# 重建逐字节等价 —— 「每次新容器」契约保持,调用点变异核对降级为纵深防御。
# kill:HOROSA_KIN_JIAZI_CONST=0 ⇒ 原实现原文路径。
# 勿重复劳动:kinwangji 两树与 kinastro/astro/wangji、kinastro/astro/bazi 上游已做
# (@lru_cache/_JIAZI_SEQ);kinjinkou 平铺 jieqi.py 与 kinastro/astro/sanshi/kinliuren*.py
# 是服务死代码(import 图核实,只被 streamlit app 引用)。
import os as _os


def _hour_of(dd):
    """ephem.Date 回转成时分会差一丝(如 11:00 回成 10:59:59.999999,公元 1720 年以前、2079 年以后常见),
    直接取 dd[3] 会在奇数整点(时辰交界)错成上一个时辰。这里的入参本是整点,取最近的整时。"""
    return int(round(dd[3] + dd[4] / 60.0 + dd[5] / 3600.0)) % 24
_KIN_CONST_ON = _os.environ.get('HOROSA_KIN_JIAZI_CONST', '1').lower() not in ('0', 'false', 'no', 'off')
_JIAZI_CONST = ["{}{}".format(tian_gan[x % len(tian_gan)], di_zhi[x % len(di_zhi)]) for x in range(60)]
_KE_JIAZI_CACHE = {}

def jiazi():
    if not _KIN_CONST_ON:
        return list(map(lambda x: "{}{}".format(tian_gan[x % len(tian_gan)],di_zhi[x % len(di_zhi)]),list(range(60))))
    return list(_JIAZI_CONST)


def multi_key_dict_get(d, k):
    for keys, v in d.items():
        if k in keys:
            return v
    return None

def new_list(olist, o):
    a = olist.index(o)
    res1 = olist[a:] + olist[:a]
    return res1
#%% 節氣計算
def _sx_year(y):
    """sxtwl 的 JD2DD 年份是天文纪年(0 = 公元前 1 年);民用历时刻要历史纪年(无 0 年)。
    公元 1 年 1 月上旬往前找节气会落到公元前 1 年,此前标成 0000 年直接报错。"""
    return y if y > 0 else y - 1


def _civil_moment(year, month, day, hour=0, minute=0, second=0):
    """民用历时刻(sxtwl 收发的是民用历标签:1582 以前儒略历)。stdlib datetime 是外推格里历,1500-02-29 抛错。
    交节时刻带秒(秒向下取整);起课时刻只到分,秒为 0。"""
    from kin_year_domain import civil_moment
    return civil_moment(year, month, day, hour, minute, second)


def _is_moment(value):
    from kin_year_domain import is_moment
    return is_moment(value)


def get_jieqi_start_date(year, month, day, hour, minute):
    day = sxtwl.fromSolar(year, month, day)
    if day.hasJieQi():
        jq_index = day.getJieQi()
        jd = day.getJieQiJD()
        t = sxtwl.JD2DD(jd)
        return {
            "年": t.Y,
            "月": t.M,
            "日": t.D,
            "時": int(t.h),
            "分": round(t.m),
            "節氣": jqmc[jq_index-1],
            "時間":_civil_moment(_sx_year(t.Y), t.M, t.D, int(t.h), round(t.m), int(t.s))
        }
    else:
        current_day = day
        while True:
            current_day = current_day.before(1)
            if current_day.hasJieQi():
                jq_index = current_day.getJieQi()
                jd = current_day.getJieQiJD()
                t = sxtwl.JD2DD(jd)
                return {
                    "年": t.Y,
                    "月": t.M,
                    "日": t.D,
                    "時": int(t.h),
                    "分": round(t.m),
                    "節氣": jqmc[jq_index-1],
                    "時間":_civil_moment(_sx_year(t.Y), t.M, t.D, int(t.h), round(t.m), int(t.s))
                }
            
def get_before_jieqi_start_date(year, month, day, hour, minute):
    day = sxtwl.fromSolar(year, month, day)
    current_day = day.before(15)
    while True:
        if current_day.hasJieQi():
            jq_index = current_day.getJieQi()
            jd = current_day.getJieQiJD()
            t = sxtwl.JD2DD(jd)
            return {
                "年": t.Y,
                "月": t.M,
                "日": t.D,
                "時": int(t.h),
                "分": round(t.m),
                "節氣": jqmc[jq_index-1],
                "時間":_civil_moment(_sx_year(t.Y), t.M, t.D, int(t.h), round(t.m), int(t.s))
            }
        current_day = current_day.before(1)

def get_next_jieqi_start_date(year, month, day, hour, minute):
    day = sxtwl.fromSolar(year, month, day)
    current_day = day.after(1)
    while True:
        if current_day.hasJieQi():
            jq_index = current_day.getJieQi()
            jd = current_day.getJieQiJD()
            t = sxtwl.JD2DD(jd)
            return {
                "年": t.Y,
                "月": t.M,
                "日": t.D,
                "時": int(t.h),
                "分": round(t.m),
                "節氣": jqmc[jq_index-1],
                "時間":_civil_moment(_sx_year(t.Y), t.M, t.D, int(t.h), round(t.m), int(t.s))
            }
        current_day = current_day.after(1)


def _jq_impl(year, month, day, hour, minute):
    if year < 1 or year > 9999:
        # 全年份域回退:swe 太阳视黄经直映射节气名(与主链定气口径一致;域内原路径零变)
        from kin_year_domain import solar_term_name
        return solar_term_name(year, month, day, hour, minute)
    try:
        current_datetime = _civil_moment(year, month, day, hour, minute)
        jq_start_dict = get_jieqi_start_date(year, month, day, hour, minute)
        next_jq_start_dict = get_next_jieqi_start_date(year, month, day, hour, minute)
        if not (isinstance(jq_start_dict, dict) and isinstance(next_jq_start_dict, dict) and 
                "時間" in jq_start_dict and "時間" in next_jq_start_dict and
                "節氣" in jq_start_dict and "節氣" in next_jq_start_dict):
            raise ValueError(f"Invalid jieqi dictionary format for {year}-{month}-{day} {hour}:{minute}")
        
        jq_start_datetime = jq_start_dict["時間"]
        next_jq_start_datetime = next_jq_start_dict["時間"]
        jq_name = jq_start_dict["節氣"]
        
        if not (_is_moment(jq_start_datetime) and _is_moment(next_jq_start_datetime)):
            raise ValueError(f"Jieqi times are not datetime objects: {jq_start_datetime}, {next_jq_start_datetime}")
        
        # Check if current_datetime is within the current jieqi period
        if jq_start_datetime <= current_datetime < next_jq_start_datetime:
            return jq_name
        # If before the current jieqi start, get the previous jieqi
        elif current_datetime < jq_start_datetime:
            prev_jq_start_dict = get_before_jieqi_start_date(year, month, day, hour, minute)
            if not (isinstance(prev_jq_start_dict, dict) and "節氣" in prev_jq_start_dict):
                raise ValueError(f"Invalid previous jieqi dictionary format for {year}-{month}-{day}")
            return prev_jq_start_dict["節氣"]
        else:
            raise ValueError(f"Current datetime {current_datetime} not within any valid jieqi period")
    except Exception as e:
        raise ValueError(f"Error in jq for {year}-{month}-{day} {hour}:{minute}: {str(e)}")

def ke_jiazi_d(hour):
    if _KIN_CONST_ON:
        cached = _KE_JIAZI_CACHE.get(hour)
        if cached is None:
            t = [f"{h}:{m}0" for h in range(24) for m in range(6)]
            cached = dict(zip(t, cycle(repeat_list(1, find_lunar_ke(hour)))))
            _KE_JIAZI_CACHE[hour] = cached
        return dict(cached)
    t = [f"{h}:{m}0" for h in range(24) for m in range(6)]
    minutelist = dict(zip(t, cycle(repeat_list(1, find_lunar_ke(hour)))))
    return minutelist

def repeat_list(n, thelist):
    return [repetition for i in thelist for repetition in repeat(i,n)]


#五虎遁，起正月
def find_lunar_month(year):
    fivetigers = {
    tuple(list('甲己')):'丙寅',
    tuple(list('乙庚')):'戊寅',
    tuple(list('丙辛')):'庚寅',
    tuple(list('丁壬')):'壬寅',
    tuple(list('戊癸')):'甲寅'
    }
    if multi_key_dict_get(fivetigers, year[0]) == None:
        result = multi_key_dict_get(fivetigers, year[1])
    else:
        result = multi_key_dict_get(fivetigers, year[0])
    return dict(zip(range(1,13),new_list(jiazi(), result)[:12]))

#五鼠遁，起子時
def find_lunar_hour(day):
    fiverats = {
    tuple(list('甲己')):'甲子',
    tuple(list('乙庚')):'丙子',
    tuple(list('丙辛')):'戊子',
    tuple(list('丁壬')):'庚子',
    tuple(list('戊癸')):'壬子'
    }
    if multi_key_dict_get(fiverats, day[0]) == None:
        result = multi_key_dict_get(fiverats, day[1])
    else:
        result = multi_key_dict_get(fiverats, day[0])
    return dict(zip(list(di_zhi), new_list(jiazi(), result)[:12]))

#五馬遁，起子刻
def find_lunar_ke(hour):
    fivehourses = {
    tuple(list('丙辛')):'甲午',
    tuple(list('丁壬')):'丙午',
    tuple(list('戊癸')):'戊午',
    tuple(list('甲己')):'庚午',
    tuple(list('乙庚')):'壬午'
    }
    if multi_key_dict_get(fivehourses, hour[0]) == None:
        result = multi_key_dict_get(fivehourses, hour[1])
    else:
        result = multi_key_dict_get(fivehourses, hour[0])
    return new_list(jiazi(), result)

#農曆
def lunar_date_d(year, month, day):
    lunar_m = ['占位', '正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月']
    day = fromSolar(year, month, day)
    return {"年":day.getLunarYear(),
            "農曆月": lunar_m[int(day.getLunarMonth())],
            "月":day.getLunarMonth(),
            "日":day.getLunarDay()}

# v2.2.1: 全局日界 + 晚子时·时柱起干 thread-local 开关 (由 webtaiyisrv 每请求设定)。
import threading as _threading
_TLS = _threading.local()

def set_after23_new_day(value):
    _TLS.after23 = 1 if value else 0

def set_hour_gan_use_next_day(value):
    _TLS.hour_gan_next = 1 if value else 0

def _get_after23():
    return getattr(_TLS, 'after23', 1)

def _get_hour_gan_next():
    return getattr(_TLS, 'hour_gan_next', 1)

# 一次起盘的时刻上下文(webtaiyisrv 每请求设定、用完清掉;只对起盘那一刻生效,引擎里别的时刻照常算):
#   key     —— 起盘时刻(年, 月, 日, 时, 分),即直接时间或真太阳时;
#   jie     —— 同一绝对时刻折成北京时间的(年, 月, 日, 时, 分)。节气时刻都按北京时间编算:出生地不在东八区、
#              或时间基准是真太阳时时,拿起盘时刻直接比交节会差出时差,当前节气(阴阳遁、八宫旺衰、节后天数)判错;
#   pillars —— 页面显示的四柱(年, 月, 日, 时)。给了就以它为准:局数、计神、年月日时计与盘上四柱同源
#              (四柱按出生地时区与所选时间基准排,交节按绝对时刻,与八字同一口径)。
def set_moment_context(key=None, jie=None, pillars=None):
    if not key:
        _TLS.moment = None
        return
    _TLS.moment = {
        'key': tuple(int(v) for v in key),
        'jie': tuple(int(v) for v in jie) if jie else None,
        'pillars': list(pillars) if pillars else None,
    }

def clear_moment_context():
    _TLS.moment = None

def _moment_ctx(year, month, day, hour, minute):
    ctx = getattr(_TLS, 'moment', None)
    if ctx and ctx['key'] == (year, month, day, hour, minute):
        return ctx
    return None

def _jie_moment(year, month, day, hour, minute):
    ctx = _moment_ctx(year, month, day, hour, minute)
    return ctx['jie'] if ctx and ctx['jie'] else (year, month, day, hour, minute)

def jq(year, month, day, hour, minute):
    return _jq_impl(*_jie_moment(year, month, day, hour, minute))

def jq_count_days(year, month, day, hour, minute):
    return _jq_count_days_impl(*_jie_moment(year, month, day, hour, minute))

def distancejq(year, month, day, hour, minute, jq):
    return _distancejq_impl(*_jie_moment(year, month, day, hour, minute), jq)

def _cdate_for_day_taiyi(year, month, day, hour):
    """日柱 cdate:仅 hour==23 且 after23=1 时进位次日。"""
    after23 = _get_after23()
    if hour == 23 and after23:
        d = ephem.Date(round((ephem.Date("{}/{}/{} {}:00:00.00".format(
            str(year).zfill(4),
            str(month).zfill(2),
            str(day+1).zfill(2),
            str(0).zfill(2)))),3))
    else:
        d = ephem.Date("{}/{}/{} {}:00:00.00".format(
            str(year).zfill(4),
            str(month).zfill(2),
            str(day).zfill(2),
            str(hour).zfill(2)))
    return d

def _hour_stem_override_taiyi(year, month, day, hour, cdate_day):
    """仅 hour==23 时按 lateZi 重写时柱;其它时刻返回 None NO-OP。
    lateZi=1(默认):时干始终用次日日干起子时。
    lateZi=0:时干跟随日柱所在 cdate 的日干(== 跟日柱一致)。"""
    if hour != 23:
        return None
    after23 = _get_after23()
    hour_gan_next = _get_hour_gan_next()
    if hour_gan_next:
        if after23:
            day_tg_idx = cdate_day.getDayGZ().tg
        else:
            d_next = ephem.Date(round((ephem.Date("{}/{}/{} 00:00:00.00".format(
                str(year).zfill(4),
                str(month).zfill(2),
                str(day+1).zfill(2)))),3))
            dd_next = list(d_next.tuple())
            day_tg_idx = fromSolar(dd_next[0], dd_next[1], dd_next[2]).getDayGZ().tg
    else:
        # lateZi=0: 钟面当天日干起子时(与日柱开关独立;after23 进位时 cdate_day 已是次日,须退回今日)
        day_tg_idx = fromSolar(year, month, day).getDayGZ().tg
    hour_tg_idx = (day_tg_idx % 5 * 2 + 0) % 10
    return tian_gan[hour_tg_idx] + di_zhi[0]

#換算干支
def gangzhi1(year, month, day, hour, minute):
    if year < 1 or year > 9999:
        # 全年份域回退(共享件,口径与主链一致;域内原路径零变)
        from kin_year_domain import extreme_pillars
        _y, _m, _d, _h, _zi = extreme_pillars(year, month, day, hour, minute, after23=1, hour_gan_next=1)
        try:
            _gm = minutes_jiazi_d(_zi).get(str(hour) + ":" + str(minute))
        except Exception:
            _gm = None
        return [_y, _m, _d, _h, _gm]

    d = _cdate_for_day_taiyi(year, month, day, hour)
    dd = list(d.tuple())
    cdate = fromSolar(dd[0], dd[1], dd[2])
    yTG,mTG,dTG,hTG = "{}{}".format(
        tian_gan[cdate.getYearGZ().tg],
        di_zhi[cdate.getYearGZ().dz]), "{}{}".format(
            tian_gan[cdate.getMonthGZ().tg],
            di_zhi[cdate.getMonthGZ().dz]), "{}{}".format(
                tian_gan[cdate.getDayGZ().tg],
                di_zhi[cdate.getDayGZ().dz]), "{}{}".format(
                    tian_gan[cdate.getHourGZ(_hour_of(dd)).tg],
                    di_zhi[cdate.getHourGZ(_hour_of(dd)).dz])
    _h_override = _hour_stem_override_taiyi(year, month, day, hour, cdate)
    if _h_override is not None:
        hTG = _h_override
    if year < 1900:
        # sxtwl 1900 年以前的日级月柱与交节日对不上;旧写法按农历月取月柱(约两成日子错一个月、与年柱口径不合)。
        # 改由钟面那一刻的太阳视黄经定节气月、立春兼定年柱(各 kin 引擎同一共享件)
        from kin_year_domain import sun_year_month as _sun_ym
        yTG, mTG1 = _sun_ym(year, month, day, hour, minute)
    else:
        mTG1 = mTG
        # sxtwl 日级月柱在交节前后偏一天(交节当天整天 / 偶尔交节前一整天已算新月):按钟面时刻对精确交节校正(共享件单源)
        from kin_year_domain import jie_eve_fix as _jie_eve
        yTG, mTG1 = _jie_eve(year, month, day, hour, minute, yTG, mTG1)
    if _h_override is not None:
        hTG1 = hTG  # v2.2.1: lateZi 直接生效到 hTG1
    else:
        hTG1 = find_lunar_hour(dTG).get(hTG[1])
    return [yTG, mTG1, dTG, hTG1]

def gangzhi(year, month, day, hour, minute):
    if year < 1 or year > 9999:
        # 全年份域回退(共享件,口径与主链一致;域内原路径零变)
        from kin_year_domain import extreme_pillars
        _y, _m, _d, _h, _zi = extreme_pillars(year, month, day, hour, minute, after23=1, hour_gan_next=1)
        try:
            _gm = minutes_jiazi_d(_zi).get(str(hour) + ":" + str(minute))
        except Exception:
            _gm = None
        return [_y, _m, _d, _h, _gm]

    d = _cdate_for_day_taiyi(year, month, day, hour)
    dd = list(d.tuple())
    cdate = fromSolar(dd[0], dd[1], dd[2])
    yTG,mTG,dTG,hTG = "{}{}".format(
        tian_gan[cdate.getYearGZ().tg],
        di_zhi[cdate.getYearGZ().dz]), "{}{}".format(
            tian_gan[cdate.getMonthGZ().tg],
            di_zhi[cdate.getMonthGZ().dz]), "{}{}".format(
                tian_gan[cdate.getDayGZ().tg],
                di_zhi[cdate.getDayGZ().dz]), "{}{}".format(
                    tian_gan[cdate.getHourGZ(_hour_of(dd)).tg],
                    di_zhi[cdate.getHourGZ(_hour_of(dd)).dz])
    _h_override = _hour_stem_override_taiyi(year, month, day, hour, cdate)
    if _h_override is not None:
        hTG = _h_override
    if year < 1900:
        # sxtwl 1900 年以前的日级月柱与交节日对不上;旧写法按农历月取月柱(约两成日子错一个月、与年柱口径不合)。
        # 改由钟面那一刻的太阳视黄经定节气月、立春兼定年柱(各 kin 引擎同一共享件)
        from kin_year_domain import sun_year_month as _sun_ym
        yTG, mTG1 = _sun_ym(year, month, day, hour, minute)
    else:
        mTG1 = mTG
        # sxtwl 日级月柱在交节前后偏一天(交节当天整天 / 偶尔交节前一整天已算新月):按钟面时刻对精确交节校正(共享件单源)
        from kin_year_domain import jie_eve_fix as _jie_eve
        yTG, mTG1 = _jie_eve(year, month, day, hour, minute, yTG, mTG1)
    if _h_override is not None:
        hTG1 = hTG  # v2.2.1: lateZi 直接生效到 hTG1
    else:
        hTG1 = find_lunar_hour(dTG).get(hTG[1])
    zi = gangzhi1(year, month, day, 0, 0)[3]
    if minute < 10 and minute >=0:
        reminute = "00"
    if minute < 20 and minute >=10:
        reminute = "10"
    if minute < 30 and minute >=20:
        reminute = "20"
    if minute < 40 and minute >=30:
        reminute = "30"
    if minute < 50 and minute >=40:
        reminute = "40"
    if minute < 60 and minute >=50:
        reminute = "50"
    hourminute = str(hour)+":"+str(reminute)
    gangzhi_minute = ke_jiazi_d(zi).get(hourminute)
    return [yTG, mTG1, dTG, hTG1, gangzhi_minute]


jieqi_name = re.findall('..', '春分清明穀雨立夏小滿芒種夏至小暑大暑立秋處暑白露秋分寒露霜降立冬小雪大雪冬至小寒大寒立春雨水驚蟄')

def ecliptic_lon(jd_utc):
    s=Sun(jd_utc)
    equ=Equatorial(s.ra,s.dec,epoch=jd_utc)
    e=Ecliptic(equ)
    return e.lon

def sta(jd):
    e=ecliptic_lon(jd)
    n=int(e*180.0/math.pi/15)
    return n

def iteration(jd,sta):
    s1=sta(jd)
    s0=s1
    dt=1.0
    while True:
        jd+=dt
        s=sta(jd)
        if s0!=s:
            s0=s
            dt=-dt/2
        if abs(dt)<0.0000001 and s!=s1:
            break
    return jd

def change(year, month, day, hour, minute):
    changets = Date("{}/{}/{} {}:{}:00".format(str(year).zfill(4), str(month).zfill(2), str(day).zfill(2),str(hour).zfill(2), str(minute).zfill(2)))
    return Date(changets - 24 * ephem.hour *30)

def find_jq_date(year, month, day, hour, minute,jieqi):#从当前时间开始连续输出未来n个节气的时间
    current = Date("{}/{}/{} {}:{}:00".format(str(year).zfill(4), str(month).zfill(2), str(day).zfill(2),str(hour).zfill(2), str(minute).zfill(2)))
    jd = change(year, month, day, hour, minute)
    #jd = Date("{}/{}/{} {}:{}:00.00".format(str(b.year).zfill(4), str(b.month).zfill(2), str(b.day).zfill(2), str(b.hour).zfill(2), str(b.minute).zfill(2)  ))
    result = {}
    e=ecliptic_lon(jd)
    n=int(e*180.0/math.pi/15)+1
    for i in range(24):
        if n>=24:
            n-=24
        jd=iteration(jd,sta)
        d=Date(jd+1/3).tuple()
        dt = Date("{}/{}/{} {}:{}:00.00".format(d[0],d[1],d[2],d[3],d[4]).split(".")[0])
        time_info = {  jieqi_name[n]:dt}
        n+=1    
        result.update(time_info)
    return Date(result.get(jieqi))

def gong_wangzhuai(j_q):
    wangzhuai = list("旺相胎沒死囚休廢")
    wangzhuai_num = [3,4,9,2,7,6,1,8]
    wangzhuai_jieqi = {('春分','清明','穀雨'):'春分',
                        ('立夏','小滿','芒種'):'立夏',
                        ('夏至','小暑','大暑'):'夏至',
                        ('立秋','處暑','白露'):'立秋',
                        ('秋分','寒露','霜降'):'秋分',
                        ('立冬','小雪','大雪'):'立冬',
                        ('冬至','小寒','大寒'):'冬至',
                        ('立春','雨水','驚蟄'):'立春'}
    return dict(zip(config.new_list(wangzhuai_num, dict(zip(jieqi_name[0::3],wangzhuai_num )).get(config.multi_key_dict_get(wangzhuai_jieqi, j_q))), wangzhuai))

def xzdistance(year, month, day, hour):
    return int(find_jq_date(year, month, day, hour, "夏至") -  Date("{}/{}/{} {}:00:00.00".format(str(year).zfill(4), str(month).zfill(2), str(day).zfill(2), str(hour).zfill(2))))

def _distancejq_impl(year, month, day, hour, minute, jq):
    """距【当前所在节气】起始的天数(0 ~ 约 15)。

    旧实现:`Date(now) - find_jq_date(year-1, month, day, hour, minute, jq)`。
    find_jq_date 是自给定日期【向后】连搜 24 个节气取同名者,传 year-1 取到的是
    【去年】的同名节气。本仓实测(2026-07-14/2025-03-20 两组):所求节气落在当前日期
    之前时结果正确,落在当天或之后时整整多 365 天(如 2026-07-14 夏至 → 388、
    2025-03-20 春分 → 365,应分别约 22 与 0)。唯一调用方 config.starhouse 又对结果
    做环绕,两者叠加成系统性偏移。

    今直接取当前节气的起始时刻:get_jieqi_start_date 已给出(jq() 本身也用它),
    与调用方的「当前节气」口径同源。名称对不上时(域外回退路径可能不一致)
    退回 find_jq_date,但把搜索起点前推 30 天,使其命中的是当前这一次而非下一年。

    🔴 全程走 ephem.Date 而非 datetime:`datetime` 只支持公元 1..9999 年,而本函数
    经 config.starhouse 服务于太乙全年份域(实测公元前 1 年 / 16798 年皆为在册用例)。
    首版误用 datetime.datetime(year,...) 直接 `ValueError: year out of range` 炸掉整个
    taiyi/pan(kentang 极端年矩阵三例转红)。ephem.Date 无此限制(BC 与远未来皆可),
    且与 find_jq_date 的返回同类型、可直接相减得天数。精确路径依赖 get_jieqi_start_date,
    它内部亦用 datetime ⇒ 仅在 1..9999 内启用,域外自动落到纯 Date 算术的回退路径。
    """
    now = Date("{}/{}/{} {}:{}:00.00".format(str(year).zfill(4), str(month).zfill(2), str(day).zfill(2), str(hour).zfill(2), str(minute).zfill(2)))
    if 1 <= year <= 9999:
        try:
            start = get_jieqi_start_date(year, month, day, hour, minute)
        except (ValueError, OverflowError):
            start = None
        if isinstance(start, dict) and start.get("節氣") == jq and start.get("時間"):
            t = start["時間"]
            return max(0, int(float(now) - float(Date((t.year, t.month, t.day, t.hour, t.minute, 0)))))
    # 回退:搜索起点前推 30 天(不得用 year-1 —— 那取到的是【去年】同名节气,即上述 +365 病根)。
    back = Date(float(now) - 30).tuple()
    return int(now - find_jq_date(int(back[0]), int(back[1]), int(back[2]), int(back[3]), int(back[4]), jq))

def _jq_count_days_impl(year, month, day, hour, minute):#从当前时间开始连续输出未来n个节气的时间
    #current =  datetime.strptime("{}/{}/{} {}:{}:00".format(str(year).zfill(4), str(month).zfill(2), str(day).zfill(2),str(hour).zfill(2), str(minute).zfill(2)), '%Y/%m/%d %H:%M:%S')
    current = Date("{}/{}/{} {}:{}:00".format(str(year).zfill(4), str(month).zfill(2), str(day).zfill(2),str(hour).zfill(2), str(minute).zfill(2)))
    jd = change(year, month, day, hour, minute)
    #jd = Date("{}/{}/{} {}:{}:00.00".format(str(b.year).zfill(4), str(b.month).zfill(2), str(b.day).zfill(2), str(b.hour).zfill(2), str(b.minute).zfill(2)  ))
    result = []
    e=ecliptic_lon(jd)
    n=int(e*180.0/math.pi/15)+1
    for i in range(3):
        if n>=24:
            n-=24
        jd=iteration(jd,sta)
        d=Date(jd+1/3).tuple()
        dt = Date("{}/{}/{} {}:{}:00.00".format(d[0],d[1],d[2],d[3],d[4]).split(".")[0])
        time_info = {  dt:jieqi_name[n]}
        n+=1    
        result.append(time_info)
    j = [list(i.keys())[0] for i in result]
    if current > j[0] and current > j[1] and current > j[2]:
        return list(result[2].values())[0],  int(current - list(result[2].keys())[0] )
    if current > j[0] and current > j[1] and current <= j[2]:
        return int(current - list(result[1].keys())[0] )+1
    if current >= j[1] and current < j[2]:
        return list(result[1].values())[0], int(current - list(result[1].keys())[0] )
    if current < j[1] and current < j[2]:
        return list(result[0].values())[0], int(current - list(result[0].keys())[0] )



