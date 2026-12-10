"""
Pytest conftest for astropy tests.

Injects the in-tree flatlib-ctrad2, the astropy package root, and the vendor
root onto sys.path, so tests can import `astrostudy.*` / `flatlib.*` and the
shared全域权威 `kin_year_domain`(vendor/ 根,extreme_pillars 单一真值,被
kinastro/kinwangji 等引擎与四柱权威金标共用)exactly as the runtime does,
without requiring an editable install or PYTHONPATH env var.

🔴 vendor/ 曾漏登:test_shaozi/test_shushu 顶层 `from kin_year_domain import`
在无外部 PYTHONPATH 时 collection 直接报错(ModuleNotFoundError)——四柱权威金标
静默不跑=BC/极端年四柱回归无人拦。补进后全域权威金标随 `pytest tests/` 常驻。
"""
import sys
from pathlib import Path

_ASTROPY_ROOT = Path(__file__).resolve().parent.parent           # .../Horosa-Web/astropy
_HOROSA_WEB_ROOT = _ASTROPY_ROOT.parent                          # .../Horosa-Web
_FLATLIB_ROOT = _HOROSA_WEB_ROOT / 'flatlib-ctrad2'              # .../Horosa-Web/flatlib-ctrad2
_VENDOR_ROOT = _HOROSA_WEB_ROOT / 'vendor'                       # .../Horosa-Web/vendor (kin_year_domain)

for p in (_FLATLIB_ROOT, _ASTROPY_ROOT, _VENDOR_ROOT):
    sp = str(p)
    if sp not in sys.path:
        sys.path.insert(0, sp)


# ── 分片并行(发版基线用;不设环境变量时完全不生效)────────────────────────────────────────────────
# HOROSA_PYTEST_SHARD=k/N:本进程只跑 N 片里的第 k 片(1 起)。N 个进程各收集同一份用例清单、按同一份耗时表
#   (HOROSA_PYTEST_DURATIONS=上一轮各片合并的 {nodeid: 秒};没有就按文件均摊 / 中位数估)做同一次确定性分法,
#   各留自己那片 —— 不需要额外依赖,也不需要进程间通信。
# 分法:单位 = 一个测试文件(同文件的 module 级夹具只在一片里建一次);单个文件估计耗时超过「理想片长的一半」时
#   按用例顺序切成连续几段再分(大文件不再独占一片拖长墙钟)。最长处理时间优先(LPT):按耗时降序放进当前最轻的片。
# HOROSA_PYTEST_DURATIONS_OUT=<路径>:本片各用例实测耗时(setup + call + teardown)写成 JSON,跑完由基线脚本合并成下一轮的耗时表。
import json as _json
import os as _os


def _shard_spec():
    spec = _os.environ.get("HOROSA_PYTEST_SHARD", "").strip()
    if not spec:
        return None
    k, n = (int(x) for x in spec.split("/"))
    if not (1 <= k <= n):
        raise ValueError(f"HOROSA_PYTEST_SHARD={spec}:片号须在 1..N")
    return k, n


def _plan_shards(nodeids, n, durations):
    files = {}
    for i, nid in enumerate(nodeids):
        files.setdefault(nid.split("::", 1)[0], []).append(nid)
    known = sorted(v for v in durations.values() if isinstance(v, (int, float)))
    median = known[len(known) // 2] if known else 0.05
    cost = {}
    for f, ids in files.items():
        got = [durations[x] for x in ids if isinstance(durations.get(x), (int, float))]
        avg = (sum(got) / len(got)) if got else median
        for x in ids:
            cost[x] = durations[x] if isinstance(durations.get(x), (int, float)) else avg
    total = sum(cost.values()) or 1.0
    cap = total / n / 2
    units = []
    for f in sorted(files):
        ids = files[f]
        fc = sum(cost[x] for x in ids)
        if fc <= cap or len(ids) == 1:
            units.append((fc, f, ids))
            continue
        chunk, acc = [], 0.0
        for x in ids:
            chunk.append(x); acc += cost[x]
            if acc >= cap:
                units.append((acc, f + "#" + str(len(units)), chunk)); chunk, acc = [], 0.0
        if chunk:
            units.append((acc, f + "#" + str(len(units)), chunk))
    units.sort(key=lambda u: (-u[0], u[1]))
    load = [0.0] * n
    owner = {}
    for c, _name, ids in units:
        s = min(range(n), key=lambda i: (load[i], i))
        load[s] += c
        for x in ids:
            owner[x] = s
    return owner


def pytest_collection_modifyitems(config, items):
    spec = _shard_spec()
    if not spec:
        return
    k, n = spec
    durations = {}
    dpath = _os.environ.get("HOROSA_PYTEST_DURATIONS", "")
    if dpath and _os.path.isfile(dpath):
        try:
            durations = _json.load(open(dpath, encoding="utf-8"))
        except ValueError:
            durations = {}
    owner = _plan_shards([it.nodeid for it in items], n, durations)
    keep = [it for it in items if owner[it.nodeid] == k - 1]
    drop = [it for it in items if owner[it.nodeid] != k - 1]
    items[:] = keep
    if drop:
        config.hook.pytest_deselected(items=drop)


_SHARD_DUR = {}


def pytest_runtest_logreport(report):
    if _os.environ.get("HOROSA_PYTEST_DURATIONS_OUT"):
        _SHARD_DUR[report.nodeid] = _SHARD_DUR.get(report.nodeid, 0.0) + float(getattr(report, "duration", 0.0) or 0.0)


def pytest_sessionfinish(session, exitstatus):
    out = _os.environ.get("HOROSA_PYTEST_DURATIONS_OUT")
    if out and _SHARD_DUR:
        with open(out, "w", encoding="utf-8") as f:
            _json.dump({k: round(v, 4) for k, v in _SHARD_DUR.items()}, f, ensure_ascii=False)
