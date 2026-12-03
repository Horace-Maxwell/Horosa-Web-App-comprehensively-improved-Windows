// 卜卦盘页面「判读参数」各档的语义金标:同一张手工合成盘(后端 Result 真形状),只拨一个档,
// 引擎(runHorary,opts 按页面同一层级 horaryJudgeOpts 组)输出必须恰是标签所说的口径。
// 期望值一律按定义 / 古典规则手算(阈值夹逼、转宫法 P+T−1、九格应期表、三分主表、逐度总管加权),
// 不拿被测函数自己的输出当期望。
import { runHorary, __resetHoraryMemoForTest } from '../../divination/horary/horaryEngine';
import { horaryJudgeOpts, horaryBackendFields } from '../../divination/horary/horarySchools';
import { MEAN_DAILY_MOTION } from '../../divination/data/planets';

function slot(){ return { Applicative: [], Separative: [], Exact: [], None: [], Obvious: [] }; }
const SIGNS12 = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const RULERS = { Aries: 'Mars', Taurus: 'Venus', Gemini: 'Mercury', Cancer: 'Moon', Leo: 'Sun', Virgo: 'Mercury', Libra: 'Venus', Scorpio: 'Mars', Sagittarius: 'Jupiter', Capricorn: 'Saturn', Aquarius: 'Saturn', Pisces: 'Jupiter' };
const signAt = (lon)=>SIGNS12[Math.floor((((lon % 360) + 360) % 360) / 30)];
// 合成盘:上升 ascLon(缺省白羊 15°),等宫自上升起;昼盘。月亮缺省有一入相(不空亡),各星宫位可改
function mkResult(over, ascLon){
	const asc = ascLon === undefined ? 15 : ascLon;
	const P = (id, lon, house, speed, extra)=>({ id, type: 'Planet', lon, sign: signAt(lon), signlon: lon % 30, house, lonspeed: speed, movedir: 'Direct', selfDignity: [], ...(extra || {}) });
	const objs = [
		{ id: 'Asc', type: 'Angle', lon: asc, sign: signAt(asc), signlon: asc % 30 },
		{ id: 'MC', type: 'Angle', lon: (asc + 270) % 360, sign: signAt(asc + 270), signlon: (asc + 270) % 30 },
		P('Sun', 100, 'House4', 0.98),
		P('Moon', 185, 'House7', 13.2),   // 天秤 5°:在燃烧之路(天秤 15°–天蝎 15°)之外
		P('Mercury', 95, 'House4', 1.4),
		P('Venus', 45, 'House2', 1.1, { selfDignity: ['ruler'] }),
		P('Mars', 15, 'House1', 0.6, { selfDignity: ['ruler'] }),
		P('Jupiter', 130, 'House5', 0.08),
		P('Saturn', 250, 'House9', 0.03),
	];
	const houses = SIGNS12.map((_s, i)=>{ const lon = (asc + i * 30) % 360; const sg = signAt(lon); return { id: 'House' + (i + 1), lon, sign: sg, signlon: lon % 30, ruler: RULERS[sg], planets: [] }; });
	const r = {
		chart: { objects: objs, houses, isDiurnal: true },
		aspects: { normalAsp: { Sun: slot(), Moon: slot(), Mercury: slot(), Venus: slot(), Mars: slot(), Jupiter: slot(), Saturn: slot() } },
		receptions: {}, mutuals: {}, surround: null, lots: [],
		params: { birth: '2026-01-01' },
	};
	r.aspects.normalAsp.Moon.Applicative.push({ id: 'Jupiter', asp: 120, orb: 6 });   // 月不空(避免空亡类考量混入)
	if(over){ over(r); }
	return r;
}
const obj = (r, id)=>r.chart.objects.find((o)=>o.id === id);
const move = (r, id, lon, house, extra)=>{ Object.assign(obj(r, id), { lon, sign: signAt(lon), signlon: lon % 30, ...(house ? { house } : {}), ...(extra || {}) }); };
// 页面同一层级:流派(经典主流)+ 判读参数面板覆盖 + 全局层
const judge = (r, category, overrides, globals)=>{ __resetHoraryMemoForTest(); return runHorary(r, category, horaryJudgeOpts('classical', overrides || null, globals || null)); };
const warnKeys = (j)=>j.radicality.warnings.map((w)=>w.key);
const item = (j, key)=>j.radicality.considerations.items.find((c)=>c.key === key);

describe('命度过早阈值:命度 < 阈值才警示,「不启用」恒不警示', ()=>{
	// 命度 1.0° / 2.5° / 4.0° 三点夹住 2° / 3° / 5° 三个门槛
	const expectHit = (deg, T)=>T > 0 && deg < T;
	test.each([[0, '不启用'], [2, '2°'], [3, '3°'], [5, '5°']])('命度过早阈值 %s(%s)', (T)=>{
		[1.0, 2.5, 4.0].forEach((deg)=>{
			const j = judge(mkResult(null, deg), 'marriage', { ascEarlyDeg: T });
			const want = expectHit(deg, T);
			expect([deg, T, warnKeys(j).includes('asc_early')]).toEqual([deg, T, want]);
			expect([deg, T, item(j, 'asc_early').hit]).toEqual([deg, T, want]);
			expect(warnKeys(j).includes('asc_late')).toBe(false);
		});
	});
});

