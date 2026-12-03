# 太乙落宫由太乙数派生(阴阳遁同一口径):引擎落宫表只有一张,阴遁局用它会落错宫(太乙数 8 = 坎 / 子,却标午)。
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from websrv.webtaiyisrv import _normalize_result, NUM_TO_GONG  # noqa: E402


def _raw(num, palace):
    return {"太乙落宮": num, "太乙": palace, "局式": {"文": "阴遁五十二局", "數": 52}, "干支": []}


def test_yin_dun_palace_follows_number():
    out = _normalize_result(_raw(8, "午"), {}, 3, 0, "男")
    assert out["taiyiPalace"] == "子"
    out = _normalize_result(_raw(9, "乾"), {}, 3, 0, "男")
    assert out["taiyiPalace"] == "巽"


def test_yang_dun_unchanged_when_table_agrees():
    for n in (1, 2, 3, 4, 6, 7, 8, 9):
        out = _normalize_result(_raw(n, NUM_TO_GONG[n]), {}, 3, 0, "男")
        assert out["taiyiPalace"] == NUM_TO_GONG[n]
