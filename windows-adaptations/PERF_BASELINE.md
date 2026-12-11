# 性能验收证据(tracked;由 `check_perf_baseline_evidence` 门守护)

> **这份文件存在的理由**:让「发布前必跑验收」从口头纪律变成机器可核的硬条件。门核三件事:
> ① `version:` 必须 == `desktop_installer_bundle/package.json` 的 version(**机器可核的新鲜度**:
>    bump 版本而不重跑验收 → 这里的旧版本号立刻红);
> ② 预算三常量必须 == `scripts/perf_acceptance.cjs` 里的字面默认(口径永锁,单边改必红);
> ③ 逐技法表行数 ≥ 20(结构完整)。
> **明写的边界**:门**不**校验数字本身的新鲜与优劣 —— 机器态(睿频压制/后台模拟器,gotcha #64)
> 不可 CI 化;数字判定属于人:任何超标先做**同机同后台旧版对照**,再谈回归。

## 本版验收头

- version: 3.16.1
- build: release(v3.16.1 = **Mac v3.16.1 同步(太乙一批口径按原书更正 / 远古年柱与农历年号按立春、正月本身判 / 紫微晚子时《全书》一档 / 罕见字字体 / 典籍工作台与书阁 / 验证页证明台 /
  启动窗口与启动等待层重做成黑金浑天仪,gotcha #120)**
  + Windows 侧:壳启动窗口 / 下载进度窗 / 安装提示窗 / 提示与确认对话框全部换成同一套界面;页面代码块载入期间的占位 = 启动骨架(#133);
  **启动骨架 / 占位 / 启动等待层的绕圈动画改为只动合成层(FE-35,#134)**。产品源 286 路径,后端 jar 自家模块变,Python 22 件 + vendor 23 件。
- date: 2026-12-10(v3.16.1 同步发布轮;四段全部同机同日交替 A = v3.16.0 发货件 / B = 本构建(第四次构建,即发货件))
- commit: 见本轮发布 commit(feat fd5ace05 + fix e3ff7ec4 + perf ab895da1 + chore)
- 机器态: 同上一版(Windows 11 Home 26200);CurrentClockSpeed **2000 == MaxClockSpeed 2000**;本机 :8899 / :9999 上另有一份常驻运行时在跑(不是桌面版),台架端口基址 48899 / 49999 隔离;
  **当日机器比 12-03 慢一档**(同一份 v3.16.0 发货件:温启 2.26 → 2.70s、首启 20.9 → 18.5–19.3s、切页 settle 277 → 286ms)—— 绝对值只与当日对照臂比。
- 台架: 隔离打包件(win-unpacked,LOCALAPPDATA/APPDATA 双隔离 + 端口基址 48899/49999)+ CDP 真实输入事件(connect-only);
  perf-r13 三探针 `-Exe` / `HOROSA_PERF_EXE` 换臂。对照臂落地后先按它自己的载荷清单全量核过(#120 课十五)。

## 口径(与 perf_acceptance.cjs 字面锁步)

- budgetMs: 1000        # 冷路径 p95 预算
- budgetHitP50Ms: 120   # 预取命中路径 p50 预算
- budgetHitP95Ms: 250   # 预取命中路径 p95 预算
- 场景: step-first(选步长→首点)/ step-run(连点+反向)/ option(左栏开关来回)
- 判定: 命中路径 n≥3 且 p50≤120 且 p95≤250;冷路径 p95≤1000;零样本=台架问题必须显式报

## 逐技法验收表(27 键;tarot 行 v3.9.3 增;2026-07-22 v3.5.1 打包件实测,repeat=10,--step-unit 天;zeri 行=2026-08-02 v3.7.0 冷沙箱实测)

| 技法键 | step-first(ms) | step p50/p95 | option p50/p95 | n | 判定 |
| --- | --- | --- | --- | --- | --- |
| astrochart | **71** | 85/279 | 数据轴 86/223(黄道↔Lahiri 首翻 223、往返 85-96) | 12+6 | 首击/往返 PASS;p95 尾=极速连点超窗(构成分析①) |
| direction | — | — | — | 0 | 结构性:主时间条不在本页可见,步进走各推运方法自有控件 |
| bazi | 118 | **109/135** | —(无数据轴快捷钮) | 12 | **PASS**(3.5.0 轮 124/134 超线 → 上游渲染守卫叠加后转绿) |
| ziwei | 126 | **49/126** | — | 12 | **PASS**(p50 49;首击含臂重建) |
| guolao | 335 | 341/711 | — | 10 | 超标:重引擎逐步付(Ship7 清单沿袭) |
| indiachart | — | — | — | 0 | 台架注:v3.5.1 上游改版后时间条未过可见性判别(3.5.0 轮曾出样 93/98/368)——台架跟进,非产品结论 |
| auxchart | 158 | 146/181 | — | 12 | 均匀 ~150-180 渲染主导(较 3.5.0 轮 156/213 收敛;Ship7 清单) |
| relativechart | — | — | — | 0 | 结构性:双人盘无步进语义 |
| shusuan | 115 | **115/186** | **84/93** | 12+4 | **双 PASS**(3.5.0 轮 step 145/177 超 → 转绿) |
| mingother | 122 | 133/189 | **81/88** | 12+6 | option PASS;step 贴线(133 vs 120) |
| sanshiunited | 389 | 363/740 | — | 8 | 超标:stage-1 重计算(Ship7/金口两阶段沿袭) |
| liureng | 266 | 159/362 | **67/67** | 9+2 | option PASS;step 尾超 |
| dunjia | — | — | — | 0 | 台架注:v3.5.1 上游遁甲界面自有草稿流(通用时间条不可见)——产品侧上游预取链+我方武装并存;逐击观测走上游 pm(fields compute/commit) |
| guazhan | 293 | 371/588 | 248/425 | 10+6 | 随机技法 NO_ARM(设计不预取);整卦重算数字如实记 |
| taiyi | — | — | — | 0 | 台架注:同印占,可见性判别未过(3.5.0 轮 227/211/387);option 亦未出钮 |
| jieqichart | — | — | **40/42** | 5 | 专用邻位机制;option PASS(较 3.5.0 轮 49/58 再快) |
| fengshui | — | — | — | 0 | 结构性:纯本地引擎页 |
| cnyibu | **66** | 69/299 | — | 12 | 首击 PASS(66);尾=超窗 |
| aianalysis | — | — | — | 0 | SSE 流式:无步进/无落定单点(结构性) |
| planetarium | — | — | — | 0 | 取现时型:无步进条(结构性) |
| calendar | — | — | — | 0 | 月历型:单位集不同(unit-option-not-found;台架按页配 --step-unit 跟进) |
| cntradition | — | — | — | 0 | 结构性:无步进条 |
| xuanshi | — | — | — | 0 | 浏览型:首屏 settle 观测已接,无步进语义 |
| astrochart3D | 170 | 157/296 | — | 12 | 3D 场景重建计入;贴线 |
| astrodata | — | — | — | 0 | exempt(iframe 离线页,P5 豁免同理) |
| dianji | — | — | — | 0 | 结构性:书库 / 阅读型页(v3.16.0 新页),无步进 / 无「改选项 → 重算」落定语义(P5 / P6 豁免同理);切页 settle 见温启对照 v3.16.0 |
| verify | — | — | — | 0 | 结构性:断语验证页(v3.16.0 新页),运行是显式发起的批量判定、进度条如实呈现(P5 / P6 豁免同理) |
| zeri | 321 | **78**/321 | —(征象工作台为弹窗流,无左栏数据轴钮) | 12 | 命中 p50 78 PASS;首下/尾=冷沙箱首绘(v3.7.0 新页,DivinationChartShell /chart 底盘;征象扫描属显式批量求值不计入本表) |
| tarot | — | — | — | 0 | 结构性:随机起卦型(FE-28,预取=钉死随机结果),无步进/预取语义;v3.9.3 升「卜」一级导航成为独立键,P5 终点 markPanelReady('tarot') 已随迁(原记 cnyibu 名下) |

### 构成分析(v3.5.1;判定不放水,读数要懂构成)

① 命中 regime 66-126ms;**160ms 极速连点**在 ~6 击后越过 ±3 预取窗落冷路径(全部 < 冷预算
   1000)。② 汇总 50 项:**PASS 8 · 超标 9 · 无数据 33**(3.5.0 轮为 7/13/30)——八字与数算
   由超转绿(上游渲染守卫 + 我方引擎叠加),option 族普遍再快(分至 40/42、六壬 67、其他 81、
   数算 84、astro 数据轴往返 85-96)。③ 超标 9 行两机理不变:超窗尾(astro/cnyibu/mingother)
   与重引擎/渲染(七政 341、卜三式 363、六爻 371[随机族照实记]、六壬尾、辅盘 146、3D 157)
   = Ship7 数据清单沿袭。④ 首盘端到端(bootstrap 确定击)= **63-64ms**(升级后温启实例,
   上游 pm 三段:compute 2.4-2.5 / commit 48.6-49.7)。⑤ 台架注:印占/太乙/遁甲本轮
   no-time-control 属可见性判别差异(上游 UI 改版),非产品回归 —— 台架跟进项。

### v3.6.0 键石复测(2026-07-31,隔离 win-unpacked 冷沙箱首启实例,repeat=10;docs/perf-artifacts/perf_accept_360.json)

| 键 | step p50/p95 | option p50/p95 | vs 3.5.1 |
| --- | --- | --- | --- |
| bazi | 105.7/114.1 | — | 109/135 → **更优** |
| ziwei | 41.8/120.8 | — | 49/126 → **更优** |
| shusuan | 111.8/145.4 | 81.8/83.1 | 115/186·84/93 → **更优** |
| mingother | 115.8/150.8 | 82.8/83.8 | 133/189·81/88 → **更优** |
| auxchart | 115.7/130.1 | — | 146/181 → **更优** |
| astrochart3D | 87.7/295.5 | — | 157/296 → **p50 减半** |
| jieqichart | —(no-time-control 沿袭) | 39.9/44.3 | 40/42 → 持平 |
| cnyibu | 68.2/269.1 | — | 69/299 → 持平(尾=超窗同机理) |
| astrochart | 267.2/285.7 | — | 台架条件注① |
| liureng | 359.6/513.9 | 59.7/59.7 | 台架条件注①(option 67→59.7 更优) |

① 台架条件注:本轮验收实例为**冷沙箱首次启动**(v3.5.1 表为升级后温启实例,带 L3/history 温底),
astrochart/liureng 的 step 样本全落冷路径(astro ±3 臂在首启实例未及建成;六壬另叠加 3.6.0
古法贵人表归正的逐步真算)——全部 < 冷预算 1000 判定线,机理与 3.5.1 表「超窗尾/重引擎」两类同。
② 星运(direction)页 3.6.0 方位法工具条重构令台架 CDP 选择器抛错(v3.5.1 轮印占/太乙/遁甲同类)
—— 台架跟进项,非产品结论;其余 15 键沿 07-22 存档表。
③ 结论:键石 10 键 8 键持平或更优、0 键回归;叠加启动稳态(下节)= 本版零性能降级。

### v3.7.0 键石+新页复测(2026-08-02,隔离 win-unpacked 冷沙箱首启实例,repeat=10;docs/perf-artifacts/2026-08-02-v3.7.0/)

| 键 | step 首下/p50/p95 | option p50/p95 | vs 上轮 |
| --- | --- | --- | --- |
| bazi | 113/101/113 | — | 105.7/114.1 → 持平 |
| ziwei | 124/42/124 | — | 41.8/120.8 → 持平(p50 42) |
| shusuan | 101/77/101 | 75/81 | 111.8/145.4·81.8/83.1 → **更优** |
| mingother | 121/99/121 | 72/78 | 115.8/150.8·82.8/83.8 → **更优** |
| auxchart | 85/118/125 | — | 115.7/130.1 → 持平 |
| astrochart3D | 82/84/296 | — | 87.7/295.5 → 逐位复现(持平) |
| jieqichart | —(no-time-control 沿袭) | 44/45 | 39.9/44.3 → 持平 |
| cnyibu | 65/65/274 | — | 68.2/269.1 → 持平(尾=超窗同机理) |
| astrochart | 293/253/293 | — | 267.2/285.7 → 台架条件注①同机理(冷沙箱首启,±3 臂未建成) |
| liureng | 467/146/467 | 55/55 | 359.6/513.9 → **p50 更优**(option 59.7→55) |
| **zeri(新)** | 321/**78**/321 | — | 新页首钉:命中 p50 78 = 与占星族命中 regime 同档;首下/尾=冷首绘 |

注:冷沙箱首启实例(与 v3.6.0 键石表同台架条件);全部冷样本 < 冷预算 1000;
PASS 9 · 超标 5(astrochart/liureng/cnyibu/3D/zeri 全部为「冷首绘/超窗/重引擎」已档机理,
数字与上两轮逐位可比、零回归)· 无数据 8(结构性/无 toggle)。**结论:v3.7.0 新页入册即达
命中口径,键石零回归 = 本版零性能降级。**

### R12-P2 宗师轮落地(2026-08-03,**只落地不发布**,R10 先例;本地 commit f5d0a265,版本族不动)

**落地面**:W3a 泵 fast-first/偏斜(`stepPrefetchFastFirst`/`stepPrefetchSkew`)· W3b zeri 五修(Z5=否决线)·
W3c 三式 S1-S6 · W3d 七政 G0-G6(G5 `guolaoMergedPaint`+peekCachedPost;G6 Moira 规则物化预取链,
禁词精确豁免 `PREFETCH_FORBIDDEN_EXEMPT_EXACT`,豁免不放大类)· W3e 六壬 L1-L4 · W3f 辅盘 A1-A3
(rings 19 键=读取面清单推导,**异步落点字段必须入键**)· W3g 3D 补间五针源级钉 · W3h 台架四修 ·
W2.5 裸 React.lazy 自愈加固 15 处(`horosa_lazy_healing_wrap_v1`)。全部独立 kill-switch,五层契约齐
(补丁 15 regen + 6 新,README 56 行,SENT 283 文件)。

**W1 证据收官(零代码)**:bean top-40 全为框架底座、应用 bean 零候选 ⇒ D1 定点形收官;
PD 预热 62-91ms << 300ms ⇒ D5 恒门前;门前串行头 ≈1.34s vs java 3.5-4.4s = Java 长杆;
**W0d 门后槽产线确认**(owner 机 py.warmup_core_postgate 4.5ms 温/191.7ms 冷)。
W2a 预置 .jsa 否决(73.5MB/版 vs 差量 10MB 体系;重开条件=W0c ladder 字段实证覆盖不足)。
证据 docs/perf-artifacts/2026-08-03-r12p2/(INDEX 领读)。

**电池**:umi 470/471+baziStress solo 绿 · pytest 2049+alcabitius 钉 · 金标 3823 零漂移 ·
node 142/142 · dist:win 32/34 绿(恰 2 冻结诚实红=资产/文档哈希,land-only 永不回填)·
差量 vs LIVE v3.7.0 仅 5MB/0.6%(复用 99.4%)· 构建指纹 clean@f5d0a265。

**26 键验收(2026-08-03 冷沙箱 win-unpacked,repeat=10;全天重载后机器态,#64 注)**:
PASS 9 · 超标 12 · 无数据 31。**与昨日 v3.7.0 键石表(同台架条件)重叠 11 键逐位对照 = 零回归**:
astrochart 294/254/294(昨 293/253/293,条件注①同机理逐位复现)· zeri 310/80/310(昨 321/78/321)·
cnyibu 70/70/264(昨 65/65/274)· ziwei p50 42==42 · bazi 121/109(昨 113/101)· auxchart 116(昨 118)·
3D 88(昨 84)· jieqichart opt 39/50(昨 44/45);**liureng 更优**:首下 467→215 / opt 55→46(W3e+fast-first);
shusuan/mingother p50 +30-50(唯二上移,同宿主组件,今晚机器态嫌疑 —— 下轮静机复测裁决,#64 不夜判)。
「超标 12」中新增可测 15 键(七政/三式/六壬/太乙/六爻/印占…首次入册)全部为冷链尾样本
(p50 多在预算内、p95=单尾),是下轮的既名优化对象,不是回归。
**台架修带来的覆盖扩容**:黄历 step 首次可测且 PASS(109ms p50,年/月二档变体 profile);
六爻/数算/六壬/太乙/分至 option 首次有样本(xq-check-item 扩容)。

**两项既名 findings(下轮工单)**:
- F1 astro 主盘时间条未挂「选步长即武装」opt-in prop(arms=0 实证;= 键石条件注①的机制细节;
  冷沙箱首击恒 ~250ms 的真因)——一行 prop 接线 + 五层,下轮首项。
- F2 dunjia 验收观测环:确认制交互(未确认步进模型,+/- 零成本是产品最优形态)在台架下
  起点-终点配对静默失联(armStats 证明导航/武装正常;probe 时间盒用尽)——下轮 in-app 断点查
  recalc 入口配对;台架已备 confirmAfterStep 机制 + 结构化诊断,产品功能不受影响。

**人工矩阵注**:FreezeSubTab 新增点(zeri 右栏 7 面板)人工切回抽查依 R10 惯例留至下一发布轮
(本轮 land-only;单测/SSR 冒烟已盖行为面)。

### 上一轮(3.5.0 PERF-R10 落地轮)存档要点

数字全表见 git 历史(commit `c3410ed` 的本文件)。要点:选步长首击 占星82/紫微57/印占93/易卜70ms;
紫微 57/57/66 全绿;选项数据轴往返 87-98;超标 13 行两机理(极速连点超 ±3 窗落冷路径 170-670<1000;
渲染/重引擎均匀慢=Ship7 清单);全部为睿频压制+MuMu 常驻机器态的保守值。v3.5.1 预期改善:
上游 kentangCache 三层+在途去重(卜类/数算切换)、选步长触发线上游化(±depth 引擎不变)、
预热分档并行(冷启)、LazyCacheFactory(Java 就绪)。

## 启动预算三元组(与 scripts/startup_ab.cjs 的 DEFAULT_BUDGETS 字面锁步;门双向核对)

- warmReadyBudgetMs: 4500        # 温启 runtime-ready 中位预算(startup-history totalMs 口径)
- workspaceVisibleBudgetMs: 1500 # 工作区可见预算(台架口径=壳日志首行→renderer load completed;
                                 # 回归判别线:实测 ON 1121-1140 vs OFF >4200,能抓 early-nav 失效
                                 # 而不对机器态哭狼;打包件 CDP 口径 637ms 是另一把尺,见温启节)
- firstBootBudgetMs: 60000       # 首启预算(--cold headless:spawn → 全量物化+就绪)
- 台架: `scripts/startup_ab.cjs`(R11-T5a 入库;隔离双臂/双口径/#64 机器态指纹随样本入档,
  产物写 docs/perf-artifacts/)。判定仍归人:超预算先按 #64 做同机同态对照,再谈回归。

## 温启节(2026-07-22 v3.5.1 隔离 A/B,每臂 8 次有效样本 + 首发提取弃样)

- **工作区可见:early-nav ON 中位 637 / p95 655ms;OFF 中位 4223 / p95 4415ms**
  (3.5.0 轮 ON 665/697 vs OFF 4269/4388,n=20/臂 —— 双轮互证,ON 臂还略快)。
- 后端分相:spawnToPortsMs ON 3509 vs OFF 3412(+97ms,< 100ms 评估线 ✓,较 3.5.0 轮
  +122ms 收敛);totalMs 3905 vs 3847(+58ms 噪音级)。评估结论=early-nav 默认开维持。
- 温启 runtime-ready 中位 ≈3.9s(睿频压制机器态;上游预热分档在 trusted 温启走串行原序,
  horosa_trusted_env_shape_v1 值形守卫生效)。

### R11 追记(2026-07-23,PERF-R11 启动宗师轮;台架=scripts/startup_ab.cjs,7 有效样本/臂)

- **CDS 阶梯激活是本轮温启主杠杆**:阶梯失活态(修复前全机常态)runtime-ready 中位
  **6204-7812ms**;一会话内阶梯建成(uber 337MB→chained static .jsa,ladder_sim 实录见
  docs/perf-artifacts/INDEX)后,**中位 4096 / p95 4189ms**(A 臂;B 臂 4145/4551,A=B
  同环境,delta 1.2%=台架复现性)——**-33%,预算 4500 内 PASS**,机器态=睿频压制
  2611==基频 + MuMu 常驻(#64 保守值)。分相:spawnToPortsMs ~3635(static CDS 已装载),
  payloadMs 58 / prepToSpawn 228 / portsToHeartbeat 78。
- 台架口径工作区可见:ON 1121/1140ms(dev electron,壳日志首行→load completed)——与打包件
  CDP 口径 637ms 是**两把尺**(锚点与壳形态不同),各自与各自的历史比;回归判别看
  workspaceVisibleBudgetMs=1500(OFF 臂 >4200 一抓一个准)。
### 温启对照 v3.16.1(2026-12-10 同步轮·同机交替 A/B:A = v3.16.0 发货件 / B = 本构建;horosa_warm_ab_stamp_v1)

- **★温启(两臂阶梯全就位)**:两臂阶梯建好、各弃首温一次后,两组各交替 6 对共 12 对:
  A **2573 / 2787 / 2669 / 2711 / 2748 / 2714 · 2619 / 2688 / 2776 / 2696 / 2700 / 2593**(中位 2698)vs
  B **2657 / 2667 / 2785 / 2725 / 2721 / 2649 · 2808 / 2864 / 2745 / 2644 / 2645 / 2801**(中位 2723)—— **持平**(+0.9%,12 对里 B 快的有 5 对);分相 spawn→ports A 2321-2571 / B 2404-2602。
- **★本轮抓到并修掉的一处回退(FE-35)**:修之前的构建(第三次)同口径 6 对 A **2682 / 2641 / 2636 / 2658 / 2589 / 2745**(中位 2650)vs B **2832 / 2891 / 2773 / 3462 / 2720 / 2818**(中位 2825)——
  **慢 6.6%,六对每对都慢**;`startup-ledger.jsonl` 分相:排盘服务 imports_done +212 ms、Java ctx ready +147 ms、首盘绘出 +252 ms。判别实验(各 3–6 对):关提前进主界面 ⇒ 持平;
  `--force-prefers-reduced-motion` ⇒ 到就绪持平;隐藏仪器 ⇒ B 快于 A;只加成层 ⇒ 仍 +130;绕圈改样式旋转 ⇒ +46~65(噪声内)。病根 = 启动等待层的 SVG 自带动画每帧占页面主线程并重画,
  正压在主界面与本机服务同时启动的那两三秒上。修后分相:imports_done 差 +57 ms、首盘绘出差 +75 ms、Java ctx 中位 2295 对 2402(两组里一组持平一组 +100,计入上面 12 对的总数)。
  **再早一次的「持平」读数(A 2788 / B 2841)作废**:当时对照臂缺 543 个零字节文件,自己慢了一截(#120 课十五 / 课二十)。
- **首启(载荷物化,冷)**:每次先删本臂载荷树。第三次构建 A,B,B,A,A,B:B **18.1 / 17.9 / 18.1s** vs A **19.1 / 18.6 / 18.5s**;第四次构建 B,A,A,B,B,A:B **18.2 / 17.7s** vs A **19.3 / 18.5s**
  (另两臂各有一次离群:A 37.4s、B 31.8s,都是载荷准备阶段被拖慢 —— payload 33.2s / 25.1s 对常态 13.5–15s,不计)—— **持平偏快**。
- **更新后首启**:同一档案先由 v3.16.0 起到阶梯建好,再由本构建打开:主界面 29 个页签 + 首页盘出现,零报错提示 / 零 pageerror,日志零「排盘引擎连不上」;壳历史 total 22.1s(载荷重新准备 16.7s);
  再开一次温启 3.9s(trusted)。
- **导航切页**(两遍,两臂都是 29 页):settle 中位 A 284 / 288 vs B **286 / 286ms**,p90 461 / 354 vs 557 / 370ms;同页两臂比值中位 **1.002** —— **持平**。
  天文馆一页 B 1044 / 1370 对 A 452 / 799ms:同日第二次构建那一轮同一页没有这个差(两臂同档);该页带每秒走一格的实时钟,「最后一次变更 + 500ms 静默」口径取决于点下去时离下一跳多远(上一版同一现象已定性)。
- **技法内步进 / 改选项(perf_acceptance repeat 10)**:整跑 22 个两臂都有数的行 B/A 中位比 **1.019**(同日第二次构建那一轮 0.991)。整跑里偏离的两行(黄历 step 118 → 154、命理·其他 step 109 → 151)
  做**定向复核**(同档案交替 A,B,B,A,每腿 repeat 10):黄历 step 77 / 78 对 78 / 79(**1.01**)· 命理·其他 step 120 / 119 对 122 / 123(**1.03**)· 3D 星盘 step 0.94 · 六爻 step 1.03 / option 1.06 —— 5 行中位 **1.025**,**全部判持平**。
  超标行两臂同类:七政 / 印占 / 三式 / 六爻 step 的 p95 尾(连点超窗,构成分析①)。
- **增量更新**:见本版 selfcheck 差量门读数(SELFCHECK_LOG 本版条目);CDS 两份逐版恒等。
- 工件:`docs/perf-artifacts/2026-12-10-v3.16.1/`(warm_ab316_build3.log / warm_ab316_build4.log / warm_exp_*.log(七组判别实验 + 修后分相)/ first_start_s3.log / first_start_s4.log /
  accept_{A,B}.json / nav_{A,B}.json / focus2_* / ufl.log + 各脚本)。

### 温启对照 v3.16.0(2026-12-03 同步轮·同机交替 A/B:A = v3.15.0 发货件 / B = 本构建;horosa_warm_ab_stamp_v1)

- **★温启(两臂阶梯全就位)**:两臂各用全新 TEMP 根,各自一跑保持到「Static CDS archive ready」,各弃首温一次后交替 4 对:
  A **2242 / 2312 / 2277 / 2184**(中位 2260)vs B **2364 / 2290 / 2186 / 2300**(中位 2295)—— **持平**(+1.5%,在对间离散内);分相 spawn→ports A 1955-2068 / B 1965-2144。
- **首启(载荷物化,冷)**:每次先删本臂载荷树,B,A,B,A:B **19.5 / 19.8s** vs A **21.4 / 20.4s** —— **持平偏快**(本版载荷多一个 21 MB 的典籍库)。
- **更新后首启**:同一档案先由 v3.15.0 起到阶梯建好,再由本构建打开:页面 16.2s、29 个页签 16.6s、首页盘 22.2s 出现;零报错提示 / 零 pageerror,日志零「排盘引擎连不上」;再开一次温启 3.3s(trusted)。
- **导航切页**(两遍,A 27 页 / B 29 页):settle 中位 A 277 / 266 vs B **276 / 286ms**,p90 519 / 370 vs 421 / 372ms;同页两臂比值中位 **1.024** —— **持平**。
  天文馆一页整跑里 B 1544 / 1436 vs A 995 / 905ms:复测同序 B 1530 / 889 vs A 1397 / 1422ms,两臂最后的 DOM 变更都是页内实时钟的 `<b>` 文本(每秒走一格)——
  「最后一次变更 + 500ms 静默」口径在带秒钟的页上取决于点下去时离下一跳多远,不是渲染变慢(两臂变更数 47-51 同档)。
- **启动后空闲期主线程长任务**(两臂各两次、各观测 150s):B 合计 445 / 502ms、最长 96 / 95ms;A 合计 410 / 461ms、最长 105 / 106ms;两臂都没有 ≥300ms 的 —— **持平**(上一版同口径 B 854 / 843ms)。
- **技法内步进 / 改选项(perf_acceptance repeat 10)**:整跑 13 个两臂都有数的行 B/A 中位比 **1.020**;A 臂(v3.15.0)在三式之后「页签点不到」(同 #118 课十七那一类台架时序),
  缺数的行与整跑偏离的行做**定向复核**(同档案交替 A,B,B,A,每腿 repeat 10):11 行 B/A 中位 **1.009** ——
  三式 step 130 / 125 对 114 / 136(整跑里 B 190 对 A 123 是单跑噪声)· 七政 step 123 / 188 对 216 / 131(两臂同一双峰分布)· 六爻 step 240 / 236 对 215 / 234 · 黄历 step 81 / 80 对 70 / 79 ·
  印占 step 100 / 93 对 98 / 98 · 数算 step 79 / 78 对 80 / 79 · 卜·其他 / 择日 / 3D 星盘 / 分至 均 ±5% 内;六壬 step B 97 / 98(A 臂两腿都点不到页签;上一版同口径 96-127)—— **全部判持平**。
  超标行两臂同类:七政 / 印占 / 三式 / 六爻 step 的 p95 尾(连点超窗,构成分析①)。
- **增量更新**:差量 vs LIVE v3.15.0 下载 **35 MB(5.2%)/ 复用 94.8%**(真变 70 MB,含新库 21 MB;预算 154 MB);CDS 两份逐版恒等。
- **首屏体积**:首屏批次 5.88 MB(28 件)≤ 预算 6.20 MB(上一版 6.18 MB / 30 件);最大请求组 75 / 96。
- **典籍服务载入**:`websrv.webdianjisrv` 增量 ~150 → ~9 ms(PY-25,影印取数的 TLS 上下文首次联网才建)。
- 工件:`docs/perf-artifacts/2026-12-03-v3.16.0/`(perf_316.log / warm_ab316.log / first_start_*.log / accept_{A,B}.json / nav_{A,B}.json / focus2_* / planet_{A,B}.json / longtask_ab.log / ufl.log + 各脚本)。

### 温启对照 v3.15.0(2026-11-23 同步轮·同机交替 A/B:A = v3.14.0 发货件 / B = 本构建;horosa_warm_ab_stamp_v1)

- **★温启(两臂阶梯全就位)**:两臂各用全新 TEMP 根,各自一跑保持到「Static CDS archive ready」,各弃首温一次后交替 4 对:
  A **2650 / 2626 / 2658 / 2504**(中位 2638)vs B **2660 / 2593 / 2719 / 2598**(中位 2629)—— **持平**;分相 spawn→ports A 2239-2400 / B 2346-2416。
- **首启(载荷物化,冷)**:每次先删两臂载荷树,三个系列交替(B,A,B,A / A,B,B,A,A,B / B,A,A,B,B,A)各 8 次:
  A 20.0 / 20.4 / 20.7 / 20.9 / 21.0 / 21.1 / 21.7 / 21.7(中位 **20.95s**)vs B 19.4 / 19.4 / 20.1 / 20.2 / 20.5 / 20.6 / 21.0 / 21.2(中位 **20.35s**)—— **持平**(两臂载荷树大小同档)。
- **更新后首启**:同一档案先由 v3.14.0 起到阶梯建好,再由本构建打开:页面 16.3s、27 个页签 17.0s、首页盘 23.6s 出现;零报错提示 / 零 pageerror,日志零「排盘引擎连不上」;再开一次温启 3.9s(trusted)。
- **导航切页**:settle 中位 A 288 / 271 vs B **287 / 271ms**,p90 500 / 375 vs 498 / 430ms —— **持平**。
- **启动后空闲期主线程长任务**(两臂各两次、各观测 150s,PerformanceObserver longtask):B 合计 854 / 843ms、最长 157 / 147ms;A 合计 753 / 878ms、最长 172 / 173ms;两臂都没有 ≥300ms 的 —— **持平**。
- **技法内步进 / 改选项(perf_acceptance repeat 10,两臂各一整跑)**:22 个两臂都有数的行 B/A 中位比的中位数 **1.011**;两臂超标行**同为 4 行**(A:七政 / 印占 / 六爻 step + 六爻 option;B:七政 / 印占 / 三式 / 六爻 step)。
  整跑里 B 偏离 >13% 的行与整跑里没出数的行做**定向复核**(每腿前同臂预热启动一次,交替 A,B,A,B,B,A,每腿 repeat 10,两轮):
  三式 step 129 / 134 / 171 对 127 / 137 / 131(A / B 三腿中位;整跑里 B 191 对 A 119 是单跑噪声)· 辅盘 step 50 / 53 / 49 对 52 / 53 / 49、第二轮 83 / 84 / 85 对 86 / 71 / 82 ·
  六壬 step 127 / 113 / 114 对 127 / 96 / 121、option 38 / 40 / 35 对 39 / 42 / 37 · 塔罗 option 42 / 35 / 39 对 33 / 37 / 32 · 印占 step 123 / 191 / 192 对 245 / 215 / 116(两臂都是「打中 ~120 / 没打中 ~200」双峰,同一分布)—— **全部判持平**。
  **塔罗 step 在 B 无样本是行为变更不是回归**:「种子来源」缺省改「随机」后改时间不再重抽牌(v3.14.0 缺省「出生信息」,时间一动就重算一副牌)。
  (台架坑,→ gotcha #118 课十七:整跑里 B 的辅盘、首轮复核里 B 的三式整行「页签点不到」—— 台架把「AI助手」按钮当成本页选项反复点,它其实把页面切到 AI 分析页;v3.15.0 的 AI 分析页空白态重做后,
  后续点击在那一页开出弹窗,下一页的页签随之点不到。两臂实测点「AI助手」后再切三式都正常(1134 对 1130ms)。台架已把「AI助手」排除出选项集;同一台架顺序下「辅盘之后的遁甲」两臂同样点不到,与版本无关。)
- **高纬度起盘**:北纬 66°34′ / 69°40′ / 70° / 78°13′ 与南纬 70° 的本命盘首个请求 38-152ms、重复 39-56ms(上一版同纬度数秒)。
- **增量更新**:差量 vs LIVE v3.14.0 下载 **20 MB(3.1%)/ 复用 96.9%**(真变 49 MB,预算 123 MB)。
- **首屏体积**:首屏批次 6.18 MB(30 件)≤ 预算 6.57 MB;最大请求组 69 / 96。
- 工件:`docs/perf-artifacts/2026-11-23-v3.15.0/`(warm_ab315.log / first_start_*.log / accept_{A,B}.json / nav_{A,B}.json / focus_run1 · focus_run2 / longtask_ab.log / ufl.log + 各脚本)。

### 温启对照 v3.14.0(2026-11-13 同步轮·同机交替 A/B:A = v3.13.2 发货件 / B = 本构建;horosa_warm_ab_stamp_v1)

- **★温启(两臂阶梯全就位)**:两臂各用全新 TEMP 根,各自一跑保持到「Static CDS archive ready」,各弃首温一次后交替 4 对:
  A **2678 / 2717 / 2704 / 2658**(中位 2691)vs B **2707 / 2752 / 2694 / 2759**(中位 2730)—— **持平(+1.4%,噪声内)**;分相 spawn→ports A 2415-2437 / B 2434-2498。
- **首启(载荷物化,冷)**:每次先删两臂载荷树,三个系列交替(B,A,B,A / A,B,B,A,A,B / B,A,A,B,B,A)各 8 次:
  A 20.0 / 20.2 / 20.3 / 20.9 / 20.9 / 20.9 / 21.1 / 21.4(中位 **20.9s**)vs B 19.5 / 20.0 / 20.5 / 20.6 / 20.8 / 22.0 / 22.2 / 22.7(中位 **20.7s**)—— **持平**。
  **首个系列 B 22.7 / 22.2 对 A 20.2 / 20.9 看似慢 1.9s,补到 8 对后消失**:差值全在载荷物化段(1.3GB / 1.6 万文件的盘 IO),两臂载荷只差 52 文件 / 3.6MB。
  **判读规则:首启两对不足以下结论,物化段单次波动 ±1.5s,至少 6 对交替。** 今日绝对值越过 20s 线是机器态(A 臂同样 20.9s;11-04 同件 16.9s)。
- **更新后首启**:同一档案先由 v3.13.2 起到阶梯建好,再由本构建打开:壳 ready 26s,界面与首页盘 16.2s 出现,零报错提示 / 零 pageerror,Java 日志零「排盘引擎连不上」。
- **导航切页**:settle 中位 A 287 / 281 vs B **288 / 283ms**,p90 556 / 688 vs 683 / 686ms —— **持平**(p90 落在天文馆 / 黄历 / 星运三页,天文馆单页两臂都在 0.56-1.6s 间双向跳,同 v3.13.2 判读)。
- **技法内步进 / 改选项(perf_acceptance repeat 10,两臂各一整跑)**:24 个有数行 B/A 中位比的中位数 **1.013**;两臂超标行**同为 8 行**(七政 / 印占 / 命·其他 / 三式 / 六壬 / 六爻 / 太乙 / 黄历 step;今日机器态,11-04 同件 4 行)。
  整跑里 B 偏慢 >13% 的五页(辅盘 / 数算 / 六壬 / 六爻 / 太乙)做**定向复核**(每腿前同臂预热启动一次,交替 A,B,A,B,B,A,每腿 repeat 10):
  辅盘 step 51 / 50 · 数算 step 79 / 73、option 40 / 42 · 六壬 step 96 / 102、option 44 / 38 · 六爻 step 307 / 302、option 164 / 165 · 太乙 step 58 / 58、option 49 / 49(A / B 中位 ms)—— **全部 ±7% 内,判噪声持平**。
  (台架坑:同一档案换臂 = 另一臂载荷树被清、重新物化一次;`perf_accept_launch.ps1` 的就绪判据读整段日志尾 ⇒ 换臂那次会在加载页就连上并中止。换臂后先同臂空启一次再测。)
- **增量更新**:差量 vs LIVE v3.13.2 下载 **12 MB(1.8%)/ 复用 98.2%**(真变 37 MB,预算 106 MB)。
- 工件:`docs/perf-artifacts/2026-11-13-v3.14.0/`(warm_ab314.log / first_start_*.log / accept_{A,B}.json / nav_{A,B}.json / focus2_*.json / ufl.log)。

### 温启对照 v3.13.2(2026-11-04 同步轮·同机交替 A/B:A = v3.13.0 发货件 / B = 本构建;horosa_warm_ab_stamp_v1)

- **★温启(两臂阶梯全就位)**:保留两臂各自 TEMP 根(A 的阶梯与软件渲染标记都在),B 单独一跑保持到「Static CDS archive ready」,各弃首温一次后交替 4 对:
  A **2323 / 2317 / 2298 / 2295**(中位 2308)vs B **2333 / 2377 / 2323 / 2246**(中位 2328)—— **持平(+0.9%)**;同日 v3.13.1 中位 2438 ⇒ 不慢于上一版。
- **首启(载荷物化,冷)**:B **16.9 / 16.9s**(只删 B 自己的载荷树,两次);同日 v3.13.1 17.2 / 17.3s、v3.13.0 17.4 / 16.8s —— **持平**(<20s 硬线)。
- **★更新后首启(本版验收面)**:同一档案先由 v3.13.0 起到阶梯建好,再由本构建打开(载荷换代、引擎首次加载新部件 = 软件内更新的同一路径):
  界面 14.6s 出现、首页盘 15.4s 画出(早于壳 ready 25s),全程零报错提示 / 零 pageerror,Java 日志零「排盘引擎连不上」。
- **导航切页**:settle 中位 v3.13.1 266 / 249 vs B **261 / 247ms**,p90 505 / 425 vs **461 / 377ms** —— **持平偏快**。天象馆单页 settle 本机今日在 0.46-3.0s 间
  双向跳(B 461 / 2360、复跑 2542 / 3002;同日 v3.13.0 两轮最大 2698 / 3004、v3.13.1 998 / 848),页面代码本轮零改动、就绪门只作用于后端确认前的请求 ⇒
  判机器态(GPU 进程今日在新档案首启反复崩溃、共用测量档案的软件渲染标记被来回改写),不计回归;同时段 A/B 复测因 v3.13.0 臂 GPU 自愈重启占用共用档案未取到读数。
- **技法内步进 / 改选项(perf_acceptance repeat 10,B 对同日 v3.13.1)**:无一行 B 比 v3.13.1 慢 >25%+30ms;B 最大 p95 **342ms**;PASS 18 → 20
  (3D 盘 / 日历 / 择日 step 转 PASS)。唯一偏慢的三式合一 step(p50 106 → 138、p95 201 → 280)做**定向复核**(repeat 30,A = v3.13.0 / B 交替 A,B,A,B):
  A p50 242 / 169、p95 287 / 263 vs B p50 230 / 131、p95 280 / 274 —— B 两腿 p50 皆不慢于 A,A 自身两腿差 73ms > 两臂差 ⇒ **判噪声持平**(该行两臂同 FAIL = 既有结构性欠吞吐)。
- **增量更新**:差量 vs LIVE v3.13.1 下载 **4 MB(0.6%)/ 复用 99.4%**(真变 4 MB,预算 55 MB)。
- 工件:`docs/perf-artifacts/2026-11-04-v3.13.2/`(warm_ab3.log / first_start_B*.log / accept_B.json / nav_B*.json / focus_*.json / ufl.log)。

### 温启对照 v3.13.1(2026-11-04 同步轮·同机背靠背 A/B:A = v3.13.0 发货件 / B = 本构建;horosa_warm_ab_stamp_v1)

- **★温启(两臂阶梯全就位)**:先跑的逐次交替 6 对里 A 臂从未拿到建阶梯的一跑(新档案首启 GPU 进程崩溃 0xC0000409 → 壳的软件渲染自愈
  重启一次 ⇒ 探针看到的进程 2s 即退,静态 CDS 档一直没建,A 全程 uber-only:3.45-3.87s vs B 2.30-2.42s —— **不公平,不采信**)。补测:
  不清两臂 TEMP,A 单独一跑保持到「Static CDS archive ready」,各弃首温一次后交替 4 对:A **2359 / 2420 / 2427 / 2411**(中位 2416)vs
  B **2454 / 2397 / 2487 / 2421**(中位 2438)—— **持平(+0.9%,噪声带内)**;分相 spawn→ports A 2146-2186 vs B 2170-2261,uber / 静态 CDS 两臂皆就位。
- **首启(载荷物化,冷)**:B **17.2 / 17.3s**(清缓存交替两次;<20s 硬线);A 两次被同一 GPU 自愈重启打断未取到读数 —— 以上一版同机记档
  v3.13.0 **17.4 / 16.8s** 为参照,**持平**。
- **导航切页**:settle 中位 A 330 / 310 vs B **266 / 249ms**,p90 530 / 458 vs **505 / 425**,单页最大 2698 / 3004 vs **998 / 848ms** —— **B 更快**(零 skipped)。
- **技法内步进 / 改选项(perf_acceptance repeat 10)**:无一行 B 比 A 慢 >25%+30ms;B 最大 p95 **391ms**(owner 1s 判据全达标);
  PASS A 16 → B 18(三式合一 step p95 261 → 201、命理其它 step 214 → 138 由 FAIL 转 PASS;果老 step p95 502 → 391、卦占 356 → 329)。
  长连步两臂同 MISS = R13 已记的「12 任务串行泵结构性欠吞吐」,与版本无关。
- **中文 / 非 ASCII 用户文件夹(本版新增修复的面)**:TEMP / APPDATA / LOCALAPPDATA 全在「星阙 测试 用户」下,B 22s 就绪(首启含物化)、
  java-utf8 + python-utf8 双启用,安装版逐页 27/27;ASCII 档案下两副本零探测、零启用(启动参数与上一版逐字节同)。
- **敌意环境(安装版)**:双码页 PASS(GBK / UTF-8)。
- 工件:`docs/perf-artifacts/2026-11-04-v3.13.1/`(final1_* 一链 warm / accept / nav 各 A/B;`warm_interleaved.log`(不采信的首轮)+
  `warm_ab2.log`(采信的补测);`first_start_ab.log` + 两臂探针日志)。

### 温启对照 v3.13.0(2026-10-30 同步轮·同机背靠背 A/B:A = v3.12.0 发货件 / B = 本构建;horosa_warm_ab_stamp_v1)

- **★温启(阶梯态)**:链一(先 A 后 B)totalMs A **2475 / 2190 / 2246** vs B **2438 / 2219 / 2196**;链二(先 B 后 A)A 2314 / 2211 / 2163 vs
  B 2364 / 2264 / 2274 —— 两链里**后跑的那臂都更快**(顺序 / 机器热态偏置,非版本差)。判据改用**逐次交替**:每臂独立 TEMP(各自的载荷缓存 +
  CDS 档)与档案,阶梯各建一次、各弃首温一次后 A,B / B,A 交替 6 对:A **2232 / 2137 / 2190 / 2178 / 2270 / 2237**(中位 2211)vs
  B **2203 / 2178 / 2168 / 2155 / 2256 / 2286**(中位 2190)—— **持平(−1%)**。分相 spawn→ports A 1911-2036 vs B 1943-2163,uber / 静态 CDS 两臂皆就位。
- **首启(载荷物化,冷)**:链内首跑会替上一臂删掉 1.3 GB 旧载荷树(载荷换代清理,谁后跑谁背)⇒ 链一 B 19.4s / 链二 A 27.7s 都是顺序伪差;
  清两臂缓存后交替 B,A,B,A:B **17.4 / 16.8s** vs A **18.7 / 16.0s**(持平;均在 <20s 硬线内)。
- **导航切页**:settle 中位 链一 A 282 / 269 vs B 287 / 272;链二 A 278 / 267 vs B 287 / 270ms(±3% 噪声带,零 skipped)。
- **技法内步进 / 改选项(perf_acceptance repeat 10,两链)**:无一行 B 比 A 慢 >25%+30ms;最大 p95 410 / 348ms(owner 1s 判据全达标)。
  两链同向偏慢的只有三式合一 step(p50 109→186 / 124→151)与六壬 step p95(246→265 / 213→262),两者本轮代码零改动 ⇒ **定向复核**
  (repeat 30,每臂独立 TEMP,A,B,A,B 交替):三式合一 p50 A 219 / 154 vs B 220 / 234、p95 249 / 339 vs 269 / 334;六壬 p50 A 213 / 212 vs
  B 197 / 217、p95 262 / 259 vs 242 / 262 —— A 臂自身两腿相差 65ms > 两臂差,与 v3.12.0 记档的三式合一噪声带(p50 156-235)同形;**判持平**。
  长连步两臂都 MISS = R13 已记的「12 任务串行泵结构性欠吞吐」,与版本无关。
- **主限法计算(Python 引擎同机交替,A = 物化 v3.12.0 树 / B = 工作区)**:缺省 Ptolemy 47.9 vs 45.9ms(30 次中位,持平);Placidus 2,072 → 46ms、
  世俗 Placidus 915 → 38ms、Regiomontanus / Campanus 58 / 62 → 50 / 54ms;Topocentric / Morinus 持平;特罗姆瑟高纬 5,507 vs 5,468ms。
- **敌意环境**:双码页 ready 16.6 / 16.8s(GBK / UTF-8)。
- **★增量更新**:差量 vs LIVE v3.12.0 下载 **8 MB(1.3%)/ 复用 98.7%**(真变 17 MB,预算 76 MB);CDS 档字节同 3.12.0;发货 Python 95 包 == 锁。
- 工件:`docs/perf-artifacts/2026-10-30-v3.13.0/`(r1_* / r2_* 两链 warm / accept / nav 各 A/B;`focus_*` 定向复核四腿;`warm_interleaved.log`;
  `first_start_ab.log`;`pd_timing_ab.py`)。

### 温启对照 v3.12.0(2026-10-28 同步轮·新机首轮同机背靠背 A/B:A = v3.11.3 发货件 / B = 本构建;horosa_warm_ab_stamp_v1)

- **★温启(阶梯态:同一隔离档案,首轮建阶梯后 3 轮;`warm_phase_probe.ps1 -Exe`)**:史 totalMs A **2511 / 2421 / 2334** vs
  B **2370 / 2195 / 2159ms**(−5.6% / −9.3% / −7.5%);首开(载荷物化 + 阶梯首建)A 23,909 vs B **20,241ms**(−15%,载荷 1.49 → 1.30 GB)。
  分相:java `jvm_to_ctx_ready` A 2018/1997/1872 vs B 2014/1839/1788 · py `listening` 487-503 vs 482-502 · `gate_early_open` 668-694 vs 670-696 ·
  `gate_core_open` 810-838 vs 828-858 · `gate_open` 1505-1553 vs 1565-1599 · web `boot_gate_open` 2330-2347 vs 1990-2359 ·
  首盘恢复命中 `first_chart_paint` 557/578 vs 580/595。B 的 uber 拆出 5 个自家 jar(上游删了另 3 个模块),静态 CDS 首轮即建成。
- **🔴 本轮抓到并已修的回归(修前构建、同台架)**:B 温启 **3682 / 3934 / 3755ms(+55%)** —— 运行时 uber 下限 200MB 拒掉后端瘦身后
  ~126MB 的真 uber ⇒ uber 类路径 / 静态 CDS 阶梯 / 动态 AppCDS 全部不启用(构建期零告警、真机功能门全绿)。修 = 下限 32MB +
  新门 `uber-jar floor vs payload libs`(旧下限阴性自证红;#113 课二十)。修后即上一条。
- **导航切页(四段之三;`nav_latency_probe.cjs`,27 页 × 冷 / 热两遍)**:settle 中位 A **266 / 267** vs B **271 / 269ms**(±2% 噪声带),
  header 中位 78/84 vs 70/87,零 skipped;修前构建同为 272/274(切页与 uber 无关)。
- **技法内步进 / 改选项(四段之四;perf_acceptance repeat 10,两轮)**:A PASS 19·MISS 5 / B 21·3;A 21·3 / B 19·5(30 无数据同 R13)——
  判定计数随轮翻转 = 噪声带;最大 p95 345 / 393 · 311 / 364ms(owner 1s 判据全达标)。**定向复核(repeat 30,A-B-A-B 夹测)**:
  印占 step p50 A 209/175 vs B 229/221、p95 267/253 vs 268/347;三式合一 p50 156/227 vs 232/235、p95 268/264 vs 284/268。
  印占中位约 +20-45ms,与上游本版印占载荷 +17%(618 → 721 KB/盘:小运以下起讫到时分 + 六力六源式,金标 18 例已裁定)同向同量级 =
  功能内容成本、非 Windows 回归;三式合一在噪声带内。长连步两臂都 MISS = R13 已记的「12 任务串行泵结构性欠吞吐」,与版本无关。
- **首启 / 敌意环境**:首开 23.9 → 20.2s(同上);敌意双码页 ready 22.8 / 20.7s(GBK / UTF-8)。
- **★增量更新**:差量 vs LIVE v3.11.3 下载 **17 MB(2.6%)/ 复用 97.4%**(真变 45 MB,预算 118 MB);CDS 档字节同 3.11.3;
  发货 Python 95 包与 3.11.3 同名同版(新锁 `python-payload.lock` + 门,#113 课二十一)。
- 工件:`docs/perf-artifacts/2026-10-28-v3.12.0/`(warm_history / ledger、accept、nav 各 A/B;`beforefix_*` = 修前构建;`focus_*` = 定向复核四腿)。

### 温启对照 v3.11.3(2026-09-30 PERF-R13 宗师级性能轮·Windows-only 零功能变化;horosa_warm_ab_stamp_v1)

- **★最终发货构建戳(2026-10-01,feat `b8a26e17` = PERF-R13 + Mac v3.11.3 同步;`docs/perf-artifacts/startup_ab_v3113_final_warmstamp.json`)**:
  warmReady 中位 **4566 / 4487ms**(p95 4770 / 4536,两臂 −1.7% 自洽);workspaceVisible **795 / 786**;spawnToVisible 1057 / 1044。
  机器态同前(2611/2611 睿频压制 + MuMu 常驻);相对 PERF-R13 过渡构建戳 4372/4454 为 +4.4%/+0.7%(两臂互差 80ms 的噪声带内;Mac 同步面
  在启动路径上只多了 Java 日志规则/持久化开关与前端 replaceState,无量级改动),**相对 v3.11.2 戳 5327/5301 = −14.3% / −15.4%**;
  预算 4500:A 4566 OVER 1.5% / B PASS —— 按 #64 口径与 R13 戳同机器态同代码路径,判噪声不判回归(R13 戳双 PASS 已在此机器态下建立)。
  **阶梯态分相(r13 隔离档案,首轮建阶梯 58s 后 3 轮;`warm_phase_history/ledger_v3113final.jsonl`)**:史 totalMs **2803 / 2438 / 2621**(R13 过渡件 2689/2504/2582;v3.11.2 2967-3147),
  java `jvm_to_ctx_ready` **2245 / 1911 / 2104**,py `listening` 579-610,**`gate_early_open` 1084-1137**(= R13 的首屏门时刻)· `gate_core_open` 1347-1420(上游核心门,新)· `gate_open` 2648-2762(全门 = 旧单门时刻),
  web `boot_gate_open` 2137-2465,`first_chart_paint` 恢复命中 **781 / 806**(未命中轮 4383)。**四段裁决:首启(=安装期物化后首开)/ 温启 / 切页(导航探针 settle 中位 279/262 vs 改前 305/281)/ 技法内改选项(逐技法 18 PASS · 6 结构性 miss 簇 · 30 无数据,同 R13)—— 无一段比 v3.11.2 慢。**

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `aabb11f0`)**:
  warmReady 中位 **4372 / 4454ms**(p95 4454 / 4474),两臂相距 **+1.9%** = 构建自洽,无回归信号。
  **workspaceVisible 775 / 778ms**(p95 798 / 817,预算 1500 内 ✓);spawnToVisible 1031 / 1038ms。
  预算裁决 warmReady(预算 4500ms):**A=PASS / B=PASS**(v3.11.2 戳 5327/5301 两臂皆 OVER);工件:`docs/perf-artifacts/startup_ab_v3113_warmstamp.json`。
- **🔴 #64 机器态照录**:`currentClockMHz 2611 / maxClockMHz 2611`(turboSuppressedLikely=True)+ `mumuRunning: True`(owner 应用,未动)· vmmem False —— 与 v3.11.2 戳**同机器态**。
  相对 v3.11.2 戳 **−17.9% / −16.0%**(5327→4372 / 5301→4454);workspaceVisible −11%(872→775);spawnToVisible −10.5%(1152→1031)。
  本台架恒为「失活态」读数(`resourceMode: direct`、阶梯未建成,ladder uberJar/staticJsa=false)—— 本轮改动里 J1 拆分类路径只在阶梯态生效,
  故这里的 −17% 全部来自 J2/J3/J5/J6(Java 临界路径)+ P1/P2(Python 首屏门/导入)+ 壳侧零改动;阶梯态读数见下方分相账本行。
- **★阶梯态(真实用户温启,隔离档案 + 共享 TEMP 阶梯建成后)分相账本**:改前(v3.11.2 打包件,4 轮):史 totalMs 3147/2967/3002/3025,
  java `jvm_to_ctx_ready` 2428-2549ms,py `gate_open` 2558-2758ms,web `boot_gate_open` 2626-2787ms,首盘 `first_chart_paint` 恢复命中 834/839ms · 未命中 4894/5313ms;
  **改后(v3.11.3 打包件,同一隔离档案,首轮建阶梯后 3 轮)**:史 totalMs **2689 / 2504 / 2582**(−15~−17%;spawnToPorts 2299/2146/2148 vs 2616-2743),
  java `jvm_to_ctx_ready` **2111 / 1976 / 2002**(−20%),py `listening` 570-588(−150ms)· **`gate_open` 1017-1116ms(−1.5s)** · `gate_kentang_open` 2623-2733(= 旧单门时刻,按设计不变),
  web `boot_gate_open` **2366-2449**(−260ms),`first_chart_paint` 恢复命中 **764 / 823ms**;恢复未命中 **4200ms**(改前 4894-5313;门开后首个 /chart 仍等就绪段预热收尾,
  余量在 QiMengHelper POI 解析本身),java `self_warmup` 472-494(改前 733-1519,类已预热)。阶梯首轮(新载荷物化 + uber/静态归档重建)ready 46s,与每个新版本载荷换代同频。
- **★启动路径代码面(逐处核过,gotcha #110)**:Java `ProgArgsHelper.replaceLocalIp` 占位符前置(网卡枚举 0.23s)/ `CronTask` Scheduler 惰性(0.21s)/
  `HorosaFastXmlReader` XSD off(bean 集两态 253 逐字节同)/ 两段预热线程(起点段 log4j 之后起;就绪段 QiMengHelper POI 等)/ 壳 `horosa_uber_split_v1`
  (自家 8 jar 独立项,静态 CDS key 含拆分清单 ⇒ 本版首次温启会后台重建一次静态归档,与每个新版本载荷换代同频)/ Python 两道门
  (`HOROSA_PY_EARLY_GATE=1` 壳传;kentang 门时刻不变)/ 壳 bootstrap mimetypes shim(−120ms 导入)。独立起 Java A/B(无 CDS,3 次中位):**3.28s → 2.78s**;
  独立起 Python:首屏门 **2.10s → 0.96s**。
- **★证据面(零功能变化)**:金标 **3823 ZERO DRIFT**(raw/key-order/ResultCode/errored/missing 全 0)· `HOROSA_JAVA_BEAN_DUMP` 校验开关两态 253 bean + 处理器映射逐字节同 ·
  真机逐页 `technique-open-smoke` 26/26 + 风水 20/20 · Java 数据探针 17/17(四柱三路径互证 + 2033 闰冬月 + `Encrypted: 2`)· jest 泵金标 4 + 既有 28 · pytest 早门 4 + 上游 12。
- **★增量更新**:差量门见本轮 selfcheck(dist:win 末尾);本版改动落在 app.asar(壳 + 前端)与后端 jar 的 boundless / basecomm / astrostudyboot 三个嵌套 jar 内。
- **★逐技法 step/option 验收(perf_acceptance,r13 隔离档案阶梯态,repeat 10,settle 2.5s;`docs/perf-artifacts/perf_accept_v3113_20260930.json`)**:54 项 **PASS 18 · 超标 6 · 无数据 30**(改前 v3.11.2 打包件同台架 PASS 17 · 超标 7 · 无数据 30;无数据 = option 场景多数技法找不到 toggle,台架覆盖面限制非产品问题);太乙 step p95 280→200 转 PASS、易卜 197→43。
  **F1(泵拍间隔分档)效果面 = 同构建开/关 A/B**(8 重技法 step,localStorage kill-switch `horosa.perf.stepPrefetchPumpGap=0` 关,同档案连跑;`perf_accept_v3113_f1_off_20260930-1726.json` / `perf_accept_v3113_f1_on_20260930-1729.json`):
  p50/p95 —— 七政 旧 111/486 · 开① 125/554 · 关 100/580 · 开② 111/378;印占 123/344 · 120/317 · 117/316 · 115/282;六壬 112/258 · 164/459 · 193/245 · 114/245;六爻 202/417 · 191/303 · 265/387 · 304/388;太乙 93/280 · 61/200 · 54/225 · 67/387;易卜 48/197 · 40/43 · 36/49 · 37/61。
  **裁决:同建同旗两次 p95 相差 ±100-200ms(n=11-12,p95≈max),开/关无方向性差异 ⇒ F1 中性(既非 miss 成因也非解药),保留(纯调度节拍、开关在、结果落缓存逐字节同)。** miss 簇形状四组全同 —— 第 5-9 步 300-580ms、首步与反向末步全命中 —— 是 12 任务串行泵在 2.5s 步进节奏下对 100ms+ 端点的**结构性欠吞吐**(泵一轮 ≈ 12 × (耗时+间隔) > 2.5s),不是某个开关能翻的;下轮候选:行进方向优先出队(+1/+2 先于 −3)/ 缓存直供任务不占拍 / 前台 miss 期间暂停泵让出后端。数字属人(#64 边界不动);owner 1s 判据全部达标(全表最大 p95 580ms)。
- **★导航切页(四段之三,本轮零代码改动面,铁律 17 对位)**:新构建 `scripts/perf-r13/nav_latency_probe.cjs` ×2 轮(27 页 × 冷/热两遍,r13 隔离档案阶梯态):settle 中位 **冷 306/316ms · 热 291/272ms**(改前 v3.11.2 件 305/281),header 中位 冷 52-66 · 热 92-98(改前 50/94);慢页集合与改前完全相同(星运 ~0.9s / 天文馆 0.8-1.3s / 黄历 ~0.7s —— DOM-settle 判据对天文馆动画噪声大,同页两轮 1309 vs 798),**切页零回归**;工件 `docs/perf-artifacts/nav_latency_probe_v3113_20260930.json` 与 `nav_latency_probe_v3113_run2_20260930.json`。

### 温启对照 v3.11.2(2026-09-30 同步轮·Mac 第二轮全面性能优化对位 + 八字/农历节气口径修正;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `1e10215f`)**:
  warmReady 中位 **5327 / 5301ms**(p95 5418 / 5362),两臂相距 **-0.5%** = 构建自洽,无回归信号。
  **workspaceVisible 872 / 875ms**(p95 899 / 906,预算 1500 内 ✓);spawnToVisible 1152 / 1154ms。
  预算裁决 warmReady(预算 4500ms):A=OVER(check #64 machine state first) / B=OVER(check #64 machine state first);工件:`docs/perf-artifacts/startup_ab_v3112_warmstamp.json`。
- **🔴 #64 机器态照录**:`currentClockMHz 2611 / maxClockMHz 2611`(turboSuppressedLikely=True)+ `mumuRunning: True`(owner 应用,未动)· vmmem False。
  相对 v3.11.1 戳(5495/5520)的读法沿 v3.9.5/v3.10.0 盲点注:指纹只记进程在否不记实时负载,绝对值只作双臂/跨轮对照。 本轮双臂 5327/5301 比 v3.11.1 戳 5495/5520 快 3.1%/4.0%(机器态指纹逐项相同:2611/2611 睿频压制 + MuMu 常驻),未触发 #64 同机旧版对照;预算裁决 OVER 沿三轮同态读法(4500 预算是无压制机器的口径)。
- **★JV-13 `HOROSA_SPRING_LAZY_INIT=1` A/B(上游 LazyInitXmlScanPostProcessor 落地后重测,n=5/臂)**:warmReady 中位 A(缺省 off)5325 / B(lazy on)5175ms(p95 5455 / 5225,Δ -2.8%);workspaceVisible 858 / 864ms。工件 `docs/perf-artifacts/startup_ab_v3112_lazyinit.json`。裁决:差异在双臂噪音带内,缺省保持 off(上游定点惰化已在 jar 内生效)。
- **★启动路径代码面(逐处核过,#109 壳侧对位)**:壳 `horosa_early_nav_post_update_v1`(早导航 URL 加 boot=/firstLaunch=,只在更新裁决 success 时挂)/ `horosa_rv_ready_compare_v1`(双非空守卫,早导航期零多余重载)/ `horosa:backend-confirmed` 只派一次 / `horosa_jvm_r5_flags_v1`(-XX:-UsePerfData · DispatcherServlet 启动期初始化 · Boot LoggingSystem=none)/ `horosa_ready_fast_poll_v1`(探活 100→50ms);Java 侧上游 LazyInitXmlScanPostProcessor + 就绪后预热 + StartupLedgerListener now 盘预热(原 JV-7 退役,不重复);Python 侧 fastjson 全服务快径 / 星历路径短路(上游同名开关)。**⇒ 本版温启只有「更快」方向的改动;A/B 与预算裁决为证据面,jar 已重建(RUNTIME_VERSION 3.11.2-runtime1 三处)。**
- **★台架结构限制照旧**:`resourceMode: direct` 且 ready 即被杀 ⇒ 加速档不建成,绝对值恒是「失活态」读数,只作对照。
- **★增量更新**:差量门实测 **16MB / 1.9% 下载 / 98.1% 复用**(真变 66MB,预算 148MB;107 段 ranged GET);**CDS 档 byte-identical vs 3.11.1**(payload determinism 16,121 文件零 pip RECORD / 零 direct_url / manifest 无时间戳) —— 本版改动落在 app.asar 与后端 jar 的 basecomm/boundless/astrostudy/astrostudycn 四个嵌套 jar + Python 源,存量用户仍是无感升级。

### 温启对照 v3.11.1(2026-09-22 同步轮·盘面随界面主题重画 + 排盘设置「新盘种子」;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `b6370c55`)**:
  warmReady 中位 **5495 / 5520ms**(p95 5576 / 5674),两臂相距 **+0.5%** = 构建自洽,无回归信号。
  **workspaceVisible 782 / 849ms**(p95 807 / 897,预算 1500 内 ✓);spawnToVisible 1060 / 1122ms。
  工件:`docs/perf-artifacts/startup_ab_v3111_warmstamp.json`。
- **🔴 #64 机器态照录**:`currentClockMHz 2611 / maxClockMHz 2611`(turboSuppressedLikely=True)
  + `mumuRunning: True`(owner 应用,未动)· vmmem False。相对 v3.11.0 戳(5049/5135)**+8.8%**;
  读法沿 v3.9.5/v3.10.0 盲点注:指纹只记进程在否不记实时负载,绝对值只作双臂/跨轮对照。
- **★启动路径代码面(逐处核过)**:本轮产品源改动全在前端渲染层(主题重画订阅 `watchChartAppearance` 只在各盘 componentDidMount 挂一次监听、
  切主题才回调;新盘种子 `newChartSeedValue` 只在 newEmptyFields / 亲手改动 handler 里读一次 localStorage)+ Java 仅 RuntimeWire 常量;
  Electron 壳、Python 服务、启动链零改动。**⇒ 结构上不存在本版引入的温启回归面;主题重画的成本只在用户切明暗时发生。**
- **★#64 同机同后台旧版对照(本轮实跑,两次 startup_ab 均 ≈5.5s、相对 v3.11.0 戳 +8.8% 触发)**:打包版 OLD=`C:\Horosa\Horosa.exe`(v3.11.0 首发装机)vs NEW=`release/win-unpacked/Horosa.exe`(v3.11.1),
  各自隔离档案(首样冷物化弃)、**交错采样 A/B/A/B** n=6:warmReady 中位 **OLD 5678 / NEW 5791ms(+2.0%)**,样本区间重叠(OLD 5597–5803 / NEW 5654–5799),
  旧版今日同样 ≈5.7s(昨日戳 5049)⇒ **机器态(MuMuVMMHeadless 常驻 4.3GB + 睿频压制 2611/2611,空载 LoadPercentage 29%),非本版回归**;
  +2.0% 在双臂噪音带(v3.11.0 同构建双臂 +1.7%)内。工件 `docs/perf-artifacts/warm_ab_oldnew_v3111.json`。
- **★台架结构限制照旧**:`resourceMode: direct` 且 ready 即被杀 ⇒ 加速档不建成,绝对值恒是「失活态」读数,只作对照。
- **★增量更新**:差量门实测 **7MB / 0.9% 下载 / 99.1% 复用**(真变 14MB,预算 130MB;57 段 ranged GET);**CDS 档 byte-identical vs 3.11.0**
  —— 本版改动落在 app.asar 与后端 jar 的 basecomm/astrostudycn 两个嵌套 jar 内,对存量用户仍是无感升级。

### 温启对照 v3.11.0(2026-09-21 同步轮·AI 助手行动能力 v2 + 本机 MCP v2 桌面桥复刻;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `bef3ee80`)**:
  warmReady 中位 **5049 / 5135ms**(p95 5142 / 5171),两臂相距 **+1.7%** = 构建自洽,无回归信号。
  **workspaceVisible 688 / 678ms**(p95 730 / 716,预算 1500 内 ✓);spawnToVisible 918 / 904ms。
  工件:`docs/perf-artifacts/startup_ab_v3110_warmstamp.json`。
- **🔴 #64 机器态照录**:`currentClockMHz 2611 / maxClockMHz 2611`(turboSuppressedLikely=True)
  + `mumuRunning: True`(owner 应用,未动)· vmmem False。相对 v3.10.0 戳(5050/5040)**-0.0%**;
  读法沿 v3.9.5/v3.10.0 盲点注:指纹只记进程在否不记实时负载,绝对值只作双臂/跨轮对照。
- **★启动路径代码面(逐处核过)**:Electron 壳本轮新增 `desktop-bridge.js` + 四个 MCP 模块 —— 全部在 `registerIpcHandlers()` 之后建,
  `setupOnLaunch` 只读一次 preferences.json;**偏好缺省 agent/mcp 双关 ⇒ 本机 MCP 监听不起、零套接字**;定时心跳首跳延后 90s、自动备份
  首跳延后 5 分钟且都 `unref`;stdio 代理分支只在带 `--horosa-mcp-stdio` 旗标时走且不取单实例锁。Python/Java 启动路径零改动(AppLoggers
  日志目录改造不在热路径;RuntimeWire 常量)。**⇒ 结构上不存在本版引入的温启回归面;桥的成本只在用户显式开启行动能力后才发生。**
- **★台架结构限制照旧**:`resourceMode: direct` 且 ready 即被杀 ⇒ 加速档不建成,绝对值恒是「失活态」读数,只作对照。
- **★增量更新**:差量门实测 **16MB / 2.0% 下载 / 98.0% 复用**(真变 53MB,预算 130MB;91 段 ranged GET);**CDS 档 byte-identical vs 3.10.0**
  —— 桌面桥五模块只落在 app.asar(3.9MB)内,对存量用户仍是无感升级。

### 温启对照 v3.10.0(2026-09-01 同步轮·择日十技法大版本;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `115b1ee7`)**:
  warmReady 中位 **5050 / 5040ms**(p95 5154 / 5095),两臂相距 **−0.2%** = 构建自洽,无回归信号。
  **workspaceVisible 638 / 632ms**(p95 655 / 647,预算 1500 内 ✓);spawnToVisible 885 / 889ms。
  工件:`docs/perf-artifacts/startup_ab_v3100_warmstamp.json`。
- **🔴 #64 机器态照录**:`currentClockMHz 2611 == maxClockMHz`(睿频压制)+ `mumuRunning: true`
  (owner 应用,未动)。绝对值读法沿 v3.9.5 的盲点注:指纹只记进程在否不记实时负载 ——
  v3.9.5 实测 4817/4821(七轮最快)、本轮 5050/5040,均低于历史带 6200-7210 ⇒ 延续「MuMu 空载」
  机器态,**快不算本版功劳,下轮回到 6000+ 也不算回归**(先查负载盲点再谈)。
  workspaceVisible 638/632 与 v3.9.5 的 602/608 同带。
- **★启动路径代码面(逐处核过)**:Electron 壳 **0 文件**;Python 新增 2 个择日扫描服务
  **均已按 #89 显式入 POST_GATE**(门前预算表零扩 ⇒ trusted 温启串行头结构不变;/scan ping
  短路在触碰引擎前返回);Java 仅 AI 代理超时重构 + RuntimeWire,不在启动路径。前端择日十技法
  全部组件级懒载(zeri 页 lazyPreloadable order=2)。**⇒ 结构上不存在本版引入的温启回归面。**
- **★台架结构限制照旧**:`resourceMode: direct` 且 ready 即被杀 ⇒ 加速档不建成,绝对值恒是
  「失活态」读数,只作双臂/跨轮对照。
- **★增量更新**:差量门实测 **14MB / 1.7% 下载 / 98.3% 复用**(真变 58MB,预算 138MB);
  **CDS 档 byte-identical vs 3.9.5** —— 择日大版本对存量用户仍近乎无感升级。

### 温启对照 v3.9.5(2026-08-24 同步轮·卜卦盘全面改进 + 缩放档浮层根治;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `ea967134`)**:
  warmReady 中位 **4817 / 4821ms**(p95 4869 / 4906),两臂相距 **+0.1%** = 构建自洽,无回归信号。
  **workspaceVisible 602 / 608ms**(p95 606 / 618,预算 1500 内 ✓);spawnToVisible 821 / 829ms。
  工件:`docs/perf-artifacts/startup_ab_v395_warmstamp.json`。
- **🔴 #64 机器态照录**:`currentClockMHz 2611 == maxClockMHz`(睿频压制**照旧**)+ `mumuRunning: true`
  (owner 应用,未动)、`vmmemRunning: false`。**记录在案的机器态与上一轮逐项相同。**
- **★★本轮是七轮以来最快的一次,但功劳不算在 v3.9.5 头上(重要,别误读成本版优化成果)**:
  近七轮同台带 warmReady 中位 = v3.7.3 7210/7056 → v3.8.0 6846/6661 → v3.9.2 6572/6607 →
  v3.9.3 7007/6978 → v3.9.4 6263/6200 → **本轮 4817/4821**,较上一轮再降约 23%,**远低于该带下沿**;
  workspaceVisible 同步从 816/782 降到 **602/608**(约 −25%)。
  **判定依据(为什么不是本版的功劳)**:warmReady 覆盖的是 **python + java 起栈 + 校验**,
  workspaceVisible 覆盖的是 **renderer 载入** —— 这是两条彼此独立的路径,**却同步下降了几乎相同的比例**。
  前端代码改动不可能让 Python/Java 起栈也快 23%;能同时压低两者的只有**机器级因素**
  (最可能是 MuMu 虽在但本轮处于空载 —— 指纹只记「进程在否」,不记它的实时负载,这正是该指纹的已知盲点)。
  **⇒ 结论:机器态红利,不是 v3.9.5 的性能成果;下轮若回到 6000+ 也不构成回归,先查同一盲点。**
- **★预算判定**:门给出 `OVER(check #64 machine state first)`(4817 > 4500)—— 与前六轮同型
  (前六轮 6200-7210 同样 OVER)。该台架 `resourceMode: direct` 且 ready 即被杀 ⇒ 加速档不建成
  (uberJar:false / staticJsa:false),绝对值恒是「失活态」读数,只作双臂/跨轮对照,不作用户体感判据。
- **★本轮启动路径的代码面**:Electron 壳 **0 文件**;Python/vendor **0 文件**;Java 仅 `RuntimeWire`
  版本号常量。前端有 3 个 boot 路径文件被碰(`global.js` 增 `installAlignHooks()`、`pages/index.js`、
  `models/app.js`),但**方向都是加钩子/加逻辑**,只可能变慢不可能变快 —— 更佐证上面的机器态归因。
  缩放钩子在默认档(zoom=1)直接短路返回、**探针 DOM 从未创建**(守卫 T2 有「零 reflow 成本锁」用例)。
- **★增量更新**:差量门实测 **7MB / 0.8% 下载 / 99.2% 复用**(真变 19MB,预算 79MB);
  **CDS 档 byte-identical vs 3.9.4** —— 存量用户升级近乎无感。

### 温启对照 v3.9.4(2026-08-20 同步轮·术数真值校准;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `6e9c2512`)**:
  warmReady 中位 **6263 / 6200ms**(p95 6804 / 6364),两臂相距 **−1.0%** = 构建自洽,无回归信号。
  **workspaceVisible 816 / 782ms**(p95 858 / 838,预算 1500 内 ✓);spawnToVisible 1070 / 1057ms。
  工件:`docs/perf-artifacts/startup_ab_v394_warmstamp.json`。
- **🔴 #64 机器态照录**:`currentClockMHz 2611 == maxClockMHz`(睿频压制)+ `mumuRunning: true`
  (owner 应用,未动)。绝对值属机器态区间读数:近六轮同台同压制态 warmReady 中位带 =
  **6200-7210ms**(v3.7.3 7210/7056 → v3.8.0 6846/6661 → v3.9.2 6572/6607 → v3.9.3 7007/6978 →
  本轮 **6263/6200**)——**本轮落在该带的下沿**,是近六轮最快的一次,更无越界之虞。
  workspaceVisible 同带(近六轮 867/794/831/858/852/845/836 → 本轮 816/782)。
- **★最硬论据 = 代码级不变性(启动路径零改动)**:Electron 壳 **0 文件**;Python **0 文件**
  (本轮 port 含 0 个 astropy 文件);Java 仅 `RuntimeWire` 版本号常量,无业务逻辑改动。
  前端 11 个改动件全在组件/文案层(liureng 三件、astro3d、reader、ziwei、bazimsg、helper 全屏段),
  无一在 boot 关键路径上。**⇒ 结构上不存在本版引入的温启回归面**,上表 A/B 只作台账留痕。
- **★退役面对性能中性**:`horosa_fullscreen_state_v1` 两补丁退役后由上游等价实现承载
  (→ gotcha #101),订阅/量测都发生在用户进全屏时,不在启动路径;A/B 双臂同带即实证。
- **★台架结构限制照旧**:`resourceMode: direct` 且 ready 即被杀 ⇒ 加速档不建成
  (`uberJar:false / staticJsa:false / anyJsa:2`),绝对值恒是「失活态」读数,只作双臂/跨轮对照。
- **★增量更新**:差量门实测 **8MB / 1.0% 下载 / 99.0% 复用**(真变 15MB,预算 72MB);
  **CDS 档 byte-identical vs 3.9.3** —— 存量用户升级近乎无感。

### 温启对照 v3.9.3(2026-08-20 同步轮·占星古典设置大扩充;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `ec7f6782`)**:
  warmReady 中位 **7007 / 6978ms**(p95 7246 / 7171),两臂相距 **−0.4%** = 构建自洽,无回归信号。
  **workspaceVisible 845 / 836ms**(p95 954 / 869,预算 1500 内 ✓)—— 用户「双击到可见工作区」段
  与近五轮读数(836-867ms)完全同带。工件:`docs/perf-artifacts/startup_ab_v393_warmstamp.json`。
- **🔴 #64 机器态照录**:`currentClockMHz 2611 == maxClockMHz`(睿频压制)+ `mumuRunning: true`
  (owner 应用,未动)。绝对值属机器态区间读数:近五轮同台同压制态 warmReady 中位带 =
  **6572-7210ms**(v3.7.3 7210/7056 → v3.8.0 6846/6661 → v3.9.2 6572/6607 → 本轮 7007/6978),
  本轮落带内、无越界 —— 带内 ±5% 波动为后台负载噪声,历轮已档。
- **★最硬论据 = 代码级不变性**:启动路径**零改动** —— Electron 壳 0 文件;Python 就绪链
  (webchartsrv 门前段/registry/ledger)0 改动;Java 仅四控制器古典参数透传 + RuntimeWire 版本号,
  均不在启动路径上。台架结构限制照旧(`resourceMode: direct`,ladder 失活态读数,只做对照)。

### 温启对照 v3.9.2(2026-08-14 同步轮·档案管理体系;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `dc2335e4`)**:
  warmReady 中位 **6572 / 6607ms**(p95 7371 / 6704),两臂相距 **+0.5%** 落在噪声内
  ⇒ **构建自洽,无回归信号**。**workspaceVisible 852 / 825ms**(p95 902 / 835,预算 1500 内 ✓);
  spawnToVisible 1144 / 1102ms。工件:`docs/perf-artifacts/startup_ab_v392_warmstamp.json`。
- **🔴 绝对值按 #64 读**:机器态仍为睿频压制(`currentClockMHz 2611 == maxClockMHz 2611`,
  W-11955M 睿频 ~4.5GHz ⇒ `turboSuppressedLikely: true`)+ `mumuRunning: true`(owner 应用,**绝不擅杀**)。
  故 warmReady 超 4500 预算属机器态,门如实打 `OVER(check #64 machine state first)`。
- **★跨轮对照(同机同压制态,五轮同一平台)**:v3.8.0 6846/6661 → v3.8.1 6290/6392 →
  v3.9.0 6533/6483 → v3.9.1 6650/6635 → 本轮 **6572/6607**,±3% 单轮噪声域,**无趋势性劣化**;
  workspaceVisible 五轮 867/794/831/858/852 同域。
- **★本轮启动路径代码面(逐处核过)**:Python 就绪链 **0 改动**(本轮 port 含 0 个 astropy 文件);
  Java 仅 `RuntimeWire` 版本号常量;Electron 壳 **2 文件**(main.js/preload.js)但只是
  「双保险副本」IPC 通道**注册**(`desktop:shadow-store-write/read-all`)——注册零工作,
  仅在渲染器调用时才落盘。前端档案体系新件(localRecordStore/unifiedBackup/autoBackup 等)
  全部组件级/工具级懒载,`check-chunk-dup` 实证首屏批次仍无引擎;启动新增的
  `reconcileShadowOnBoot` = 一次 IPC read-all + 4 键 localStorage 对账(毫秒级,fire 于渲染器
  boot 后,不在 runtime-ready 关键路径上)——上表 A/B 的 852/825ms 已含其代价,与前四轮同域即为实证。
- **★台架结构限制照旧**:`resourceMode: direct` 且 ready 即被杀 ⇒ 加速档不建成
  (`uberJar:false / staticJsa:false / anyJsa:2`),绝对值恒是「失活态」读数,只作双臂/跨轮对照。
- **★增量更新**:差量门实测 **8MB / 1.0% 下载 / 99.0% 复用**(真变 19MB,预算 79MB);
  **CDS 档 byte-identical vs 3.9.1** —— 档案体系大版本对存量用户仍近乎无感升级。

### 温启对照 v3.9.1(2026-08-13 同步轮 + 线上事故根治;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `92aea532`)**:
  warmReady 中位 **6650 / 6635ms**(p95 7192 / 6782),两臂相距 **−0.2%** 落在噪声内
  ⇒ **构建自洽,无回归信号**。**workspaceVisible 858 / 819ms**(p95 956 / 834,预算 1500 内 ✓);
  spawnToVisible 1153 / 1108ms。工件:`docs/perf-artifacts/startup_ab_v391_warmstamp.json`。
- **🔴 绝对值按 #64 读**:机器态仍为睿频压制(`currentClockMHz 2611 == maxClockMHz 2611`,
  W-11955M 睿频 ~4.5GHz ⇒ `turboSuppressedLikely: true`)+ `mumuRunning: true`(owner 应用,**绝不擅杀**)。
  故 warmReady 超 4500 预算属机器态,门如实打 `OVER(check #64 machine state first)`。
- **★跨轮对照(同机同压制态,四轮同一平台)**:v3.8.0 6846/6661 → v3.8.1 6290/6392 →
  v3.9.0 6533/6483 → 本轮 **6650/6635**,**波动 ±3% 属单轮 n=5 的噪声量级,无趋势性劣化**;
  workspaceVisible 四轮 867/794/831/858 同域。
- **★本轮启动路径代码面**:Electron 壳 **0 文件**;Python 就绪链 **0 改动**
  (v3.9.1 新增的 `geomancy/ephem.py` 是**按需 import 的计算件**,只在天文地占请求里被调,不在启动链上);
  Java 仅 `RuntimeWire` 版本号常量。**两处 issue 修复均在渲染层**:三式 24 控件搬回子组件
  (`SanShiInputPanel` 本就在 `horosa_freeze_subtabs_v1` 冻结之下 ⇒ **未激活时不重渲**,
  搬回后反而比留在主 render 里更省);3D 全屏改事件驱动后**去掉了两个 `setTimeout(100)` 竞态**,
  只在 `fullscreenchange` 与 `resize` 时各量两帧 —— **较原实现更少无谓重排**。
- **★台架结构限制照旧**:`resourceMode: direct` 且 ready 即被杀 ⇒ 加速档不建成
  (`uberJar:false / staticJsa:false / anyJsa:2`),绝对值恒是「失活态」读数,只作双臂/跨轮对照。
- **★增量更新**:差量门实测 **7MB / 0.8% 下载 / 99.2% 复用**(真变 13MB,预算 70MB);
  CDS 档 byte-identical vs 3.9.0 —— 修复版升级几乎无感。

### 温启对照 v3.9.0(2026-08-12 同步轮;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `bd6f52a7`)**:
  warmReady 中位 **6533 / 6483ms**(p95 6888 / 6545),两臂相距 **−0.8%** 落在噪声内
  ⇒ **构建自洽,无回归信号**。**workspaceVisible 831 / 803ms**(p95 861 / 807,预算 1500 内 ✓);
  spawnToVisible 1112 / 1082ms。
  工件:`docs/perf-artifacts/startup_ab_v390_warmstamp.json`(逐样本 + 机器指纹)。
- **🔴 绝对值必须按 #64 读:本轮机器态仍是「睿频压制」态**(与 v3.8.0/v3.8.1 戳同态):
  `currentClockMHz 2611 == maxClockMHz 2611`(W-11955M 睿频 ~4.5GHz ⇒ **turboSuppressedLikely: true**)、
  `mumuRunning: true`(owner 的 MuMu 模拟器常驻,**绝不擅杀 —— owner 红线**)。
  故 warmReady 超 4500 预算属机器态,门如实打 `OVER(check #64 machine state first)`。
- **★跨轮对照(同机同压制态)**:v3.8.1 轮 6290/6392ms → 本轮 **6533/6483ms**,同域内小幅波动
  (+2~4%,单轮 n=5 的噪声量级);v3.8.0 轮 6846/6661ms ⇒ **三轮横向看仍在同一平台,无趋势性劣化**。
  workspaceVisible 831/803 与 v3.8.1 的 794/765 同域。
- **★本轮是 +180K 行的大版本,但启动路径代码面几乎未动(逐文件核过)**:Electron 壳 **0 文件**;
  Python 就绪链(`webchartsrv.py` / `kentang/registry.py` / `startup_ledger.py`)**0 改动**
  —— 上游新增的 `wuzhao_classics/duanci/leizhan` 与 `cetian_yiyu*` 都是**被服务模块按需 import 的数据/逻辑件**,
  不在启动就绪链上;Java 仅 `RuntimeWire` 版本号常量。前端新增面(灵棋经/塔罗/风水扩容)全部走
  组件级 lazy(灵棋经已并入 `makeHealingFactory`),不入首屏批次 ——
  `check-chunk-dup` 实证首屏批次仍为 `[vendors-d3, shared-technique, …]` **无引擎**。
- **★台架结构限制照旧**(承 v3.7.2~v3.8.1 记档):`resourceMode: direct` 且 ready 即被杀 ⇒
  加速档链不建成(本轮 artifact 记 `uberJar:false / staticJsa:false / anyJsa:2`)。
  **该台架的绝对值恒是「失活态」读数,只能做双臂/跨轮对照,不能当建成态验收数。**
- **★增量更新**:差量门实测 **11MB / 1.3% 下载 / 98.7% 复用**(真变 33MB,预算 99MB);
  星历/JDK/玄史等大件字节恒等不重下,**CDS 档 byte-identical vs 3.8.1** —— 大版本不等于大下载。

### 温启对照 v3.8.1(2026-08-10 同步轮;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `13d0f977`)**:
  warmReady 中位 **6290 / 6392ms**(p95 6412 / 6491),两臂相距 **+1.6%** 落在噪声内
  ⇒ **构建自洽,无回归信号**。**workspaceVisible 794 / 765ms**(p95 849 / 780,
  预算 1500 内 ✓);spawnToVisible 1068 / 1028ms。
  工件:`docs/perf-artifacts/startup_ab_v381_warmstamp.json`(逐样本 + 机器指纹)。
- **🔴 绝对值必须按 #64 读:本轮机器态仍是「睿频压制」态**(与 v3.8.0 戳同态):
  `currentClockMHz 2611 == maxClockMHz 2611`(W-11955M 睿频 ~4.5GHz ⇒ **turboSuppressedLikely: true**)、
  `mumuRunning: true`(owner 的 MuMu 模拟器常驻,**绝不擅杀 —— owner 红线**)。
  故 warmReady 超 4500 预算属机器态,门如实打 `OVER(check #64 machine state first)`。
- **★跨轮对照(同机同压制态,这才是能说话的比较)**:v3.8.0 轮 **6846 / 6661ms** →
  本轮 **6290 / 6392ms**,**快约 6%** —— 方向上不存在回归。
- **★台架结构限制照旧**(承 v3.7.2~v3.8.0 记档):样本跑在 `resourceMode: direct` 且 ready 即被杀
  ⇒ 加速档链不建成(本轮 artifact 记 `uberJar:false / staticJsa:false / anyJsa:2`)。
  **该台架的绝对值恒是「失活态」读数,只能做双臂/跨轮对照,不能当建成态验收数。**
- **★最硬的论据 = 代码级不变性(逐文件核过)**:启动路径**零改动** —— Electron 壳 **0 文件**;
  Python **0 文件**(本轮零 Python 改动);Java 仅 `RuntimeWire` 版本号常量。前端为纯渲染路径
  (盘面美术 wheelArt prop 穿线 + 新 AstroWheelArtChart 组件),不在启动就绪链上;
  workspaceVisible 794/765ms 与 v3.8.0 的 867/842ms 同域即为实证。
- **★增量更新**:差量门实测 **10MB / 1.2% 下载 / 98.8% 复用**(星历/JDK/玄史等大件与 v3.8.0
  逐字节一致不重下;CDS 档 byte-identical vs 3.8.0),健康。

### 温启对照 v3.8.0(2026-08-09 同步轮;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂弃首样 ⇒ n=5,commit `d3febced`)**:
  warmReady 中位 **6846 / 6661ms**(p95 7403 / 6997),两臂相距 **−2.7%** 落在噪声内
  ⇒ **构建自洽,无回归信号**。**workspaceVisible 867 / 842ms**(p95 1006 / 867,
  预算 1500 内 ✓)—— 用户「双击到能看见工作区」这一段完全正常;spawnToVisible 1168 / 1139ms。
  工件:`docs/perf-artifacts/startup_ab_v380_warmstamp.json`(逐样本 + 机器指纹)。
- **🔴 绝对值必须按 #64 读:本轮机器态仍是「睿频压制」态。** 台架自带的 `machineAtStart` 当场记下:
  `currentClockMHz 2611 == maxClockMHz 2611`(W-11955M 睿频 ~4.5GHz ⇒ **turboSuppressedLikely: true**)、
  `mumuRunning: true`(owner 的 MuMu 模拟器常驻)。**MuMu 是 owner 应用,绝不擅杀(owner 红线)。**
  故 warmReady 超 4500 预算属机器态,门也如实打 `OVER(check #64 machine state first)`。
- **★跨轮对照(同机同态,这才是能说话的比较)**:v3.7.3 轮同台架同压制态记录 **7210 / 7056ms**,
  本轮 **6846 / 6661ms** —— **本版反而快约 5%**,方向上不存在回归。
- **★台架结构限制照旧(承 v3.7.2/v3.7.3 记档,勿重复踩)**:样本跑在 `resourceMode: direct` 且
  ready 即被杀 ⇒ 加速档链不建成(本轮 artifact 记 `uberJar:false / staticJsa:false / anyJsa:2`)。
  **该台架的绝对值恒是「失活态」读数,只能做双臂/跨轮对照,不能当建成态验收数。**
- **★最硬的论据 = 代码级不变性(逐文件核过)**:启动路径**零改动** —— Electron 壳 **0 文件**;
  Python 就绪链(`webchartsrv.py` / `kentang/registry.py` / `startup_ledger.py`)**0 改动**;
  Java 仅 `RuntimeWire` 版本号常量 + `ZiWeiChart` 截空正副(不在启动路径上)。
  本轮性能面唯一新增是**上游** AI 分析的渐进载入(只影响该页首帧,不在启动就绪链上),
  与我方 `horosa_freeze_subtabs_v1` 相容互补且已按上游新结构重新落位。
- **★载荷两修对启动的影响 = 零**:`horosa_payload_residue_free_v1`(剪 204.5KB 构建机残渣)与
  `horosa_source_eol_upstream_v1`(151 文件换行归位)都**不改运行时行为**,只影响发货字节;
  实测差量 **10MB / 1.2% 下载 / 98.8% 复用**,健康。

### 温启对照 v3.7.3(2026-08-04 同步轮;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂,commit a9216e7e)**:warmReady 两臂中位
  **7210 / 7056ms**(去首样本;首样本 10256/7729 为实例首跑),两臂相距 **2.1%** 落在噪声内
  ⇒ **构建自洽,无回归信号**。**workspaceVisible 848 / 838ms**(early-nav 活,预算 1500 内)——
  用户「双击到能看见工作区」这一段本轮完全正常。
  工件:`docs/perf-artifacts/startup_ab_v373_warmstamp.json`(逐样本 + 机器指纹)。
- **🔴 绝对值必须按 #64 读:本轮机器态是「睿频压制」态,不是版本对比。**
  台架自带的 `machineAtStart` 当场记下:`currentClockMHz 2611 == maxClockMHz 2611`
  (W-11955M 睿频 ~4.5GHz ⇒ **turboSuppressedLikely: true**)、`mumuRunning: true`
  (owner 的 MuMu 模拟器常驻,MuMuVMMHeadless 累计 150,329 CPU-s / 4GB 工作集)。
  **MuMu 是 owner 应用,绝不擅杀(owner 红线)。** 故本轮 7.1s 与上一轮 6.65s 的差
  **不构成版本回归判据** —— 两次读数的机器态不同,#64 明令「先做同机同后台对照再谈回归」。
- **★台架结构限制照旧(承 v3.7.2 记档,勿重复踩)**:样本跑在 `resourceMode: direct` 且
  ready 即被杀 ⇒ 加速档链不建成(本轮 artifact 记 `uberJar:false / staticJsa:false`)。
  **该台架的绝对值恒是「失活态」读数,只能做双臂对照,不能当建成态验收数。**
- **★本轮最硬的论据 = 代码级不变性(逐文件核过)**:启动路径**零改动** ——
  Electron 壳 **0 文件**;Python 侧 `webchartsrv.py` / `kentang/registry.py` / `startup_ledger.py`
  **全部 unchanged**;Java 侧除 `RuntimeWire` 版本串外 **0 文件**(`ZiWeiChart` 不在启动路径上)。
  ⇒ 结构上不存在本版引入的温启回归面;唯一启动影响是版本 bump 使旧加速档失效需重建
  (每次 bump 皆有,JV-21 更新收尾自动重建承接)。
- **裁决线:建成态数字以 owner 实机安装后读数为准**(startup-history 自带 `ladder` 字段,自解释)。

### 温启对照 v3.7.2(2026-08-04 同步轮;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂,commit 06950a0e)**:warmReady 两臂中位
  **6646 / 6713ms**(逐样本 6601-6785,首样本各 8375/7274 为实例首跑);workspaceVisible
  **822-870ms**(early-nav 活,预算 1500 内)。两臂差落在噪声内 ⇒ **构建自洽,无回归信号**。
  工件:docs/perf-artifacts/startup_ab_v372_warmstamp.json(逐样本带机器指纹)。
- **★台架结构限制(本轮查明,入档防下轮重复踩)**:startup_ab 的样本跑在
  `resourceMode: "direct"`(直接起 win-unpacked)**且每样本 ready 后即被杀** ⇒
  **加速档链(uber jar 合并 + static CDS dump)在该模式下从不建成**。本轮专门做过养档尝试
  (同隔离环境启一次 + dwell 300s):首次进沙箱付 43.7s 载荷物化后仅剩 ~4 分钟,
  结果 `.jsa` 计数 **0**、history 三行 `ladder:{uber:false,static:false}`。
  ⇒ **该台架产出的绝对值恒为「失活态」读数,与建成态基准(owner 机 4118/4236ms)不同 regime,
  禁止直接比较**;它的正确用途是**双臂对照**(旗标 A/B、版本自洽),不是绝对值验收。
  下轮若真要建成态数字:或延长 dwell 至 ≥10min 并确认链条触发条件,或直接用 owner 机实测
  (history 自带 ladder 字段,自解释)。
- **★本轮更强的论据 = 代码级不变性(比任何台架数字都硬)**:v3.7.2 的启动路径**逐文件核过**——
  Electron 壳改动文件数 **0**;Python 侧 **0 改动**;Java 侧只有 `RuntimeWire` 版本串。
  唯一的启动影响是**版本变更导致旧加速档失效需重建**(每次 bump 都有,JV-21 更新收尾自动重建承接)。
  ⇒ 结构上不存在本版引入的温启回归面。**裁决线:建成态数字以 owner 实机安装后读数为准。**

### 温启对照 v3.7.1(2026-08-04 同步轮;horosa_warm_ab_stamp_v1)

- **构建自洽 A/B(startup_ab,双臂同构建 A=B,6/臂,commit 88642d33)**:medianDeltaPct **3.3%**
  =构建自洽;workspaceVisible 中位 843-878ms(early-nav 活,预算 1500 内)。工件:
  docs/perf-artifacts/startup_ab_v371_warmstamp.json(样本逐条带机器指纹)。
- **⚠️ 本轮绝对值不可判读(#64 双重污染,如实记录)**:①测时机器处**压制态**(CurrentClockSpeed
  钉基频 2611MHz==Max、MuMu 五进程常驻、同日全量构建/测试负载,指纹已入样本);②沙箱为
  **失活态**(`ladder:{uberJar:false,staticJsa:false}` 入档)——warmReady 6.7-9.4s 段=
  「压制×无档」复合,与建成态基准(v3.7.0 建成态 4077/4118ms)**不同 regime,禁止对比**。
- **★ owner 实感「稳定 6s」当场结案(2026-08-04,ladder 字段第一次真正兑现价值)**:
  owner 机 startup-history 连续四行自解释,**不需要任何推断**:

  | 本地时刻 | totalMs | spawnToPorts | ladder |
  | --- | --- | --- | --- |
  | 08-03 23:42 | 4970 | 4393 | uber=T static=T |
  | 08-04 00:17 | **8312** | 7584 | **uber=F static=F** |
  | 08-04 00:18 | **5930** | 5153 | uber=T **static=F** |
  | 08-04 00:19 | **4236** | 3761 | uber=T static=T |

  即:**加速档失效 → 逐档重建的过渡态**(8.3s → 5.9s → 4.2s,三次启动内自愈),
  **不是代码回归**。三条制度结论:
  ① 「6s 段」的唯一已知成因至此收敛为**档失效过渡态**(#89 判例的同族第二次实证);
  ② W0c 的 ladder 字段是本判据的**充分条件** —— 没有它,这四行只是「5s/8s/6s/4s 噪声」,
     照旧要靠同机旧版对照才敢下结论(#64 的成本);
  ③ **遗留待查(不阻发)**:23:42(双档建成)→ 00:17(两档全失效)之间**是什么让档失效的**
     尚无证据。JV-21 只覆盖「更新后」这一条失效路径;若非更新触发,则存在第二条失效路径,
     下一轮首项 = 给档失效点加因由字段(who/why invalidated),让下次同样自解释。
- **裁决线:v3.7.1 建成态温启以 owner 实机读数 + 静机复测为准;压制态窗口不夜判(#64/#89)。**

### 温启对照 v3.7.0(2026-08-03 覆盖修轮;horosa_warm_ab_stamp_v1 首戳)

- **建成态受控 A/B(沙箱养档后双臂,5/臂,安静机)**:postgate ON 中位 **4077** vs OFF **4091ms**
  (**Δ14ms=零差异**);建成态中位 ≈4.08s 与 R11 基准 4096 持平 ⇒ **v3.7.0 无建成态温启回归**。
  失活态等化双臂(startup_ab,5/臂)Δ145ms(2.3%)。工件:docs/perf-artifacts/
  startup_ab_w0d-postgate_*.json + ab_built.log(history 尾 10 行含新 ladder 字段)。
- **归因修正(#64 三踩)**:owner 实感 5042/5051ms「Δ9ms 系统性」样本实为**本机全天构建负载的
  机器态**;双样本窗口内自洽 ≠ 同机同态对照。真实痛点=更新后阶梯失活过渡态(6.1s 段跨多会话,
  JV-21 更新建档槽根治其复发)。W0d 结构加固照发(金标双臂零漂移,Δ14ms 噪声级),
  `horosa_pregate_prewarm_budget_v1` 门防未来真重链服务。
- **W0c ladder 字段首战即立功**:本轮 A/B 判读直接读样本内 `ladder:{uber,static}`,失活/建成
  两 regime 不再可能混谈。

### v3.6.0 启动追记(2026-07-31;台架=scripts/startup_ab.cjs,新 jar 阶梯重建后稳态)

- **温启 runtime-ready:阶梯建成态中位 3846 / p95 3865-3935ms(双臂一致)——较 v3.5.1 的
  4096/4189 再快 ~6%,预算 4500 内 PASS**;失活态(新 jar 使旧档失效、阶梯重建前)6089-6092ms,
  一至两个使用会话内自动建成(uber+static 实录:本轮 static 73.5MB 新指纹档)。
- 台架口径工作区可见 796-1060ms(1500 判别线内);敌意冒烟双码页 GBK 冷 59.7s(全新物化+冷 JVM)
  / UTF-8 温 8.1s;6b 一键启停 ready+自动停+零残留(关机动态 CDS 落档)。机器态=睿频压制+MuMu
  常驻(#64 保守值)。

- 冷物化并发 A/B 与桶账(startup_ab --cold,3/臂,headless+packed 载荷,Defender=suspect 态):
  **conc 12 中位 30148 / p95 31145ms;conc 24 = 30845/32105(+2.3% 更慢)→ 默认 12 维持**
  (busyMs 206→430s 翻倍 = AV 扫描队列竞争,墙钟零收益;<15% 改善线)。桶账首采:
  py-sitepkgs 12,607 文件 = busyMs 74%(仅 29% 字节)= 文件数税实锤;se1 busyMs 3.3s ⇒
  request-blocking 分级维持不做(决策线全文在 PERF_INVENTORY JV-19)。firstBoot 预算 60s 内 PASS。

## 人工矩阵节(FreezeSubTab 切回原样;12 代表文件)

- 3.5.0 轮:自动代理已证「切回可交互可落定」(25 技法真实往返、14 技法样本);滚动/残影两维属人眼。
- 3.5.1:随验收轮复核;建议 owner 抽 3-4 对(占星↔八字、紫微↔六壬、三式↔太乙)人眼过一遍,
  关 `horosa.perf.freezeSubTabs` 对照即可。
