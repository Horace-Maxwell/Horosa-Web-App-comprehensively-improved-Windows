// 跨技法同族选项的语义证:月亮空亡(VOC)六口径。卜卦、择日、全局古典参数的「空亡口径」都走同一个判定单源
// (divination/engine/moon.js 的 resolveMoonVoc);这里在能把各口径分开的判别盘上逐档证「判出来的就是标签说的那条规矩」,
// 择日另证它的「月空」硬旗随口径照判。
const pdCalls = [];
jest.mock('../../services/astro', ()=>({ __esModule: true, fetchChart: jest.fn(async (params)=>{ pdCalls.push(params); return { Result: { predictives: { primaryDirection: [] } } }; }) }));
import { resolveMoonVoc } from '../../divination/engine/moon';
import { fetchPdHitsNearElection } from '../../divination/election/returnCharts';
import { runElection } from '../../divination/election/electionEngine';
import { buildMockResult } from '../../divination/election/__tests__/electionFixture';

// 卜卦一侧的最小 facts:月在天秤 20°(本座还剩 10°),相位表只放给定的入相
function facts(apps, moonPatch){
	return {
		meta: { isDiurnal: true, ascSign: 'aries', ascDegree: 15, ascLon: 15, hourRuler: 'mars', moonPhase: { phase: 'waxing' } },
		planets: {
			sun: { key: 'sun', lon: 100, sign: 'cancer', signlon: 10, house: 4, speed: 0.98 },
			moon: { key: 'moon', lon: 200, sign: 'libra', signlon: 20, house: 7, speed: 13.2, isVOC: false, combustion: null, dignityScore: 0, ...(moonPatch || {}) },
			mars: { key: 'mars', lon: 15, sign: 'aries', signlon: 15, house: 1, speed: 0.6 },
			venus: { key: 'venus', lon: 45, sign: 'taurus', signlon: 15, house: 2, speed: 1.1 },
			saturn: { key: 'saturn', lon: 250, sign: 'sagittarius', signlon: 10, house: 9, speed: 0.03 },
			jupiter: { key: 'jupiter', lon: 130, sign: 'leo', signlon: 10, house: 5, speed: 0.08 },
			mercury: { key: 'mercury', lon: 95, sign: 'cancer', signlon: 5, house: 4, speed: 1.4 },
		},
		houses: { 7: { ruler: 'venus' } },
		lons: {},
		result: { params: { birth: '2026-01-01' }, aspects: { normalAsp: { Moon: { Applicative: apps || [], Exact: [], Separative: [] } } }, receptions: {}, mutuals: {}, surround: null },
	};
}
const voc = (apps, mode, patch)=>resolveMoonVoc(facts(apps, patch), { vocMode: mode }).voc;

// 几何前推三档的判别盘:月亮天秤 20°(本座余 10°),只放一颗目标星,让它最近的主相位点落在月亮前方 ahead 度
// (土星的八个相位点两两至少隔 30°,选它的位置使最近那一点恰在 ahead 处)
const geo = (ahead, who = 'saturn', apps)=>{
	const f = facts(apps || []);
	f.planets = { moon: f.planets.moon, [who]: { key: who, lon: (200 + ahead) % 360, sign: 'x', signlon: 0, house: 1, speed: 0.05 } };
	return f;
};
const vg = (ahead, mode, who, outer)=>resolveMoonVoc(geo(ahead, who), { vocMode: mode, vocIncludeOuter: !!outer }).voc;

