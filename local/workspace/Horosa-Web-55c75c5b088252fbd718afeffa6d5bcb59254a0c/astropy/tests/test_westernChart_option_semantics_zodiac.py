# -*- coding: utf-8 -*-
"""黄道制挂载齿轮「黄道版本」19 档的选项语义证(contract + identity)。

  ① 前端档位表(transformCharts.js 的 ZODIAC_VERSIONS,正则读原文)与引擎版本表(zodiac_data.ZODIAC_VERSIONS)
     同一组键、同一份标签(逐档相同,无多无少);标签写的段数(十二段 / 十三星座 / 十四星座)= 引擎该版本的段数,一圈闭合 360°;
  ② 每档原样发引擎(zodiacVersion)→ 回显同一档,盘面分段 = 该版本座头 + 座长另算,各星落段按此另判;
     齿轮值经挂载合并进请求体见 jest:westernChartOptionSemanticsDerived.test.js;Java 白名单放行 zodiacVersion;
  ③ 标签本身能说清的口径逐条按定义验:官方边界 = 官方 88 星座边界与 J2000 黄道的交点(本文件沿黄道逐 0.001° 实测);
     「甲乙 / 甲丙 / 乙丙均值」= 两本座头与座长的算术平均;「十四星座 · 等分」= 14 段各 360/14;
     「巨蟹零度起」= 90° 为巨蟹座头(二至点落巨蟹、摩羯座头);星座版本随岁差移动,幅度与星历的岁差一致。
  甲本 / 乙本 … 己本、中点、综合本是来源匿名的版本,能证的是 ① ② 两段(引擎自带同名表、段数与闭合、值真到引擎)。
"""
import os
import re

import pytest
import swisseph

from astrostudy import zodiac_systems as Z
from astrostudy.zodiac_data import ZODIAC_VERSIONS

HERE = os.path.dirname(os.path.abspath(__file__))
UI_SRC = os.path.abspath(os.path.join(HERE, '..', '..', 'astrostudyui', 'src'))
TRANSFORM_JS = os.path.join(UI_SRC, 'utils', 'transformCharts.js')
JAVA_CTRL = os.path.abspath(os.path.join(HERE, '..', '..', 'astrostudysrv', 'astrostudy', 'src', 'main', 'java', 'spacex',
                                         'astrostudy', 'controller', 'AstroExtraController.java'))
BASE = dict(date='1975/02/10', time='21:15:00', zone='-08:00', lat='47n36', lon='122w20', hsys=3)
EPS_J2000 = 23.4392911     # J2000 平黄赤交角


