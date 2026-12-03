// 卜卦盘挂载齿轮「判读参数」(hp_<键>)/ 流派 / 问题类别的语义合同:
//   ① 档位表 = 页面「判读参数」面板同一张表(HORARY_PARAM_SPEC,值与标签逐一相等;页面空串档在齿轮里写成 HORARY_JUDGE_EMPTY);
//   ② 每档走 AI 挂载重算的真链路(存档 → 齿轮基线 → 剪枝 → 并进存档 → 无头重算 → runHorary),
//      引擎收到的整份 opts 恰等于页面同档(horaryJudgeOpts(流派, { 键: 页面值 }, 全局层))—— 即齿轮档 = 页面档、同一引擎参数;
//   ③ 空档「随流派（默认）」:七个流派各自绑定的值(SCHOOL_JUDGE_DIFF)/ 内建缺省原样到引擎,且存档里手改过的这一项被撤掉;
//   ④ 流派七档:引擎 opts 与排盘请求恰为该派的判读集与盘面参数,派名与引擎派表同名;
//   ⑤ 问题类别二十档:标签写的宫位 = 引擎指派的用事宫(父母两档随父母宫参数)。
// 排盘接口换成固定盘(真形状),只看引擎入参与引擎输出。
jest.mock('../../services/astro', ()=>({
	__esModule: true,
	fetchChart: jest.fn(async ()=>({ Result: global.__horaryOptSemChart() })),
}));
jest.mock('../../divination/horary/horaryEngine', ()=>{
	const actual = jest.requireActual('../../divination/horary/horaryEngine');
	return {
		...actual,
		runHorary: jest.fn((result, category, opts)=>{
			const out = actual.runHorary(result, category, opts);
			global.__horaryOptSemCalls.push({ category, opts, out });
			return out;
		}),
	};
});

const { getTechniqueSettingsSchema, effectiveMountBaseline, adjustedMountBaseline, pruneOptionsToNonDefault, mergeOptionsIntoPayload, HORARY_JUDGE_EMPTY } = require('../techniqueMountSettings');
const { regenerateCaseTechniqueSnapshot } = require('../aiAnalysisContext/regenCase');
const { HORARY_PARAM_SPEC, HORARY_SCHOOLS, HORARY_SCHOOL_ORDER, SCHOOL_JUDGE_DIFF, horaryJudgeOpts, horaryBackendFields } = require('../../divination/horary/horarySchools');
const { judgeLayerOverrides } = require('../judgeLayerOverrides');
const fetchChart = require('../../services/astro').fetchChart;

function slot(){ return { Applicative: [], Separative: [], Exact: [], None: [], Obvious: [] }; }
// 后端 Result 真形状的固定盘(上升白羊 15°、昼盘;宫主按星座守护)
function mkResult(){
	const objs = [
		{ id: 'Asc', type: 'Angle', lon: 15, sign: 'Aries', signlon: 15 },
		{ id: 'MC', type: 'Angle', lon: 285, sign: 'Capricorn', signlon: 15 },
		{ id: 'Sun', type: 'Planet', lon: 100, sign: 'Cancer', signlon: 10, house: 'House4', lonspeed: 0.98, movedir: 'Direct', selfDignity: [] },
		{ id: 'Moon', type: 'Planet', lon: 200, sign: 'Libra', signlon: 20, house: 'House7', lonspeed: 13.2, movedir: 'Direct', selfDignity: [], isVOC: false },
		{ id: 'Mercury', type: 'Planet', lon: 95, sign: 'Cancer', signlon: 5, house: 'House4', lonspeed: 1.4, movedir: 'Direct', selfDignity: [] },
		{ id: 'Venus', type: 'Planet', lon: 45, sign: 'Taurus', signlon: 15, house: 'House2', lonspeed: 1.1, movedir: 'Direct', selfDignity: ['ruler'] },
		{ id: 'Mars', type: 'Planet', lon: 15, sign: 'Aries', signlon: 15, house: 'House1', lonspeed: 0.6, movedir: 'Direct', selfDignity: ['ruler'] },
		{ id: 'Jupiter', type: 'Planet', lon: 130, sign: 'Leo', signlon: 10, house: 'House5', lonspeed: 0.08, movedir: 'Direct', selfDignity: [] },
		{ id: 'Saturn', type: 'Planet', lon: 250, sign: 'Sagittarius', signlon: 10, house: 'House9', lonspeed: 0.03, movedir: 'Direct', selfDignity: [] },
	];
	const SIGNS12 = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
	const RULERS = { Aries: 'Mars', Taurus: 'Venus', Gemini: 'Mercury', Cancer: 'Moon', Leo: 'Sun', Virgo: 'Mercury', Libra: 'Venus', Scorpio: 'Mars', Sagittarius: 'Jupiter', Capricorn: 'Saturn', Aquarius: 'Saturn', Pisces: 'Jupiter' };
	const houses = SIGNS12.map((sg, i)=>({ id: 'House' + (i + 1), lon: (15 + i * 30) % 360, sign: sg, signlon: 15, ruler: RULERS[sg], planets: [] }));
	return {
		chart: { objects: objs, houses, isDiurnal: true },
		aspects: { normalAsp: { Sun: slot(), Moon: slot(), Mercury: slot(), Venus: slot(), Mars: slot(), Jupiter: slot(), Saturn: slot() } },
		receptions: {}, mutuals: {}, surround: null, lots: [],
		params: { birth: '2026-01-01' },
	};
}
global.__horaryOptSemChart = mkResult;
global.__horaryOptSemCalls = [];

