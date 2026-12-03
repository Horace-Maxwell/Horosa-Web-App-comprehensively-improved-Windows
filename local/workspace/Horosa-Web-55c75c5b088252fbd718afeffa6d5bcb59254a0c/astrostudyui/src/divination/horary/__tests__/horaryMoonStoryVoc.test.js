// 月亮的故事:「月亮接下来没有入相」那一栏只陈述相位表事实,空亡结论一律引用 runHorary 的 moon.voc
// (resolveMoonVoc 单源,随流派口径),并写出所用口径。用随盘六口径结果(vocModes)造两张盘:
// 月亮那一栏相位表里没有入相,但随盘结果一张「不空」、一张「空」——文字必须跟着随盘结果走,不能见表空就断空亡。
import { runHorary, __resetHoraryMemoForTest } from '../horaryEngine';
import { horaryJudgeOpts, HORARY_PARAM_BY_KEY } from '../horarySchools';
import { buildHorarySnapshot, moonStoryNoApplyingLines, moonVocBasisLabel } from '../horarySnapshot';
import { resolveMoonVoc } from '../../engine/moon';

function slot(){ return { Applicative: [], Separative: [], Exact: [], None: [], Obvious: [] }; }
const SIGNS12 = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const RULERS = { Aries: 'Mars', Taurus: 'Venus', Gemini: 'Mercury', Cancer: 'Moon', Leo: 'Sun', Virgo: 'Mercury', Libra: 'Venus', Scorpio: 'Mars', Sagittarius: 'Jupiter', Capricorn: 'Saturn', Aquarius: 'Saturn', Pisces: 'Jupiter' };
const signAt = (lon)=>SIGNS12[Math.floor((((lon % 360) + 360) % 360) / 30)];
const MODES = ['classic', 'by_orb', 'by_sign_perfect', 'by_sign_orb', 'kenodromia', 'exempt4'];
// vocModes:{口径: [只计七政, 加计三王星]} —— 后端随盘下发的六口径结果
function mkResult(vocAll){
	const asc = 15;
	const P = (id, lon, house, speed, extra)=>({ id, type: 'Planet', lon, sign: signAt(lon), signlon: lon % 30, house, lonspeed: speed, movedir: 'Direct', selfDignity: [], ...(extra || {}) });
	const vm = {};
	MODES.forEach((m)=>{ vm[m] = [vocAll[m] !== undefined ? vocAll[m] : vocAll.classic, vocAll[m] !== undefined ? vocAll[m] : vocAll.classic]; });
	const objs = [
		{ id: 'Asc', type: 'Angle', lon: asc, sign: signAt(asc), signlon: asc % 30 },
		{ id: 'MC', type: 'Angle', lon: (asc + 270) % 360, sign: signAt(asc + 270), signlon: (asc + 270) % 30 },
		P('Sun', 100, 'House4', 0.98),
		P('Moon', 185, 'House7', 13.2, { vocModes: vm }),
		P('Mercury', 95, 'House4', 1.4),
		P('Venus', 45, 'House2', 1.1),
		P('Mars', 15, 'House1', 0.6),
		P('Jupiter', 130, 'House5', 0.08),
		P('Saturn', 250, 'House9', 0.03),
	];
	const houses = SIGNS12.map((_s, i)=>{ const lon = (asc + i * 30) % 360; const sg = signAt(lon); return { id: 'House' + (i + 1), lon, sign: sg, signlon: lon % 30, ruler: RULERS[sg], planets: [] }; });
	// 月亮那一栏:只有一条出相,没有任何入相
	const na = { Sun: slot(), Moon: slot(), Mercury: slot(), Venus: slot(), Mars: slot(), Jupiter: slot(), Saturn: slot() };
	na.Moon.Separative.push({ id: 'Saturn', asp: 60, orb: 4 });
	return { chart: { objects: objs, houses, isDiurnal: true }, aspects: { normalAsp: na }, receptions: {}, mutuals: {}, surround: null, lots: [], params: { birth: '2026-01-01' } };
}
const judge = (r, school, overrides)=>{ __resetHoraryMemoForTest(); return runHorary(r, 'marriage', horaryJudgeOpts(school || 'classical', overrides || null, null)); };
const storyBlock = (snap)=>{
	const lines = snap.split('\n');
	const at = lines.indexOf('[月亮的故事]');
	const out = [];
	for(let i = at + 1; i < lines.length && !/^\[.+\]$/.test(lines[i]); i++){ out.push(lines[i]); }
	return out.join('\n');
};

