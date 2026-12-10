# 太乙定算从盘上的定目起数(《太乙淘金歌·主客定计》「依数筭来太乙前,亦如主客推之法」;《太乙秘书》「计算与主客算同」)。
# 独立期望:同一数法把立成表的主算、客算 144 局逐局复现;原书实例(建安五年阳遁十七局 定算十六、计大将六宫、参将八宫)。
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import websrv.webtaiyisrv  # noqa: E402,F401  (把随包 kintaiyi 放上 sys.path)
from kintaiyi import config  # noqa: E402
from kintaiyi.kintaiyi import Taiyi, count_suan_from_mu  # noqa: E402

DZ = "子丑寅卯辰巳午未申酉戌亥"


def test_taotaoge_example():
    assert count_suan_from_mu("寅", "坤") == 16
    assert config.find_cal("陽", 17) == [7, 27, 16]
    general = 16 % 10 or 5
    assert general == 6 and (general * 3) % 10 == 8


def test_counting_details():
    assert count_suan_from_mu("丑", "艮") == 1
    assert count_suan_from_mu("乾", "子") == 1
    assert count_suan_from_mu("坤", "坤") == 7
    assert count_suan_from_mu("申", "午") == 1 + 6 + 1 + 8 + 3 + 4 + 9
    assert count_suan_from_mu("", "午") == 0
    assert count_suan_from_mu("寅", "中") == 0


def test_corrected_table_entries():
    want = {("陽", 6): 32, ("陽", 27): 24, ("陽", 57): 1, ("陽", 58): 37,
            ("陰", 6): 30, ("陰", 13): 13, ("陰", 27): 16, ("陰", 60): 23}
    for (yy, n), v in want.items():
        assert config.find_cal(yy, n)[2] == v, (yy, n)


def test_set_cal_follows_displayed_mu_all_styles():
    rng = random.Random(20261208)
    checked = 0
    table_differs = {0: 0, 1: 0, 2: 0, 3: 0, 4: 0}
    for _ in range(60):
        y, m, d, h = rng.randint(1900, 2100), rng.randint(1, 12), rng.randint(1, 28), rng.randint(0, 23)
        ty = Taiyi(y, m, d, h, rng.randint(0, 59))
        for style in (0, 1, 2, 3, 4):
            for tn in (0, 1):
                palace = ty.ty_gong(style, tn)
                assert ty.home_cal(style, tn) == count_suan_from_mu(ty.skyeyes(style, tn), palace)
                assert ty.away_cal(style, tn) == count_suan_from_mu(ty.sf(style, tn), palace)
                mu = ty.se(style, tn)
                assert ty.set_cal(style, tn) == count_suan_from_mu(mu, palace)
                kook = ty.kook(style, tn)
                if ty.set_cal(style, tn) != config.find_cal(kook.get("文")[0], kook.get("數"))[2]:
                    table_differs[style] += 1
                checked += 1
    assert checked == 60 * 10
    # 年 / 月 / 日 / 时计积数与历上之柱同步(太岁地支 ≡ 积数 - 1,见 test_taiyi_jishu_align),定目与立成表逐局相同
    assert table_differs[0] == table_differs[1] == table_differs[2] == table_differs[3] == 0, table_differs
    assert table_differs[4] > 0  # 判别力:分计太岁取分钟干支、不随积数,定目常与「按局查表」所设太岁不同