describe('命度过晚阈值:命度 > 阈值才警示,「不启用」(30°)恒不警示', ()=>{
	// 命度 26° / 27.5° / 28.5° / 29.5° 夹住 25° / 27° / 28° 三个门槛
	test.each([[25, '25°'], [27, '27°'], [28, '28°'], [30, '不启用']])('命度过晚阈值 %s(%s)', (T)=>{
		[26, 27.5, 28.5, 29.5].forEach((deg)=>{
			const j = judge(mkResult(null, deg), 'marriage', { ascLateDeg: T });
			const want = deg > T;
			expect([deg, T, warnKeys(j).includes('asc_late')]).toEqual([deg, T, want]);
			expect([deg, T, item(j, 'asc_late').hit]).toEqual([deg, T, want]);
		});
		if(T === 30){ [26, 27.5, 28.5, 29.5].forEach((deg)=>expect(warnKeys(judge(mkResult(null, deg), 'marriage', { ascLateDeg: T }))).not.toContain('asc_late')); }
	});
});

describe('考量硬度:严格档追加「土星落七宫 / 七宫主受克」;总判阶梯 警示 / 宽松 / 严格', ()=>{
	test('考量硬度 strict(严格):追加两条判断前考量,七宫为事项宫的类别不套七宫主一条', ()=>{
		// 土星落七宫;七宫主金星逆行(受克)
		const mk = ()=>mkResult((r)=>{ move(r, 'Saturn', 200, 'House7'); obj(r, 'Venus').movedir = 'Retrograde'; });
		const warn = judge(mk(), 'career', { considerationsMode: 'warn' });
		const strict = judge(mk(), 'career', { considerationsMode: 'strict' });
		expect(warnKeys(warn)).not.toContain('saturn_7th');
		expect(warnKeys(warn)).not.toContain('l7_afflicted');
		expect(warnKeys(strict)).toEqual(expect.arrayContaining(['saturn_7th', 'l7_afflicted']));
		// 问婚姻:七宫即事项宫 → 七宫主受克不作「占星师受损」
		const strictMarriage = judge(mk(), 'marriage', { considerationsMode: 'strict' });
		expect(warnKeys(strictMarriage)).toContain('saturn_7th');
		expect(warnKeys(strictMarriage)).not.toContain('l7_afflicted');
	});
	// 定盘页总判(页面 HoraryJudgment 定盘页签):未救济命中条数 n 对三档的判语
	global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上
	const ReactDOMServer = require('react-dom/server');
	const HoraryJudgment = require('../../components/horary/HoraryJudgment').default;
	const overall = (j, mode)=>{
		const html = ReactDOMServer.renderToStaticMarkup(new HoraryJudgment({}).renderGrounding(j, { considerationsMode: mode }));
		const m = html.match(/定盘总判：([^<]+)</);
		return m ? m[1] : null;
	};
	// n=1:命度 1°(过早);n=2:再加土星落一宫(土星一宫);n=3:再加象征星末度(命主火星 29.5°)
	const chartWithHits = (n)=>mkResult((r)=>{
		if(n >= 2){ move(r, 'Saturn', 10, 'House1'); }
		if(n >= 3){ move(r, 'Mars', 29.5, 'House1'); }
	}, 1.0);
	const hits = (j)=>j.radicality.considerations.items.filter((c)=>c.hit && !c.mitigated && c.severity === 'warn').map((c)=>c.key);
	test.each([['warn', '警示'], ['lenient', '宽松'], ['strict', '严格']])('考量硬度 %s(%s)总判阶梯', (mode)=>{
		const want = {
			warn: ['可判', '慎判', '慎判', '建议改述问题或另择时'],
			lenient: ['可判', '可判（宽松档）', '可判（宽松档）', '可判（宽松档）'],
			strict: ['可判', '慎判（严格档）', '建议改述问题或另择时', '建议改述问题或另择时'],
		}[mode];
		[0, 1, 2, 3].forEach((n)=>{
			const j = judge(n === 0 ? mkResult() : chartWithHits(n), 'marriage', { considerationsMode: mode });
			expect([n, hits(j).length]).toEqual([n, n]);
			expect([n, overall(j, mode)]).toEqual([n, want[n]]);
		});
	});
});

describe('完成法严格度:标准 = 有接纳的刑冲照成;严格 = 成而后悔;宽松 = 不作机械截断', ()=>{
	// 火星(命主)以 90° 入相金星(七宫主),两星庙旺互容
	const hardWithReception = ()=>mkResult((r)=>{
		r.aspects.normalAsp.Mars.Applicative.push({ id: 'Venus', asp: 90, orb: 3 });
		r.mutuals = { normal: [{ planetA: { id: 'Mars', rulerShip: ['ruler'] }, planetB: { id: 'Venus', rulerShip: ['exalt'] } }] };
	});
	// 火星以 120° 入相金星还差 5°,土星以 60° 入相金星只差 2°(抢先)
	const prohibited = ()=>mkResult((r)=>{
		r.aspects.normalAsp.Mars.Applicative.push({ id: 'Venus', asp: 120, orb: 5 });
		r.aspects.normalAsp.Saturn.Applicative.push({ id: 'Venus', asp: 60, orb: 2 });
	});
	test('完成法严格度 standard(标准)', ()=>{
		const p = judge(hardWithReception(), 'marriage', { perfectionStrict: 'standard' }).perfection;
		expect([p.perfects, p.method, p.ease, !!p.regret]).toEqual([true, 'application', 'hard', false]);
		const q = judge(prohibited(), 'marriage', { perfectionStrict: 'standard' }).perfection;
		expect([q.perfects, q.destroyed, q.destruction, q.interferer]).toEqual([false, true, 'prohibition', 'saturn']);
	});
	test('完成法严格度 strict(严格)', ()=>{
		const p = judge(hardWithReception(), 'marriage', { perfectionStrict: 'strict' }).perfection;
		expect([p.perfects, p.method, p.ease, p.regret]).toEqual([true, 'application', 'hard', true]);
		const q = judge(prohibited(), 'marriage', { perfectionStrict: 'strict' }).perfection;
		expect([q.destroyed, q.destruction]).toEqual([true, 'prohibition']);
	});
	test('完成法严格度 lenient(宽松)', ()=>{
		const q = judge(prohibited(), 'marriage', { perfectionStrict: 'lenient' }).perfection;
		expect([q.perfects, q.destroyed, q.method, q.ease]).toEqual([true, false, 'application', 'easy']);
		const p = judge(hardWithReception(), 'marriage', { perfectionStrict: 'lenient' }).perfection;
		expect([p.perfects, !!p.regret]).toEqual([true, false]);
	});
});

