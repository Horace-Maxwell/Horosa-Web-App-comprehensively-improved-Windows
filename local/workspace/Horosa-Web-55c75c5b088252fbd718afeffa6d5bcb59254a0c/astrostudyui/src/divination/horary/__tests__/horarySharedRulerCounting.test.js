// 同主一星(命主 = 事项主是同一颗星)时,一颗星只算一次:
// 两主状态证词、喜乐 / 得时旗、恒星会合点位都按「不同的星」计,完成度三分按职位数(共用星的状态代表两份);法 D(问者改由月亮)同理,且不再判月亮升格;
// 法 E 拆不开时注记照实写;「综合」类兜底取事项主时不把命主星本身选进来。
// 合成盘:上升金牛 15°(命主金星),6 宫天秤(疾病宫主也是金星);金星 60° 正合昴宿六(凶性恒星)。
import { runHorary, __resetHoraryMemoForTest } from '../horaryEngine';
import { horaryJudgeOpts } from '../horarySchools';
import { buildHorarySnapshot } from '../horarySnapshot';
import { significatorPointRows } from '../significators';
import { almutenAt } from '../../engine/almuten';
import { completionThirds, THIRDS_SHARED_NOTE } from '../../engine/perfection';
import { buildFacts } from '../../engine/chartFacts';
import { collectTestimoniesV2 } from '../verdictScoring';

function slot(){ return { Applicative: [], Separative: [], Exact: [], None: [], Obvious: [] }; }
const SIGNS12 = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const RULERS = { Aries: 'Mars', Taurus: 'Venus', Gemini: 'Mercury', Cancer: 'Moon', Leo: 'Sun', Virgo: 'Mercury', Libra: 'Venus', Scorpio: 'Mars', Sagittarius: 'Jupiter', Capricorn: 'Saturn', Aquarius: 'Saturn', Pisces: 'Jupiter' };
const signAt = (lon)=>SIGNS12[Math.floor((((lon % 360) + 360) % 360) / 30)];
function mkResult(opt){
	const o = opt || {};
	const asc = o.asc !== undefined ? o.asc : 45;
	const lon = { Sun: 100, Moon: 185, Mercury: 95, Venus: 60, Mars: 15, Jupiter: 130, Saturn: 183, ...(o.lon || {}) };
	const houseOf = (l)=>'House' + (Math.floor((((l - asc) % 360) + 360) % 360 / 30) + 1);
	const P = (id, speed, extra)=>({ id, type: 'Planet', lon: lon[id], sign: signAt(lon[id]), signlon: lon[id] % 30, house: houseOf(lon[id]), lonspeed: speed, movedir: 'Direct', selfDignity: [], ...(extra || {}) });
	const objs = [
		{ id: 'Asc', type: 'Angle', lon: asc, sign: signAt(asc), signlon: asc % 30 },
		{ id: 'MC', type: 'Angle', lon: (asc + 270) % 360, sign: signAt(asc + 270), signlon: (asc + 270) % 30 },
		P('Sun', 0.98), P('Moon', 13.2, (o.extra || {}).Moon), P('Mercury', 1.4), P('Venus', 1.1, (o.extra || {}).Venus), P('Mars', 0.6), P('Jupiter', 0.08), P('Saturn', 0.03),
	];
	const houses = SIGNS12.map((_s, i)=>{ const l = (asc + i * 30) % 360; const sg = signAt(l); return { id: 'House' + (i + 1), lon: l, sign: sg, signlon: l % 30, ruler: RULERS[sg], planets: [] }; });
	const r = {
		chart: { objects: objs, houses, isDiurnal: true },
		aspects: { normalAsp: { Sun: slot(), Moon: slot(), Mercury: slot(), Venus: slot(), Mars: slot(), Jupiter: slot(), Saturn: slot() } },
		receptions: {}, mutuals: {}, surround: null, lots: [],
		params: { birth: '2026-01-01' },
	};
	(o.moonApplying || [{ id: 'Jupiter', asp: 120, orb: 6 }]).forEach((a)=>r.aspects.normalAsp.Moon.Applicative.push(a));
	return r;
}
const judge = (r, cat, overrides)=>{ __resetHoraryMemoForTest(); return runHorary(r, cat, horaryJudgeOpts('classical', overrides || null, null)); };
const texts = (v)=>v.positive.concat(v.negative).map((x)=>x.text);
const dupes = (arr)=>arr.filter((x, i)=>arr.indexOf(x) !== i);
// 金星(命主兼疾病宫主)喜乐 + 得时:两面旗都打上,才看得出「推两遍」
const FLAGGED = { extra: { Venus: { joy: true, hayyiz: 'Hayyiz' } } };