describe('月亮的故事:表里无入相时不自断空亡,空亡结论随 moon.voc 与所用口径', ()=>{
	test('随盘结果「不空」:文字写月亮不空亡,不出「空亡）」式自断;与 resolveMoonVoc 同一结论', ()=>{
		const j = judge(mkResult({ classic: false }));
		expect(j.moonStory.applying).toEqual([]);
		expect(resolveMoonVoc(j.facts, { vocMode: 'classic' }).voc).toBe(false);
		expect(j.moon.voc).toBe(false);
		const lines = moonStoryNoApplyingLines(j);
		expect(lines[0]).toContain('月亮那一栏相位表在容许度内没有入相');
		expect(lines[0]).not.toMatch(/空亡）|（空亡/);
		expect(lines[1]).toContain('月亮不空亡');
		const block = storyBlock(buildHorarySnapshot(j, null, {}));
		expect(block).toContain('月亮不空亡');
		expect(block).not.toContain('无主相位（空亡）');
	});
	test('随盘结果「空」:同一张相位表,文字改写月亮空亡', ()=>{
		const j = judge(mkResult({ classic: true }));
		expect(j.moonStory.applying).toEqual([]);
		expect([j.moon.voc, resolveMoonVoc(j.facts, {}).voc]).toEqual([true, true]);
		expect(moonStoryNoApplyingLines(j)[1]).toMatch(/：月亮空亡。$/);
		expect(storyBlock(buildHorarySnapshot(j, null, {}))).toMatch(/：月亮空亡。/);
	});
	test('口径随流派:希腊化绑 30° 法 —— 口径名取「空亡口径」选项同一份标签,结论取该口径那一档', ()=>{
		// 1647 判空、30° 法不空:希腊化流派下应写「不空亡」并注明 30° 法
		const j = judge(mkResult({ classic: true, kenodromia: false }), 'hellenistic');
		expect(j.moonVocBasis.mode).toBe('kenodromia');
		const label = HORARY_PARAM_BY_KEY.vocMode.options.find((o)=>o.value === 'kenodromia').label;
		expect(moonVocBasisLabel(j)).toBe(label);
		expect(moonStoryNoApplyingLines(j)[1]).toBe(`空亡判定（按「${label}」口径）：月亮不空亡。`);
		const classic = judge(mkResult({ classic: true, kenodromia: false }), 'classical');
		expect(moonStoryNoApplyingLines(classic)[1]).toContain(HORARY_PARAM_BY_KEY.vocMode.options.find((o)=>o.value === 'classic').label);
		expect(moonStoryNoApplyingLines(classic)[1]).toMatch(/月亮空亡。$/);
	});
	test('页面「完成」页签的月亮故事卡写的就是这两行(与快照同一份文字)', ()=>{
		global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上
		const ReactDOMServer = require('react-dom/server');
		const HoraryJudgment = require('../../../components/horary/HoraryJudgment').default;
		[false, true].forEach((v)=>{
			const chart = mkResult({ classic: v });
			__resetHoraryMemoForTest();
			const tabs = new HoraryJudgment({ chart, category: 'marriage', schoolId: 'classical' }).render();
			const pane = [].concat(tabs.props.children).filter(Boolean).find((p)=>p.key === 'perfection');
			const html = ReactDOMServer.renderToStaticMarkup(pane.props.children);
			moonStoryNoApplyingLines(judge(chart)).forEach((t)=>expect([v, html.indexOf(t) >= 0]).toEqual([v, true]));
			expect(html).not.toContain('无主相位（空亡）');
		});
	});
	test('月亮有入相时故事照旧列入相,不出这两行', ()=>{
		const r = mkResult({ classic: false });
		r.aspects.normalAsp.Moon.Applicative.push({ id: 'Jupiter', asp: 120, orb: 5 });
		const block = storyBlock(buildHorarySnapshot(judge(r), null, {}));
		expect(block).toContain('月接下来会 木星');
		expect(block).not.toContain('空亡判定');
	});
});