describe('问谁的事:用事宫按转宫法从该人起算(P 宫的第 T 宫 = 本盘 P+T−1 宫)', ()=>{
	// 问「X 的财物」(本宫 2):起算宫取标签里的数;父母随父母宫两派取父宫(传统 4 / 现代 10)
	const LABELS = { child: '子女（5 起）', sibling: '兄弟姊妹（3 起）', friend: '朋友（11 起）', boss: '上司（10 起）', pet: '宠物（6 起）' };
	const CN = { child: '子女', sibling: '兄弟姊妹', friend: '朋友', boss: '上司', pet: '宠物', parent: '父母' };
	const derived = (P, T)=>((P + T - 2) % 12) + 1;
	const rulerOf = (h)=>RULERS[SIGNS12[h - 1]].toLowerCase();   // 白羊起的等宫
	test.each(Object.keys(LABELS).map((k)=>[k, LABELS[k]]))('问谁的事 %s(%s)', (scope, label)=>{
		const P = Number(label.match(/（(\d+) 起）/)[1]);
		const j = judge(mkResult(), 'wealth', { personScope: scope });
		const s = j.significators;
		expect(s.quesitedHouse).toBe(derived(P, 2));
		expect(s.quesitedKey).toBe(rulerOf(derived(P, 2)));
		expect(s.quesitedLabel).toBe(`${CN[scope]}的财物`);
		expect(s.turned).toEqual({ personScope: scope, personHouse: P, radicalHouse: 2, turnedHouse: derived(P, 2) });
	});
	test('转宫法古典例:兄弟的钱 = 4 宫,子女的钱 = 6 宫', ()=>{
		expect(judge(mkResult(), 'wealth', { personScope: 'sibling' }).significators.quesitedHouse).toBe(4);
		expect(judge(mkResult(), 'wealth', { personScope: 'child' }).significators.quesitedHouse).toBe(6);
	});
	test('问谁的事 parent(父母(随两派))', ()=>{
		const trad = judge(mkResult(), 'wealth', { personScope: 'parent', parentHousesVariant: 'traditional' }).significators;
		const modern = judge(mkResult(), 'wealth', { personScope: 'parent', parentHousesVariant: 'modern' }).significators;
		expect([trad.quesitedHouse, trad.turned.personHouse]).toEqual([derived(4, 2), 4]);
		expect([modern.quesitedHouse, modern.turned.personHouse]).toEqual([derived(10, 2), 10]);
		expect(trad.quesitedLabel).toBe('父母的财物');
	});
});

describe('父母宫:传统 4 父 / 10 母,现代 4 母 / 10 父', ()=>{
	const rulerOf = (h)=>RULERS[SIGNS12[h - 1]].toLowerCase();
	test.each([['traditional', { father: 4, mother: 10 }], ['modern', { father: 10, mother: 4 }]])('父母宫 %s', (variant, houses)=>{
		['father', 'mother'].forEach((cat)=>{
			const s = judge(mkResult(), cat, { parentHousesVariant: variant }).significators;
			expect([cat, s.quesitedHouse, s.quesitedKey]).toEqual([cat, houses[cat], rulerOf(houses[cat])]);
		});
	});
});

describe('应期基准星:九格表(角/续/果 × 基本/固定/变动)取入相星 / 被入相星;按宫 = 两星同属一类时皆果天 / 皆续周 / 皆角月', ()=>{
	// 火星(命主)以 120° 入相金星还差 3°
	const app = (marsLon, marsHouse, venusLon, venusHouse)=>mkResult((r)=>{
		move(r, 'Mars', marsLon, marsHouse); move(r, 'Venus', venusLon, venusHouse);
		r.aspects.normalAsp.Mars.Applicative.push({ id: 'Venus', asp: 120, orb: 3 });
	});
	const unit = (r, variant)=>{ const t = judge(r, 'marriage', { timingVariant: variant }).timing; return [t.unit, t.quantity]; };
	test('应期基准星 applier(看入相星)', ()=>{
		expect(unit(app(15, 'House1', 45, 'House2'), 'applier')).toEqual(['天', 3]);     // 火星 角宫 × 白羊基本座 = 天
		expect(unit(app(75, 'House3', 165, 'House6'), 'applier')).toEqual(['年', 3]);   // 火星 果宫 × 双子变动座 = 年
		expect(unit(app(135, 'House5', 45, 'House2'), 'applier')).toEqual(['年', 3]);   // 火星 续宫 × 狮子固定座 = 年
	});
	test('应期基准星 applied(看被入相星)', ()=>{
		const t = judge(app(15, 'House1', 45, 'House2'), 'marriage', { timingVariant: 'applied' }).timing;
		expect([t.unit, t.baseKey]).toEqual(['年', 'venus']);   // 金星 续宫 × 金牛固定座 = 年(入相星火星那格是「天」)
		const t2 = judge(app(15, 'House1', 75, 'House3'), 'marriage', { timingVariant: 'applied' }).timing;
		expect([t2.unit, t2.baseKey]).toEqual(['年', 'venus']);   // 金星 果宫 × 双子变动座 = 年
		const t3 = judge(app(135, 'House5', 15, 'House1'), 'marriage', { timingVariant: 'applied' }).timing;
		expect(t3.unit).toBe('天');   // 金星 角宫 × 白羊基本座 = 天(入相星火星那格是「年」)
	});
	test('应期基准星 byHouse(按宫)', ()=>{
		expect(unit(app(75, 'House3', 165, 'House6'), 'byHouse')).toEqual(['天', 3]);   // 皆果 → 天(九格表此处是「年」)
		expect(unit(app(135, 'House5', 45, 'House2'), 'byHouse')).toEqual(['周', 3]);   // 皆续 → 周(九格表此处是「年」)
		expect(unit(app(15, 'House1', 195, 'House7'), 'byHouse')).toEqual(['月', 3]);   // 皆角 → 月(九格表此处是「天」)
		expect(unit(app(15, 'House1', 45, 'House2'), 'byHouse')).toEqual(['天', 3]);    // 一角一续:不同类 → 回九格表(火星角 × 基本 = 天)
	});
});