test('月空 classic(1647):月对七政有托勒密入相即不空(三王星只在「计外行星」开着时算,四轴 / 虚点不算);一个都没有 = 空;只有非托勒密(45°)入相不解空', ()=>{
	expect(voc([], 'classic')).toBe(true);
	expect(voc([{ id: 'Saturn', asp: 120, orb: 4 }], 'classic')).toBe(false);
	expect(voc([{ id: 'Uranus', asp: 90, orb: 2 }], 'classic')).toBe(true);    // 1647 年还没有天王星
	expect(resolveMoonVoc(facts([{ id: 'Uranus', asp: 90, orb: 2 }]), { vocMode: 'classic', vocIncludeOuter: true }).voc).toBe(false);
	expect(voc([{ id: 'Asc', asp: 60, orb: 1 }], 'classic')).toBe(true);       // 四轴不是行星
	expect(voc([{ id: 'Saturn', asp: 45, orb: 1 }], 'classic')).toBe(true);    // 半刑不是托勒密相位
	expect(voc([], 'backend')).toBe(true);                                       // 旧名 backend = classic
});

test('月空 kenodromia(希腊化):月亮前方 30° 内有任一主相位可完成即不空(跨座不论、不看容许度);三王星只在「计外行星」开着时算', ()=>{
	// 「前方 30°」是月亮自己要走的度数:目标星也在走,月亮追上时多走一点(土星日行 0.05°,黄经差 30° 时月亮要走约 30.1°)
	expect([vg(25, 'kenodromia'), vg(29.8, 'kenodromia'), vg(30, 'kenodromia'), vg(31, 'kenodromia')]).toEqual([false, false, true, true]);
	expect(vg(25, 'classic')).toBe(true);                                        // 表里没有入相:1647 判空,kenodromia 不空(两档分开)
	expect([vg(20, 'kenodromia', 'uranus'), vg(20, 'kenodromia', 'uranus', true)]).toEqual([true, false]);
});

test('月空 exempt4(中世纪):本该空亡时月落金牛 / 巨蟹 / 射手 / 双鱼不作空,落别的座照旧空;不空的盘不受影响', ()=>{
	['taurus', 'cancer', 'sagittarius', 'pisces'].forEach((sign)=>{ expect([sign, voc([], 'exempt4', { sign })]).toEqual([sign, false]); });
	['aries', 'libra', 'scorpio'].forEach((sign)=>{ expect([sign, voc([], 'exempt4', { sign })]).toEqual([sign, true]); });
	expect(voc([{ id: 'Saturn', asp: 120, orb: 4 }], 'exempt4', { sign: 'aries' })).toBe(false);
	expect(voc([], 'classic', { sign: 'taurus' })).toBe(true);                   // 豁免只属于这一档
});

test('月空 by_orb / by_sign_perfect / by_sign_orb:相位表内距精确点 12°30′ 以内 / 前推到精确点 ≤ 本座余度 / 前推到「精确点 − 容许度」≤ 本座余度即不空,三条界逐一分开', ()=>{
	// 容许度法按相位表:8° / 11° 不空,14° 空
	expect([voc([{ id: 'Saturn', asp: 120, orb: 8 }], 'by_orb'), voc([{ id: 'Saturn', asp: 120, orb: 11 }], 'by_orb'), voc([{ id: 'Saturn', asp: 120, orb: 14 }], 'by_orb')]).toEqual([false, false, true]);
	// 本座余 10°:本座完成 = 精确点 ≤ 10° 前方;16c 逼近 = 前方 ≤ 10° + 月土容许度 12°(两星自有轨取大)= 22°;kenodromia = 30°
	expect([vg(9, 'by_sign_perfect'), vg(11, 'by_sign_perfect')]).toEqual([false, true]);
	expect([vg(11, 'by_sign_orb'), vg(21.5, 'by_sign_orb'), vg(22.5, 'by_sign_orb')]).toEqual([false, false, true]);
	expect([vg(22.5, 'kenodromia'), vg(22.5, 'by_sign_orb'), vg(11, 'by_sign_perfect'), vg(11, 'by_sign_orb')]).toEqual([false, true, true, false]);
});

