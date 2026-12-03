# -*- coding: utf-8 -*-
"""跨技法同族选项的语义证(identity / contract):黄道(回归 / 恒星)、岁差制、卜卦 / 择日盘面参数。

各技法的挂载齿轮与页面用同一张档位表(AstroConst.INDIA_AYANAMSA_OPTIONS / ZODIACAL_OPTIONS),发给同一个起盘接口(perchart)。
这里逐档证「选到的就是标签写的那一制」,不靠「拨了有反应」:
  ① 档位表复用:卜卦 / 择日齿轮的盘面参数三键 = 空档 + 原表(源码按「门面 + 子模块」全集读);
  ② 恒星黄道 = 回归黄道经度减去该制的岁差值(恒等式):每个岁差档各起一盘,太阳经度差 ≡ Swiss Ephemeris 按该制算出的岁差;
  ③ 黄道两档:0 = 回归黄道(不减岁差),1 = 恒星黄道(减去所选那一制的岁差)。
"""
import os
import re
import sys

_ASTRO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if _ASTRO not in sys.path:
    sys.path.insert(0, _ASTRO)

import swisseph as pyswe  # noqa: E402

from astrostudy import perchart  # noqa: E402
from astrostudy.india import india_chart_kernel as kernel  # noqa: E402
from source_sets import read_ui_source  # noqa: E402

UI_SRC = os.path.abspath(os.path.join(_ASTRO, '..', 'astrostudyui', 'src'))
ASTRO_CONST = os.path.join(UI_SRC, 'constants', 'AstroConst.js')
MOUNT_SETTINGS = os.path.join(UI_SRC, 'utils', 'techniqueMountSettings.js')

BASE = {'date': '1990/05/18', 'time': '10:00:00', 'zone': '+08:00', 'lat': '31n38', 'lon': '118e27', 'ad': 1, 'predictive': 0, 'hsys': 0}
_OPT_RE = re.compile(r"\{\s*value:\s*(?:'([^']*)'|(-?\d+))\s*,\s*label:\s*'([^']*)'")


def _array_block(text, start_pattern):
    m = re.search(start_pattern, text)
    assert m, f'找不到数组起点: {start_pattern}'
    i = text.index('[', m.end())
    depth = 0
    for j in range(i, len(text)):
        if text[j] == '[':
            depth += 1
        elif text[j] == ']':
            depth -= 1
            if depth == 0:
                return text[i:j + 1]
    raise AssertionError(f'数组未闭合: {start_pattern}')


def _options(block):
    return [(m.group(1) if m.group(1) is not None else int(m.group(2)), m.group(3)) for m in _OPT_RE.finditer(block)]


def _sun_lon(chart):
    return chart.chart.getObject('Sun').lon


def _jd_ut():
    # 与 BASE 同一时刻(北京时间 1990-05-18 10:00 = UT 02:00)
    return pyswe.julday(1990, 5, 18, 2.0)


def _ayanamsa_ut(mode):
    # 含章动的岁差(回归经度按真春分点量,恒星经度 = 回归 − 真岁差;不含章动的平岁差会差一个黄经章动 Δψ,约十几角秒)
    pyswe.set_sid_mode(mode['mode'], mode.get('t0', 0) or 0, mode.get('ayan_t0', 0) or 0)
    return pyswe.get_ayanamsa_ex_ut(_jd_ut(), pyswe.FLG_SWIEPH)[1]


def _diff(a, b):
    d = (a - b) % 360.0
    return d - 360.0 if d > 180.0 else d