describe('应期修正链 / 实时凌犯参考', ()=>{
	const app = (marsSpeed)=>mkResult((r)=>{ obj(r, 'Mars').lonspeed = marsSpeed; r.aspects.normalAsp.Mars.Applicative.push({ id: 'Venus', asp: 120, orb: 3 }); });
	test('火星平均日行 = 360° / 686.98 日', ()=>{ expect(Math.abs(MEAN_DAILY_MOTION.mars - 360 / 686.98)).toBeLessThan(0.001); });
	test('应期修正链 开:入相星快于平均日行 ×0.8、慢于 ×1.25,只改数目不改单位;角宫有力取快值', ()=>{
		const fast = judge(app(0.6), 'marriage', { timingModifiers: true }).timing;
		expect([fast.unit, fast.quantity, fast.adjustedQuantity]).toEqual(['天', 3, 2.4]);
		expect(fast.modifiers.some((m)=>m.includes('×0.8'))).toBe(true);
		expect(fast.modifiers.some((m)=>m.includes('角宫且有力'))).toBe(true);
		const slow = judge(app(0.3), 'marriage', { timingModifiers: true }).timing;
		expect([slow.unit, slow.quantity, slow.adjustedQuantity]).toEqual(['天', 3, 3.8]);   // 3 × 1.25 = 3.75
		expect(slow.modifiers.some((m)=>m.includes('×1.25'))).toBe(true);
		const off = judge(app(0.6), 'marriage', { timingModifiers: false }).timing;
		expect(off.modifiers).toBeUndefined();
		expect(off.adjustedQuantity).toBeUndefined();
	});
	test('实时凌犯参考 关:不出折算;开:天数 = 差度 / |相对日速| = 3 / |0.6 − 1.1| = 6', ()=>{
		expect(judge(app(0.6), 'marriage', { timingSecondLaw: false }).timing.secondLaw).toBeUndefined();
		expect(judge(app(0.6), 'marriage', { timingSecondLaw: true }).timing.secondLaw.days).toBe(6);
	});
});

describe('同主一星裁决(命主 = 事项主):上升金牛问疾病(6 宫天秤),金星身兼两职', ()=>{
	const shared = (over)=>mkResult(over, 45);
	test('同主一星 不特别处置(空档):共用星照旧双任,不选法', ()=>{
		const j = judge(shared(), 'health', { onePlanetBoth: '' });
		expect([j.significators.querentKey, j.significators.quesitedKey]).toEqual(['venus', 'venus']);
		expect(j.significators.sharedRuler).toEqual({ planet: 'venus', method: null });
	});
	test('同主一星 法D:问者改由月亮代表', ()=>{
		const s = judge(shared(), 'health', { onePlanetBoth: 'D' }).significators;
		expect([s.querentKey, s.quesitedKey, s.sharedRuler.method]).toEqual(['moon', 'venus', 'D']);
	});
	test('同主一星 法C:查共用星被谁容纳 —— 被容纳偏成,未被容纳偏不成', ()=>{
		const none = judge(shared(), 'health', { onePlanetBoth: 'C' }).significators.sharedRuler;
		expect([none.received, none.receivedBy]).toEqual([false, []]);
		expect(none.note).toContain('偏不成');
		const rec = judge(shared((r)=>{ r.receptions = { normal: [{ beneficiary: 'Venus', supplier: 'Saturn', supplierRulerShip: ['exalt'], beneficiaryDignity: [] }] }; }), 'health', { onePlanetBoth: 'C' }).significators.sharedRuler;
		expect([rec.received, rec.receivedBy]).toEqual([true, ['saturn']]);
		expect(rec.note).toContain('偏成');
	});
	test('同主一星 法E:事项改由事项宫头(天秤 15°)逐度总管代表', ()=>{
		// 天秤 15° 昼盘:金星庙 5;土星旺 4 + 风象昼三分主 3 + 第二旬面 1 = 8;界(经典传本 11–19)木星 2 → 总管土星
		const j = judge(shared(), 'health', { onePlanetBoth: 'E' });
		expect(j.almuten.quesitedCusp.scores).toEqual({ venus: 5, saturn: 8, jupiter: 2 });
		expect([j.significators.querentKey, j.significators.quesitedKey, j.significators.sharedRuler.almutenSplit]).toEqual(['venus', 'saturn', 'saturn']);
	});
});

