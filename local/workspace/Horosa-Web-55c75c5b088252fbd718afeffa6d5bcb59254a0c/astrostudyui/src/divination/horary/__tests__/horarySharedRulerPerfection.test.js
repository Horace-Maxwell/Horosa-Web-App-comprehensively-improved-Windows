// 同主一星(命主 = 事项主)时完成法不拿同一颗星和自己比:
// 上升金牛问疾病(6 宫天秤),金星身兼两职。合成盘里金星以 120° 入相土星(较重星)——
// 若把「金星 × 金星」当两颗征象星,会出「两方都入相土星 = 光线汇集」并按这条假腿折应期;
// 也会把金星与自己的「互容」当互容成事。期望:不判成、不判破,完成段写明不以两星成相论,应期不出。
import { analyzePerfection } from '../../engine/perfection';
import { buildFacts } from '../../engine/chartFacts';
import { runHorary, __resetHoraryMemoForTest } from '../horaryEngine';
import { horaryJudgeOpts, HORARY_PARAM_SPEC } from '../horarySchools';
import { buildHorarySnapshot } from '../horarySnapshot';

function slot(){ return { Applicative: [], Separative: [], Exact: [], None: [], Obvious: [] }; }
const SIGNS12 = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const RULERS = { Aries: 'Mars', Taurus: 'Venus', Gemini: 'Mercury', Cancer: 'Moon', Leo: 'Sun', Virgo: 'Mercury', Libra: 'Venus', Scorpio: 'Mars', Sagittarius: 'Jupiter', Capricorn: 'Saturn', Aquarius: 'Saturn', Pisces: 'Jupiter' };
const signAt = (lon)=>SIGNS12[Math.floor((((lon % 360) + 360) % 360) / 30)];
function mkResult(over){
	const asc = 45;   // 金牛 15°:1 宫主金星;6 宫天秤 → 6 宫主也是金星
	const P = (id, lon, house, speed, extra)=>({ id, type: 'Planet', lon, sign: signAt(lon), signlon: lon % 30, house, lonspeed: speed, movedir: 'Direct', selfDignity: [], ...(extra || {}) });
	const objs = [
		{ id: 'Asc', type: 'Angle', lon: asc, sign: signAt(asc), signlon: asc % 30 },
		{ id: 'MC', type: 'Angle', lon: (asc + 270) % 360, sign: signAt(asc + 270), signlon: (asc + 270) % 30 },
		P('Sun', 100, 'House3', 0.98),
		P('Moon', 185, 'House6', 13.2),
		P('Mercury', 95, 'House3', 1.4),
		P('Venus', 60, 'House1', 1.1),
		P('Mars', 15, 'House12', 0.6),
		P('Jupiter', 130, 'House4', 0.08),
		P('Saturn', 183, 'House6', 0.03),
	];
	const houses = SIGNS12.map((_s, i)=>{ const lon = (asc + i * 30) % 360; const sg = signAt(lon); return { id: 'House' + (i + 1), lon, sign: sg, signlon: lon % 30, ruler: RULERS[sg], planets: [] }; });
	const r = {
		chart: { objects: objs, houses, isDiurnal: true },
		aspects: { normalAsp: { Sun: slot(), Moon: slot(), Mercury: slot(), Venus: slot(), Mars: slot(), Jupiter: slot(), Saturn: slot() } },
		receptions: {}, mutuals: {}, surround: null, lots: [],
		params: { birth: '2026-01-01' },
	};
	r.aspects.normalAsp.Moon.Applicative.push({ id: 'Jupiter', asp: 120, orb: 6 });
	// 金星以 120° 入相较重的土星:两颗不同征象星都这样入相时才叫汇集
	r.aspects.normalAsp.Venus.Applicative.push({ id: 'Saturn', asp: 120, orb: 3 });
	if(over){ over(r); }
	return r;
}
const judge = (r, overrides)=>{ __resetHoraryMemoForTest(); return runHorary(r, 'health', horaryJudgeOpts('classical', overrides || null, null)); };

