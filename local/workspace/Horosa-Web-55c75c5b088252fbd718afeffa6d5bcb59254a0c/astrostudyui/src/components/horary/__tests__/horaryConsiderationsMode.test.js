// 卜卦「定盘」考量硬度四档的显示:档名一律取 radicality 的 CONSIDERATIONS_MODE_CN 单源(「几乎弃用」不再显示成「警示」);
// 图例按档写各自怎么数(与帮助手册「考量硬度」一行同一套说法);几乎弃用档的定盘总判写明命度早晚两条不计;
// 不计入的条目做成不换行的小标签、整行次要字色。
import { runHorary, __resetHoraryMemoForTest } from '../../../divination/horary/horaryEngine';
import { horaryJudgeOpts } from '../../../divination/horary/horarySchools';
import { groundingVerdict, CONSIDERATIONS_MODE_CN, CONSIDERATIONS_MODE_DESC } from '../../../divination/engine/radicality';

global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上
const ReactDOMServer = require('react-dom/server');
const HoraryJudgment = require('../HoraryJudgment').default;

function slot(){ return { Applicative: [], Separative: [], Exact: [], None: [], Obvious: [] }; }
const SIGNS12 = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const RULERS = { Aries: 'Mars', Taurus: 'Venus', Gemini: 'Mercury', Cancer: 'Moon', Leo: 'Sun', Virgo: 'Mercury', Libra: 'Venus', Scorpio: 'Mars', Sagittarius: 'Jupiter', Capricorn: 'Saturn', Aquarius: 'Saturn', Pisces: 'Jupiter' };
const signAt = (lon)=>SIGNS12[Math.floor((((lon % 360) + 360) % 360) / 30)];
// 命度 1°(上升过早命中);土星落一宫(第 5 条命中)
function mkResult(){
	const asc = 1;
	const P = (id, lon, house, speed)=>({ id, type: 'Planet', lon, sign: signAt(lon), signlon: lon % 30, house, lonspeed: speed, movedir: 'Direct', selfDignity: [] });
	const objs = [
		{ id: 'Asc', type: 'Angle', lon: asc, sign: signAt(asc), signlon: asc % 30 },
		{ id: 'MC', type: 'Angle', lon: (asc + 270) % 360, sign: signAt(asc + 270), signlon: (asc + 270) % 30 },
		P('Sun', 100, 'House4', 0.98), P('Moon', 185, 'House7', 13.2), P('Mercury', 95, 'House4', 1.4),
		P('Venus', 45, 'House2', 1.1), P('Mars', 15, 'House1', 0.6), P('Jupiter', 130, 'House5', 0.08), P('Saturn', 2.5, 'House1', 0.03),
	];
	const houses = SIGNS12.map((_s, i)=>{ const lon = (asc + i * 30) % 360; const sg = signAt(lon); return { id: 'House' + (i + 1), lon, sign: sg, signlon: lon % 30, ruler: RULERS[sg], planets: [] }; });
	const na = { Sun: slot(), Moon: slot(), Mercury: slot(), Venus: slot(), Mars: slot(), Jupiter: slot(), Saturn: slot() };
	na.Moon.Applicative.push({ id: 'Jupiter', asp: 120, orb: 6 });
	return { chart: { objects: objs, houses, isDiurnal: true }, aspects: { normalAsp: na }, receptions: {}, mutuals: {}, surround: null, lots: [], params: { birth: '2026-01-01' } };
}
const opts = (mode)=>horaryJudgeOpts('classical', { considerationsMode: mode }, null);
const judge = (mode)=>{ __resetHoraryMemoForTest(); return runHorary(mkResult(), 'marriage', opts(mode)); };
const groundingHtml = (mode)=>ReactDOMServer.renderToStaticMarkup(new HoraryJudgment({}).renderGrounding(judge(mode), opts(mode)));
// 整页 render() 出的页签组里取某一页内容渲染(页签按需挂载,直接渲染那一页的内容)
function paneHtml(mode, key){
	__resetHoraryMemoForTest();
	const tabs = new HoraryJudgment({ chart: mkResult(), category: 'marriage', schoolId: 'classical', overrides: { considerationsMode: mode } }).render();
	const pane = [].concat(tabs.props.children).filter(Boolean).find((p)=>p.key === key);
	return ReactDOMServer.renderToStaticMarkup(pane.props.children);
}
const text = (html)=>html.replace(/<[^>]+>/g, '');

