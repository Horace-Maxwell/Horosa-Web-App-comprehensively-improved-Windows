# -*- coding: utf-8 -*-
"""公元 1 年 1 月上旬 · 太乙局日计起点。

① sxtwl 的 JD2DD 年份是天文纪年(0 = 公元前 1 年),民用历时刻要历史纪年(无 0 年)。公元 1 年 1 月上旬往前找
   节气会落到公元前 1 年 12 月,此前标成「0000-12-23」直接报错,太乙各计式整盘「参数错误」。
② 太乙局的日计积日以书中例为锚,第 1 日是公元 423 年 12 月 19 日(儒略历);更早的日子书里没有积日。
   此前负数积日照取余数排出一盘(无依据的倒推),落到 divide() 的日子还抛 TypeError、整盘只报「参数错误」;
   现回给用户看得懂的原因(其余三家、其余计式照常)。
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import cherrypy  # noqa: E402
import jsonpickle  # noqa: E402
import pytest  # noqa: E402

import websrv.webtaiyisrv as W  # noqa: E402
from kintaiyi import jieqi as ty_jieqi  # noqa: E402


def _pan(monkeypatch, **payload):
    monkeypatch.setattr(cherrypy.serving.request, "json", payload, raising=False)
    return jsonpickle.decode(W.TaiYiSrv().pan())


def test_sx_year_astronomical_to_historical():
    assert ty_jieqi._sx_year(1) == 1
    assert ty_jieqi._sx_year(0) == -1
    assert ty_jieqi._sx_year(-1) == -2


@pytest.mark.parametrize("day", [1, 3, 5, 8, 12])
@pytest.mark.parametrize("style", [0, 1, 2, 3, 4])
def test_ad1_early_january_casts(monkeypatch, day, style):
    r = _pan(monkeypatch, year=1, month=1, day=day, hour=12, minute=0, style=style)
    assert r["ResultCode"] == 0, r.get("Result")


def test_ad1_jieqi_start_is_in_1bc():
    # 公元 1 年 1 月 5 日之前最近的「节 / 气」在公元前 1 年 12 月(历史纪年 -1)
    start = ty_jieqi.get_jieqi_start_date(1, 1, 5, 12, 0)
    assert start["時間"]._ymd[0] == -1


def test_taiyi_ju_day_count_before_epoch_says_why(monkeypatch):
    r = _pan(monkeypatch, year=423, month=12, day=18, hour=12, minute=0, style=2, tn=3)
    assert r["ResultCode"] == 1
    assert r.get("reason") == "accum_before_epoch"
    assert "423 年 12 月 19 日" in r["Result"]
    assert "param error" not in r["Result"]


@pytest.mark.parametrize("y,m,d", [(-722, 3, 30), (300, 3, 30), (300, 6, 1)])
def test_taiyi_ju_day_count_far_before_epoch(monkeypatch, y, m, d):
    for h, mi in ((12, 0), (23, 59)):
        r = _pan(monkeypatch, year=y, month=m, day=d, hour=h, minute=mi, style=2, tn=3)
        assert r["ResultCode"] == 1 and r.get("reason") == "accum_before_epoch"


def test_taiyi_ju_day_count_from_epoch_casts(monkeypatch):
    r = _pan(monkeypatch, year=423, month=12, day=19, hour=12, minute=0, style=2, tn=3)
    assert r["ResultCode"] == 0, r.get("Result")


@pytest.mark.parametrize("tn", [0, 1, 2])
def test_other_schools_day_count_unaffected(monkeypatch, tn):
    r = _pan(monkeypatch, year=300, month=3, day=30, hour=12, minute=0, style=2, tn=tn)
    assert r["ResultCode"] == 0, r.get("Result")


@pytest.mark.parametrize("style", [0, 1, 3])
def test_taiyi_ju_other_styles_unaffected(monkeypatch, style):
    r = _pan(monkeypatch, year=300, month=3, day=30, hour=12, minute=0, style=style, tn=3)
    assert r["ResultCode"] == 0, r.get("Result")


@pytest.mark.parametrize("day", [1, 3, 6])
def test_qimen_ad1_early_january_casts(monkeypatch, day):
    # 奇门同一处(往前找节气落到公元前 1 年),此前 1 月 1–6 日报「qimen calculation failed」
    import websrv.webqimensrv as Q
    monkeypatch.setattr(cherrypy.serving.request, "json", {"year": 1, "month": 1, "day": day, "hour": 12, "minute": 0}, raising=False)
    r = jsonpickle.decode(Q.QiMenSrv().pan())
    assert r["ResultCode"] == 0, r.get("Result")