describe('同主一星:完成法不以两星成相论', ()=>{
	test('analyzePerfection 两键相同:不判成、不判破,写明不以两星成相论', ()=>{
		const facts = buildFacts(mkResult());
		const p = analyzePerfection(facts, 'venus', 'venus', { quesitedHouse: 6 });
		expect([p.perfects, p.destroyed, p.method, p.collector, p.sameSignificator]).toEqual([false, false, null, null, true]);
		expect(p.timingLeg).toBeUndefined();
		expect(p.detail.join('')).toContain('同主一星：不以两星成相论');
	});
	test('同一颗星与「自己」的互容不算互容成事(互容成事档开着也一样)', ()=>{
		const r = mkResult((x)=>{ x.mutuals = { normal: [{ planetA: { id: 'Venus', rulerShip: ['ruler'] }, planetB: { id: 'Venus', rulerShip: ['exalt'] } }] }; });
		const p = analyzePerfection(buildFacts(r), 'venus', 'venus', { quesitedHouse: 6, receptionPerfection: true, rescueAfterDestruction: true });
		expect([p.perfects, p.method]).toEqual([false, null]);
	});
	test('两颗不同的星照旧判:金星与水星各自入相较重的土星 = 汇集(守卫只挡同一颗星)', ()=>{
		const r = mkResult((x)=>{ x.aspects.normalAsp.Mercury.Applicative.push({ id: 'Saturn', asp: 90, orb: 2 }); });
		const p = analyzePerfection(buildFacts(r), 'venus', 'mercury', { quesitedHouse: 6 });
		expect([p.perfects, p.method, p.collector, p.sameSignificator]).toEqual([true, 'collection', 'saturn', undefined]);
	});
	test.each([[''], ['A'], ['B'], ['C']])('裁决法「%s」:命主 = 事项主 = 金星,完成段只写不以两星成相论,应期不出,能否成事一问如实说', (m)=>{
		const j = judge(mkResult(), { onePlanetBoth: m });
		expect([j.significators.querentKey, j.significators.quesitedKey]).toEqual(['venus', 'venus']);
		expect([j.perfection.perfects, j.perfection.method, j.perfection.collector]).toEqual([false, null, null]);
		expect(j.perfection.detail.join('')).toContain('同主一星：不以两星成相论');
		expect(j.perfection.detail.length).toBe(1);
		expect(j.perfection.detail.join('')).not.toMatch(/光线汇集：|光线传递：|两征象星入相位/);
		expect(j.timing).toBe(null);
		expect(j.queries.canHappen.text).toContain('同主一星：不以两星成相论');
		expect(j.queries.when.text).toBe('无准确入相位可折算应期。');
		const snap = buildHorarySnapshot(j, null, {});
		expect(snap).toContain('同主一星：不以两星成相论');
		expect(snap).not.toMatch(/光线汇集：金星 与 金星/);
	});
	test('法 A / B / C 都不改裁决:倾向、两侧分数、完成法与「不特别处置」逐项相同(C 只多一条容纳注记)', ()=>{
		const base = judge(mkResult(), { onePlanetBoth: '' });
		['A', 'B', 'C'].forEach((m)=>{
			const j = judge(mkResult(), { onePlanetBoth: m });
			expect([m, j.verdict.leaning, j.verdict.posScore, j.verdict.negScore, j.perfection.perfects, j.significators.quesitedKey])
				.toEqual([m, base.verdict.leaning, base.verdict.posScore, base.verdict.negScore, base.perfection.perfects, base.significators.quesitedKey]);
			expect(j.significators.sharedRuler.note).toMatch(new RegExp(`法${m}`));
		});
		// 法 C 被容纳与未被容纳:注记不同,裁决仍同
		const recd = judge(mkResult((x)=>{ x.receptions = { normal: [{ beneficiary: 'Venus', supplier: 'Mercury', supplierRulerShip: ['ruler'], beneficiaryDignity: [] }] }; }), { onePlanetBoth: 'C' });
		const plain = judge(mkResult((x)=>{ x.receptions = { normal: [{ beneficiary: 'Venus', supplier: 'Mercury', supplierRulerShip: ['ruler'], beneficiaryDignity: [] }] }; }), { onePlanetBoth: '' });
		expect(recd.significators.sharedRuler.received).toBe(true);
		expect([recd.verdict.leaning, recd.verdict.posScore, recd.verdict.negScore]).toEqual([plain.verdict.leaning, plain.verdict.posScore, plain.verdict.negScore]);
	});
	test('月亮升格条件:同主一星只记「同主一星」,不再把同一颗星记成「命主与事项主无相位」', ()=>{
		const j = judge(mkResult(), { onePlanetBoth: '' });
		expect(j.moonPromotion.reasons).toContain('同主一星');
		expect(j.moonPromotion.reasons).not.toContain('命主与事项主无相位');
	});
	test('法 D(问者改由月亮)/ 法 E(拆出另一颗星)换了征象星,完成法照两颗星判', ()=>{
		const d = judge(mkResult(), { onePlanetBoth: 'D' });
		expect([d.significators.querentKey, d.perfection.sameSignificator]).toEqual(['moon', undefined]);
		const e = judge(mkResult(), { onePlanetBoth: 'E' });
		expect(e.significators.quesitedKey).not.toBe('venus');
		expect(e.perfection.sameSignificator).toBeUndefined();
	});
	test('同主一星标签按作用分两类标注、作用类别在主名里(窄栏收起态短名也带着),括号用全角', ()=>{
		const { shortOptionLabel } = require('../../../utils/shortOptionLabel');
		const opts = HORARY_PARAM_SPEC.find((p)=>p.key === 'onePlanetBoth').options;
		const lab = (v)=>opts.find((o)=>o.value === v).label;
		['A', 'B', 'C'].forEach((v)=>expect([v, shortOptionLabel(lab(v))]).toEqual([v, `法${v}·仅注记`]));
		['D', 'E'].forEach((v)=>expect([v, shortOptionLabel(lab(v))]).toEqual([v, `法${v}·换征象星`]));
		opts.forEach((o)=>expect([o.value, /[()]/.test(o.label)]).toEqual([o.value, false]));
	});
});