def test_divination_gear_chart_params_reuse_proven_tables():
    """卜卦 / 择日齿轮的「盘面参数」三键 = 空档(随存档)+ 与星盘页 / 西占齿轮同一张原表。"""
    src = read_ui_source(MOUNT_SETTINGS)
    assert re.search(r"name: 'hsys', label: '宫制', type: 'select', default: '', blankFollowsBaseline: true, group: '盘面参数', options: \[\{ value: '', label: '随存档 / 流派（默认）' \}, \.\.\.HSYS_OPTIONS\]", src)
    assert re.search(r"name: 'zodiacal', label: '黄道', type: 'select', default: '', blankFollowsBaseline: true, group: '盘面参数', options: \[\{ value: '', label: '随存档（默认）' \}, \.\.\.ZODIACAL_OPTIONS\]", src)
    assert re.search(r"name: 'siderealAyanamsa', label: '岁差制（黄道=恒星时生效）', type: 'select', default: '', blankFollowsBaseline: true, group: '盘面参数', options: \[\{ value: '', label: '随存档（默认 Lahiri）' \}, \.\.\.AstroConst\.INDIA_AYANAMSA_OPTIONS\]", src)
    assert re.search(r"export const ZODIACAL_OPTIONS = \[\{ value: 0, label: '回归黄道' \}, \{ value: 1, label: '恒星黄道' \}\]", src)
    # 西占本命 / 量化盘 / 宿占齿轮的「黄道」同一张表
    assert re.search(r"\{ name: 'zodiacal', label: '黄道', type: 'select', options: ZODIACAL_OPTIONS, default: 0, group: '排盘' \}", src)


# 档位标签 → 星历库(Swiss Ephemeris)的岁差制常量:按标签的意思逐条手写,不取引擎自己的「档 → 模式」表。
# 期望岁差由这里的常量算,引擎若把某一档配错了制(如 Raman 配成 Lahiri),这条照样红。
_LABEL_SIDM = {
    'Lahiri / Chitrapaksha': 'SIDM_LAHIRI', 'Lahiri ICRC（官定2022）': 'SIDM_LAHIRI_ICRC', 'Lahiri 1940': 'SIDM_LAHIRI_1940',
    'Lahiri VP285': 'SIDM_LAHIRI_VP285', 'Raman': 'SIDM_RAMAN', 'Krishnamurti / KP': 'SIDM_KRISHNAMURTI',
    'KP-Senthilathiban (VP291)': 'SIDM_KRISHNAMURTI_VP291', 'Yukteshwar': 'SIDM_YUKTESHWAR', 'J.N. Bhasin': 'SIDM_JN_BHASIN',
    'Usha/Shashi': 'SIDM_USHASHASHI', 'De Luce': 'SIDM_DELUCE', 'True Citra（角宿真星）': 'SIDM_TRUE_CITRA',
    'True Revati（娄宿真星）': 'SIDM_TRUE_REVATI', 'True Pushya / 普舍亚': 'SIDM_TRUE_PUSHYA', 'True Mula（Chandra Hari）': 'SIDM_TRUE_MULA',
    'Vedic / Sheoran': 'SIDM_TRUE_SHEORAN', 'SS Citra': 'SIDM_SS_CITRA', 'SS Revati': 'SIDM_SS_REVATI',
    'Surya Siddhanta': 'SIDM_SURYASIDDHANTA', 'Surya Siddhanta（mean Sun）': 'SIDM_SURYASIDDHANTA_MSUN', 'Aryabhata': 'SIDM_ARYABHATA',
    'Aryabhata（mean Sun）': 'SIDM_ARYABHATA_MSUN', 'Aryabhata 522': 'SIDM_ARYABHATA_522', 'Fagan/Bradley': 'SIDM_FAGAN_BRADLEY',
    'Djwhal Khul': 'SIDM_DJWHAL_KHUL', 'Vettius Valens': 'SIDM_VALENS_MOON', 'Galactic Center 0°Sag（银心）': 'SIDM_GALCENT_0SAG',
    'Galactic Center（Gil Brand）': 'SIDM_GALCENT_RGILBRAND', 'Galactic Center/Mula（Wilhelm）': 'SIDM_GALCENT_MULA_WILHELM',
    'Galactic Center（Cochrane）': 'SIDM_GALCENT_COCHRANE', 'Galactic Equator（IAU1958）': 'SIDM_GALEQU_IAU1958',
    'Galactic Equator（true）': 'SIDM_GALEQU_TRUE', 'Galactic Equator（mid-Mula）': 'SIDM_GALEQU_MULA',
    'Galactic Equator（Fiorenza）': 'SIDM_GALEQU_FIORENZA', 'Skydram（Mardyks）': 'SIDM_GALALIGN_MARDYKS', 'Hipparchos': 'SIDM_HIPPARCHOS',
    'Sassanian': 'SIDM_SASSANIAN', 'Aldebaran 15°Tau': 'SIDM_ALDEBARAN_15TAU', 'Babylonian/Kugler 1': 'SIDM_BABYL_KUGLER1',
    'Babylonian/Kugler 2': 'SIDM_BABYL_KUGLER2', 'Babylonian/Kugler 3': 'SIDM_BABYL_KUGLER3', 'Babylonian/Huber': 'SIDM_BABYL_HUBER',
    'Babylonian/Eta Piscium': 'SIDM_BABYL_ETPSC', 'Babylonian/Britton': 'SIDM_BABYL_BRITTON', 'J2000': 'SIDM_J2000', 'J1900': 'SIDM_J1900',
    'B1950': 'SIDM_B1950',
}