describe('时主一致口径:行星统辖版 = 时主是上升星座三分主之一;落座元素版 = 时主与命主落座同元素;两口径任一', ()=>{
	// 上升白羊(火象):火象三分主 日 / 木(+土 共主)。命主火星落白羊(火)
	const mk = (hourRuler, lon)=>mkResult((r)=>{ r.chart.timerStar = hourRuler; move(r, hourRuler, lon); });
	const agree = (r, variant)=>{ const ha = judge(r, 'marriage', { hourAgreementVariant: variant }).radicality.hourAgreement; return [ha.agree, ha.hits.map((h)=>h.key).sort()]; };
	const lillyOnly = ()=>mk('Jupiter', 100);   // 时主木星(火象三分主)落巨蟹(水象)
	const bonattiOnly = ()=>mk('Venus', 255);   // 时主金星(非火象三分主)落射手(火象)
	const neither = ()=>mk('Venus', 45);        // 时主金星落金牛(土象)
	test('时主一致 lilly(行星统辖版)', ()=>{
		expect(agree(lillyOnly(), 'lilly')).toEqual([true, ['triplicity_lilly']]);
		expect(agree(bonattiOnly(), 'lilly')).toEqual([false, []]);
		expect(agree(neither(), 'lilly')).toEqual([false, []]);
	});
	test('时主一致 bonatti(落座元素版)', ()=>{
		expect(agree(lillyOnly(), 'bonatti')).toEqual([false, []]);
		expect(agree(bonattiOnly(), 'bonatti')).toEqual([true, ['triplicity_bonatti']]);
		expect(agree(neither(), 'bonatti')).toEqual([false, []]);
	});
	test('时主一致 either(两口径任一)', ()=>{
		expect(agree(lillyOnly(), 'either')).toEqual([true, ['triplicity_lilly']]);
		expect(agree(bonattiOnly(), 'either')).toEqual([true, ['triplicity_bonatti']]);
		expect(agree(neither(), 'either')).toEqual([false, []]);
	});
});

describe('容许度模式:后端档 = 只认后端相位表;无-orb 序列 = 按当前速度外推本座内能否精确', ()=>{
	// 火星白羊 10°(日行 0.6),金星双子 8°(日行 1.0):金星领先 58°、差距每日 +0.4 → 5 天后 60° 精确,
	// 届时火星白羊 13°、金星双子 13°,皆未出座。后端表里两星之间无相位
	const noTable = ()=>mkResult((r)=>{ move(r, 'Mars', 10, 'House1', { lonspeed: 0.6 }); move(r, 'Venus', 68, 'House3', { lonspeed: 1.0 }); });
	test('容许度模式 sequence(无-orb 序列)', ()=>{
		const p = judge(noTable(), 'marriage', { orbMode: 'sequence' }).perfection;
		expect([p.perfects, p.method, p.sequence, p.aspect.angle, p.ease]).toEqual([true, 'application', true, 60, 'easy']);
		expect(p.detail.join('')).toContain('约 5 天后');
	});
	// 注:后端相位表本身按什么容许度收录不在此证(缺省「简单相位计算 = 否」时按各星自有轨,不是半距和)
	test('容许度模式 backend:表里没有的相位不成事,表里有的照表成事', ()=>{
		const p = judge(noTable(), 'marriage', { orbMode: 'backend' }).perfection;
		expect([p.perfects, p.destroyed]).toEqual([false, false]);
		const withRow = judge(mkResult((r)=>{ move(r, 'Mars', 10, 'House1'); move(r, 'Venus', 68, 'House3'); r.aspects.normalAsp.Venus.Applicative.push({ id: 'Mars', asp: 60, orb: 2 }); }), 'marriage', { orbMode: 'backend' }).perfection;
		expect([withRow.perfects, withRow.method, !!withRow.sequence]).toEqual([true, 'application', false]);
	});
});

describe('抢先判据:按度差 = 第三星差度更小即抢先;按速度 = 比到达时间 t = 差度 / |相对日速|', ()=>{
	// 金星(日行 1.1)以 120° 入相火星(日行 0.6)差 4° → t = 4 / 0.5 = 8 天;
	// 水星(日行 0.7)以 60° 入相火星差 3° → t = 3 / 0.1 = 30 天:度差更小,到得更晚
	const mk = ()=>mkResult((r)=>{
		obj(r, 'Mercury').lonspeed = 0.7;
		r.aspects.normalAsp.Venus.Applicative.push({ id: 'Mars', asp: 120, orb: 4 });
		r.aspects.normalAsp.Mercury.Applicative.push({ id: 'Mars', asp: 60, orb: 3 });
	});
	test('抢先判据 degree(按度差)', ()=>{
		const p = judge(mk(), 'marriage', { interferenceTiming: 'degree' }).perfection;
		expect([p.perfects, p.destroyed, p.destruction, p.interferer]).toEqual([false, true, 'prohibition', 'mercury']);
	});
	test('抢先判据 speed(按速度折算到达时间)', ()=>{
		const p = judge(mk(), 'marriage', { interferenceTiming: 'speed' }).perfection;
		expect([p.perfects, p.destroyed, p.method]).toEqual([true, false, 'application']);
		// 反过来水星更快(日行 1.6 → t = 3 / 1.0 = 3 天 < 8 天):按速度也判抢先
		const fast = mk(); obj(fast, 'Mercury').lonspeed = 1.6;
		expect(judge(fast, 'marriage', { interferenceTiming: 'speed' }).perfection.destruction).toBe('prohibition');
	});
});

describe('撤回含换座变体 关:入相方精确前将出座不作撤回', ()=>{
	// 撤回作独立破坏 开;金星金牛 28°(剩 2°)以 120° 入相火星差 5°,顺行
	const mk = ()=>mkResult((r)=>{ move(r, 'Venus', 58, 'House2'); r.aspects.normalAsp.Venus.Applicative.push({ id: 'Mars', asp: 120, orb: 5 }); });
	test('撤回含换座变体 关 / 开', ()=>{
		const off = judge(mk(), 'marriage', { refranationAsDestruction: true, refranationIncludeSignChange: false }).perfection;
		expect([off.perfects, off.destroyed]).toEqual([true, false]);
		const on = judge(mk(), 'marriage', { refranationAsDestruction: true, refranationIncludeSignChange: true }).perfection;
		expect([on.perfects, on.destroyed, on.destruction]).toEqual([false, true, 'refranation']);
	});
});

