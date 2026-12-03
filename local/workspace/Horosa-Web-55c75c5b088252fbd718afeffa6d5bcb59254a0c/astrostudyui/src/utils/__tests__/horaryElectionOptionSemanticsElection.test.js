// 择日盘:挂载齿轮(流派口径 ep_<键> / 西方流派 / 用事类型 / 事类专项 / 危象日 / 本命合参)与页面「流派口径」各档的语义证据。
//   ① 齿轮档位表 = 页面流派口径表(ELECTION_PARAM_SPEC);每档走 AI 挂载重算真链路到 runElection,
//      引擎解出的有效口径(report.calibre.eff)恰等于页面同档(resolveElectionParams(流派, 全局层, { 键: 页面值 }));
//   ② 空档「随流派（默认）」= 该派绑定值 / 内建缺省,存档手改项被撤掉;
//   ③ 西方流派 / 用事类型 / 事类专项 / 危象日 / 本命合参:引擎输出恰是标签所说(按定义手算的期望);
//   ④ 页面口径金标:容许度三档(光半径表)、用星集、28 宿实星锚、婚姻点 / 爱欲必然点公式、ZR 释放点、燃烧限同座。
// 排盘接口换成固定盘(手工构造的真形状,electionFixture);危象日 / 本命盘的取盘按请求日期回不同的盘。
jest.mock('../../services/astro', ()=>({
	__esModule: true,
	fetchChart: jest.fn(async (values)=>({ Result: global.__electionOptSemChart(values) })),
}));
jest.mock('../aiAnalysisSources', ()=>({
	...jest.requireActual('../aiAnalysisSources'),
	findAnalysisSourceById: jest.fn((cid)=>(global.__electionOptSemNatal[cid] || null)),
}));
jest.mock('../../divination/election/electionEngine', ()=>{
	const actual = jest.requireActual('../../divination/election/electionEngine');
	return {
		...actual,
		runElection: jest.fn((result, topicId, natalFacts, mundaneSet, opts)=>{
			const out = actual.runElection(result, topicId, natalFacts, mundaneSet, opts);
			global.__electionOptSemCalls.push({ topicId, opts, out, natalFacts });
			return out;
		}),
	};
});

const { getTechniqueSettingsSchema, effectiveMountBaseline, adjustedMountBaseline, pruneOptionsToNonDefault, mergeOptionsIntoPayload } = require('../techniqueMountSettings');
const { regenerateCaseTechniqueSnapshot } = require('../aiAnalysisContext/regenCase');
const { ELECTION_PARAM_SPEC, resolveElectionParams } = require('../../divination/election/electionParams');
const { WEST_SCHOOLS, WEST_SCHOOL_ORDER, schoolOf } = require('../../divination/election/westernSchools');
const { runElection } = jest.requireActual('../../divination/election/electionEngine');
const { buildFacts } = require('../../divination/engine/chartFacts');
const { TOPIC_MASTER } = require('../../divination/data/topicMaster');
const { SIGNS, SIGN_ORDER } = require('../../divination/data/signs');
const { pairOrb } = require('../../divination/data/aspects');
const { horaryJudgeOpts, SCHOOL_JUDGE_DIFF, HORARY_SCHOOL_ORDER } = require('../../divination/horary/horarySchools');
const { judgeLayerOverrides } = require('../judgeLayerOverrides');
const { buildMockResult } = require('../../divination/election/__tests__/electionFixture');
const fetchChart = require('../../services/astro').fetchChart;

const clone = (x)=>JSON.parse(JSON.stringify(x));
const objOf = (r, id)=>r.chart.objects.find((o)=>o.id === id);
const signName = (lon)=>SIGN_ORDER[Math.floor((((lon % 360) + 360) % 360) / 30)];
const moveTo = (r, id, lon, extra)=>{ const s = signName(lon); Object.assign(objOf(r, id), { lon, sign: s.charAt(0).toUpperCase() + s.slice(1), signlon: lon % 30, ...(extra || {}) }); };
// 缺省取盘:固定盘;测试可改 global.__electionOptSemChart 按请求回不同盘
const defaultChart = ()=>buildMockResult();
global.__electionOptSemChart = defaultChart;
global.__electionOptSemCalls = [];
global.__electionOptSemNatal = {};

const caseRecord = (payload)=>({ cid: 'e1', divTime: '2025-03-15 10:30:00', zone: '+08:00', lon: '116e24', lat: '39n54', payload: JSON.stringify(payload) });
async function viaGear(stored, gear){
	const rec = caseRecord(stored);
	const base = effectiveMountBaseline('election', rec);
	const pruned = pruneOptionsToNonDefault('election', gear, adjustedMountBaseline('election', gear, base));
	const merged = mergeOptionsIntoPayload(stored, 'election', pruned);
	global.__electionOptSemCalls.length = 0;
	fetchChart.mockClear();
	const text = await regenerateCaseTechniqueSnapshot({ ...rec, payload: JSON.stringify(merged) }, 'election', merged);
	const call = global.__electionOptSemCalls[global.__electionOptSemCalls.length - 1];
	return { text, call, out: call && call.out, eff: call && call.out && call.out.calibre.eff, requests: fetchChart.mock.calls.map((c)=>c[0]), pruned };
}
beforeEach(()=>{ window.localStorage.clear(); global.__electionOptSemChart = defaultChart; global.__electionOptSemNatal = {}; });