def _word_key(text):
    """标签与星历库制名的粗比:小写、只留字母数字;Gal. / Galact. 写全。"""
    t = re.sub(r'\bgal(act)?\b\.?', 'galactic', text.lower())
    return re.sub(r'[^a-z0-9]', '', t)


def test_each_ayanamsa_value_shifts_longitudes_by_its_own_ayanamsa():
    """恒星黄道下每一个岁差档:太阳经度 = 回归经度 − 该制岁差(恒等式);后端解析成的就是这一档本身;
    「这一档」= 标签说的那一制:期望岁差取上面按标签手写的星历库常量,并核星历库自己的制名与标签对得上。"""
    opts = _options(_array_block(read_ui_source(ASTRO_CONST), r'export const INDIA_AYANAMSA_OPTIONS\s*='))
    assert len(opts) >= 40 and {v for v, _ in opts} == set(kernel.INDIA_AYANAMSA_MODES)
    assert {label for _, label in opts} == set(_LABEL_SIDM), '档位标签有增删改:按标签意思补 / 改 _LABEL_SIDM'
    tropical = _sun_lon(perchart.PerChart({**BASE, 'zodiacal': 0}))
    problems = []
    for value, label in opts:
        sidm = getattr(pyswe, _LABEL_SIDM[label])
        lib_name = pyswe.get_ayanamsa_name(sidm)
        # 星历库的制名与标签至少共享首个拉丁词(KP = Krishnamurti;Vedic/Sheoran 的星历库名带引号)
        head = _word_key(re.split(r'[\s/（(]', label.replace('KP-', 'Krishnamurti-'))[0])
        if head not in _word_key(lib_name):
            problems.append(f'{label}:手写常量 {_LABEL_SIDM[label]} 在星历库里叫「{lib_name}」,与标签对不上')
        ch = perchart.PerChart({**BASE, 'zodiacal': 1, 'siderealAyanamsa': value})
        if not ch.siderealMode or ch.siderealMode.get('key') != value:
            problems.append(f'{value}({label}):后端没用这一制,用的是 {ch.siderealMode}')
            continue
        if ch.siderealMode.get('mode') != sidm:
            problems.append(f'{value}({label}):后端配的是模式 {ch.siderealMode.get("mode")}({pyswe.get_ayanamsa_name(ch.siderealMode.get("mode"))}),标签说的是 {lib_name}')
        want = _ayanamsa_ut({**kernel.INDIA_AYANAMSA_MODES[value], 'mode': sidm})
        got = _diff(tropical, _sun_lon(ch))
        if abs(_diff(got, want)) > 1e-4:   # 按圆周比(负岁差的制如 J2000、银心 Cochrane 写成 359.x°)
            problems.append(f'{value}({label}):回归 − 恒星 = {got:.6f}°,该制岁差 = {want:.6f}°')
    pyswe.set_sid_mode(0, 0, 0)
    assert not problems, '\n'.join(problems)


def test_zodiacal_options_are_tropical_and_sidereal():
    """黄道两档:0 = 回归黄道(不减岁差,与无黄道参数同);1 = 恒星黄道(减去所选那一制,Lahiri 为例)。"""
    plain = _sun_lon(perchart.PerChart(dict(BASE)))
    tropical = _sun_lon(perchart.PerChart({**BASE, 'zodiacal': 0}))
    assert abs(_diff(plain, tropical)) < 1e-9
    sidereal = perchart.PerChart({**BASE, 'zodiacal': 1, 'siderealAyanamsa': 'lahiri'})
    want = _ayanamsa_ut(kernel.INDIA_AYANAMSA_MODES['lahiri'])
    pyswe.set_sid_mode(0, 0, 0)
    assert 20.0 < want < 30.0
    assert abs(_diff(tropical, _sun_lon(sidereal)) - want) < 1e-4