describe('四座豁免注记 关:月空落豁免座也不出减凶注记', ()=>{
	// 月亮落金牛(豁免四座之一)且无入相 → 空亡
	const mk = ()=>mkResult((r)=>{ move(r, 'Moon', 50, 'House2'); r.aspects.normalAsp.Moon.Applicative.length = 0; });
	test('四座豁免注记 关 / 开', ()=>{
		const off = judge(mk(), 'marriage', { vocMitigateSigns: false }).moon;
		expect(off.voc).toBe(true);
		expect(off.findings.some((f)=>f.key === 'voc_mitigated_sign')).toBe(false);
		const on = judge(mk(), 'marriage', { vocMitigateSigns: true }).moon;
		expect(on.voc).toBe(true);   // 只加注记,不改判空
		expect(on.findings.some((f)=>f.key === 'voc_mitigated_sign')).toBe(true);
	});
});

describe('刑冲接纳门槛 庙旺或双次尊贵:两项次尊贵接纳可化解刑冲,一项不行', ()=>{
	// 金星以 90° 入相火星;火星接纳金星(金星落火星的界 + 三分)
	const mk = (ships)=>mkResult((r)=>{
		r.aspects.normalAsp.Venus.Applicative.push({ id: 'Mars', asp: 90, orb: 3 });
		r.receptions = { normal: [{ beneficiary: 'Venus', supplier: 'Mars', supplierRulerShip: ships, beneficiaryDignity: [] }] };
	});
	test('刑冲接纳门槛 strong_or_double_minor', ()=>{
		const dbl = judge(mk(['term', 'triplicity']), 'marriage', { receptionForHardAspects: 'strong_or_double_minor' }).perfection;
		expect([dbl.perfects, dbl.destroyed]).toEqual([true, false]);
		const single = judge(mk(['term']), 'marriage', { receptionForHardAspects: 'strong_or_double_minor' }).perfection;
		expect([single.perfects, single.destruction]).toEqual([false, 'no_reception_hard']);
		// 对照:庙旺级档两项次尊贵也不行
		expect(judge(mk(['term', 'triplicity']), 'marriage', { receptionForHardAspects: 'strong' }).perfection.destruction).toBe('no_reception_hard');
	});
});

describe('合日即所求时豁免:问子嗣(5 宫狮子,太阳为事项星),命主火星与太阳合相入相且在燃烧距内', ()=>{
	// 太阳狮子 14°,火星狮子 20°(同座 6° < 8°30′ → 燃烧);太阳以合相入相火星差 6°
	const mk = ()=>mkResult((r)=>{ move(r, 'Sun', 134, 'House5'); move(r, 'Mars', 140, 'House5'); r.aspects.normalAsp.Sun.Applicative.push({ id: 'Mars', asp: 0, orb: 6 }); });
	const combustFinding = (j)=>j.conditions.mars.findings.find((f)=>f.key === 'combust');
	test('合日即所求时豁免 开 / 关', ()=>{
		const off = judge(mk(), 'pregnancy', { combustExemptConjAnswer: false });
		const on = judge(mk(), 'pregnancy', { combustExemptConjAnswer: true });
		expect(off.facts.planets.mars.combustion).toBe('combust');
		expect([off.significators.querentKey, off.significators.quesitedKey]).toEqual(['mars', 'sun']);
		// 关:燃烧照计克、完成度三分里火星不安全
		expect(off.perfection.combustExempt).toBeUndefined();
		expect(combustFinding(off).polarity).toBe('negative');
		expect(off.thirds.unsafe).toContain('mars');
		// 开:合日正是所问 → 燃烧证词转中性不计分,三分里火星算安全;状态分恰好回补该条权重
		expect(on.perfection.combustExempt).toEqual(['mars']);
		expect([combustFinding(on).polarity, combustFinding(on).weight]).toEqual(['neutral', 0]);
		expect(on.thirds.safe).toContain('mars');
		expect(on.conditions.mars.score - off.conditions.mars.score).toBe(combustFinding(off).weight);
	});
});

describe('太阳三态阈值(全局层):日心 cazimi 1° / 日光束外界 17°', ()=>{
	test('日心 cazimi 1°(早期):距日 0.5° 同座为日心;缺省 17′ 档同一位置为燃烧', ()=>{
		const mk = ()=>mkResult((r)=>{ move(r, 'Sun', 134, 'House5'); move(r, 'Mars', 134.5, 'House5'); });
		expect(judge(mk(), 'marriage', null, { cazimiOrb: 1 }).facts.planets.mars.combustion).toBe('cazimi');
		expect(judge(mk(), 'marriage', null, { cazimiOrb: 17 / 60 }).facts.planets.mars.combustion).toBe('combust');
		// 1° 之外仍是燃烧
		const out = mkResult((r)=>{ move(r, 'Sun', 134, 'House5'); move(r, 'Mars', 135.5, 'House5'); });
		expect(judge(out, 'marriage', null, { cazimiOrb: 1 }).facts.planets.mars.combustion).toBe('combust');
	});
	test('日光束外界 17°(1647):距日 16° 在日光束下;15° 档同一位置不在', ()=>{
		const mk = ()=>mkResult((r)=>{ move(r, 'Sun', 134, 'House5'); move(r, 'Mars', 150, 'House6'); });
		expect(judge(mk(), 'marriage', null, { underBeamsOrb: 17 }).facts.planets.mars.combustion).toBe('under_beams');
		expect(judge(mk(), 'marriage', null, { underBeamsOrb: 15 }).facts.planets.mars.combustion).toBe(null);
		// 距日 17.5° 两档皆不在
		const far = mkResult((r)=>{ move(r, 'Sun', 134, 'House5'); move(r, 'Mars', 151.5, 'House6'); });
		expect(judge(far, 'marriage', null, { underBeamsOrb: 17 }).facts.planets.mars.combustion).toBe(null);
	});
});