const gearField = (name)=>getTechniqueSettingsSchema('election').fields.find((f)=>f.name === name);
// 界系 / 空亡口径两键另有专门的证据,不在此列
const OWN_SPECS = ELECTION_PARAM_SPEC.filter((sp)=>sp.key !== 'termsVariant' && sp.key !== 'vocMode');

describe('择日齿轮流派口径:档位表 = 页面流派口径表', ()=>{
	test('ep_ 字段集合 = 页面流派口径键集合', ()=>{
		const names = getTechniqueSettingsSchema('election').fields.map((f)=>f.name).filter((n)=>n.indexOf('ep_') === 0).sort();
		expect(names).toEqual(ELECTION_PARAM_SPEC.map((sp)=>'ep_' + sp.key).sort());
	});
	test.each(OWN_SPECS.map((sp)=>[sp.key, sp]))('ep_%s 档位与标签逐一等于页面表,另加空档「随流派（默认）」', (key, sp)=>{
		const f = gearField('ep_' + key);
		expect(f.label).toBe(`口径·${sp.label}`);
		expect(f.options[0]).toEqual({ value: '', label: '随流派（默认）' });
		expect(f.options.slice(1).map((o)=>[o.value, o.label])).toEqual(sp.options.map((o)=>[o.value, o.label]));
	});
});

describe('择日齿轮流派口径:每档经挂载重算到引擎的有效口径 = 页面同档', ()=>{
	const cases = [];
	OWN_SPECS.forEach((sp)=>sp.options.forEach((o)=>cases.push([sp.key, o.value, sp])));
	test.each(cases)('齿轮档等于页面档 ep_%s = %s', async (key, pv, sp)=>{
		const alt = sp.options.map((o)=>o.value).find((v)=>v !== pv);
		for(const ws of ['modern_main', 'renaissance']){
			const stored = { extra: { westSchool: ws, electionParams: { [key]: alt } }, topicId: 'marriage' };
			const { eff, call } = await viaGear(stored, { ['ep_' + key]: pv });
			expect(call.opts.electionParams[key]).toBe(pv);
			expect(eff[key]).toBe(pv);
			// 页面(ElectionJudgment):流派 + 全局层 + 流派口径面板该项 = pv
			expect(eff).toEqual(resolveElectionParams(ws, judgeLayerOverrides(), { [key]: pv }));
		}
	});
});

describe('择日齿轮流派口径:空档「随流派（默认）」= 该派绑定值 / 内建缺省', ()=>{
	// 法达夜生交点位:引擎内建缺省已与参数表「默认」档同为原序(交点缀七曜末),一并逐派核
	const BLANK_SPECS = OWN_SPECS;
	test.each(BLANK_SPECS.map((sp)=>[sp.key, sp]))('随流派空档 ep_%s:五派各取本派值', async (key, sp)=>{
		for(const ws of WEST_SCHOOL_ORDER){
			const bound = Object.prototype.hasOwnProperty.call(WEST_SCHOOLS[ws].calibre || {}, key);
			const want = bound ? WEST_SCHOOLS[ws].calibre[key] : sp.default;
			const alt = sp.options.map((o)=>o.value).find((v)=>v !== want);
			const stored = { extra: { westSchool: ws, electionParams: { [key]: alt } }, topicId: 'marriage' };
			const { eff } = await viaGear(stored, { ['ep_' + key]: '' });
			expect([ws, eff.schoolId, eff[key]]).toEqual([ws, ws, want]);
			expect(eff).toEqual(resolveElectionParams(ws, judgeLayerOverrides(), null));
			const untouched = await viaGear(stored, {});
			expect(untouched.eff[key]).toBe(alt);
		}
	});
});

