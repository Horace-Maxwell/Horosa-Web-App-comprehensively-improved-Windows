"""由底本目录生成典籍「图版包」(开发期工具;可选数据,不随安装包)。

用法::

    python -m astrostudy.dianji.build_figures --canon <底本目录> [--db data/dianji.sqlite] --out <目录>/dianji_figures_v1.zip

只收库里登记过的图(阅读层图块上的 ``img``);每张按内容重算 SHA-256,与文件名(指纹前缀)对不上 / 底本里缺这张就报错退出。
包 = ``manifest.json``(格式名 / 版本 / 张数 / 字节数 / 逐张 书 · 文件名 · sha256 · 字节数)+ ``figures/<书>/<文件名>``。
条目按名排序、时间戳钉死、不压缩(图本身已压缩)—— 同样的输入生成的包逐字节相同。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import zipfile

from . import db
from . import figures

PACK_FORMAT = "horosa-dianji-figures"
PACK_VERSION = 1
_FIXED_TIME = (1980, 1, 1, 0, 0, 0)


def collect(canon: str) -> list[dict]:
    """库里登记的每张图 → {book, img, path, sha256, bytes};底本里缺或指纹不符 → ValueError。"""
    out = []
    reg = figures.registry()
    for book in sorted(reg):
        for img in sorted(reg[book]):
            p = os.path.join(canon, "books", book, "images", img)
            if not os.path.isfile(p):
                raise ValueError(f"底本缺图:{book}/{img}")
            with open(p, "rb") as fh:
                data = fh.read()
            sha = hashlib.sha256(data).hexdigest()
            if not sha.startswith(img.split(".")[0]):
                raise ValueError(f"指纹不符:{book}/{img}")
            out.append({"book": book, "img": img, "path": p, "sha256": sha, "bytes": len(data)})
    return out


def manifest_of(items: list[dict]) -> dict:
    return {
        "format": PACK_FORMAT, "version": PACK_VERSION,
        "count": len(items), "bytes": sum(x["bytes"] for x in items),
        "files": [{"book": x["book"], "img": x["img"], "sha256": x["sha256"], "bytes": x["bytes"]} for x in items],
    }


def _entry(name: str) -> zipfile.ZipInfo:
    zi = zipfile.ZipInfo(name, date_time=_FIXED_TIME)
    zi.compress_type = zipfile.ZIP_STORED
    zi.external_attr = 0o644 << 16
    return zi


def write_pack(items: list[dict], out: str) -> dict:
    man = manifest_of(items)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with zipfile.ZipFile(out, "w") as zf:
        zf.writestr(_entry("manifest.json"), json.dumps(man, ensure_ascii=False, sort_keys=True, separators=(",", ":")))
        for x in items:
            with open(x["path"], "rb") as fh:
                zf.writestr(_entry(f"figures/{x['book']}/{x['img']}"), fh.read())
    return {"count": man["count"], "bytes": man["bytes"], "out": out, "packBytes": os.path.getsize(out)}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="生成典籍图版包")
    ap.add_argument("--canon", required=True)
    ap.add_argument("--db", default=None, help="典籍库(缺省 = 随包的 data/dianji.sqlite)")
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    if a.db:
        os.environ["HOROSA_DIANJI_DB"] = a.db
        db.reset_for_tests()
        figures.reset_for_tests()
    try:
        res = write_pack(collect(a.canon), a.out)
    except ValueError as e:
        print(str(e), file=sys.stderr)
        return 1
    print(json.dumps(res, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