describe('映点参与判读:两征象星互为映点(白羊 15° ↔ 处女 15°,夏至—冬至轴对称)即可成事', ()=>{
	const mk = ()=>mkResult((r)=>{ move(r, 'Venus', 165.5, 'House6'); r.chart.antiscias = { antiscia: [['Mars', 'Venus', 0.5]], cantiscia: [] }; });
	test('映点参与判读 开 / 关', ()=>{
		expect((180 - 15 + 360) % 360).toBe(165);   // 白羊 15° 的映点 = 处女 15°
		const on = judge(mk(), 'marriage', null, { antiscia: true }).perfection;
		expect([on.perfects, on.method]).toEqual([true, 'antiscion']);
		const off = judge(mk(), 'marriage', null, { antiscia: false }).perfection;
		expect([off.perfects, off.method]).toEqual([false, null]);
	});
});

describe('三分制:Ptolemy 二主(水象昼夜皆火星)/ Dorotheus 三主(水象昼金、夜火、共主月亮)', ()=>{
	// 问房产(4 宫巨蟹 15°,昼盘):月亮庙 5、木星旺 4、水星 界(13–20)2 + 面(10–20)1;三分主随制
	test('三分制 ptolemaic / dorothean:事项宫头逐度总管计分', ()=>{
		const pt = judge(mkResult(), 'property', { tripSystem: 'ptolemaic' });
		expect(pt.almuten.quesitedCusp.scores).toEqual({ moon: 5, jupiter: 4, mars: 3, mercury: 3 });
		const dor = judge(mkResult(), 'property', { tripSystem: 'dorothean' });
		expect(dor.almuten.quesitedCusp.scores).toEqual({ moon: 8, jupiter: 4, venus: 3, mercury: 3 });
		expect([pt.tripSystem, dor.tripSystem]).toEqual(['ptolemaic', 'dorothean']);
		// 盘面尊贵 / 接纳同一口径:随档下发后端的三分集
		expect(horaryBackendFields('classical', { tripSystem: 'ptolemaic' }).triplicity).toBe('Ptolemaic');
		expect(horaryBackendFields('classical', { tripSystem: 'dorothean' }).triplicity).toBe('Dorothean');
	});
});

// 恒星容许度:卜卦判读层(会合恒星一节)真正读它的是前端 —— buildFixedStars → starOrbFor(opts.fixedStarOrb)。
// 合成盘把命度放在某恒星(按岁差推到盘年)外 d 度,d 夹在各档两侧:d ≤ 档值才算会合(期望按定义,不读被测函数)。
// 层级(horaryJudgeOpts 四层):内建 < 全局仓 < 流派绑定 < 页面覆盖。七档卜卦流派都绑了这一项(经典 2°、文艺复兴按星等 …),
// 所以全局仓的值到不了卜卦判读(流派压过),只经页面覆盖层生效;择日判读层不绑流派,直接读全局值(另一组证)。
describe('恒星容许度(卜卦判读层):命度离恒星 d 度,d ≤ 档值才会合', ()=>{
	const { FIXED_STARS, starLonAt } = require('../../divination/data/fixedStars');
	const norm = (x)=>((x % 360) + 360) % 360;
	const sep = (a, b)=>{ const d = Math.abs(norm(a) - norm(b)) % 360; return Math.min(d, 360 - d); };
	// 选一颗前后 8° 内没有别的精选恒星的星(命度附近只有它,判别干净)
	const at = (s)=>starLonAt(s.lon_1995, 2026);
	const STAR = FIXED_STARS.find((s)=>FIXED_STARS.every((o)=>o === s || sep(at(o), at(s)) > 8));
	const hitAsc = (j)=>(j.fixedStars || []).some((f)=>f.point === '命度' && f.star === STAR.name_cn);
	const withOrb = (lon, X)=>judge(mkResult(null, norm(lon)), 'general', { fixedStarOrb: X, fixedStarOrbMode: 'school' });
	test('判别星存在(前后 8° 内无别星)', ()=>{ expect(STAR).toBeTruthy(); });
	test.each([[1], [1.5], [2], [3], [5]])('恒星容许度 %s°:命度距该星 档值−0.05° 会合、档值+0.05° 不会合(两侧)', (X)=>{
		[[X - 0.05, true], [X + 0.05, false]].forEach(([d, want])=>{
			[1, -1].forEach((side)=>{
				expect([X, d, side, hitAsc(withOrb(at(STAR) + side * d, X))]).toEqual([X, d, side, want]);
			});
		});
	});
	test('档位彼此有别:同一张盘(命度距该星 2.5°)只有 3° / 5° 两档会合', ()=>{
		expect([1, 1.5, 2, 3, 5].map((X)=>hitAsc(withOrb(at(STAR) + 2.5, X)))).toEqual([false, false, false, true, true]);
	});
	test('择日判读层不绑流派,直接读全局仓的值:命度距该星 d,d ≤ 全局档值才计会合(五档两侧)', ()=>{
		const { runElection } = require('../../divination/election/electionEngine');
		const { WEST_SCHOOL_ORDER } = require('../../divination/election/westernSchools');
		const hitEl = (lon, X, school)=>{
			const r = mkResult(null, norm(lon));
			const out = runElection(r, 'marriage', null, null, { westSchool: school, fixedStarOrb: X, fixedStarOrbMode: 'school' });
			const mod = out.sections.find((m)=>m.key === 'fixed_stars');
			return mod.findings.some((f)=>/^命度 会合[吉凶]恒星 /.test(f.message) && f.message.indexOf(STAR.name_cn) > 0);
		};
		WEST_SCHOOL_ORDER.forEach((school)=>{
			[1, 1.5, 2, 3, 5].forEach((X)=>{
				[[X - 0.05, true], [X + 0.05, false]].forEach(([d, want])=>{
					expect([school, X, d, hitEl(at(STAR) + d, X, school)]).toEqual([school, X, d, want]);
				});
			});
		});
	});
	test('全局仓的值在卜卦判读里被流派绑定盖过(经典流派绑 2°):全局给 5°,距 3° 照样不会合;页面覆盖给 5° 才会合', ()=>{
		const r = ()=>mkResult(null, norm(at(STAR) + 3));
		expect(hitAsc(judge(r(), 'general', null, { fixedStarOrb: 5, fixedStarOrbMode: 'school' }))).toBe(false);
		expect(hitAsc(judge(r(), 'general', { fixedStarOrb: 5 }, null))).toBe(true);
	});
});

