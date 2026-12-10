# 太乙始击按原书推(《太乙局·求客目》「计神用加和德上,下看天目所临辰,其宫便为始击将」),客算从盘上始击起数;
# 主客诸将处境(掩 / 击 / 迫 / 囚 / 对 / 格 / 关 / 提挟)与五将发不发按同书各段判。
# 独立期望:同书逐条实例(积年、天目、计神与处境都是原文给的);时计里推出来的始击 / 客算与立成表 144 局逐局相同。
# 前后端同一套判法:处境对拍夹具由本文件生成规则锁定,前端 taiyiGeju 读同一份夹具(两边任何一边改判法都红)。
import json
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import websrv.webtaiyisrv  # noqa: E402,F401  (把随包 kintaiyi 放上 sys.path)
from kintaiyi import config  # noqa: E402
from kintaiyi.kintaiyi import (  # noqa: E402
    SITUATION_PIECES, Taiyi, count_suan_from_mu, generals_fa, shiji_from_jigod, taiyi_situations,
)

FIXTURE = os.path.join(os.path.dirname(__file__), "..", "..", "astrostudyui", "src", "components", "taiyi",
                       "__tests__", "taiyiSituationParity.fixture.json")

# (天目, 计神, 原文始击, 出处)
BOOK_SHIJI = [
    ("丑", "丑", "艮", "辛丑年 客目在艮"),
    ("坤", "卯", "午", "建安二十四年 计神高丛、始击临大威"),
    ("丑", "未", "坤", "大宝二年 计神天道、始击临大武"),
    ("巳", "未", "子", "大业七年 天目大神、计神天道、始击临地主"),
    ("辰", "卯", "寅", "延光二年 天目太阳、计神高丛、始击临寅"),
    ("申", "申", "艮", "义熙十四年 天目武德、计神武德、始击艮"),
    ("未", "巳", "卯", "隆安元年 天目天道、计神大神、始击临高丛"),
    ("午", "子", "坤", "建安三年 天目大威、计神地主、始击临大武"),
]


def test_book_shiji():
    for wc, jg, exp, src in BOOK_SHIJI:
        assert shiji_from_jigod(wc, jg) == exp, src
    assert shiji_from_jigod("", "子") == "" and shiji_from_jigod("中", "子") == ""


def test_book_kesuan():
    # 辛丑年太乙一宫、客目在艮,客算三十一,客大将一宫
    assert count_suan_from_mu("艮", "乾") == 31


def labels(ty, pos):
    return [it["label"] for it in taiyi_situations(ty, pos)]


def test_book_situations():
    assert labels("卯", {"始擊": "寅"}) == ["始擊內辰擊"]                      # 延光二年 内击
    assert labels("子", {"始擊": "艮"}) == ["始擊外宮擊"]                      # 义熙十四年 外击
    assert labels("子", {"文昌": "丑", "主大將": "艮"}) == ["文昌外辰迫", "主大將外宮迫"]   # 咸安元年 外辰迫、外宫迫
    assert labels("卯", {"文昌": "寅"}) == ["文昌內辰迫"]                      # 阳朔元年 内辰迫
    assert labels("乾", {"文昌": "巽"}) == ["文昌對"]                          # 永兴元年 对
    assert labels("子", {"始擊": "子"}) == ["始擊掩"]                          # 大业七年 掩
    assert labels("艮", {"始擊": "坤"}) == ["始擊格"]                          # 大宝二年 格
    assert labels("卯", {"文昌": "卯", "主大將": "卯"}) == ["文昌囚", "主大將囚"]    # 承圣三年 囚
    assert "客大將關文昌" in labels("卯", {"文昌": "坤", "始擊": "午", "客大將": "坤"})   # 建安二十四年 客关主目
    assert "主大將與太乙提客大將" in labels("巽", {"文昌": "未", "主大將": "艮", "始擊": "卯", "客大將": "卯"})  # 隆安元年
    assert "始擊、客大將與客參將提太乙" in labels("酉", {"文昌": "午", "始擊": "坤", "客大將": "坤", "客參將": "乾"})  # 建安三年
    zp = labels("乾", {"文昌": "酉", "主大將": "酉", "主參將": "子", "始擊": "戌", "客大將": "乾", "客參將": "艮"})
    assert "文昌、主大將與主參將提太乙" in zp and "客大將掩" in zp and "始擊內辰擊" in zp   # 中平二年 主提挟、客掩击