describe('考量硬度四档的显示走单源', ()=>{
	test.each(Object.keys(CONSIDERATIONS_MODE_CN))('%s:定盘图例写本档档名与本档怎么数;「完成」页签的口径行写同一档名', (mode)=>{
		const t = text(groundingHtml(mode));
		expect(t).toContain(`硬度档：${CONSIDERATIONS_MODE_CN[mode]}——${CONSIDERATIONS_MODE_DESC[mode]}`);
		expect(t).not.toContain('除极端情形外不禁判');
		expect(text(paneHtml(mode, 'perfection'))).toContain(`考量硬度：${CONSIDERATIONS_MODE_CN[mode]}。`);
	});
	test('几乎弃用档:「完成」页签口径行不再显示成警示', ()=>{
		expect(text(paneHtml('ignore', 'perfection'))).not.toContain('考量硬度：警示');
	});
	test('几乎弃用档的定盘总判有专属措辞:写明命度早晚两条不计(0 / 1 / 3 条三种数目都写)', ()=>{
		const hit = (n, extra)=>Array.from({ length: n }, (_, i)=>({ idx: i + 3, key: `k${i}`, hit: true, mitigated: false, severity: 'warn', ...(extra || {}) }));
		[0, 1, 3].forEach((n)=>{
			const v = groundingVerdict(hit(n), 'ignore');
			expect([n, v.sub.startsWith('几乎弃用档：命度早晚两条不计；')]).toEqual([n, true]);
			expect([n, v.word]).toEqual([n, groundingVerdict(hit(n), 'warn').word]);   // 判语阶梯照警示档
		});
		['warn', 'strict', 'lenient'].forEach((m)=>expect([m, groundingVerdict(hit(1), m).sub.indexOf('几乎弃用档')]).toEqual([m, -1]));
		expect(text(groundingHtml('ignore'))).toContain('几乎弃用档：命度早晚两条不计；');
	});
	test('图例四态;不计入的条目原因是不换行的小标签、整行次要字色,不再塞进正文括号', ()=>{
		const html = groundingHtml('ignore');
		expect(text(html)).toContain('四态：⚠命中 / ◐已救济 / ✓未命中 / ·不计入');
		// 卡头只留题目(窄栏不折行),四态图例在卡内说明行
		expect(html).toContain('<div class="horosa-divi-card-head">判前考量 19 条</div>');
		expect(html).toMatch(/<div class="horosa-divi-legend">四态：/);
		expect(html).toContain('<span class="xq-setting-row-badge">命中 · 本档不计</span>');
		expect(html).toContain('<span class="xq-setting-row-badge">本档不计</span>');
		expect(html).toContain('<span class="xq-setting-row-badge">数据不可用</span>');
		expect(text(html)).not.toMatch(/（命中 · 本档不计）|（本档不计）|（数据不可用,不计入）/);
		// 带小标签的行都是次要字色;正常计入的命中行不是
		const rows = html.split('<div class="horosa-divi-testi');
		rows.filter((r)=>r.indexOf('xq-setting-row-badge') >= 0).forEach((r)=>expect(r).toContain('color:var(--horosa-text-secondary)'));
		const counted = rows.find((r)=>r.indexOf('土星在第 1 宫') >= 0);
		expect(counted).toContain(' is-neg');
		expect(counted).not.toContain('--horosa-text-secondary');
		expect(html).not.toMatch(/font-size/);
	});
	test('帮助手册「考量硬度」与「定盘」两行和页面图例同一套说法', ()=>{
		const { HELP_BOOK } = require('../../help/AuxchartHelpDoc');
		const ch = HELP_BOOK.groups.reduce((a, g)=>a.concat(g.chapters), []).find((c)=>c.key === 'horary');
		const help = text(ReactDOMServer.renderToStaticMarkup(ch.render()));
		expect(help).not.toContain('红线拒判');
		// 每档的关键判据词在页面图例(CONSIDERATIONS_MODE_DESC)与手册里都有
		const KEY = { warn: ['不拒判', '1–2 条慎判', '3 条以上'], strict: ['零容忍', '1 条即慎判', '2 条以上'], lenient: ['降为注记', '不阻断判读'], ignore: ['命度早晚两条不计', '照警示档数'] };
		Object.keys(KEY).forEach((m)=>KEY[m].forEach((k)=>{
			expect([m, k, CONSIDERATIONS_MODE_DESC[m].indexOf(k) >= 0]).toEqual([m, k, true]);
			expect([m, k, help.indexOf(k) >= 0]).toEqual([m, k, true]);
		}));
		expect(help).toContain('不计入(本档不计、数据不可用或仅作参考)');
	});
});