// 考量硬度四档:页面「定盘考量」总判与快照同一份阶梯(groundingVerdict);快照写出本档口径;几乎弃用档不数命度早晚、表里标「本档不计」
describe('考量硬度:快照的总判行按档写出口径,与页面同一份阶梯', ()=>{
	const { buildHorarySnapshot } = require('../../divination/horary/horarySnapshot');
	const snapOf = (r, mode)=>buildHorarySnapshot(judge(r, 'marriage', { considerationsMode: mode }), r, {});
	const verdictLine = (t)=>(t.split('\n').find((l)=>l.startsWith('总判（考量硬度：')) || '');
	// 命度 1°(过早命中)+ 土星落一宫(第 5 条命中):两条未救济的判前考量
	const two = ()=>mkResult((r)=>{ move(r, 'Saturn', 1.5, 'House1'); }, 1.0);
	test('四档的总判行逐档不同(警示 / 严格 / 宽松 / 几乎弃用):挂载快照里两档不再逐字节相同', ()=>{
		const lines = ['warn', 'strict', 'lenient', 'ignore'].map((m)=>verdictLine(snapOf(two(), m)));
		expect(lines[0]).toMatch(/^总判（考量硬度：警示）：慎判 —— /);
		expect(lines[1]).toMatch(/^总判（考量硬度：严格）：建议改述问题或另择时 —— /);
		expect(lines[2]).toMatch(/^总判（考量硬度：宽松）：可判（宽松档） —— /);
		expect(lines[3]).toMatch(/^总判（考量硬度：几乎弃用）：慎判 —— /);   // 只剩土星一宫一条
		expect(new Set(lines).size).toBe(4);
	});
	test('几乎弃用:命度早晚两条在表里照列、标「本档不计」,总判不数它们', ()=>{
		const t = snapOf(mkResult(null, 1.0), 'ignore');
		expect(t).toMatch(/- 1\. 上升过早[^\n]*：命中（本档不计）/);
		expect(t).toMatch(/- 2\. 上升过晚[^\n]*：未命中（本档不计）/);
		expect(verdictLine(t)).toMatch(/：可判 —— /);
		expect(verdictLine(snapOf(mkResult(null, 1.0), 'warn'))).toMatch(/：慎判 —— /);   // 警示档照数
	});
});

describe('星群「七政(古典)」:卜卦快照的星集只随「判读计三王星」(古典流派不出三王星;现代流派计入才出)', ()=>{
	const { buildHorarySnapshot } = require('../../divination/horary/horarySnapshot');
	const { buildMockResult } = require('../../divination/election/__tests__/electionFixture');
	const outerLines = (school)=>{ const r = buildMockResult(); return buildHorarySnapshot(runHorary(r, 'general', horaryJudgeOpts(school)), r, {}).split('\n').filter((l)=>/天王|海王|冥王/.test(l)); };
	test('经典流派(星群七政、不计三王星):快照里一行三王星都没有;现代流派(计入):有', ()=>{
		expect(outerLines('classical')).toEqual([]);
		expect(outerLines('modern').length).toBeGreaterThan(0);
	});
});

test('同主一星 A / B / C 三档标签写明「仅注记」(与引擎一致:只出 note,不动征象指派与裁决);D / E 写明「换征象星」', ()=>{
	const opts = require('../../divination/horary/horarySchools').HORARY_PARAM_SPEC.find((p)=>p.key === 'onePlanetBoth').options;
	['A', 'B', 'C'].forEach((m)=>expect(opts.find((o)=>o.value === m).label).toMatch(new RegExp(`^法${m}·仅注记（`)));
	['D', 'E'].forEach((m)=>expect(opts.find((o)=>o.value === m).label).toMatch(new RegExp(`^法${m}·换征象星（`)));
	// 上升金牛问疾病(6 宫天秤,金星兼任):A / B / C 与「不特别处置」的征象指派、裁决逐字段相同,只多一条注记
	const r = ()=>mkResult(null, 45);
	const base = judge(r(), 'health', { onePlanetBoth: '' });
	['A', 'B', 'C'].forEach((m)=>{
		const j = judge(r(), 'health', { onePlanetBoth: m });
		expect([m, j.significators.querentKey, j.significators.quesitedKey, j.verdict.leaning, j.verdict.posScore, j.verdict.negScore])
			.toEqual([m, base.significators.querentKey, base.significators.quesitedKey, base.verdict.leaning, base.verdict.posScore, base.verdict.negScore]);
		expect(j.significators.sharedRuler.note).toMatch(new RegExp(`法${m}`));
	});
	// 两档注记各说各的(A = 紧连、事多成;B = 主动权在问者),不是同一句换个字母
	expect(judge(r(), 'health', { onePlanetBoth: 'A' }).significators.sharedRuler.note).toMatch(/紧密相连/);
	expect(judge(r(), 'health', { onePlanetBoth: 'B' }).significators.sharedRuler.note).toMatch(/主动权在问卜者/);
});