def test_generals_fa():
    assert generals_fa([], 3, 4) == "五將發。"
    items = taiyi_situations("子", {"始擊": "艮"})
    assert generals_fa(items, 3, 4) == "主將發；客將不發（始擊外宮擊）。"
    assert generals_fa([], 5, 4) == "主將主參不出中門，杜塞無門；客將發。"


def _boards():
    rng = random.Random(20261208)
    for _ in range(160):
        y, m, d = rng.randint(1900, 2100), rng.randint(1, 12), rng.randint(1, 28)
        yield Taiyi(y, m, d, rng.randint(0, 23), rng.randint(0, 59))


def test_shiji_follows_jigod_all_styles():
    for ty in _boards():
        for style in (0, 1, 2, 3, 4):
            for tn in (0, 1, 2, 3):
                sf = ty.sf(style, tn)
                assert sf == shiji_from_jigod(ty.skyeyes(style, tn), ty.jigod(style))
                assert ty.away_cal(style, tn) == count_suan_from_mu(sf, ty.ty_gong(style, tn))
                assert ty.away_general(style, tn) == (ty.away_cal(style, tn) % 10 or 5)


def test_shiji_matches_table_in_hour_style():
    # 立成表照时计排:时计里推出来的始击 / 客算与表逐局相同(四种积年法都扫到 144 局)
    import datetime
    for tn in (0, 1):
        seen = set()
        t = datetime.datetime(2024, 1, 1, 0, 30)
        while len(seen) < 144:
            ty = Taiyi(t.year, t.month, t.day, t.hour, t.minute)
            k = ty.kook(3, tn)
            key = (k["文"][0], k["數"])
            if key not in seen:
                seen.add(key)
                assert ty.sf(3, tn) == config.sf_list[k["數"] - 1], key
                assert ty.away_cal(3, tn) == config.find_cal(key[0], key[1])[1], key
            t += datetime.timedelta(hours=2)


def build_fixture():
    rng = random.Random(72)
    ring = config.gong1
    palaces = [config.num2gong(n) for n in range(1, 10)]
    cases = []
    for _ in range(200):
        ty = rng.choice([p for p in palaces if p != "中"])
        pos = {"文昌": rng.choice(ring), "始擊": rng.choice(ring)}
        for name in ("主大將", "主參將", "客大將", "客參將"):
            pos[name] = rng.choice(palaces)
        items = taiyi_situations(ty, pos)
        cases.append({"taiyi": ty, "pos": pos,
                      "items": [{k: it[k] for k in ("kind", "from", "to", "side")} for it in items]})
    return {"pieces": [n for n, _ in SITUATION_PIECES], "cases": cases}


def test_parity_fixture_in_sync():
    # 夹具 = 本判法的输出;判法一改夹具即过期,须用 UPDATE_TAIYI_SITUATION_FIXTURE=1 重生成,前端同一份夹具随之要求 JS 同改
    data = build_fixture()
    if os.environ.get("UPDATE_TAIYI_SITUATION_FIXTURE") == "1":
        with open(FIXTURE, "w", encoding="utf-8") as f:   # 一例一行,改判法时 diff 可读
            dump = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
            f.write('{"pieces":' + dump(data["pieces"]) + ',"cases":[\n' + ",\n".join(dump(c) for c in data["cases"]) + "\n]}\n")
    with open(FIXTURE, encoding="utf-8") as f:
        assert json.load(f) == data


def test_game_theory_reads_generals_fa_wording():
    """博弈「五將發不發」加成認新寫法:任一方不發 / 不出中門扣分,兩方俱發加分。"""
    from kintaiyi.game_theory import TaiyiGame

    def bonus(text):
        g = TaiyiGame.__new__(TaiyiGame)
        g._pan = {"推三門具不具": "", "推五將發不發": text}
        return g._解析三門五將()

    assert bonus(generals_fa([], 3, 4)) == 0.4
    assert bonus("主將發；客將不發（始擊外宮擊）。") == -0.5
    assert bonus("主將不發（文昌囚）；客將發。") == -0.5
    assert bonus("主將主參不出中門，杜塞無門；客將發。") == -0.5
