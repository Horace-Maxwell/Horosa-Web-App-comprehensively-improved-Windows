# -*- coding: utf-8 -*-
"""典籍书库只读连接不依赖 sqlite 边车文件、也不写出边车:库单独放进不可写目录,db.conn() 必须能打开并查询,
目录里不得多出 -shm / -wal / -journal。典籍书库单列成增量部件(dianji-data)后,部件 sha 只由库文件本身决定 ——
运行期若在数据目录写边车,打包机上的残留会让稳定部件每版漂;打包也会剥掉边车(与天象库同一处)。"""
import inspect
import os
import shutil
import sqlite3
import stat
import tempfile

import pytest

from astrostudy.dianji import db as ddb

SIDECARS = ("-shm", "-wal", "-journal")


@pytest.mark.skipif(not os.path.exists(ddb.DB_PATH), reason="dianji.sqlite 缺席")
def test_opens_readonly_alone_in_unwritable_dir_and_leaves_no_sidecars(monkeypatch):
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "dianji.sqlite")
        shutil.copyfile(ddb.DB_PATH, p)
        os.chmod(p, 0o444)
        os.chmod(d, stat.S_IRUSR | stat.S_IXUSR)
        monkeypatch.setenv("HOROSA_DIANJI_DB", p)
        ddb.reset_for_tests()
        try:
            c = ddb.conn()
            n = c.execute("select count(*) from sqlite_master where type='table'").fetchone()[0]
            assert n > 0
            with pytest.raises(sqlite3.OperationalError):
                c.execute("create table _probe(x)")
            assert not any(x.endswith(SIDECARS) for x in os.listdir(d)), "只读打开不得生成边车文件"
        finally:
            ddb.reset_for_tests()
            os.chmod(d, stat.S_IRWXU)


def test_connect_uri_pins_immutable_readonly():
    src = inspect.getsource(ddb.conn)
    assert "mode=ro&immutable=1" in src
