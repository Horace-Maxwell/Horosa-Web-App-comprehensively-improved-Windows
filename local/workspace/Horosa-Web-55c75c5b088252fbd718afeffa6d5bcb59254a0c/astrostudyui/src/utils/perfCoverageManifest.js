// 全技法性能覆盖矩阵 —— 「所有技法都要顶级性能」的机器台账(单一真值源)。
//
// 行 = 页面级技法(pages/index.js navigationPages 全集,含抽屉三页)
//    + kentang 后端模块(integrations/kentang/serviceRoot.js 全集,`page` 字段回链宿主页)。
// 轴 = 九条性能资产,每格必须显式处置,取值:
//    'done'      本轮(R3)落地
//    'existing'  此前轮次已有(探索/直读核实过)
//    'todo'      本轮计划内、尚未落地(收口前必须清零 —— preflight R3 哨兵把关)
//    'na:<理由>'  不适用,理由必须可读(如 随机冻结/无时间步进/纯本地即时/非计算页)
// 哨兵 perfCoverage.test.js:行集 ⊇ 两个真源穷举集、九轴齐全、取值合法、零 unknown。
// ⚠️ 新增技法页/新增 kentang 模块而不登记本表 = 哨兵红。禁止手挑改动面,一切从本表出。
//
// 轴语义速查:
//   netCache      网络结果缓存(B 型走 requestDedupe L1/L2/L3;C 型走 kentangCache)
//   stepPrefetch  settle 后时间步进预取(同向2+反向1)
//   stepSelect    选定步长那一刻的 ±2 步双向预取
//   optionPrefetch 枚举选项 intent 预取(下拉展开/hover)
//   dataPrewarm   进页/悬停数据预热(首次进页第一算不冷)
//   localMemo     本地引擎签名 memo
//   scu           页面主组件渲染守卫(sCU/React.memo)
//   drawGuard     imperative 画布(d3/canvas)签名守卫+可见性重画
//   keepStale     刷新期不闪屏(旧盘保留+更新角标)

export const PERF_AXES = [
	'netCache', 'stepPrefetch', 'stepSelect', 'optionPrefetch', 'dataPrewarm',
	'localMemo', 'scu', 'drawGuard', 'keepStale',
];

export const VALID_VALUE = /^(done|existing|todo|na:.+)$/;

