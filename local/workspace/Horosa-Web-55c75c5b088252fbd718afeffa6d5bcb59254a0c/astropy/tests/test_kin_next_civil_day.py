# -*- coding: utf-8 -*-
"""23 点换日 / 晚子时取次日:按儒略 / 格里历分界取次日(共享件 next_civil_day)。

标准库 date 是前推格里历:不认儒略闰日(1500-02-29 23 点起课此前南极 / 分经 / 神易数整盘报错),
1500-02-28 的次日给成 03-01(儒略历应是 02-29),1582-10-04 的次日给成 10-05(应是 10-15)。
不存在的日子照旧报错,不悄悄挪到别的日子。
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import cherrypy  # noqa: E402
import jsonpickle  # noqa: E402
import pytest  # noqa: E402

from kin_year_domain import next_civil_day  # noqa: E402


@pytest.mark.parametrize("ymd,nxt", [
    ((1500, 2, 28), (1500, 2, 29)),
    ((1500, 2, 29), (1500, 3, 1)),
    ((1582, 10, 4), (1582, 10, 15)),
    ((1600, 2, 28), (1600, 2, 29)),
    ((1900, 2, 28), (1900, 3, 1)),
    ((2026, 12, 31), (2027, 1, 1)),
    ((1, 1, 1), (1, 1, 2)),
])
def test_next_civil_day(ymd, nxt):
    n = next_civil_day(*ymd)
    assert (n.year, n.month, n.day) == nxt


@pytest.mark.parametrize("ymd", [(2001, 2, 29), (1582, 10, 10), (2026, 4, 31)])
def test_next_civil_day_rejects_missing_days(ymd):
    with pytest.raises(ValueError):
        next_civil_day(*ymd)


def _svc(module, cls):
    import importlib
    return getattr(importlib.import_module(module), cls)()


@pytest.mark.parametrize("module,cls", [
    ("websrv.webnanjisrv", "NanJiSrv"),
    ("websrv.webfendjingsrv", "FenDingJingSrv"),
    ("websrv.webshenyishusrv", "ShenYiShuSrv"),
])
def test_julian_leap_day_late_zi_casts(monkeypatch, module, cls):
    try:
        srv = _svc(module, cls)
    except (ImportError, AttributeError) as e:  # 类名以登记表为准,取不到即红
        pytest.fail(f"{module}.{cls}: {e}")
    monkeypatch.setattr(cherrypy.serving.request, "json", {"year": 1500, "month": 2, "day": 29, "hour": 23, "minute": 30}, raising=False)
    fn = getattr(srv, "pan", None) or getattr(srv, "calc")
    r = jsonpickle.decode(fn())
    assert r["ResultCode"] == 0, r.get("Result")
