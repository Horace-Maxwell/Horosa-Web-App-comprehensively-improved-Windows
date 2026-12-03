# 黄道释放:解结每一级只做一次。子期转满十二座、本该回起始座时跳对座;之后再回到起始座照常进入,不再跳。
# 依据:黄道释放通行讲法 —— 解结只在第一次转满时发生,之后回到起始座照常重复。
from flatlib import const
from flatlib.datetime import Datetime

from astrostudy import zreleasing

ORDER = const.LIST_SIGNS


def _lv(start_sign, stop):
    return zreleasing.computeLevel(start_sign, Datetime('1998/04/06', '12:00', '+08:00'), 0, stop, '+08:00')


def _jumps(seq, start):
    """子期序列里「不是顺下一座」的位置(解结跳点)。"""
    out = []
    for i in range(1, len(seq)):
        a = ORDER.index(seq[i - 1]); b = ORDER.index(seq[i])
        if (b - a) % 12 != 1:
            out.append(i)
    return out


def _expected(start, n):
    """按定义另算:从起始座起顺行;第一次本该回到起始座时改进对座,之后照序。"""
    si = ORDER.index(start); idx = si; loosed = False; out = []
    for _ in range(n):
        out.append(ORDER[idx])
        idx = (idx + 1) % 12
        if idx == si and not loosed:
            idx = (idx + 6) % 12; loosed = True
    return out


def test_capricorn_l2_loosens_once_then_returns_to_capricorn():
    seq = [x['sign'] for x in _lv(const.CAPRICORN, 1)['sublevel']]
    assert seq == _expected(const.CAPRICORN, len(seq))
    assert seq[12] == const.CANCER                      # 第一次:转满十二座 → 跳对座巨蟹
    assert const.CAPRICORN in seq[13:]                   # 之后照序走回摩羯本座(此前这里第二次跳回巨蟹)
    assert _jumps(seq, const.CAPRICORN) == [12]


def test_aquarius_l2_loosens_once():
    seq = [x['sign'] for x in _lv(const.AQUARIUS, 1)['sublevel']]
    assert seq == _expected(const.AQUARIUS, len(seq))
    assert seq[12] == const.LEO and const.AQUARIUS in seq[13:]
    assert _jumps(seq, const.AQUARIUS) == [12]


def test_every_level_and_sign_jumps_at_most_once():
    for sign in ORDER:
        lv = _lv(sign, 3)

        def walk(node):
            subs = node.get('sublevel') or []
            if subs:
                seq = [x['sign'] for x in subs]
                assert len(_jumps(seq, node['sign'])) <= 1, (sign, node['sign'], node.get('level'))
                assert seq == _expected(node['sign'], len(seq))
                for c in subs:
                    walk(c)
        walk(lv)