// ── 页面级(navigationPages + 抽屉三页) ──────────────────────────────────────
const PAGES = {
	astrochart: { kind: 'B', axes: {
		netCache: 'existing', stepPrefetch: 'existing', stepSelect: 'done', optionPrefetch: 'done:R4-B5 反转 R3 裁决——settle 后二值轴(zodiacal/southchart/tradition/simpleAsp)Hamming-1 变体走空闲组(组代作废+交互让路),R3 判弊的「开下拉即触真算」intent 形态已被规避(实证命中≈渲染);多值轴待组件登记值域',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'na:网络型主盘(chartMem 即其 memo)', scu: 'existing',
		drawGuard: 'existing', keepStale: 'existing',
	} },
	direction: { kind: 'B', axes: {
		netCache: 'existing', stepPrefetch: 'existing', stepSelect: 'done', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'na:网络型', scu: 'done', drawGuard: 'existing', keepStale: 'existing(d3 画布天然驻帧,新数据到才重画)',
	} },
	bazi: { kind: 'A', axes: {
		netCache: 'existing', stepPrefetch: 'existing', stepSelect: 'done', optionPrefetch: 'na:本地引擎即时(0.4ms)',
		dataPrewarm: 'na:chartFree 快车道已即时', localMemo: 'existing', scu: 'existing',
		drawGuard: 'na:非 imperative 画布', keepStale: 'existing',
	} },
	ziwei: { kind: 'B', axes: {
		netCache: 'existing', stepPrefetch: 'existing', stepSelect: 'done', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'existing', scu: 'existing', drawGuard: 'existing', keepStale: 'existing',
	} },
	guolao: { kind: 'B', axes: {
		netCache: 'existing', stepPrefetch: 'existing', stepSelect: 'done', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'existing', localMemo: 'na:网络型', scu: 'existing', drawGuard: 'existing', keepStale: 'existing',
	} },
	indiachart: { kind: 'B', axes: {
		netCache: 'existing', stepPrefetch: 'existing', stepSelect: 'done', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'na:网络型', scu: 'done', drawGuard: 'existing', keepStale: 'existing',
	} },
	auxchart: { kind: 'B', axes: {
		netCache: 'existing', stepPrefetch: 'existing', stepSelect: 'done:卜卦/择日/世俗三盘=DivinationChartShell 本地预取器±1±2+settle后±1预热(fields 自持,全局 handler 对其错键——用户实测「切步长第一下卡」坑修复);germanytech 等 store 面走全局', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'na:网络型', scu: 'done', drawGuard: 'existing',
		keepStale: 'na:聚合壳,loading 态由子技法自面(kentang 子面 Spin 包裹旧盘)',
	} },
	relativechart: { kind: 'B', axes: {
		netCache: 'existing', stepPrefetch: 'na:双盘无时间步进主轴', stepSelect: 'na:同左', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'na:网络型', scu: 'done', drawGuard: 'existing', keepStale: 'existing',
	} },
	shusuan: { kind: 'MIXED', axes: {
		netCache: 'done', stepPrefetch: 'done', stepSelect: 'done', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'existing', scu: 'existing', drawGuard: 'na:文本条文为主', keepStale: 'na:聚合壳,loading 态由子技法自面(kentang 子面 Spin 包裹旧盘)',
	} },
	mingother: { kind: 'MIXED', axes: {
		netCache: 'done', stepPrefetch: 'done', stepSelect: 'done:全局(/chart)+kinastro 本地 prefetchStepSelect(pan ±1 双向,buildPayload 单源)', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'existing', scu: 'done', drawGuard: 'na:声明式 React SVG', keepStale: 'na:聚合壳,loading 态由子技法自面(kentang 子面 Spin 包裹旧盘)',
	} },
	sanshiunited: { kind: 'MIXED', axes: {
		netCache: 'done', stepPrefetch: 'done', stepSelect: 'done:确认制起盘(步进只改草稿零请求,不存在步进冷卡;起盘一下由 kentangCache L1/L3 承接,三 pan 草稿预热为后续增强项)', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'na:三式聚合(子引擎各管)', scu: 'existing', drawGuard: 'na:声明式渲染',
		keepStale: 'existing',
	} },
	liureng: { kind: 'B', axes: {
		netCache: 'existing', stepPrefetch: 'existing', stepSelect: 'done:全局(/chart)+本地 prefetchStepSelect(gods ±1 双向,genGodsParams 单源)', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'done', localMemo: 'existing', scu: 'existing', drawGuard: 'existing', keepStale: 'existing(d3 画布天然驻帧,新数据到才重画)',
	} },
	dunjia: { kind: 'C', axes: {
		netCache: 'done', stepPrefetch: 'done', stepSelect: 'done:全局(/chart)+本地 prefetchStepSelect(pan ±1 双向,localFields 草稿为基,depth 语义复用 settle 链)', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'done', localMemo: 'na:后端 kentang 引擎', scu: 'existing', drawGuard: 'na:声明式 React SVG(零 d3)', keepStale: 'existing',
	} },
	guazhan: { kind: 'A', axes: {
		netCache: 'existing', stepPrefetch: 'na:随机摇卦冻结(仅时间卦随时间,本地即时)', stepSelect: 'na:同左',
		optionPrefetch: 'na:本地引擎即时', dataPrewarm: 'na:起卦一次性', localMemo: 'existing', scu: 'existing',
		drawGuard: 'existing', keepStale: 'na:本地即时',
	} },
	taiyi: { kind: 'C', axes: {
		netCache: 'done', stepPrefetch: 'done', stepSelect: 'done', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'na:后端 kentang 引擎', scu: 'existing', drawGuard: 'existing', keepStale: 'existing',
	} },
	jieqichart: { kind: 'B', axes: {
		netCache: 'existing', stepPrefetch: 'existing', stepSelect: 'na:年选择器无步长档(onlyYear 无步进)', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'na:网络型', scu: 'done', drawGuard: 'existing', keepStale: 'existing',
	} },
	fengshui: { kind: 'A', axes: {
		netCache: 'na:本地理气引擎', stepPrefetch: 'na:无时间步进主轴(择日子面另计)', stepSelect: 'na:同左',
		optionPrefetch: 'na:本地即时', dataPrewarm: 'na:本地即时', localMemo: 'existing', scu: 'done',
		drawGuard: 'existing', keepStale: 'na:本地即时',
	} },
	// 塔罗 2026-08-15 升「卜」一级(性能语义自 cnyibu 聚合承袭:纯前端抽牌引擎,零后端排盘)。
	tarot: { kind: 'A', axes: {
		netCache: 'na:纯前端抽牌引擎(种子 RNG),零后端排盘请求', stepPrefetch: 'na:无时间步进主轴(种子模式手动抽)', stepSelect: 'na:同左',
		optionPrefetch: 'na:本地即时(牌组/牌阵切换纯前端)', dataPrewarm: 'na:本地即时', localMemo: 'existing', scu: 'done',
		drawGuard: 'na:声明式 React 渲染(无命令式画布)', keepStale: 'na:本地即时;抽牌「起出即冻结」无旧盘等待态',
	} },
	cnyibu: { kind: 'MIXED', axes: {
		netCache: 'done', stepPrefetch: 'done', stepSelect: 'done:全局(/chart)+jinkou 本地 prefetchStepSelect(gods→pan ±1 双向,经内嵌 LiuRengInput onStepSelect 透传)', optionPrefetch: 'na:已算沉淀(L1/L2/L3/paramhash)秒回+未命中路径最短;计算型后端投机变体预取判弊>利(开下拉即触真算),有据判不做',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'existing', scu: 'done', drawGuard: 'na:声明式 React SVG(金口/六壬画布各自已有守卫)', keepStale: 'na:聚合壳,loading 态由子技法自面(kentang 子面 Spin 包裹旧盘)',
	} },
	aianalysis: { kind: 'TOOL', axes: {
		netCache: 'na:SSE 流式(禁缓存)', stepPrefetch: 'na:AI 会话页', stepSelect: 'na:AI 会话页',
		optionPrefetch: 'na:AI 会话页', dataPrewarm: 'na:挂载按需', localMemo: 'na:非引擎页', scu: 'existing',
		drawGuard: 'na:非画布页', keepStale: 'na:会话流',
	} },
	planetarium: { kind: 'TOOL', axes: {
		netCache: 'na:实时状态端点(NoCache 哨兵[71])', stepPrefetch: 'na:实时漫游', stepSelect: 'na:实时漫游',
		optionPrefetch: 'na:实时漫游', dataPrewarm: 'na:实时漫游', localMemo: 'na:babylon 场景',
		scu: 'existing', drawGuard: 'na:babylon 自管增量', keepStale: 'na:实时渲染',
	} },
	calendar: { kind: 'A', axes: {
		netCache: 'existing', stepPrefetch: 'na:整月翻页本地缓存(localCalcCache+IDB)', stepSelect: 'na:同左',
		optionPrefetch: 'na:本地即时', dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'existing', scu: 'done',
		drawGuard: 'na:声明式网格', keepStale: 'existing',
	} },
	cntradition: { kind: 'A', axes: {
		netCache: 'na:静态参考内容', stepPrefetch: 'na:参考页', stepSelect: 'na:参考页', optionPrefetch: 'na:参考页',
		dataPrewarm: 'na:参考页', localMemo: 'na:静态', scu: 'done', drawGuard: 'na:静态', keepStale: 'na:静态',
	} },
	xuanshi: { kind: 'C', axes: {
		netCache: 'done', stepPrefetch: 'na:朝代/列传浏览非时间步进', stepSelect: 'na:同左', optionPrefetch: 'na:玄学史零动红线',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'na:后端 SQLite', scu: 'na:玄学史零动红线,判不动', drawGuard: 'existing', keepStale: 'na:浏览页(玄学史零动红线)',
	} },
	astrochart3D: { kind: 'B', axes: {
		netCache: 'existing', stepPrefetch: 'existing', stepSelect: 'done', optionPrefetch: 'na:3D 补间已消重建',
		dataPrewarm: 'na:进页即取+keep-stale 可见+全层缓存承接;预挂载预热需复刻实例构参(坑45 漂移类)判不做,有纯函数缝者(七政/六壬/奇门)已做', localMemo: 'na:three 场景', scu: 'existing', drawGuard: 'existing(onDemand/morph)',
		keepStale: 'existing',
	} },
	astrodata: { kind: 'TOOL', axes: {
		netCache: 'existing', stepPrefetch: 'na:数据库检索页', stepSelect: 'na:同左', optionPrefetch: 'na:检索页',
		dataPrewarm: 'na:检索按需', localMemo: 'na:非引擎页', scu: 'done', drawGuard: 'na:列表页', keepStale: 'existing',
	} },
	dianji: { kind: 'TOOL', axes: {
		netCache: 'done', stepPrefetch: 'na:书库阅读页', stepSelect: 'na:同左', optionPrefetch: 'na:阅读页',
		dataPrewarm: 'na:进页才取书目,正文按卷取', localMemo: 'na:非引擎页', scu: 'na:函数组件按视图渲染', drawGuard: 'na:无盘面', keepStale: 'na:书目与正文不变,按参数记住',
	} },
	verify: { kind: 'TOOL', axes: {
		netCache: 'na:起盘走 AI 工具运行时(各技法自带缓存)', stepPrefetch: 'na:命题检验页', stepSelect: 'na:同左', optionPrefetch: 'na:检验页',
		dataPrewarm: 'na:点运行才起盘', localMemo: 'na:非引擎页', scu: 'na:函数组件', drawGuard: 'na:无盘面', keepStale: 'na:结果存断语库,显式运行才更新',
	} },
	zeri: { kind: 'TOOL', axes: {
		netCache: 'done:electionscan 走 cachedKentangFetch 三层(确定性扫描,按月段天然命中);奇门找局=纯本地引擎零 HTTP,无网络轴', stepPrefetch: 'existing:DivinationChartShell 本地预取器(fields 自持,同辅盘三盘)', stepSelect: 'existing:同左', optionPrefetch: 'na:征象扫描属重计算,投机预取判弊>利',
		dataPrewarm: 'na:进页即可用,扫描按需触发', localMemo: 'na:网络型(奇门找局分块让主线程+命中/跨度双上限)', scu: 'existing:壳层 wrapperPropsEqual', drawGuard: 'existing', keepStale: 'na:扫描结果显式触发,无陈旧窗口',
	} },
};