describe('同主一星:一颗星只算一次', ()=>{
	test.each([['legacy'], ['v2']])('裁决 %s:证词无重复,金星状态 / 喜乐 / 得时各只一条', (profile)=>{
		const j = judge(mkResult(FLAGGED), 'health', { verdictProfile: profile });
		expect([j.significators.querentKey, j.significators.quesitedKey]).toEqual(['venus', 'venus']);
		expect(dupes(texts(j.verdict))).toEqual([]);
		// 状态证词条数 = 金星非中性发现的条数(不是两倍)
		const findings = (j.conditions.venus.findings || []).filter((f)=>f.polarity === 'positive' || f.polarity === 'negative');
		expect(findings.length).toBeGreaterThan(0);
		const condCount = j.verdict.positive.concat(j.verdict.negative).filter((x)=>x.source === 'condition').length;
		expect(condCount).toBe(findings.length);
		if(profile === 'v2'){
			expect(j.verdict.positive.filter((x)=>x.factor === 'joy').length).toBe(1);
			expect(j.verdict.positive.filter((x)=>x.factor === 'hayyiz').length).toBe(1);
		}
	});
	test('v2 证词收集直接拿到两个相同的主星键(不经引擎调用层)也只算一次', ()=>{
		const j = judge(mkResult(FLAGGED), 'health', { verdictProfile: 'v2' });
		const pool = collectTestimoniesV2({ perf: null, moon: { findings: [] }, conds: j.conditions, thirds: null, querentKey: 'venus', quesitedKey: 'venus', facts: j.facts, sigs: {} });
		const all = pool.positive.concat(pool.negative).map((x)=>x.text);
		expect(all.length).toBeGreaterThan(0);
		expect(dupes(all)).toEqual([]);
	});
	test('完成度三分:按职位数(命主 / 月亮 / 事项主各一份),共用星的状态代表两份;safe / unsafe 只列不同的星', ()=>{
		const j = judge(mkResult(), 'health');
		expect(j.thirds.total).toBe(3);
		expect(j.thirds.safe.concat(j.thirds.unsafe).sort()).toEqual(['moon', 'venus']);
		expect(j.thirds.sharedStar).toBe(true);
		expect(j.thirds.stars).toBe(2);
		expect(buildHorarySnapshot(j, null, {})).toContain(`（${THIRDS_SHARED_NOTE}）`);
		// 共用星与月亮四种组合:都安全 = 全成;只共用星安全 = 2/3;只月亮安全 = 1/3;都不安全 = none
		const f = buildFacts(mkResult());
		const set = (k, ok)=>{ f.planets[k] = { ...f.planets[k], retro: !ok, combustion: null, dignityScore: 0 }; };
		const combo = (v, m)=>{ set('venus', v); set('moon', m); return completionThirds(f, ['venus', 'moon', 'venus']); };
		expect([combo(true, true), combo(true, false), combo(false, true), combo(false, false)].map((t)=>[t.count, t.total, t.fraction]))
			.toEqual([[3, 3, 'all'], [2, 3, '2/3'], [1, 3, '1/3'], [0, 3, 'none']]);
		// 三颗不同的星不带 sharedStar
		const three = completionThirds(buildFacts(mkResult()), ['venus', 'moon', 'jupiter']);
		expect([three.total, three.sharedStar]).toEqual([3, undefined]);
	});
	test('恒星会合:同一个黄经只命中一次,点名写「命主/事项·金星」;v2 凶星证词只一条', ()=>{
		const j = judge(mkResult(), 'health', { verdictProfile: 'v2' });
		const keys = j.fixedStars.map((s)=>`${s.star}@${s.pointLon}`);
		expect(dupes(keys)).toEqual([]);
		const venusHits = j.fixedStars.filter((s)=>s.pointLon === 60);
		expect(venusHits.length).toBeGreaterThan(0);
		venusHits.forEach((s)=>expect(s.point).toBe('命主/事项·金星'));
		const bad = j.verdict.negative.filter((x)=>x.factor === 'star_bad' && x.text.indexOf('金星') >= 0);
		expect(bad.length).toBe(venusHits.filter((s)=>s.nature === 'caution').length);
	});
	test('点位行:同主一星并写职名;法 D 月亮兼问者只出「命主·月亮」;两颗不同的星照旧三行', ()=>{
		expect(significatorPointRows('venus', 'venus')).toEqual([{ key: 'venus', label: '命主/事项' }, { key: 'moon', label: '月亮' }]);
		expect(significatorPointRows('moon', 'venus')).toEqual([{ key: 'moon', label: '命主' }, { key: 'venus', label: '事项' }]);
		expect(significatorPointRows('mars', 'venus')).toEqual([{ key: 'mars', label: '命主' }, { key: 'venus', label: '事项' }, { key: 'moon', label: '月亮' }]);
	});
	test('法 D:三分的不同星是月亮与金星(月亮兼问者,按职位计两份);月亮升格整项跳过(不对月亮自己说「命主星无力」);月亮点位不重复', ()=>{
		// 月亮挪到轩辕十四上,看月亮点位是否只命中一次
		const j = judge(mkResult({ lon: { Moon: 150.3 } }), 'health', { onePlanetBoth: 'D' });
		expect(j.significators.querentKey).toBe('moon');
		expect(j.thirds.safe.concat(j.thirds.unsafe).sort()).toEqual(['moon', 'venus']);
		expect([j.thirds.total, j.thirds.stars, j.thirds.sharedStar]).toEqual([3, 2, true]);
		expect([j.moonPromotion.promote, j.moonPromotion.reasons, j.moonPromotion.skipped]).toEqual([false, [], 'shared_ruler_D']);
		const moonHits = j.fixedStars.filter((s)=>s.pointLon === 150.3);
		expect(moonHits.length).toBe(1);
		expect(moonHits[0].point).toBe('命主·月亮');
		expect(buildHorarySnapshot(j, null, {})).toContain('月亮已按同主一星法 D 代表问者，不再另判月亮升格。');
	});
});