def _read(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


def gap(a, b):
    return abs((a - b + 180.0) % 360.0 - 180.0)


def frontend_versions():
    src = _read(TRANSFORM_JS)
    block = src[src.index('export const ZODIAC_VERSIONS'):src.index('export const ZODIAC_VIEWS')]
    return re.findall(r"\{\s*value:\s*'([^']+)',\s*label:\s*'([^']+)'\s*\}", block)


LABEL_COUNT = ((r'^十二段', 'twelve', 12), (r'^十三星座', 'thirteen', 13), (r'^十四星座', 'fourteen', 14))


def heads(key, jd):
    """按版本表另算一圈座头:起点(随岁差的版本加 J2000 起的总岁差)+ 逐段累加座长。"""
    version = ZODIAC_VERSIONS[key]
    start = version['start'] + (Z.general_precession(jd) if version['moves'] else 0.0)
    out, acc = [], start
    for length in version['lengths']:
        out.append(acc % 360.0)
        acc += length
    return out


def test_zodiac_version_table_is_the_engine_table_with_the_labelled_segment_count():
    fe = frontend_versions()
    assert len(fe) == 19 and len({v for v, _ in fe}) == 19
    assert [v for v, _ in fe] and {v for v, _ in fe} == set(ZODIAC_VERSIONS), '前端黄道版本与引擎版本表的键不同'
    for value, label in fe:
        version = ZODIAC_VERSIONS[value]
        assert version['label'] == label, f'{value}:界面标签 {label!r} ≠ 引擎标签 {version["label"]!r}'
        hit = [(group, n) for pat, group, n in LABEL_COUNT if re.search(pat, label)]
        assert len(hit) == 1, f'{label!r} 说不清是几段'
        group, n = hit[0]
        assert version['group'] == group and len(version['lengths']) == n == len(Z.GROUP_SIGNS[group]), label
        assert abs(sum(version['lengths']) - 360.0) < 1e-4, f'{label} 一圈不闭合'
        assert all(length > 0 for length in version['lengths'])
    src = _read(JAVA_CTRL)
    assert '"zodiacVersion"' in src[src.index('OPTIONAL_KEYS'):src.index('};', src.index('OPTIONAL_KEYS'))]


@pytest.mark.parametrize('key', list(ZODIAC_VERSIONS))
def test_zodiac_version_reaches_the_engine_and_bodies_fall_in_its_own_segments(key):
    result = Z.build_zodiac_systems(dict(BASE, zodiacVersion=key))
    assert result['version'] == key
    jd = swisseph.julday(1975, 2, 11, 5.25)
    expected = heads(key, jd)
    names = Z.GROUP_SIGNS[ZODIAC_VERSIONS[key]['group']]
    assert [row['sign'] for row in result['wheel']] == list(names)
    assert all(gap(row['start'], h) < 1e-6 for row, h in zip(result['wheel'], expected))
    lengths = ZODIAC_VERSIONS[key]['lengths']
    for row in result['rows']:
        seg = row['versions'][key]
        # 另判:从各段座头量,落在哪一段的 [座头, 座头 + 座长)
        hits = [i for i, h in enumerate(expected) if (row['lon'] - h) % 360.0 < lengths[i]]
        assert len(hits) == 1, f'{key} {row["id"]} 落段不唯一'
        index = hits[0]
        inside = (row['lon'] - expected[index]) % 360.0
        assert seg['sign'] == names[index], f'{key} {row["id"]}'
        assert abs(seg['deg'] - inside) < 1e-6


def _iau_crossings():
    """沿 J2000 黄道(黄纬 0)逐 0.001° 查官方边界表所属星座,记下黄道十三座的换座点。"""
    def con(lon):
        ra, dec = swisseph.cotrans((lon, 0.0, 1.0), -EPS_J2000)[:2]
        return Z.constellation_of(ra % 360.0, dec)
    out = {}
    prev = con(0.0)
    for i in range(1, 360001):
        lon = i / 1000.0
        cur = con(lon % 360.0)
        if cur != prev:
            out[cur] = lon
            prev = cur
    return out


IAU_ORDER = ('Ari', 'Tau', 'Gem', 'Cnc', 'Leo', 'Vir', 'Lib', 'Sco', 'Oph', 'Sgr', 'Cap', 'Aqr', 'Psc')


@pytest.mark.parametrize('key', ['z13iau', 'z13true'])
def test_zodiac_official_boundary_versions_sit_on_the_iau_ecliptic_crossings(key):
    crossing = _iau_crossings()
    assert set(IAU_ORDER) <= set(crossing)
    for name, head in zip(IAU_ORDER, heads(key, Z.J2000)):
        assert gap(head, crossing[name]) < 0.02, f'{key} {name}:座头 {head:.4f} 与官方边界交点 {crossing[name]:.4f} 不符'


@pytest.mark.parametrize('key, pair', [('z13ab', ('z13a', 'z13b')), ('z13ac', ('z13a', 'z13c')), ('z13bc', ('z13b', 'z13c'))])
def test_zodiac_mean_versions_average_their_two_parents(key, pair):
    a, b = (ZODIAC_VERSIONS[p] for p in pair)
    mean = ZODIAC_VERSIONS[key]
    assert abs(mean['start'] - (a['start'] + b['start']) / 2.0) < 1e-5
    for m, x, y in zip(mean['lengths'], a['lengths'], b['lengths']):
        assert abs(m - (x + y) / 2.0) < 1e-5
    assert mean['moves'] == a['moves'] == b['moves']


def test_zodiac_fourteen_equal_divides_the_circle_evenly_with_cetus_and_ophiuchus():
    version = ZODIAC_VERSIONS['z14']
    assert all(abs(length - 360.0 / 14.0) < 1e-5 for length in version['lengths'])
    assert '鲸鱼' in Z.GROUP_SIGNS['fourteen'] and '蛇夫' in Z.GROUP_SIGNS['fourteen']


def test_zodiac_cancer_zero_versions_start_cancer_on_the_solstice():
    rows = {row['sign']: row['start'] for row in Z.version_table('z13cancer', Z.J2000)}
    assert gap(rows['巨蟹'], 90.0) < 1e-6 and gap(rows['摩羯'], 270.0) < 1e-6
    old = Z.version_table('z13cancerClassic', Z.J2000)
    assert gap(old[0]['start'], 90.0) < 1e-6      # 旧排法:整圈从巨蟹零度(90°)起排


def test_zodiac_constellation_versions_drift_with_precession_and_twelve_segment_ones_stay():
    jd = swisseph.julday(1975, 2, 11, 5.25)
    swisseph.set_sid_mode(swisseph.SIDM_FAGAN_BRADLEY)      # 星历缺省的恒星黄道模式;只取两刻岁差之差
    drift = swisseph.get_ayanamsa_ut(jd) - swisseph.get_ayanamsa_ut(Z.J2000)    # 星历的黄经岁差(负:1975 早于 J2000)
    for key, version in ZODIAC_VERSIONS.items():
        moved = (heads(key, jd)[0] - heads(key, Z.J2000)[0] + 180.0) % 360.0 - 180.0
        if version['moves']:
            assert abs(moved - drift) < 0.003, key
        else:
            assert abs(moved) < 1e-12, key