// ── kentang 后端模块级(C 型;page=宿主页) ────────────────────────────────────
// 缓存策略:deterministic=同 body 同结果 → 可缓存可预取;
//          seedInBody=body 含用户随机种子 → 可缓存(同 body 仍确定)但【绝不预取】;
//          browse=浏览检索型 → 可缓存,无步进语义。
const KENTANG_MODULES = {
	qimen:           { page: 'dunjia',   policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	taiyi:           { page: 'taiyi',    policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	jinkou:          { page: 'cnyibu',   policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	wangji:          { page: 'cnyibu',   policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	wuzhao:          { page: 'cnyibu',   policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },   // 随机诸式请求体带 castSeed → 同体确定
	taixuan:         { page: 'cnyibu',   policy: 'seedInBody',    axes: { netCache: 'done', stepPrefetch: 'na:蓍法种子在体(服务端 random.seed(body.seed),同 body 确定可缓存;预取恐钉死起课,禁)' } },
	jingjue:         { page: 'cnyibu',   policy: 'seedInBody',    axes: { netCache: 'done', stepPrefetch: 'na:揲蓍种子在体(同上,可缓存不可预取)' } },
	shenyishu:       { page: 'cnyibu',   policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	geomancy:        { page: 'cnyibu',   policy: 'seedInBody',    axes: { netCache: 'done', stepPrefetch: 'na:随机成卦冻结,绝不预取' } },
	xuanshi:         { page: 'xuanshi',  policy: 'browse',        axes: { netCache: 'done', stepPrefetch: 'na:浏览型无步进' } },
	dianji:          { page: 'dianji',   policy: 'browse',        axes: { netCache: 'done', stepPrefetch: 'na:浏览型无步进' } },   // 典籍书库:书目 / 分卷正文按参数记住,检索每次现查
	shaozi:          { page: 'shusuan',  policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	tieban:          { page: 'shusuan',  policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	fendjing:        { page: 'shusuan',  policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	beiji:           { page: 'shusuan',  policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	nanji:           { page: 'shusuan',  policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	chunzi:          { page: 'shusuan',  policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	xianqin:         { page: 'mingother', policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	cetian:          { page: 'mingother', policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	qizhengkin:      { page: 'mingother', policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'done' } },
	qizhengelection: { page: 'auxchart', policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'na:择日区间扫描型,无步进主轴' } },
	electionscan:    { page: 'zeri', policy: 'deterministic', axes: { netCache: 'done', stepPrefetch: 'na:征象搜索区间扫描型,无步进主轴' } },
};

// ── 子技法级(R5 T9:R3 之后新增 / 细分的技法都进矩阵;真源 = 各聚合页的子页签 / 模块 / rail / TabPane 登记表)──────
// 行键 = 宿主页/子键(与死开关审计器 PAGES 的 page 标签同构);轴取值缺省**继承**某一页面级行(inherit),
// 只在子技法的性质与宿主不同处显式覆盖(axes);后端由 kentang 模块承载的子技法用 module 回链 KENTANG_MODULES 行。
// 哨兵(perfCoverage.test.js):真源 ↔ 本表 双向零缺零多、inherit 目标与 module 目标必须存在、覆盖值合法、零 todo。
// 继承依据:择日十技法 / 数算 rail / 其他技法页签 = 内嵌各技法自身的盘与引擎(Z0–Z9 战役:择日八技法 = 内嵌技法盘),
// 性能资产随内嵌组件一起继承;差异只在「输入面」(确认制起盘 / 随机冻结 / 上传驱动),逐行注明。
const SUBTECHNIQUES = {
	// 择日(ZERI_SUBTABS)
	'zeri/tianxing':    { inherit: 'zeri' },
	'zeri/qimenzeri':   { inherit: 'dunjia', axes: { stepPrefetch: 'na:择日内嵌奇门=确认制起盘(步进只改草稿零请求)', stepSelect: 'na:同左', dataPrewarm: 'na:确认制起盘,起盘一下由 kentangCache L1/L3 承接' } },
	'zeri/huanglizeri': { inherit: 'calendar' },
	'zeri/bazizeri':    { inherit: 'bazi' },
	'zeri/taiyizeri':   { inherit: 'taiyi', axes: { stepPrefetch: 'na:择日内嵌太乙=确认制起盘(步进只改草稿零请求)', stepSelect: 'na:同左' } },
	'zeri/ziweizeri':   { inherit: 'ziwei' },
	'zeri/liurengzeri': { inherit: 'liureng', axes: { stepPrefetch: 'na:择日内嵌六壬=确认制起课(步进只改草稿零请求)', stepSelect: 'na:同左', dataPrewarm: 'na:确认制起课' } },
	'zeri/sanshizeri':  { inherit: 'sanshiunited' },
	'zeri/qizhengzeri': { inherit: 'guolao' },
	'zeri/indiazeri':   { inherit: 'indiachart' },
	// 卜·其他(CNYIBU_SUBTABS)
	'cnyibu/suzhan':     { inherit: 'cnyibu', axes: { netCache: 'existing', localMemo: 'na:网络型(宿占走 /chart 家族)' } },
	'cnyibu/jinkou':     { inherit: 'cnyibu', module: 'jinkou' },
	'cnyibu/tongshefa':  { inherit: 'cnyibu', axes: { netCache: 'na:纯本地统摄法引擎', stepPrefetch: 'na:无时间步进主轴', stepSelect: 'na:同左', drawGuard: 'na:声明式 React' } },
	'cnyibu/huangji':    { inherit: 'cnyibu', module: 'wangji' },
	'cnyibu/wuzhao':     { inherit: 'cnyibu', module: 'wuzhao' },
	'cnyibu/taixuan':    { inherit: 'cnyibu', module: 'taixuan', axes: { stepPrefetch: 'na:蓍法种子在体,预取恐钉死起课,禁', stepSelect: 'na:同左' } },
	'cnyibu/jingjue':    { inherit: 'cnyibu', module: 'jingjue', axes: { stepPrefetch: 'na:揲蓍种子在体,可缓存不可预取', stepSelect: 'na:同左' } },
	'cnyibu/shenyishu':  { inherit: 'cnyibu', module: 'shenyishu' },
	'cnyibu/geomancy':   { inherit: 'cnyibu', module: 'geomancy', axes: { stepPrefetch: 'na:随机成卦冻结,绝不预取', stepSelect: 'na:同左' } },
	'cnyibu/guice':      { inherit: 'guazhan', axes: { localMemo: 'existing', scu: 'done' } },
	'cnyibu/xiaoliuren': { inherit: 'guazhan', axes: { stepPrefetch: 'na:时间起课本地即时', stepSelect: 'na:同左' } },
	'cnyibu/xiaochengtu': { inherit: 'guazhan' },
	'cnyibu/feigong':    { inherit: 'guazhan', axes: { stepPrefetch: 'na:定局本地即时', stepSelect: 'na:同左' } },
	'cnyibu/lingqi':     { inherit: 'guazhan', axes: { stepPrefetch: 'na:掷棋随机冻结,绝不预取', stepSelect: 'na:同左' } },
	// 辅盘(AUX_SUBTABS)
	'auxchart/germanytech': { inherit: 'auxchart', axes: { drawGuard: 'existing(90° 中点盘 canvas 签名守卫)' } },
	'auxchart/hellenastro': { inherit: 'auxchart' },
	'auxchart/dwadasamsa':  { inherit: 'auxchart' },
	'auxchart/locastro':    { inherit: 'auxchart', axes: { drawGuard: 'existing(地图图层自管增量)', stepPrefetch: 'na:地图型无时间步进主轴', stepSelect: 'na:同左' } },
	'auxchart/relocation':  { inherit: 'auxchart' },
	'auxchart/harmonic':    { inherit: 'auxchart', axes: { stepPrefetch: 'na:调波盘=确认制「计算调波盘」', stepSelect: 'na:同左' } },
	'auxchart/draconic':    { inherit: 'auxchart' },
	'auxchart/transformchart': { inherit: 'auxchart' },
	'auxchart/zodiacsystems': { inherit: 'auxchart' },
	'auxchart/otherbu':     { inherit: 'auxchart', axes: { netCache: 'na:骰子随机起卦冻结', stepPrefetch: 'na:随机冻结,绝不预取', stepSelect: 'na:同左', dataPrewarm: 'na:随机冻结' } },
	'auxchart/horary':      { inherit: 'auxchart', axes: { stepPrefetch: 'na:卜卦盘=确认制「重算星盘」', stepSelect: 'na:同左' } },
	'auxchart/election':    { inherit: 'auxchart', module: 'qizhengelection', axes: { stepPrefetch: 'na:择日区间扫描型,无步进主轴', stepSelect: 'na:同左' } },
	'auxchart/mundane':     { inherit: 'auxchart' },
	'auxchart/babylon':     { inherit: 'auxchart' },
	// 命·传统(CNTRADITION_SUBTABS)
	'cntradition/guasym':     { inherit: 'cntradition' },
	'cntradition/cuangong12': { inherit: 'cntradition' },
	'cntradition/pithy':      { inherit: 'cntradition' },
	// 其他技法(MING_OTHER_TECHNIQUE_TABS)
	'mingother/cetian':      { inherit: 'mingother', module: 'cetian' },
	'mingother/xianqin':     { inherit: 'mingother', module: 'xianqin' },
	'mingother/zhufang':     { inherit: 'mingother', axes: { netCache: 'na:人类图 / 灵名每次按出生资料直算', stepPrefetch: 'na:无步进', stepSelect: 'na:无步进', localMemo: 'na:本地即时' } },
	'mingother/dongya':      { inherit: 'mingother', axes: { netCache: 'na:纯本地东亚诸术', stepPrefetch: 'na:本地即时', stepSelect: 'na:本地即时', localMemo: 'na:本地即时' } },
	'mingother/yizhangjing': { inherit: 'mingother', axes: { netCache: 'na:纯本地一掌经引擎', stepPrefetch: 'na:本地即时', stepSelect: 'na:本地即时', localMemo: 'existing' } },
	// 数算 rail(KinAstroMain.renderTechniqueRail shusuan)
	'shusuan/shaozi':     { inherit: 'shusuan', module: 'shaozi' },
	'shusuan/tieban':     { inherit: 'shusuan', module: 'tieban' },
	'shusuan/fendjing':   { inherit: 'shusuan', module: 'fendjing' },
	'shusuan/beiji':      { inherit: 'shusuan', module: 'beiji' },
	'shusuan/nanji':      { inherit: 'shusuan', module: 'nanji' },
	'shusuan/chunzi':     { inherit: 'shusuan', module: 'chunzi' },
	'shusuan/canping':    { inherit: 'shusuan', module: 'shaozi' },
	'shusuan/heluo':      { inherit: 'shusuan', axes: { netCache: 'na:纯本地河洛理数引擎', stepPrefetch: 'na:本地即时', stepSelect: 'na:本地即时', localMemo: 'existing' } },
	'shusuan/zhengchuan': { inherit: 'shusuan', axes: { netCache: 'na:古籍条文(静态)', stepPrefetch: 'na:参考文本', stepSelect: 'na:参考文本', localMemo: 'na:静态' } },
	// 玄学史左栏子页(xuanshiState.XUANSHI_SUBPAGES;零动红线,全部继承)
	'xuanshi/overview': { inherit: 'xuanshi' }, 'xuanshi/events': { inherit: 'xuanshi' }, 'xuanshi/celestial': { inherit: 'xuanshi' },
	'xuanshi/micro': { inherit: 'xuanshi' }, 'xuanshi/figures': { inherit: 'xuanshi' }, 'xuanshi/map': { inherit: 'xuanshi' },
	'xuanshi/persons': { inherit: 'xuanshi' }, 'xuanshi/stories': { inherit: 'xuanshi' }, 'xuanshi/timeline': { inherit: 'xuanshi' },
	'xuanshi/encyclopedia': { inherit: 'xuanshi' }, 'xuanshi/search': { inherit: 'xuanshi' }, 'xuanshi/desk': { inherit: 'xuanshi' },
	// 黄历页签(CalendarMain TabPane)
	'calendar/nongli': { inherit: 'calendar' }, 'calendar/huangli': { inherit: 'calendar' }, 'calendar/tongshu': { inherit: 'calendar' }, 'calendar/rizi': { inherit: 'calendar' },
};

/** 子技法行(解析继承后的九轴;origin 记每轴来源:inherit:<页> / override)。 */
export function getPerfCoverageSubtechniques(){
	const out = {};
	Object.keys(SUBTECHNIQUES).forEach((id)=>{
		const row = SUBTECHNIQUES[id];
		const base = PAGES[row.inherit] || null;
		const axes = {};
		const origin = {};
		PERF_AXES.forEach((ax)=>{
			if(row.axes && Object.prototype.hasOwnProperty.call(row.axes, ax)){ axes[ax] = row.axes[ax]; origin[ax] = 'override'; }
			else if(base){ axes[ax] = base.axes[ax]; origin[ax] = `inherit:${row.inherit}`; }
			else { axes[ax] = 'todo'; origin[ax] = 'missing-inherit'; }
		});
		out[id] = { inherit: row.inherit, module: row.module || null, axes, origin };
	});
	return out;
}

export function getPerfCoveragePages(){
	return PAGES;
}

export function getPerfCoverageKentang(){
	return KENTANG_MODULES;
}

/** 收口计数器:全矩阵 todo 数(R3 收口=0;preflight 哨兵与测试共用)。 */
export function countPerfTodos(){
	let n = 0;
	Object.values(PAGES).forEach((row)=>{
		Object.values(row.axes).forEach((v)=>{ if(String(v).startsWith('todo')){ n += 1; } });
	});
	Object.values(KENTANG_MODULES).forEach((row)=>{
		Object.values(row.axes).forEach((v)=>{ if(String(v).startsWith('todo')){ n += 1; } });
	});
	Object.values(getPerfCoverageSubtechniques()).forEach((row)=>{
		Object.values(row.axes).forEach((v)=>{ if(String(v).startsWith('todo')){ n += 1; } });
	});
	return n;
}