const caseRecord = (payload)=>({ cid: 'h1', divTime: '2026-01-01 10:00:00', zone: '+08:00', lon: '116e24', lat: '39n54', payload: JSON.stringify(payload) });
// 挂载真链路:存档 → 齿轮基线 → 剪枝 → 并进存档 → 无头重算;回引擎收到的 opts 与排盘请求
async function viaGear(stored, gear){
	const rec = caseRecord(stored);
	const base = effectiveMountBaseline('horary', rec);
	const pruned = pruneOptionsToNonDefault('horary', gear, adjustedMountBaseline('horary', gear, base));
	const merged = mergeOptionsIntoPayload(stored, 'horary', pruned);
	global.__horaryOptSemCalls.length = 0;
	fetchChart.mockClear();
	await regenerateCaseTechniqueSnapshot({ ...rec, payload: JSON.stringify(merged) }, 'horary', merged);
	const call = global.__horaryOptSemCalls[global.__horaryOptSemCalls.length - 1];
	return { call, opts: call && call.opts, out: call && call.out, request: fetchChart.mock.calls.length ? fetchChart.mock.calls[0][0] : null, merged, pruned };
}

beforeEach(()=>{ window.localStorage.clear(); });

const JUDGE_SPECS = HORARY_PARAM_SPEC.filter((sp)=>sp.scope === 'horary');
const gearField = (name)=>getTechniqueSettingsSchema('horary').fields.find((f)=>f.name === name);
// 页面值 → 齿轮值(页面空串档 → HORARY_JUDGE_EMPTY;开关 true/false → 1/0)
const gearValueOf = (sp, pageValue)=>(sp.type === 'switch' ? (pageValue ? 1 : 0) : (pageValue === '' ? HORARY_JUDGE_EMPTY : pageValue));
// 页面面板的档位宇宙(开关 = 开 / 关)
const pageValuesOf = (sp)=>(sp.type === 'switch' ? [true, false] : sp.options.map((o)=>o.value));
// 「撤回含换座变体」是「撤回作独立破坏」的子开关(页面母开关关时置灰):验证时母开关一并打开
const parentGearOf = (sp)=>(sp.key === 'refranationIncludeSignChange' ? { hp_refranationAsDestruction: 1 } : {});
const parentOverOf = (sp)=>(sp.key === 'refranationIncludeSignChange' ? { refranationAsDestruction: true } : {});

