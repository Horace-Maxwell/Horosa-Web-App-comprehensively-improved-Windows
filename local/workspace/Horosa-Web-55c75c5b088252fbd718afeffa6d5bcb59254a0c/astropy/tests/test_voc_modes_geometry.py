"""空亡口径:by_sign_perfect / by_sign_orb / kenodromia 按黄经几何前推;1647 / by_orb / exempt4 按相位表(目标星只取七政)。
逐时刻按定义另算的全量证据在 test_voc_modes_definitions.py。"""
from astrostudy.perchart import PerChart

VEC = {'zone': '+08:00', 'lat': '31n14', 'lon': '121e28', 'hsys': 1, 'zodiacal': 0, 'date': '1990/01/22', 'time': '01:00:00'}


def _pc(**kw):
    d = dict(VEC); d.update(kw)
    pc = PerChart(d); pc.getChartObj(); return pc


def test_in_sign_perfection_ignores_orb():
    # 月亮 射手 2.14°(本座余 27.86°),火星在其前 22.2° 成合(本座内可完成,但超出容许度) → 非空(此前误判空)
    pc = _pc()
    assert pc.dynchart.isVOC('Moon', 'by_sign_perfect') is False
    arcs = pc.dynchart._vocAheadArcs('Moon', False)
    assert any(abs(x - 22.2) < 0.5 for x in arcs)


def test_kenodromia_uses_30_degree_window_not_orb():
    pc = _pc()
    # 月亮射手 2.14°,火星在前 22.2°:30° 窗内能完成 → kenodromia 非空;出座前(余 27.86°)也能逼近到容许度(22.2 − 12 = 10.2)→ 16c 档非空
    assert pc.dynchart.isVOC('Moon', 'kenodromia') is False
    assert pc.dynchart.isVOC('Moon', 'by_sign_orb') is False


def test_table_modes_on_this_chart():
    pc = _pc()
    # 相位表里月亮对七政此刻没有容许度内的入相(只对虚点 / 四轴有)→ 1647 判空(旧实现对全点集判,虚点入相也解空 → 不空);
    # 容许度法同空;月落射手 → 四座豁免不空
    assert pc.dynchart.isVOC('Moon', 'lilly') is True
    assert pc.dynchart.isVOC('Moon', 'by_orb') is True
    assert pc.dynchart.isVOC('Moon', 'exempt4') is False


def test_in_sign_perfection_counts_target_motion():
    # 2026-04-14 19:00 UT 伦敦:月双鱼约 19°、水星双鱼 29°31′ 日行约 1.4°。按目标星静止,月亮走 10.5° 就合、仍在双鱼(误判不空);
    # 实际水星先进白羊,月亮要走约 11.8° 才追上,已出双鱼 → 本座内完成不了,空
    pc = PerChart({'zone': '+00:00', 'lat': '51n30', 'lon': '0w07', 'hsys': 1, 'zodiacal': 0, 'date': '2026/04/14', 'time': '19:00:00'})
    pc.getChartObj()
    assert pc.dynchart.isVOC('Moon', 'by_sign_perfect') is True