describe('法 E 拆不开:注记照实写', ()=>{
	// 上升摩羯 15°(命主土星),2 宫水瓶 15°(财物宫主也是土星);宫头 almuten 即土星
	const r = ()=>mkResult({ asc: 285, lon: { Saturn: 290 } });
	test('宫头 almuten 即共用星 → 「未能拆分…按不特别处置」,不说已拆出另一象征星', ()=>{
		const f = buildFacts(r());
		const am = almutenAt(f.houses[2].lon, { isDiurnal: true, termsVariant: 2, tripSystem: 'ptolemaic' });
		expect(am.winners).toEqual(['saturn']);   // 前提:这张盘的宫头 almuten 正是共用星
		const j = judge(r(), 'wealth', { onePlanetBoth: 'E' });
		expect([j.significators.querentKey, j.significators.quesitedKey]).toEqual(['saturn', 'saturn']);
		expect(j.significators.sharedRuler.note).toBe('同主一星（法E）未能拆分：宫头 almuten 即共用星 土星，按不特别处置。');
		expect(j.significators.sharedRuler.almutenSplit).toBeUndefined();
		const snap = buildHorarySnapshot(j, null, {});
		expect(snap).toContain('未能拆分');
		expect(snap).not.toContain('拆出另一象征星');
		// 不特别处置 = 与不选法同一裁决
		const none = judge(r(), 'wealth', { onePlanetBoth: '' });
		expect([j.verdict.leaning, j.verdict.posScore, j.verdict.negScore]).toEqual([none.verdict.leaning, none.verdict.posScore, none.verdict.negScore]);
	});
});