describe('择日齿轮西方流派五档:派名 = 引擎派表,有效口径与排盘宫制恰为该派', ()=>{
	const HSYS_CN = { 0: '整宫制', 1: 'Alcabitius', 2: 'Regiomontanus' };
	test('齿轮五档 = 引擎派表顺序与派名', ()=>{
		expect(gearField('westSchool').options.map((o)=>[o.value, o.label])).toEqual(WEST_SCHOOL_ORDER.map((id)=>[id, WEST_SCHOOLS[id].cn]));
	});
	test.each(WEST_SCHOOL_ORDER.map((id)=>[id, WEST_SCHOOLS[id].cn]))('西方流派档 %s(%s)', async (id)=>{
		const from = id === 'modern_main' ? 'hellenistic' : 'modern_main';
		const stored = { extra: { westSchool: from }, topicId: 'marriage', settings: { hsys: 3 } };
		const { out, eff, requests } = await viaGear(stored, { westSchool: id });
		expect(out.westSchool).toEqual({ id, cn: WEST_SCHOOLS[id].cn });
		expect(eff).toEqual(resolveElectionParams(id, judgeLayerOverrides(), null));
		const sc = schoolOf(id);
		// 派表绑定的口径全数到引擎
		Object.keys(sc.calibre).forEach((k)=>expect([id, k, eff[k]]).toEqual([id, k, sc.calibre[k]]));
		if(sc.hsys === null){
			// 现代主流:不联动宫制(存档 Placidus 原样)、不绑定任何口径、三王星全权重
			expect(Number(requests[0].hsys)).toBe(3);
			expect(sc.calibre).toEqual({});
			expect(sc.modernPlanets).toBe('full');
		}else{
			expect(Number(requests[0].hsys)).toBe(sc.hsys);
			expect(sc.desc).toContain(HSYS_CN[sc.hsys]);
			expect(sc.modernPlanets).toBe('annotate');   // 古典诸派:三王星仅注记
		}
	});
});

describe('择日齿轮用事类型:档 = 择日页同一张表,引擎载入同名用事的规则包', ()=>{
	const { ELECTION_TOPICS } = require('../../components/election/ElectionMain');
	// 原先六个「A / B」合并档(后半是另一套规则的用事)已拆开,各档各跑本用事的规则包:这里不再有豁免
	const MERGED = [];
	// 月空在 must_avoid 里的两种登记写法(规则包代码 / 红线 id):都出「月不空亡」判据行,都一票否决
	const VOC_CODES = ['moon_voc', 'moon_void_of_course'];
	const stripParen = (s)=>`${s}`.replace(/[（(][^)）]*[)）]/g, '');
	test('齿轮三十三档 = 择日页用事表;每档都是一个引擎用事(没有把两个用事并成一档的)', ()=>{
		expect(gearField('topicId').options).toEqual(ELECTION_TOPICS);
		expect(ELECTION_TOPICS.length).toBe(33);
		ELECTION_TOPICS.forEach((t)=>expect([t.value, !!TOPIC_MASTER[t.value]]).toEqual([t.value, true]));
		['deliver_car', 'application', 'quit_habit', 'job_hunt', 'inauguration', 'altar', 'ritual'].forEach((v)=>expect(ELECTION_TOPICS.map((t)=>t.value)).toContain(v));
	});
	test('每个用事都有月宿速查映射(拆档 / 新增用事时漏了就退到通则分支,只剩「本宿性凶」一条)', ()=>{
		const { TOPIC_MANSION_MAP } = require('../../divination/data/lunarMansions');
		expect(ELECTION_TOPICS.map((t)=>t.value).filter((v)=>!TOPIC_MANSION_MAP[v])).toEqual([]);
		// 拆开的用事照原先所属的那一档取同一组(交车随购车、申请随登记、戒烟随节食、安香 / 法会随祈福)
		[['deliver_car', 'buy_car'], ['application', 'registration'], ['quit_habit', 'diet'], ['altar', 'blessing'], ['ritual', 'blessing'], ['medication', 'surgery']]
			.forEach(([a, b])=>expect([a, TOPIC_MANSION_MAP[a]]).toEqual([a, TOPIC_MANSION_MAP[b]]));
	});
	test.each(ELECTION_TOPICS.filter((t)=>MERGED.indexOf(t.value) < 0).map((t)=>[t.value, t.label]))('用事类型 %s「%s」', async (topic, label)=>{
		const stored = { extra: { westSchool: 'modern_main' }, topicId: topic === 'marriage' ? 'business' : 'marriage' };
		const { call, out } = await viaGear(stored, { topicId: topic });
		expect(call.topicId).toBe(topic);
		expect(out.topic.topic_id).toBe(topic);
		const own = stripParen(TOPIC_MASTER[topic].cn).split('/');
		const segs = stripParen(`${label}`).replace(/\s/g, '').split('/');
		expect(own).toContain(segs[0]);   // 标签首名 = 引擎用事名
		// 标签里每个名目都不是别的引擎用事的名字(否则选它算的是另一套规则)
		segs.forEach((s)=>Object.values(TOPIC_MASTER).filter((t)=>t.topic_id !== topic).forEach((t)=>expect([topic, s, stripParen(t.cn).split('/').includes(s)]).toEqual([topic, s, false])));
		// 判据清单出自该用事的规则包;包里有判据时清单不得为空(只看「是子集」时,空清单也能过)。
		// 月空不论登记成哪种写法都出「月不空亡」一行(作用另有整盘否决,下一条证)
		const codes = (TOPIC_MASTER[topic].must_have || []).concat(TOPIC_MASTER[topic].must_avoid || []);
		const items = out.topicPack.items;
		items.forEach((it)=>expect(codes).toContain(it.code));
		if(codes.length){ expect([topic, items.length > 0]).toEqual([topic, true]); }
		else{ expect([topic, items]).toEqual([topic, []]); }
		if(codes.some((c)=>VOC_CODES.indexOf(c) >= 0)){ expect([topic, items.filter((it)=>it.label === '月不空亡').length]).toEqual([topic, 1]); }
	});
	test('登记了「月空」的用事(两种写法任一):月空(critical)时一票否决;没登记的用事同分同旗不否决(否决真随用事走)', ()=>{
		const { scoreReport, WEIGHTS } = require('../../divination/election/scoring');
		const all = ELECTION_TOPICS.map((t)=>t.value).filter((t)=>MERGED.indexOf(t) < 0 && TOPIC_MASTER[t]);
		const regs = (t)=>(TOPIC_MASTER[t].must_avoid || []).filter((c)=>VOC_CODES.indexOf(c) >= 0);
		const withVoc = all.filter((t)=>regs(t).length > 0);
		const noVoc = all.filter((t)=>regs(t).length === 0);
		// 两种写法都真在表里出现(否则归一无从验证),且各自一票否决
		VOC_CODES.forEach((c)=>expect([c, withVoc.some((t)=>regs(t).indexOf(c) >= 0)]).toEqual([c, true]));
		expect(noVoc.length).toBeGreaterThan(0);
		// 各模块都 90 分、只挂一面「月空」critical:分数本身远在「不宜」线(44)之上,判不宜只能是一票否决
		const sections = Object.keys(WEIGHTS).map((key)=>({ key, score: 90 }));
		const flags = [{ id: 'moon_void_of_course', severity: 'critical' }];
		const grade = (t)=>scoreReport(sections, flags, null, TOPIC_MASTER[t]).grade;
		expect(scoreReport(sections, flags, null, null).score).toBeGreaterThanOrEqual(44);
		withVoc.forEach((t)=>expect([t, grade(t)]).toEqual([t, 'disqualified']));
		noVoc.forEach((t)=>expect([t, grade(t) !== 'disqualified']).toEqual([t, true]));
	});
});

