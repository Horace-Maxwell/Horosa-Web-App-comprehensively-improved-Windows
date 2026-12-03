"""典籍(玄学古籍书库)只读数据 / 查询包。

- ``db``       —— 只读 SQLite(``data/dianji.sqlite``)的连接底座。
- ``queries``  —— 书目 / 单书 / 分卷正文 / 全文检索 / 出处与许可。
- ``build_db`` —— 由整理好的底本目录生成 ``dianji.sqlite``(开发期工具,运行期不调)。

正文两层:阅读层(有句读、分段)与底本层(保留来源转录原貌),按卷对齐、zlib 压缩存放。
检索不建索引:阅读层全文约六百万字,首次检索时解压进内存后逐卷直接找,结果可逐句解释。
"""

from __future__ import annotations

from . import db, queries

__all__ = ["db", "queries"]