describe('「综合」类兜底取事项主:不把命主星本身选进来', ()=>{
	// 上升白羊 15°(命主火星);月亮入相火星最近、木星次之
	const base = { asc: 15 };
	test('月亮下一个入相的正是命主星 → 取再下一个', ()=>{
		const j = judge(mkResult({ ...base, moonApplying: [{ id: 'Mars', asp: 180, orb: 1 }, { id: 'Jupiter', asp: 120, orb: 6 }] }), 'general');
		expect([j.significators.querentKey, j.significators.quesitedKey]).toEqual(['mars', 'jupiter']);
		expect(j.moonPromotion.reasons).not.toContain('同主一星');
		expect(j.perfection && j.perfection.sameSignificator).toBeFalsy();
	});
	test('只入相命主星 → 按无事项主(事项守护星未定),不误报同主一星', ()=>{
		const j = judge(mkResult({ ...base, moonApplying: [{ id: 'Mars', asp: 180, orb: 1 }] }), 'general');
		expect([j.significators.querentKey, j.significators.quesitedKey]).toEqual(['mars', null]);
		expect(j.significators.sharedRuler).toBe(null);
		expect(j.perfection).toBe(null);
		expect(j.queries.goodEvil.text).toBe('事项守护星未定。');
		expect(j.moonPromotion.reasons).not.toContain('同主一星');
	});
});

describe('月亮兼任征象星:落天蝎这一件事只记一次', ()=>{
	// 上升巨蟹(命主 = 月亮),月亮在天蝎 5°
	const moonQuerent = ()=>mkResult({ asc: 95, lon: { Moon: 215 }, extra: { Moon: { selfDignity: ['fall'] } } });
	test.each([['legacy'], ['v2']])('裁决 %s:「月亮的故事」记了落陷,征象星状态里的「落陷 / 失势」不再入天平;判读卡照旧列出', (profile)=>{
		const j = judge(moonQuerent(), 'health', { verdictProfile: profile });
		expect(j.significators.querentKey).toBe('moon');
		const all = texts(j.verdict);
		expect(all.filter((t)=>/落陷于天蝎/.test(t)).length).toBe(1);
		expect(all.filter((t)=>/月亮 落陷\/失势/.test(t))).toEqual([]);
		expect((j.conditions.moon.findings || []).some((f)=>f.key === 'dignity' && f.polarity === 'negative')).toBe(true);
	});
	test('月亮不兼任征象星时照旧(月亮状态本就不入两主状态证词)', ()=>{
		const j = judge(mkResult({ lon: { Moon: 215 }, extra: { Moon: { selfDignity: ['fall'] } } }), 'health');
		expect(j.significators.querentKey).toBe('venus');
		expect(texts(j.verdict).filter((t)=>/落陷于天蝎/.test(t)).length).toBe(1);
	});
});

describe('同主一星:事项宫头逐度总管是共用星,不当成「事在问者掌中」另一条证词', ()=>{
	test('v2:共用星即宫头总管时不加这一条;判读卡里的 almuten 照旧', ()=>{
		// 上升白羊 15°、问死亡 / 遗产(8 宫天蝎 15°):火星兼命主与 8 宫主,天蝎 15° 的逐度总管也是火星
		const j = judge(mkResult({ asc: 15 }), 'death', { verdictProfile: 'v2' });
		expect([j.significators.querentKey, j.significators.quesitedKey]).toEqual(['mars', 'mars']);
		expect(j.almuten.quesitedCusp.winners).toContain('mars');
		expect(texts(j.verdict).filter((t)=>/事在问者掌中/.test(t))).toEqual([]);
	});
});

describe('职名照实写:身兼两职并写;问者星就是月亮时不写「月亮 ＋ 月亮」', ()=>{
	test('同主一星:征象力量写「金星(问卜者 / 疾病)」,只一行', ()=>{
		const snap = buildHorarySnapshot(judge(mkResult(), 'health'), null, {});
		expect(snap).toContain('◆ 金星（问卜者 / 疾病）');
		expect((snap.match(/◆ 金星/g) || []).length).toBe(1);
	});
	test('法 D:问卜者 = 月亮(共用星让给所问之事);上升巨蟹:1 宫主月亮兼共同征象', ()=>{
		const d = buildHorarySnapshot(judge(mkResult(), 'health', { onePlanetBoth: 'D' }), null, {});
		expect(d).toContain('问卜者 = 月亮（同主一星法 D：1宫主 金星 让给所问之事）');
		expect(d).not.toContain('月亮 ＋ 月亮');
		const cancer = buildHorarySnapshot(judge(mkResult({ asc: 95 }), 'health'), null, {});
		expect(cancer).toContain('问卜者 = 1宫主 月亮（兼共同征象）');
		expect(cancer).not.toContain('月亮 ＋ 月亮');
	});
});