describe('卜卦齿轮判读参数:档位表 = 页面判读参数面板同一张表', ()=>{
	test('hp_ 字段集合 = 页面判读参数(scope=horary)键集合,一个不多一个不少', ()=>{
		const names = getTechniqueSettingsSchema('horary').fields.map((f)=>f.name).filter((n)=>n.indexOf('hp_') === 0).sort();
		expect(names).toEqual(JUDGE_SPECS.map((sp)=>'hp_' + sp.key).sort());
	});
	test.each(JUDGE_SPECS.map((sp)=>[sp.key, sp]))('hp_%s 档位与标签逐一等于页面表,另加空档「随流派（默认）」', (key, sp)=>{
		const f = gearField('hp_' + key);
		expect(f.label).toBe(`判读·${sp.label}`);
		expect(f.default).toBe('');
		const head = f.options[0];
		expect(head).toEqual({ value: '', label: '随流派（默认）' });
		const rest = f.options.slice(1).map((o)=>[o.value, o.label]);
		if(sp.type === 'switch'){
			expect(rest.sort()).toEqual([[0, '关'], [1, '开']]);
		}else{
			expect(rest).toEqual(sp.options.map((o)=>[o.value === '' ? HORARY_JUDGE_EMPTY : o.value, o.label]));
		}
	});
});

describe('卜卦齿轮判读参数:每档经挂载重算到引擎的 opts = 页面同档', ()=>{
	const cases = [];
	JUDGE_SPECS.forEach((sp)=>pageValuesOf(sp).forEach((pv)=>cases.push([sp.key, JSON.stringify(pv), sp, pv])));
	test.each(cases)('齿轮档等于页面档 hp_%s = %s', async (key, _s, sp, pv)=>{
		// 存档里这一项手改成了别的档:齿轮档必须盖过它(否则引擎拿到的是存档值,下面的相等断言不成立)
		const alt = pageValuesOf(sp).find((x)=>JSON.stringify(x) !== JSON.stringify(pv));
		for(const school of ['classical', 'renaissance']){
			const stored = { extra: { horarySchool: school, horaryOverrides: { ...parentOverOf(sp), [key]: alt } }, topicId: 'marriage' };
			const { opts, call } = await viaGear(stored, { ...parentGearOf(sp), ['hp_' + key]: gearValueOf(sp, pv) });
			expect(call.category).toBe('marriage');
			// 页面:流派 + 判读参数面板该项 = pv(+ 子开关时母开关开)
			const page = horaryJudgeOpts(school, { ...parentOverOf(sp), [key]: pv }, judgeLayerOverrides());
			expect(opts).toEqual(page);
			expect(opts[key]).toEqual(pv);
		}
	});
});

// 流派绑定值 / 内建缺省:SCHOOL_JUDGE_DIFF 有这一项 = 该派绑定;没有 = 内建缺省(页面表 default)
const schoolValueOf = (school, sp)=>(Object.prototype.hasOwnProperty.call(SCHOOL_JUDGE_DIFF[school] || {}, sp.key) ? SCHOOL_JUDGE_DIFF[school][sp.key] : sp.default);

describe('卜卦齿轮判读参数:空档「随流派（默认）」= 引擎取该流派绑定值 / 内建缺省,存档手改项被撤掉', ()=>{
	test.each(JUDGE_SPECS.map((sp)=>[sp.key, sp]))('随流派空档 hp_%s:七派各取本派值', async (key, sp)=>{
		const seen = new Set();
		for(const school of HORARY_SCHOOL_ORDER){
			const want = schoolValueOf(school, sp);
			seen.add(JSON.stringify(want));
			// 存档手改成与本派值不同的档 → 齿轮选空档:引擎必须回到本派值
			const alt = pageValuesOf(sp).find((x)=>JSON.stringify(x) !== JSON.stringify(want));
			const stored = { extra: { horarySchool: school, horaryOverrides: { ...parentOverOf(sp), [key]: alt } }, topicId: 'marriage' };
			const { opts } = await viaGear(stored, { ...parentGearOf(sp), ['hp_' + key]: '' });
			expect([school, opts.school, opts[key]]).toEqual([school, school, want]);
			// 与页面「判读参数这一项不设、只选流派」逐键相同
			expect(opts).toEqual(horaryJudgeOpts(school, parentOverOf(sp).refranationAsDestruction ? parentOverOf(sp) : null, judgeLayerOverrides()));
			// 齿轮完全不动这一项(展平后键缺席):存档值照旧生效 —— 空档与「不碰」是两回事
			const untouched = await viaGear(stored, { ...parentGearOf(sp) });
			expect(untouched.opts[key]).toEqual(alt);
		}
		// 同一空档在不同流派下真取到不同值的键,至少说明「随流派」不是恒定缺省(键无流派绑定时七派同取 default)
		const bound = HORARY_SCHOOL_ORDER.some((sc)=>Object.prototype.hasOwnProperty.call(SCHOOL_JUDGE_DIFF[sc], key));
		if(bound && HORARY_SCHOOL_ORDER.some((sc)=>JSON.stringify(schoolValueOf(sc, sp)) !== JSON.stringify(sp.default))){ expect(seen.size).toBeGreaterThan(1); }
	});
});