describe('择日齿轮事类专项:买卖方向 / 护符主星 / 手术部位 / 部位延及对宫', ()=>{
	const withChart = (fn)=>{ global.__electionOptSemChart = ()=>{ const r = buildMockResult(); fn(r); return r; }; };
	const item = (out, code)=>out.topicPack.items.find((x)=>x.code === code);
	test.each([['', '不指定（通用判据）'], ['sell', '售出'], ['buy', '购入']])('买卖方向 %s(%s):售 = 1 宫主须强于 7 宫主;购 = 7 宫主须强', async (side)=>{
		// 上升白羊:1 宫主火星、7 宫主金星。盘 A 火星入庙(+5)金星落陷(−5);盘 B 反过来
		const run = async (marsDig, venusDig)=>{
			withChart((r)=>{ objOf(r, 'Mars').selfDignity = marsDig; objOf(r, 'Venus').selfDignity = venusDig; });
			const { out, call } = await viaGear({ extra: { westSchool: 'modern_main' }, topicId: 'trade' }, { topicId: 'trade', tradeSide: side });
			expect(call.opts.tradeSide).toBe(side || undefined);
			return item(out, 'trade_side_strength');
		};
		const a = await run(['ruler'], ['exile']);
		const b = await run(['fall'], ['ruler']);
		if(side === ''){ expect([a, b]).toEqual([undefined, undefined]); return; }
		if(side === 'sell'){
			expect([a.pass, b.pass]).toEqual([true, false]);
			expect(a.label).toContain('己方(1宫主火星)');
		}else{
			expect([a.pass, b.pass]).toEqual([false, true]);
			expect(a.label).toContain('货主方(7宫主金星)');
		}
	});
	const STARS = gearField('talismanStar').options;
	test.each(STARS.map((o)=>[o.value, o.label]))('护符主星 %s(%s):时主 = 该星才算行星时相合,该星座末即受克', async (star, label)=>{
		const CHART_ID = { sun: 'Sun', moon: 'Moon', mercury: 'Mercury', venus: 'Venus', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn' };
		if(star === ''){
			const { out } = await viaGear({ extra: {}, topicId: 'talisman' }, { topicId: 'talisman', talismanStar: '' });
			expect(out.topicPack.items.filter((x)=>/talisman|planetary_day_hour/.test(x.code))).toEqual([]);
			return;
		}
		const run = async (timer, lon)=>{
			withChart((r)=>{ r.chart.timerStar = timer; moveTo(r, CHART_ID[star], lon, { movedir: 'Direct' }); });
			return (await viaGear({ extra: {}, topicId: 'talisman' }, { topicId: 'talisman', talismanStar: star })).out;
		};
		const other = star === 'saturn' ? 'Jupiter' : 'Saturn';
		// 两条子判据各用一对只改一项的盘:时主变、星位不变 → 只有「行星时相合」翻;星位变、时主不变 → 只有「受克」翻
		// (两项同时改时,两条子判据互换的错误实现也能过)
		const base = await run(CHART_ID[star], 190);           // 时主 = 该星;天秤 10°:不在座末
		const timerOff = await run(other, 190);                // 只换时主
		const atEnd = await run(CHART_ID[star], 209);          // 只挪到天秤 29°(座末)
		const pass = (o, code)=>item(o, code).pass;
		expect([pass(base, 'planetary_day_hour_match'), pass(timerOff, 'planetary_day_hour_match'), pass(atEnd, 'planetary_day_hour_match')]).toEqual([true, false, true]);
		expect([pass(base, 'talisman_ruler_afflicted'), pass(timerOff, 'talisman_ruler_afflicted'), pass(atEnd, 'talisman_ruler_afflicted')]).toEqual([true, true, false]);
		expect(item(base, 'planetary_day_hour_match').label).toContain(label);
		expect(item(base, 'talisman_ruler_afflicted').label).toBe(`护符主星 ${label} 不逆行/不燃烧/不在座末`);
	});
	const PARTS = gearField('surgeryPart').options;
	test.each(PARTS.map((o)=>[o.value, o.label]))('手术部位 %s(%s):月落该部位所主星座即犯忌', async (part, label)=>{
		const run = async (moonLon, opp)=>{
			withChart((r)=>{ moveTo(r, 'Moon', moonLon); });
			return (await viaGear({ extra: {}, topicId: 'surgery' }, { topicId: 'surgery', surgeryPart: part, ...(opp ? { surgeryPartOpposite: 1 } : {}) })).out;
		};
		if(part === ''){
			expect(item(await run(97), 'moon_in_surgery_part_sign')).toBeUndefined();
			return;
		}
		const i = SIGN_ORDER.indexOf(part);
		const inPart = await run(i * 30 + 10);
		const next = await run(((i + 1) % 12) * 30 + 10);
		expect([item(inPart, 'moon_in_surgery_part_sign').pass, item(next, 'moon_in_surgery_part_sign').pass]).toEqual([false, true]);
		// 档名「白羊 · 头/脸…」= 引擎判据里的星座与所主部位
		expect(item(inPart, 'moon_in_surgery_part_sign').label).toBe(`月不落手术部位星座（${label.replace(' · ', '·')}）`);
		expect(label).toBe(`${SIGNS[part].cn} · ${SIGNS[part].body_parts.join('/')}`);
	});
	test.each([[0, '关'], [1, '开']])('部位禁忌延及对宫 %s(%s)', async (opp)=>{
		// 部位 = 白羊(头面),月落对宫天秤
		withChart((r)=>{ moveTo(r, 'Moon', 190); });
		const { out, pruned } = await viaGear({ extra: {}, topicId: 'surgery' }, { topicId: 'surgery', surgeryPart: 'aries', surgeryPartOpposite: opp });
		const it = item(out, 'moon_in_surgery_part_sign');
		if(opp){
			expect(pruned.surgeryPartOpposite).toBe(true);
			expect([it.pass, it.label.includes('延及对宫')]).toEqual([false, true]);
		}else{
			expect([it.pass, it.label.includes('延及对宫')]).toEqual([true, false]);
		}
	});
});

describe('择日齿轮危象日参照(病始日期):按该日正午取月黄经,危象度 = 现月黄经 − 病始月黄经', ()=>{
	test('病始日期 取值影响计算:换日期即换基准月位,最近危象点随之变', async ()=>{
		// 择日盘月亮巨蟹 7°(97°);病始日 A 正午月 7°(白羊 7°)→ 已行 90° = 第 1 大危象;病始日 B 正午月 50° → 已行 47° → 近 45° 小危象
		const MOON_AT = { '2025/03/01': 7, '2025/03/05': 50 };
		global.__electionOptSemChart = (values)=>{
			const r = buildMockResult();
			if(values && values.time === '12:00:00' && MOON_AT[values.date] !== undefined){ moveTo(r, 'Moon', MOON_AT[values.date]); }
			return r;
		};
		const a = await viaGear({ extra: {}, topicId: 'surgery' }, { topicId: 'surgery', crisisDate: '2025-03-01' });
		expect(a.requests.some((q)=>q.date === '2025/03/01' && q.time === '12:00:00')).toBe(true);
		expect([a.out.crisis.baseDate, a.out.crisis.elapsedDeg, a.out.crisis.nearestMark, a.out.crisis.nearestGrade, a.out.crisis.distToMark]).toEqual(['2025-03-01', 90, 90, '大', 0]);
		const b = await viaGear({ extra: {}, topicId: 'surgery' }, { topicId: 'surgery', crisisDate: '2025-03-05' });
		expect([b.out.crisis.elapsedDeg, b.out.crisis.nearestMark, b.out.crisis.nearestGrade, b.out.crisis.distToMark]).toEqual([47, 45, '小', 2]);
		// 空 = 随存档(存档无病始 → 不出危象段)
		const none = await viaGear({ extra: {}, topicId: 'surgery' }, { topicId: 'surgery' });
		expect(none.out.crisis).toBe(null);
	});
});

describe('择日齿轮本命合参(命盘档案 id):按该档案的生时起本命盘,小限年宫 = 周岁 mod 12 + 1', ()=>{
	test('本命合参档案 id 取值影响计算:换档案即换本命盘与小限', async ()=>{
		global.__electionOptSemNatal = {
			n1: { sourceType: 'chart', record: { cid: 'n1', birth: '1990-01-01 12:00:00', zone: '+08:00', lon: '116e24', lat: '39n54' } },
			n2: { sourceType: 'chart', record: { cid: 'n2', birth: '1991-06-01 12:00:00', zone: '+08:00', lon: '116e24', lat: '39n54' } },
		};
		// 本命盘的回显生时与后端同格式(年-月-日 时:分:秒);择日盘日期 2025-03-15(固定盘)
		global.__electionOptSemChart = (values)=>{
			const r = buildMockResult();
			if(values && (values.date === '1990/01/01' || values.date === '1991/06/01')){ r.params = { birth: `${values.date.replace(/\//g, '-')} ${values.time}` }; }
			return r;
		};
		const profLine = (out)=>out.natal.notes.map((n)=>n.text).find((t)=>t.startsWith('小限'));
		const a = await viaGear({ extra: {}, topicId: 'marriage' }, { natalRecordId: 'n1' });
		expect(a.requests.some((q)=>q.date === '1990/01/01')).toBe(true);
		// 1990-01-01 → 2025-03-15 周岁 35 → 35 mod 12 + 1 = 第 12 宫(固定盘 12 宫双鱼,宫主木星)
		expect(profLine(a.out)).toBe('小限（Profection）:35 岁行第 12 宫,年主星 木星。');
		const b = await viaGear({ extra: {}, topicId: 'marriage' }, { natalRecordId: 'n2' });
		// 1991-06-01 → 2025-03-15 周岁 33 → 第 10 宫(摩羯,宫主土星)
		expect(profLine(b.out)).toBe('小限（Profection）:33 岁行第 10 宫,年主星 土星。');
		const none = await viaGear({ extra: {}, topicId: 'marriage' }, {});
		expect(none.out.natal).toBe(null);
	});
});

describe('择日齿轮「主限时间钥匙」:有本命时挂载重算按页面同一取法拉主限命中,钥匙照档下发,命中进快照「回归与主限」段', ()=>{
	test.each([['Ptolemy'], ['Naibod'], ['Cardano'], ['TrueSolarArc']])('主限时间钥匙 %s:有本命 → 主限请求带这一档,择日日期 ±240 日的命中写进快照;无本命 → 不拉、不出', async (key)=>{
		global.__electionOptSemNatal = { n1: { sourceType: 'chart', record: { cid: 'n1', birth: '1990-01-01 12:00:00', zone: '+08:00', lon: '116e24', lat: '39n54' } } };
		global.__electionOptSemChart = (values)=>{
			const r = buildMockResult();
			if(values && values.includePrimaryDirection){
				// 主限命中两条:一条在择日日期(2025-03-15)后 26 天,一条远在 2027 年(窗外,不出)
				r.predictives = { primaryDirection: [[0, 'Jupiter', 'Sun', 'D', '2025-04-10 08:00:00'], [0, 'Saturn', 'Moon', 'D', '2027-01-01 00:00:00']] };
			}
			return r;
		};
		const a = await viaGear({ extra: {}, topicId: 'marriage' }, { natalRecordId: 'n1', ep_pdTimeKey: key });
		const pdReq = a.requests.filter((q)=>q && q.includePrimaryDirection);
		expect(pdReq.length).toBe(1);
		expect([pdReq[0].pdTimeKey, pdReq[0].date]).toEqual([key, '1990/01/01']);
		expect(a.text).toMatch(/\[回归与主限\]/);
		expect(a.text).toMatch(/择日日期前后主限命中(.*)：/);
		expect(a.text).toMatch(/2025-04-10（\+26 日）/);
		expect(a.text).not.toMatch(/2027-01-01/);
		const none = await viaGear({ extra: {}, topicId: 'marriage' }, { ep_pdTimeKey: key });
		expect(none.requests.some((q)=>q && q.includePrimaryDirection)).toBe(false);
		expect(none.text).not.toMatch(/主限命中/);
	});
});

// ── 页面「流派口径」各档金标(runElection 直接按页面同一层级调用)──────────────────
const elect = (result, topic, electionParams, extra)=>runElection(result, topic, extra && extra.natal, null, { westSchool: 'modern_main', ...(extra && extra.globals), electionParams: electionParams || null });

describe('容许度档:moiety = 两星光半径均值内;整宫 = 再要求星座本身成该相位;现代档对照 = 后端相位表原样', ()=>{
	// 光半径(al-Biruni 表):月 12 / 金 7 / 木 9 / 土 9 → 月金 9.5°、月木 10.5°、月土 10.5°
	const mk = ()=>{
		const r = buildMockResult();
		moveTo(r, 'Moon', 97);        // 巨蟹 7°
		moveTo(r, 'Venus', 228);      // 天蝎 18°:三合差 11°(> 9.5°)
		moveTo(r, 'Jupiter', 32);     // 金牛 2°:六合差 5°,星座相隔 60°
		moveTo(r, 'Saturn', 209);     // 天秤 29°:三合差 8°(≤ 10.5°),但巨蟹—天秤相隔 90°(出座相位)
		r.aspects.normalAsp.Moon = { Applicative: [{ id: 'Venus', asp: 120, orb: 11 }, { id: 'Jupiter', asp: 60, orb: 5 }, { id: 'Saturn', asp: 120, orb: 8 }], Separative: [], Exact: [], None: [], Obvious: [] };
		return r;
	};
	const kept = (profile)=>elect(mk(), 'marriage', { orbProfile: profile }).timing.map((t)=>t.otherCn);
	test('光半径均值', ()=>{
		expect([pairOrb('moon', 'venus'), pairOrb('moon', 'jupiter'), pairOrb('moon', 'saturn')]).toEqual([(12 + 7) / 2, (12 + 9) / 2, (12 + 9) / 2]);
	});
	test('容许度档对照:现代档不过滤后端表', ()=>{ expect(kept('modern')).toEqual(['木星', '土星', '金星']); });
	test('容许度档 moiety(古典 moiety)', ()=>{ expect(kept('moiety')).toEqual(['木星', '土星']); });
	test('容许度档 sign(整宫紧轨)', ()=>{ expect(kept('sign')).toEqual(['木星']); });
});

describe('用星集 七曜为纲:三王星红线降为注记不扣分', ()=>{
	// 天王星入 7 宫(婚姻盘「天王星在 1 或 7 宫」红线)
	const mk = ()=>{ const r = buildMockResult(); moveTo(r, 'Uranus', 200); objOf(r, 'Uranus').house = 'House7'; return r; };
	test('用星集 classical7 / modern10', ()=>{
		const ten = elect(mk(), 'marriage', { bodySet: 'modern10' });
		const seven = elect(mk(), 'marriage', { bodySet: 'classical7' });
		const flag = (j)=>j.hard_flags.find((f)=>f.id === 'uranus_on_angle_1_7');
		expect(flag(ten).severity).toBe('high');
		expect(flag(seven).severity).toBe('info');
		expect(flag(seven).message).toContain('用星集七曜为纲仅注记不扣分');
		expect(seven.penalty).toBeLessThan(ten.penalty);
	});
});

describe('28 宿锚点 实星锚 Sheratan:宿 1 起于 β Arietis 当年回归黄经', ()=>{
	// β Ari J2000:赤经 1h54m38.4s、赤纬 +20°48′29″,黄赤交角 23.4393° → 黄经 ≈ 33.97°(金牛 3°58′)
	const ra = (1 + 54 / 60 + 38.4 / 3600) * 15 * Math.PI / 180;
	const dec = (20 + 48 / 60 + 29 / 3600) * Math.PI / 180;
	const eps = 23.4393 * Math.PI / 180;
	const lam = Math.atan2(Math.sin(ra) * Math.cos(eps) + Math.tan(dec) * Math.sin(eps), Math.cos(ra)) * 180 / Math.PI;
	const mansionFinding = (moonLon, anchor)=>{
		const r = buildMockResult(); r.params = { date: '2000-01-01' }; moveTo(r, 'Moon', moonLon);
		const sec = elect(r, 'marriage', { mansionAnchor: anchor }).sections.find((s)=>s.key === 'mansions');
		return sec.findings[0].message.match(/月在第 (\d+) 宿/)[1] * 1;
	};
	test('28宿锚点 sheratan', ()=>{
		expect(Math.abs(lam - 33.97)).toBeLessThan(0.02);
		// 月在 Sheratan 后 0.5° → 第 1 宿;前 0.5° → 第 28 宿
		expect(mansionFinding(lam + 0.5, 'sheratan')).toBe(1);
		expect(mansionFinding(lam - 0.5, 'sheratan')).toBe(28);
		// 对照 白羊 0° 均分:同两处都在第 3 宿(25.71°–38.57°)
		expect([mansionFinding(lam + 0.5, 'equal_aries0'), mansionFinding(lam - 0.5, 'equal_aries0')]).toEqual([3, 3]);
	});
});

describe('婚姻点传统 金日 / 火月式(Paulus):男 = 上升 + 金 − 日,女 = 上升 + 火 − 月,昼夜不反', ()=>{
	// 固定盘:上升 15°、金 25°、日 354.9°、火 100°、月 97°
	const lot = (isDiurnal, gender)=>{
		const r = buildMockResult(); r.chart.isDiurnal = isDiurnal;
		const id = gender === 'female' ? 'marriagePaulusWomen' : 'marriagePaulusMen';
		return elect(r, 'marriage', { marriageTradition: 'paulus', querentGender: gender }).facts.lots.byId[id].lon;
	};
	test('婚姻点传统 paulus', ()=>{
		const men = ((15 + 25 - 354.9) % 360 + 360) % 360;   // 45.1
		const women = ((15 + 100 - 97) % 360 + 360) % 360;   // 18
		expect([lot(true, 'male'), lot(false, 'male')]).toEqual([Math.round(men * 100) / 100, Math.round(men * 100) / 100]);
		expect([lot(true, 'female'), lot(false, 'female')]).toEqual([women, women]);
	});
});

describe('爱欲 / 必然构造:Paulus 金 / 水式与 Valens 福—精神对式(精神点 = 2·上升 − 福点)', ()=>{
	// 固定盘:上升 15°、福点 117.1°、金 25°、水 340° → 精神点 = 30 − 117.1 = 272.9°
	const n = (x)=>Math.round((((x % 360) + 360) % 360) * 100) / 100;
	const lots = (isDiurnal, construction)=>{
		const r = buildMockResult(); r.chart.isDiurnal = isDiurnal;
		return elect(r, 'marriage', { erosConstruction: construction }).facts.lots.byId;
	};
	const SP = 272.9; const FO = 117.1; const ASC = 15; const VE = 25; const ME = 340;
	test('爱欲/必然构造 paulus', ()=>{
		const d = lots(true, 'paulus'); const nt = lots(false, 'paulus');
		expect([d.erosAlt.lon, d.necessity.lon]).toEqual([n(ASC + VE - SP), n(ASC + FO - ME)]);     // 昼:爱欲 自精神至金;必然 自水至福
		expect([nt.erosAlt.lon, nt.necessity.lon]).toEqual([n(ASC + SP - VE), n(ASC + ME - FO)]);   // 夜反
		expect(d.erosValens).toBeUndefined();
	});
	test('爱欲/必然构造 valens', ()=>{
		const d = lots(true, 'valens'); const nt = lots(false, 'valens');
		expect([d.erosValens.lon, d.necessityValens.lon]).toEqual([n(ASC + SP - FO), n(ASC + FO - SP)]);   // 昼:爱欲 自福至精神;必然 自精神至福
		expect([nt.erosValens.lon, nt.necessityValens.lon]).toEqual([n(ASC + FO - SP), n(ASC + SP - FO)]);
		expect(d.erosAlt).toBeUndefined();
	});
});

describe('ZR 释放点:L1 / L2 自所选点所落星座起释放', ()=>{
	// 本命:上升 15°、福点 117.1°(巨蟹)→ 精神点 272.9°(摩羯);生于 2024-09-15,择日盘 2025-03-15 → 半岁,
	// 仍在 L1 首期的 L2 首段(巨蟹 25 月 / 摩羯 27 月),L2 = 释放点所落座
	const natal = ()=>{ const r = buildMockResult(); r.params = { birth: '2024-09-15 12:00:00' }; return buildFacts(r, {}); };
	const zrLine = (zrLot)=>elect(buildMockResult(), 'marriage', { zrLot }, { natal: natal() }).natal.notes.map((x)=>x.text).find((t)=>t.startsWith('ZR 自'));
	test('ZR 释放点 fortune(福点)', ()=>{ expect(zrLine('fortune')).toMatch(/^ZR 自福点 L2:巨蟹 期/); });
	test('ZR 释放点 spirit(精神点)', ()=>{ expect(zrLine('spirit')).toMatch(/^ZR 自精神点 L2:摩羯 期/); });
	const zrL1Line = (zrLot)=>elect(buildMockResult(), 'marriage', { zrLot }, { natal: natal() }).natal.notes.map((x)=>x.text).find((t)=>t.startsWith('黄道释放（ZR）自'));
	test('ZR 释放点:L1 与 L2 同一个释放点(选精神点时 L1 也自精神点起,不再一级按福点、二级按精神点)', ()=>{
		expect(zrL1Line('fortune')).toMatch(/^黄道释放（ZR）自福点 L1:巨蟹 期/);
		expect(zrL1Line('spirit')).toMatch(/^黄道释放（ZR）自精神点 L1:摩羯 期/);
		expect(zrL1Line('spirit')).not.toMatch(/不展开/);
	});
});

describe('燃烧限同座(择日判读层;卜卦按流派)', ()=>{
	// 太阳双鱼 28°、金星白羊 2°:相距 4°(< 8°30′)但异座
	const mk = ()=>{ const r = buildMockResult(); moveTo(r, 'Sun', 358); moveTo(r, 'Venus', 2); return r; };
	test.each([[0, '关'], [1, '开']])('燃烧限同座 %s(%s)', (on)=>{
		const j = elect(mk(), 'marriage', null, { globals: { combustMitigateSameSign: !!on } });
		expect(j.calibre.eff.combustMitigateSameSign).toBe(!!on);
		expect(j.facts.planets.venus.combustion).toBe(on ? 'under_beams' : 'combust');
		// 卜卦:七派各自绑定本项,全局值到不了卜卦判读
		HORARY_SCHOOL_ORDER.forEach((sc)=>expect([sc, horaryJudgeOpts(sc, null, { combustMitigateSameSign: !!on }).combustMitigateSameSign]).toEqual([sc, SCHOOL_JUDGE_DIFF[sc].combustMitigateSameSign]));
	});
});
