# 太乙时计立成表(主筭 / 客筭)与始击表:按《古今圖書集成·術數部彙考·太乙局》时计成局逐局原文订正的格子。
# 每格都另按「自文昌(主) / 始击(客)所临宫顺数至太乙宫止(不入太乙宫),所历宫数相加,起点在间辰者算一」复算一遍,
# 两路相同:
#   阳遁四十四局 文昌丑、太乙八宫:丑1+艮3+震4+巽9+离2+坤7+兑6+乾1 = 33(原文「主筭三十三」)
#   阴遁三十四局 文昌丑、太乙六宫:丑1+艮3+震4+巽9+离2+坤7 = 26(原文「主筭二十六」)
#   阴遁六十一局 始击亥、太乙四宫:亥1+坎8+艮3 = 12(原文「客筭十二」)
#   阴遁十局     始击乾、太乙六宫:乾1+坎8+艮3+震4+巽9+离2+坤7 = 34(原文「客筭三十四」)
#   阴阳遁三十局 始击:原文「始擊在申」
# 前端 TaiYiCore 的同名表(YANG_CAL / YIN_CAL / SF_LIST)与引擎逐格相同(页面走后端,本地兜底走前端,两边不能分叉)。
import os
import re
import sys
import json

HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, "..", "..", "vendor", "kintaiyi", "src"))

from kintaiyi import config  # noqa: E402


def test_corrected_cells_follow_the_classic():
    assert config.find_cal("陽", 44)[0] == 33
    assert config.find_cal("陰", 34)[0] == 26
    assert config.find_cal("陰", 61)[1] == 12
    assert config.find_cal("陰", 10)[1] == 34
    assert config.sf_list[29] == "申" and config.sf_list[65] == "申"


def _js_array(src, name):
    m = re.search(r"const %s = (\[.*?\]);\n" % name, src, re.S)
    return json.loads(m.group(1)) if m and name.endswith("CAL") else None


def test_frontend_tables_equal_engine():
    src = open(os.path.join(HERE, "..", "..", "astrostudyui", "src", "components", "taiyi", "core", "TaiYiCore.js"), encoding="utf-8").read()
    yang = _js_array(src, "YANG_CAL")
    yin = _js_array(src, "YIN_CAL")
    assert yang == [config.find_cal("陽", n) for n in range(1, 73)]
    assert yin == [config.find_cal("陰", n) for n in range(1, 73)]
    sf = re.search(r"const SF_LIST = '([^']+)'", src).group(1)
    assert sf == "".join(config.sf_list)