def test_fixed_star_orb_values_hit_exactly_within_orb():
    """恒星容许度各档(1° / 1.5° / 2° / 3° / 5°,按流派平轨):格局页恒星触发恰好收「恒星与本命点角距 ≤ 该档度数」的每一对,
    不多不少;档越宽收得越多(按定义逐对独立算一遍再比)。"""
    from astrostudy.astroextra import _analyze_chart_inner
    from astrostudy.astroextra_parts.analysis import chart_points, DEFAULT_EVENT_PLANETS
    from flatlib import const as fconst
    pc = perchart.PerChart({**BASE, 'hsys': 1, 'zodiacal': 0})
    points = [p for p in chart_points(pc, include_angles=True) if p['id'] in DEFAULT_EVENT_PLANETS or p['id'] in (fconst.ASC, fconst.MC, fconst.DESC, fconst.IC)]

    def dist(a, b):
        d = abs(float(a) - float(b)) % 360.0
        return min(d, 360.0 - d)

    prev = None
    for orb in (1, 1.5, 2, 3, 5):
        got = {(h['star'], h['point']) for h in _analyze_chart_inner({**BASE, 'hsys': 1, 'zodiacal': 0}, {'fixedStarOrb': orb})['fixedStarHits']}
        want = {(getattr(s, 'id', ''), p['id']) for s in pc.getFixedStars() for p in points if dist(getattr(s, 'lon', 0), p['lon']) <= orb}
        assert got == want, f'{orb}°:多 {sorted(got - want)[:5]} 少 {sorted(want - got)[:5]}'
        if prev is not None:
            assert prev <= got
        prev = got
    assert len(prev) > 0


# ---------------------------------------------------------------- 主限法表:盘面宫制 / 需要的相位

PD_BASE = {
    'date': '1990/03/15', 'time': '12:30:00', 'zone': '+08:00', 'lat': '39N54', 'lon': '116E28', 'ad': 1, 'hsys': 'PLACIDUS',
    'pdTimeKey': 'Ptolemy', 'pdYears': 100, 'pdtype': 0, 'pdaspects': [0, 60, 90, 120, 180],
}
# 盘面宫制各档 → 应用的宫制(flatlib 常量名);equal_hour_circle(赤道等分、宫首取时圈)= Meridian 宫
PD_FRAME_EXPECTED = {
    'alcabitius': 'Alcabitus', 'placidus': 'Placidus', 'regiomontanus': 'Regiomontanus', 'campanus': 'Campanus',
    'topocentric': 'Polich Page', 'meridian': 'Meridian', 'porphyry': 'Porphyrius', 'equal': 'Equal', 'wholesign': 'Whole Sign',
    'koch': 'Koch', 'equal_hour_circle': 'Meridian',
}


def _pd(**over):
    from astrostudy import perpredict
    return perpredict.PerPredict(perchart.PerChart({**PD_BASE, **over}))


# 盘面宫制各档 → 星历库分宫字母(按档名的意思手写,不取引擎的 _PD_FRAME_HSYS):
# 时圈等分(equal_hour_circle)= 子午 / 时圈宫 X;Topocentric = Polich-Page T;等宫取上升起 E
PD_FRAME_SWE_LETTER = {
    'alcabitius': b'B', 'placidus': b'P', 'regiomontanus': b'R', 'campanus': b'C', 'topocentric': b'T', 'meridian': b'X',
    'porphyry': b'O', 'equal': b'E', 'wholesign': b'W', 'koch': b'K', 'equal_hour_circle': b'X',
}
PD_CHART_AT = '2020-06-01 12:00:00'


