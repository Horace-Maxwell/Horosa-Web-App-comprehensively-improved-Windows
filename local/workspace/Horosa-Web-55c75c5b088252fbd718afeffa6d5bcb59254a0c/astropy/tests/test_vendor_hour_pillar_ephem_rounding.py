# 太乙 / 奇门 / 金口诀 等起盘引擎的时柱:ephem.Date 回转成时分会差一丝(11:00 回成 10:59:59.999999,
# 公元 1720 年以前、2079 年以后的奇数整点常见),此前直接取小时数,时辰交界上错成上一个时辰。
# 独立期望:时支 = 地支[(时 + 1) // 2 % 12](子时 23–1 点,丑时 1–3 点 …),与历法库无关。
import importlib
import importlib.util
import os
import sys

import pytest

ZHI = "子丑寅卯辰巳午未申酉戌亥"
# 取几个确实会回转出 xx:59:59.99… 的年份(公元 1 年起、1500、2083、2099、5000),各取奇数整点
CASES = [(y, h) for y in (1, 800, 1500, 1700, 2083, 2099, 5000) for h in range(1, 23, 2)]
MODULES = ["kintaiyi.config", "kintaiyi.jieqi", "kinqimen.jieqi", "kinjinkou.jieqi"]
# 奇门 / 金口诀的 jieqi.py 是独立文件(无包内相对引用):按文件路径以私有模块名载入 —— 全量跑时别的测试会把
# vendor/kinqimen 目录本身放上 sys.path、把同目录的 kinqimen.py 当顶层模块载入,「kinqimen.jieqi」就按包找不到
_VENDOR = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "..", "vendor"))
_BY_FILE = {"kinqimen.jieqi": "kinqimen/jieqi.py", "kinjinkou.jieqi": "kinjinkou/jieqi.py"}
# 太乙包在 vendor/kintaiyi/src 下(conftest 只放 vendor 本身),单跑本文件时也要找得到
_KINTAIYI_SRC = os.path.join(_VENDOR, "kintaiyi", "src")
if _KINTAIYI_SRC not in sys.path:
    sys.path.insert(0, _KINTAIYI_SRC)


def _load(modname):
    rel = _BY_FILE.get(modname)
    if not rel:
        return importlib.import_module(modname)
    spec = importlib.util.spec_from_file_location("_hour_pillar_test_" + modname.replace(".", "_"), os.path.join(_VENDOR, rel))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.mark.parametrize("modname", MODULES)
def test_hour_branch_follows_clock_hour(modname):
    mod = _load(modname)
    wrong = []
    for y, h in CASES:
        hour_pillar = mod.gangzhi(y, 7, 22, h, 30)[3]
        want = ZHI[(h + 1) // 2 % 12]
        if hour_pillar[-1] != want:
            wrong.append((y, h, hour_pillar, want))
    assert wrong == []


def test_cases_really_hit_the_rounding():
    # 判别力:所选时刻里确有 ephem 回转不是整点的(否则本测试测不到病)
    from ephem import Date
    hits = sum(1 for y, h in CASES if Date("{}/07/22 {}:00:00.00".format(str(y).zfill(4), str(h).zfill(2))).tuple()[3] != h)
    assert hits > 10


def test_hour_of_rounds_to_nearest_whole_hour():
    from kintaiyi.config import _hour_of
    assert _hour_of((2083, 7, 22, 10, 59, 59.999999)) == 11
    assert _hour_of((2026, 7, 22, 11, 0, 0.0)) == 11
    assert _hour_of((2083, 7, 22, 22, 59, 59.99999)) == 23