test('择日月空口径逐档:「月空」硬旗随口径照判(硬旗 = 该口径按定义另算的月空;六档在同几张判别盘上分开)', ()=>{
	// 按定义另算(不调被测函数):目标 = 七政;相位表入相(托勒密);几何前推 = 目标星静止、月亮前进到各相位精确点的弧
	const { buildFacts } = require('../../divination/engine/chartFacts');
	const SEVEN = ['sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'];
	const OWN = { sun: 15, moon: 12, mercury: 7, venus: 8, mars: 8, jupiter: 9, saturn: 9 };
	const n360 = (x)=>((x % 360) + 360) % 360;
	const expected = (f, mode)=>{
		const m = f.planets.moon; const remain = 30 - m.signlon;
		const app = ((f.result.aspects.normalAsp.Moon || {}).Applicative || []).concat((f.result.aspects.normalAsp.Moon || {}).Exact || [])
			.filter((a)=>SEVEN.indexOf(`${a.id}`.toLowerCase()) >= 0 && [0, 60, 90, 120, 180].indexOf(a.asp) >= 0);
		const arcs = [];
		SEVEN.forEach((k)=>{ const p = f.planets[k]; if(!p){ return; } const L = Math.max(OWN.moon, OWN[k]);
			[0, 60, 90, 120, 180].forEach((a)=>[n360(p.lon - a), n360(p.lon + a)].forEach((pt)=>{ const x = n360(pt - m.lon); if(x > 1e-9){ arcs.push([x, L]); } })); });
		const classic = app.length === 0;
		return { classic, by_orb: !app.some((a)=>Math.abs(a.orb) <= 12.5), by_sign_perfect: !arcs.some(([x])=>x <= remain + 1e-9),
			by_sign_orb: !arcs.some(([x, L])=>x - L <= remain + 1e-9), kenodromia: !arcs.some(([x])=>x <= 30 + 1e-9),
			exempt4: classic && ['taurus', 'cancer', 'sagittarius', 'pisces'].indexOf(m.sign) < 0 }[mode];
	};
	const MODES = ['classic', 'by_orb', 'by_sign_perfect', 'by_sign_orb', 'kenodromia', 'exempt4'];
	const charts = [[], [{ id: 'Asc', asp: 60, orb: 1.2 }], [{ id: 'Saturn', asp: 120, orb: 11 }], [{ id: 'Sun', asp: 60, orb: 13.5 }]].map((apps)=>{
		const r = buildMockResult();
		r.aspects.normalAsp.Moon.Applicative = apps;
		r.aspects.normalAsp.Moon.Exact = [];
		return r;
	});
	const seen = new Set();
	charts.forEach((r, i)=>{
		const f = buildFacts(r);
		const row = MODES.map((mode)=>{
			const flag = runElection(r, 'marriage', null, null, { electionParams: { vocMode: mode } }).hard_flags.some((x)=>x.id === 'moon_void_of_course');
			expect([i, mode, flag]).toEqual([i, mode, expected(f, mode)]);
			return flag;
		});
		seen.add(row.join(''));
	});
	expect(seen.size).toBeGreaterThan(1);
});

test('月空随盘六口径:后端下发的结果有就直接取(六档 × 计不计三王星逐一),去掉才按相位表近似;择日硬旗整链同取', ()=>{
	const { buildFacts } = require('../../divination/engine/chartFacts');
	const MODES = ['classic', 'by_orb', 'by_sign_perfect', 'by_sign_orb', 'kenodromia', 'exempt4'];
	// 真实情形(伦敦 2026-03-22 12:00):月对太阳六合偏离 14°,只有太阳轨够到 → 月亮那一栏相位表里没有这一条;
	// 后端 1647 判不空,容许度法只计七政时空、加计三王星时(天王星合相)不空
	const VM = { classic: [false, false], by_orb: [true, false], by_sign_perfect: [true, false], by_sign_orb: [false, false], kenodromia: [false, false], exempt4: [false, false] };
	const mk = (withVm)=>{
		const r = buildMockResult();
		r.aspects.normalAsp.Moon.Applicative = [];
		r.aspects.normalAsp.Moon.Exact = [];
		const moonObj = (r.objectMap && r.objectMap.Moon) || r.chart.objects.find((o)=>o.id === 'Moon');
		if(withVm){ moonObj.vocModes = JSON.parse(JSON.stringify(VM)); }
		return r;
	};
	const f = buildFacts(mk(true));
	expect(f.planets.moon.vocModes).toEqual(VM);
	MODES.forEach((mode)=>[false, true].forEach((outer, i)=>{
		expect([mode, outer, resolveMoonVoc(f, { vocMode: mode, vocIncludeOuter: outer }).voc]).toEqual([mode, outer, VM[mode][i]]);
	}));
	// 同盘去掉随盘结果:前端按月亮那一栏相位表近似,表里没有入相 → 1647 判空 —— 两者在这类盘上会分叉,所以随盘结果优先
	expect(resolveMoonVoc(buildFacts(mk(false)), { vocMode: 'classic' }).voc).toBe(true);
	// 择日整链:硬旗随所选口径取随盘那一档
	const flag = (r, mode, outer)=>runElection(r, 'marriage', null, null, { electionParams: { vocMode: mode, vocIncludeOuter: outer } }).hard_flags.some((x)=>x.id === 'moon_void_of_course');
	expect([flag(mk(true), 'classic', false), flag(mk(true), 'by_orb', false), flag(mk(true), 'by_orb', true)]).toEqual([false, true, false]);
	expect(flag(mk(false), 'classic', false)).toBe(true);
});

