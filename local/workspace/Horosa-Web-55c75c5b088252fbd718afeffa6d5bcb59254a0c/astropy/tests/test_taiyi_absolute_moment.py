# -*- coding: utf-8 -*-
"""太乙起盘:局数用的四柱 = 盘上显示的四柱;判节气按同一绝对时刻。

页面显示的四柱按出生地时区与所选时间基准排(交节按绝对时刻,与八字同口径);计算服务原先一律按
东八区自己取柱、判节气。出生地不在东八区、或真太阳时跨交节时,盘上四柱与算局的四柱差一柱,
阴阳遁 / 八宫旺衰也按错的节气。现在页面把显示的四柱、钟面时刻与时区一起传来:
  · 带四柱 → 以它为准(局数、计神、年月日时计与盘上同源);
  · 带时区 / 钟面时刻 → 判节气折成北京时间同一刻(节气表按北京时间编算);没带四柱时年 / 月柱也按这一刻判交节。
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import cherrypy  # noqa: E402
import jsonpickle  # noqa: E402

import websrv.webtaiyisrv as W  # noqa: E402
from kintaiyi import config, jieqi  # noqa: E402
from kintaiyi.kintaiyi import Taiyi  # noqa: E402

# 纽约(-05:00)2026-02-03 16:30 = 北京时间 02-04 05:30,已过立春(02-04 04:02 北京时间)
KEY = (2026, 2, 3, 16, 30)


def test_zone_hours():
    assert W._zone_hours("+05:45") == 5.75
    assert W._zone_hours("-03:30") == -3.5
    assert W._zone_hours("+8") == 8.0
    assert W._zone_hours("-05:00") == -5.0
    assert W._zone_hours("bad") == 8.0
    assert W._zone_hours(5.5) == 5.5          # 数字时区不丢小数
    assert W._zone_hours(-9.5) == -9.5
    assert W._zone_hours("-0530") == -5.5
    assert W._zone_hours("UTC-5") == -5.0
    assert W._zone_hours("Z") == 0.0
    assert W._zone_hours("+99") == 8.0         # 出了 ±14 不认


def test_empty_or_partial_pillars_fall_back_per_pillar():
    # 四柱逐柱认:空串 / 不是六十甲子的那柱照绝对时刻算(此前整份四柱非空就关掉年 / 月柱按绝对时刻判交节)
    key = (2026, 2, 3, 16, 30)
    clock = {"year": 2026, "month": 2, "day": 3, "hour": 16, "minute": 30}
    for pillars in ({"year": "", "month": "", "day": "", "time": ""}, {"year": "x", "month": None}):
        p, j = W._moment_context({"pillars": pillars, "clock": clock, "zone": "-05:00"}, key)
        jieqi.set_moment_context(key, j, p)
        try:
            res = config.gangzhi(*key)
        finally:
            jieqi.clear_moment_context()
        assert res[:2] == ["丙午", "庚寅"], pillars
    # 日柱换了,分柱随之由该日子时起
    jieqi.set_moment_context(key, None, ["", "", "甲子", ""])
    try:
        res = config.gangzhi(*key)
    finally:
        jieqi.clear_moment_context()
    assert res[2] == "甲子"
    assert res[4] == config.minutes_jiazi_d(config.find_lunar_hour("甲子").get("子")).get("16:30")
    assert res[4] != config._gangzhi_impl(*key)[4]


def test_moment_context_converts_clock_to_beijing():
    assert W._moment_context({}, KEY) == (None, None)
    assert W._moment_context({"zone": "+08:00"}, KEY) == (None, None)
    _, jie = W._moment_context({"zone": "-05:00"}, KEY)
    assert jie == (2026, 2, 4, 5, 30)
    # 真太阳时起盘:起盘时刻是视时,判节气用钟面时刻
    _, jie = W._moment_context({"zone": "+08:00", "clock": {"year": 2026, "month": 2, "day": 4, "hour": 4, "minute": 0}}, KEY)
    assert jie == (2026, 2, 4, 4, 0)
    pillars, _ = W._moment_context({"pillars": {"year": "丙午", "month": "庚寅", "day": "甲子", "time": "壬申"}}, KEY)
    assert pillars == ["丙午", "庚寅", "甲子", "壬申"]


def test_no_context_unchanged():
    jieqi.clear_moment_context()
    assert config.gangzhi(*KEY)[:4] == ["乙巳", "己丑", "戊申", "庚申"]
    assert jieqi.jq(*KEY) == "大寒"


def test_zone_moves_jie_and_year_month_only():
    try:
        jieqi.set_moment_context(KEY, (2026, 2, 4, 5, 30), None)
        gz = config.gangzhi(*KEY)
        assert gz[:2] == ["丙午", "庚寅"]          # 年 / 月柱按绝对时刻:已过立春
        assert gz[2:4] == ["戊申", "庚申"]         # 日 / 时柱仍按当地钟面
        assert jieqi.jq(*KEY) == "立春"
        assert Taiyi(*KEY).kook(0, 0)["數"] == 55   # 年计随立春换年(东八区口径下是 54)
        # 引擎里别的时刻不受影响
        assert config.gangzhi(2026, 2, 3, 10, 0)[:2] == ["乙巳", "己丑"]
    finally:
        jieqi.clear_moment_context()
    assert Taiyi(*KEY).kook(0, 0)["數"] == 54


def test_display_pillars_drive_the_pan():
    try:
        jieqi.set_moment_context(KEY, None, ["丙午", "庚寅", "甲子", "壬申"])
        t = Taiyi(*KEY)
        assert config.gangzhi(*KEY)[:4] == ["丙午", "庚寅", "甲子", "壬申"]
        assert t.kook(0, 0)["數"] == 55
        assert t.jigod(0) == "申"
        # 非法值不顶替
        jieqi.set_moment_context(KEY, None, ["", "xx", "甲子", None])
        assert config.gangzhi(*KEY)[:4] == ["乙巳", "己丑", "甲子", "庚申"]
    finally:
        jieqi.clear_moment_context()


def _call_pan(payload, monkeypatch):
    monkeypatch.setattr(cherrypy.serving.request, "json", payload, raising=False)
    return jsonpickle.decode(W.TaiYiSrv().pan())


def test_endpoint_uses_context_and_clears_it(monkeypatch):
    base = {"year": 2026, "month": 2, "day": 3, "hour": 16, "minute": 30, "style": 0, "tn": 0}
    plain = _call_pan(dict(base), monkeypatch)
    ny = _call_pan(dict(base, zone="-05:00", clock={"year": 2026, "month": 2, "day": 3, "hour": 16, "minute": 30}), monkeypatch)
    assert plain["ResultCode"] == 0 and ny["ResultCode"] == 0
    assert plain["Result"] != ny["Result"]
    # 请求结束上下文已清:同一线程再算东八区仍是原结果
    assert getattr(jieqi._TLS, "moment", None) is None
    assert _call_pan(dict(base), monkeypatch)["Result"] == plain["Result"]