describe('卜卦齿轮流派七档:派名 = 引擎派表,引擎判读集与排盘请求恰为该派', ()=>{
	const HSYS_LABEL = (v)=>(HORARY_PARAM_SPEC.find((sp)=>sp.key === 'hsys').options.find((o)=>o.value === v) || {}).label;
	// 派名所指的学理特征(引擎派表的说明文字里写着它,判读集 / 宫制恰取它)
	const DEFINING = {
		classical: { hsysLabel: 'Regiomontanus', judge: { considerationsMode: 'warn', orbMode: 'backend', accidentalMode: 'heuristic' } },
		renaissance: { hsysLabel: 'Regiomontanus', judge: { accidentalMode: 'lilly', vocMode: 'by_orb', lotsSet: 'core15' }, desc: '1647' },
		strict: { hsysLabel: 'Regiomontanus', judge: { considerationsMode: 'strict', perfectionStrict: 'strict', collectionRequireReception: true }, desc: '严格' },
		sequence: { hsysLabel: 'Regiomontanus', descHsys: false, judge: { orbMode: 'sequence', considerationsMode: 'ignore' }, desc: '序列' },
		hellenistic: { hsysLabel: '整宫制', judge: { vocMode: 'kenodromia', lotsSet: 'core15' }, desc: '整宫制' },
		medieval: { hsysLabel: 'Alcabitius', judge: { vocMode: 'exempt4', hourAgreementVariant: 'bonatti', timingVariant: 'byHouse' }, desc: 'Alcabitius' },
		modern: { hsysLabel: 'Placidus', judge: { includeOuter: true, considerationsMode: 'ignore', parentHousesVariant: 'modern' }, desc: 'Placidus' },
	};
	test('齿轮七档 = 引擎派表顺序与派名', ()=>{
		const f = gearField('horarySchool');
		expect(f.options.map((o)=>[o.value, o.label])).toEqual(HORARY_SCHOOL_ORDER.map((id)=>[id, HORARY_SCHOOLS[id].cn]));
	});
	test.each(HORARY_SCHOOL_ORDER.map((id)=>[id, HORARY_SCHOOLS[id].cn]))('流派档 %s(%s):换派后引擎判读集 = 该派,请求宫制 = 该派宫制', async (id)=>{
		const from = id === 'classical' ? 'modern' : 'classical';
		// 存档:另一派 + 一项流派内手改(换派即作废)+ 一项「这一问」的键(换派保留,与页面同)
		const stored = { extra: { horarySchool: from, horaryOverrides: { perfectionStrict: 'lenient', personScope: 'spouse' } }, topicId: 'marriage', settings: { hsys: HORARY_SCHOOLS[from].backend.hsys } };
		const { opts, request } = await viaGear(stored, { horarySchool: id });
		expect(opts).toEqual(horaryJudgeOpts(id, { personScope: 'spouse' }, judgeLayerOverrides()));
		expect(opts.school).toBe(id);
		const bf = horaryBackendFields(id);
		expect(Number(request.hsys)).toBe(bf.hsys);
		expect(Number(request.tradition)).toBe(bf.tradition);
		const d = DEFINING[id];
		expect(HSYS_LABEL(bf.hsys)).toBe(d.hsysLabel);
		Object.keys(d.judge).forEach((k)=>expect([id, k, opts[k]]).toEqual([id, k, d.judge[k]]));
		if(d.desc){ expect(HORARY_SCHOOLS[id].desc).toContain(d.desc); }
		if(d.descHsys !== false){ expect(HORARY_SCHOOLS[id].desc).toContain(d.hsysLabel); }   // 序列判读的说明只讲判读口径,不讲宫制
	});
});