test('择日可判性的月空与硬旗同一单源:随所选空亡口径(此前可判性读后端按全局口径的旗,与硬旗会说反)', ()=>{
	const mk = (vm)=>{
		const r = buildMockResult();
		const moonObj = (r.objectMap && r.objectMap.Moon) || r.chart.objects.find((o)=>o.id === 'Moon');
		moonObj.vocModes = vm;
		moonObj.isVOC = !!vm.classic[0];   // 后端按全局 1647 算的那面旗
		return r;
	};
	const run = (vm, mode)=>{
		const out = runElection(mk(vm), 'marriage', null, null, { electionParams: { vocMode: mode } });
		const rad = out.sections.find((x)=>x.key === 'radicality');
		return [out.hard_flags.some((x)=>x.id === 'moon_void_of_course'), rad.findings.some((f)=>/月亮空相/.test(f.text_zh || f.text || ''))];
	};
	const F6 = { classic: [false, false], by_orb: [false, false], by_sign_perfect: [false, false], by_sign_orb: [false, false], kenodromia: [false, false], exempt4: [false, false] };
	// 容许度法判空、1647 不空(月只靠太阳大偏离入相解空):两处都判空
	expect(run({ ...F6, by_orb: [true, false] }, 'by_orb')).toEqual([true, true]);
	// 1647 判空、希腊化 30° 法不空:两处都不空
	expect(run({ ...F6, classic: [true, true], exempt4: [true, true], by_orb: [true, true] }, 'kenodromia')).toEqual([false, false]);
	// 1647 档自己:两处都随 1647
	expect(run({ ...F6, classic: [true, true], exempt4: [true, true], by_orb: [true, true] }, 'classic')).toEqual([true, true]);
});

test('主限法参数随路(择日主限命中):页面「主限时间钥匙」照原值发给同一个主限法接口(与主限法表同键;旧存档名 Cardan → Cardano)', async ()=>{
	for(const k of ['Ptolemy', 'Naibod', 'Cardano', 'TrueSolarArc']){
		pdCalls.length = 0;
		await fetchPdHitsNearElection({ date: '1990/03/15', time: '12:30:00', zone: '+08:00', lat: '39N54', lon: '116E28' }, '2026-06-01 10:00:00', { pdTimeKey: k });
		expect([k, pdCalls[0] && pdCalls[0].pdTimeKey, pdCalls[0] && pdCalls[0].includePrimaryDirection]).toEqual([k, k, true]);
	}
	pdCalls.length = 0;
	await fetchPdHitsNearElection({ date: '1990/03/15', time: '12:30:00', zone: '+08:00' }, '2026-06-01 10:00:00', { pdTimeKey: 'Cardan' });
	expect(pdCalls[0].pdTimeKey).toBe('Cardano');
});