def _pd_frame_expected_cusps(arc):
    """独立起宫:本命 ARMC(星历库直算)+ 主限弧,当日平黄赤交角,按该档宫制的字母 houses_armc。"""
    jd = pyswe.julday(1990, 3, 15, 4.5)          # PD_BASE 的北京时间 12:30 = UT 04:30
    lat, lon = 39 + 54 / 60.0, 116 + 28 / 60.0
    armc = pyswe.houses_ex(jd, lat, lon, b'P')[1][2]   # ARMC 与宫制无关
    eps_mean = pyswe.calc_ut(jd, pyswe.ECL_NUT)[0][1]
    return {letter: pyswe.houses_armc((armc + arc) % 360.0, lat, eps_mean, letter)[0] for letter in set(PD_FRAME_SWE_LETTER.values())}


def test_pd_table_frame_changes_cusps_not_arcs():
    """主限法表齿轮「盘面宫制(只改宫头,不改弧)」各档:弧表与 Alcabitius 档逐字节相同;盘面宫头按该档宫制 ——
    取实际出的主限法盘(某一日的推运盘)十二宫头,与星历库按该档宫制独立起的宫头逐一比。"""
    import json
    base = json.dumps(_pd(pdProjection='ptolemy', pdFrame='alcabitius').getPrimaryDirection(), sort_keys=True, default=str)
    assert base and base != '[]'
    assert set(PD_FRAME_SWE_LETTER) == set(PD_FRAME_EXPECTED)
    arcs = set()
    expected_cusps = None
    seen = {}
    for frame, expected in PD_FRAME_EXPECTED.items():
        pp = _pd(pdProjection='ptolemy', pdFrame=frame)
        assert json.dumps(pp.getPrimaryDirection(), sort_keys=True, default=str) == base, f'{frame}:弧变了'
        assert pp._pdChartHouseSystem(None) == expected, f'{frame}:盘面宫制 {pp._pdChartHouseSystem(None)!r},应为 {expected!r}'
        res = pp.getPrimaryDirectionChartByDate(PD_CHART_AT)
        arcs.add(round(res['arc'], 9))
        if expected_cusps is None:
            expected_cusps = _pd_frame_expected_cusps(res['arc'])
        got = [h['lon'] for h in sorted(res['chart']['houses'], key=lambda h: int(h['id'][5:]))]
        want = expected_cusps[PD_FRAME_SWE_LETTER[frame]]
        bad = [(i + 1, g, w) for i, (g, w) in enumerate(zip(got, want)) if abs(_diff(g, w)) > 1e-6]
        assert len(got) == 12 and not bad, f'{frame}:盘面宫头与按 {PD_FRAME_SWE_LETTER[frame]!r} 独立起的不同 {bad[:3]}'
        seen[frame] = tuple(round(x, 6) for x in got)
    assert len(arcs) == 1, f'换宫制不该改主限弧:{arcs}'
    # 判别力:各档里除了「时圈等分 = 子午宫」这一对同义,宫头两两不同
    distinct = {v for k, v in seen.items() if k != 'equal_hour_circle'}
    assert len(distinct) == len(PD_FRAME_EXPECTED) - 1 and seen['equal_hour_circle'] == seen['meridian']


def test_pd_aspects_selection_keeps_exactly_the_chosen_aspects():
    """「主限法需要的相位」各档(0° / 30° / 45° / 60° / 90° / 120° / 135° / 150° / 180°):只选一个角度时,表里的方向
    全是这个角度(合相不会自动带上);全选时每个选到的角度都出现。"""
    def aspect_of(row):
        prom = f'{row[1]}'
        parts = prom.split('_')
        return int(parts[-1]) if len(parts) >= 3 and parts[-1].lstrip('-').isdigit() else 0
    full = _pd(pdProjection='ptolemy', pdFrame='alcabitius', pdaspects=[0, 30, 45, 60, 90, 120, 135, 150, 180]).getPrimaryDirection()
    seen = {aspect_of(r) for r in full}
    for asp in (0, 30, 45, 60, 90, 120, 135, 150, 180):
        assert asp in seen, f'全选时没有 {asp}° 的方向'
        rows = _pd(pdProjection='ptolemy', pdFrame='alcabitius', pdaspects=[asp]).getPrimaryDirection()
        assert rows, f'{asp}°:一行都没有'
        assert {aspect_of(r) for r in rows} == {asp}, f'只选 {asp}° 却出现了 {sorted({aspect_of(r) for r in rows})}°'