describe('卜卦齿轮问题类别二十档:标签所写宫位 = 引擎指派的用事宫', ()=>{
	const { HORARY_CATEGORIES } = require('../../components/horary/HoraryMain');
	const CN_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12 };
	const RULER_OF_HOUSE = (h)=>['mars', 'venus', 'mercury', 'moon', 'sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'saturn', 'jupiter'][h - 1];   // 固定盘:1 宫白羊起
	const houseInLabel = (label)=>{ const m = `${label}`.match(/（([一二三四五六七八九十]+)宫/); return m ? CN_NUM[m[1]] : null; };
	test('齿轮二十档 = 卜卦页问题类别同一张表', ()=>{
		expect(gearField('topicId').options).toEqual(HORARY_CATEGORIES);
		expect(HORARY_CATEGORIES.length).toBe(20);
	});
	test.each(HORARY_CATEGORIES.map((c)=>[c.value, c.label]))('问题类别 %s「%s」', async (topic, label)=>{
		const stored = { extra: { horarySchool: 'classical' }, topicId: topic === 'career' ? 'general' : 'career' };
		const { call, out } = await viaGear(stored, { topicId: topic });
		expect(call.category).toBe(topic);
		expect(out.category).toBe(topic);
		const sig = out.significators;
		if(topic === 'general'){
			// 「综合 · 能否成事」:不设用事宫,事项星取月亮下一入相星(本盘月亮无入相 → 无)
			expect(houseInLabel(label)).toBe(null);
			expect(sig.quesitedHouse).toBe(null);
			return;
		}
		if(topic === 'father' || topic === 'mother'){
			// 「父母宫参数定 4/10」:传统档父 4 / 母 10,现代档对调
			const [trad, modern] = `${label}`.match(/(\d+)\/(\d+)/).slice(1).map(Number);
			expect(sig.quesitedHouse).toBe(trad);
			const m = await viaGear(stored, { topicId: topic, hp_parentHousesVariant: 'modern' });
			expect(m.out.significators.quesitedHouse).toBe(modern);
			expect(m.out.significators.quesitedKey).toBe(RULER_OF_HOUSE(modern));
			expect(sig.quesitedKey).toBe(RULER_OF_HOUSE(trad));
			return;
		}
		const h = houseInLabel(label);
		expect(h).toBeGreaterThanOrEqual(2);
		expect(sig.quesitedHouse).toBe(h);
		expect(sig.quesitedKey).toBe(RULER_OF_HOUSE(h));
	});
});

describe('卜卦齿轮「空串档」的替身值(不指定 / 不特别处置):解码回页面空串档,引擎按空串档出结果', ()=>{
	test('问者性别 不指定(__none):婚恋对象自然征象恒取金星;男 = 金 / 月,女 = 日 / 火', async ()=>{
		const stored = { extra: { horarySchool: 'classical', horaryOverrides: { querentGender: 'female' } }, topicId: 'marriage' };
		const none = await viaGear(stored, { hp_querentGender: HORARY_JUDGE_EMPTY });
		expect(none.opts.querentGender).toBe('');
		expect(none.out.significators.natural).toBe('venus');
		expect((await viaGear(stored, { hp_querentGender: 'male' })).out.significators.natural).toBe('venus');
		expect((await viaGear({ extra: { horarySchool: 'classical' }, topicId: 'marriage' }, { hp_querentGender: 'female' })).out.significators.natural).toBe('sun');
	});
	test('同主一星 不特别处置(__none):命主 = 事项主(问死生,8 宫天蝎主火星 = 1 宫白羊主)时不选裁决法', async ()=>{
		const stored = { extra: { horarySchool: 'renaissance' }, topicId: 'death' };   // 文艺复兴派绑定法A
		const bound = await viaGear(stored, {});
		expect(bound.out.significators.sharedRuler).toMatchObject({ planet: 'mars', method: 'A' });
		const none = await viaGear(stored, { hp_onePlanetBoth: HORARY_JUDGE_EMPTY });
		expect(none.opts.onePlanetBoth).toBe('');
		expect(none.out.significators.sharedRuler).toEqual({ planet: 'mars', method: null });
		expect([none.out.significators.querentKey, none.out.significators.quesitedKey]).toEqual(['mars', 'mars']);
	});
});
