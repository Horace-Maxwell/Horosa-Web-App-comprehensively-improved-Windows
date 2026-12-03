# 天文馆月亮地平高度按站心算(含视差):2025-10-01 12:00 北京时,北京站心约 -30.13°(地心 -29.32°,差约 0.8°)。
import os
import sys
from types import SimpleNamespace as N

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "flatlib-ctrad2"))

import swisseph as swe  # noqa: E402
from flatlib import const  # noqa: E402
from websrv.webplanetariumsrv import _apply_moon_topocentric  # noqa: E402


def test_moon_altitude_is_topocentric():
    jd = swe.julday(2025, 10, 1, 4.0)
    bodies = [{"id": const.MOON}, {"id": const.SUN, "altitudeTrue": 1.0}]
    _apply_moon_topocentric(bodies, N(dateTime=N(jd=jd), pos=N(lon=116.4, lat=39.9)))
    assert abs(bodies[0]["altitudeTrue"] - (-30.13)) < 0.03
    assert bodies[0]["topocentric"] is True
    assert bodies[1]["altitudeTrue"] == 1.0   # 太阳不动(视差可略)
