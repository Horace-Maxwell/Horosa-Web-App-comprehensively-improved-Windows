// 波斯向运(Persian Directed)挂载齿轮四项:速率 / 方向 / 应期年数 / 年长。走真的挂载链(齿轮 → mergeOptionsIntoRecord → 无头重算 → 快照正文),
// 把正文应期表每一行按定义独立重算:向运星黄经 = 本命黄经 ± 年龄 × 速率(周期律 = 360° ⁄ 该星周期),
// 到达本命对象的合 / 六合 / 刑 / 拱 / 冲点时记一行;日期 = 出生 + 年龄 × 年长(日)。期望值只用本盘黄经与标签里的数字。
jest.mock('../../services/astro', ()=>({ __esModule: true, fetchChart: jest.fn() }));
jest.mock('../request', ()=>({ __esModule: true, default: jest.fn(async ()=>({ Result: null })) }));
import moment from 'moment';
import { installFixedNow } from './fixtures/fixedNow';
import { fetchChart } from '../../services/astro';
import { mergeOptionsIntoRecord, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { regenerateChartTechniqueSnapshot } from '../aiAnalysisContext';
import { DIRECTION_PAGE_SETTINGS } from '../directionPageSettings';
import * as AstroText from '../../constants/AstroText';

installFixedNow('2026-11-27T04:00:00Z');

const LONS = { Sun: 56.89, Moon: 330.06, Mercury: 37.95, Venus: 15.77, Mars: 350.25, Jupiter: 100.03, Saturn: 295.2, Uranus: 278.6, Neptune: 284.1, Pluto: 226.4 };
const BIRTH = '1990-05-18 10:00:00';
const CHART = { params: { birth: BIRTH, date: '1990-05-18', time: '10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23', hsys: 0, zodiacal: 0 },
	chart: { isDiurnal: true, objects: Object.keys(LONS).map((id)=>({ id, lon: LONS[id] })), houses: [] } };
const REC = { cid: 'pd1', name: 'QA', birth: BIRTH, zone: '+08:00', lat: '39n54', lon: '116e23', hsys: 0, gender: 1 };
const SEVEN = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
const PERIOD = { Moon: 4, Mercury: 10, Venus: 8, Sun: 19, Mars: 15, Jupiter: 12, Saturn: 30, Uranus: 84, Neptune: 165, Pluto: 248 };
const ID_OF = {}; Object.keys(LONS).forEach((id)=>{ ID_OF[AstroText.AstroTxtMsg[id]] = id; });
const norm = (v)=>((v % 360) + 360) % 360;

beforeEach(()=>{
	window.localStorage.clear();
	fetchChart.mockReset();
	fetchChart.mockResolvedValue({ Result: CHART });
});
const optsOf = (name)=>getTechniqueSettingsSchema('persiandirected').fields.find((f)=>f.name === name).options;
async function table(options, page){
	if(page){ DIRECTION_PAGE_SETTINGS.save(page); }
	const text = await regenerateChartTechniqueSnapshot(mergeOptionsIntoRecord(REC, 'persiandirected', options), 'persiandirected');
	const main = `${text}`.split('◆ 近期命中')[0];
	return { text, rows: main.split('\n').map((l)=>/^\| ([\d.]+) \| (\S+) \| (\S+) \| (\d+)º \| (\S+) \|$/.exec(l)).filter(Boolean)
		.map((m)=>({ age: Number(m[1]), date: m[2], mover: ID_OF[m[3]], aspect: Number(m[4]), target: ID_OF[m[5]] })) };
}
// 该行全部可能的精确年龄(两侧相位点、绕黄道多周)
function exactAges(row, rateOf, converse, cap){
	const sides = (row.aspect === 0 || row.aspect === 180) ? [1] : [1, -1];
	const out = [];
	sides.forEach((s)=>{
		const point = norm(LONS[row.target] + s * row.aspect);
		const arc = converse ? norm(LONS[row.mover] - point) : norm(point - LONS[row.mover]);
		for(let k = 0; k < 400; k++){ const a = (arc + 360 * k) / rateOf(row.mover); if(a > cap){ break; } out.push(a); }
	});
	return out;
}
// 表里年龄取到 0.01 年(四舍五入)
const matchAge = (row, ages)=>ages.find((a)=>Math.abs(a - row.age) <= 0.005 + 1e-9);
// 日期 = 出生那天 + 取整后的天数(民用历按日数)
const dateAfter = (years, days)=>moment(BIRTH.slice(0, 10), 'YYYY-MM-DD').add(Math.round(years * days), 'days').format('YYYY-MM-DD');

describe('波斯向运 · 挂载齿轮档', ()=>{
	test('波斯向运速率四档:每行年龄 = 弧 ⁄ 标签速率(周期律 = 360° ⁄ 各星周期),到达点恰是本命对象的相位点', async ()=>{
		const opts = optsOf('rateKey');
		expect(opts.map((o)=>o.value)).toEqual(['persian', 'prophected', 'naibod', 'periodic']);
		const RATE = { persian: 1, prophected: 30, naibod: (59 + 8 / 60) / 60 };   // 标签:1°/年、30°/年、59′08″/年
		expect(opts.find((o)=>o.value === 'naibod').label).toMatch(/59′08″\/年/);
		for(const { value } of opts){
			const { rows } = await table({ rateKey: value }, { persianRateKey: value === 'persian' ? 'naibod' : 'persian' });
			const rateOf = value === 'periodic' ? (p)=>360 / PERIOD[p] : ()=>RATE[value];
			expect(rows.length).toBeGreaterThan(20);
			const movers = new Set(rows.map((r)=>r.mover));
			// 周期律十星都推(含天海冥),其余三档只推七星
			expect([value, [...movers].sort()]).toEqual([value, (value === 'periodic' ? Object.keys(PERIOD) : SEVEN).slice().sort()]);
			rows.forEach((r)=>{
				const ages = exactAges(r, rateOf, false, 90.5);
				// Naibod 标签取到角秒(59′08″ = 0.985556°),引擎常数 0.9856473°:相对差 1e-4,90 岁内年龄差 < 0.01 年(另加表内取整 0.005)
				const hit = value === 'naibod' ? ages.some((a)=>Math.abs(a - r.age) < 0.015) : matchAge(r, ages) !== undefined;
				expect([value, r, hit]).toEqual([value, r, true]);
			});
			// 年龄升序排列
			rows.slice(1).forEach((r, i)=>expect(r.age).toBeGreaterThanOrEqual(rows[i].age));
		}
	});
	test('波斯向运方向两档:Direct = 黄经 +°/年(弧 = 相位点 − 本命星);Converse = 黄经 −°/年(弧 = 本命星 − 相位点)', async ()=>{
		expect(optsOf('direction').map((o)=>o.value)).toEqual(['direct', 'converse']);
		const fwd = await table({ direction: 'direct' }, { persianDirection: 'converse' });
		const back = await table({ direction: 'converse' }, { persianDirection: 'direct' });
		[[fwd, false], [back, true]].forEach(([t, converse])=>{
			t.rows.forEach((r)=>expect([converse, r, matchAge(r, exactAges(r, ()=>1, converse, 90.5)) !== undefined]).toEqual([converse, r, true]));
		});
		expect(back.text).toMatch(/逆向\(Converse\)推进/);
		// 日 → 金合:顺推弧 318.88°(超 90 年不列)、逆推弧 41.12° → 只在逆推表里
		const has = (t, m, a, g)=>t.rows.some((r)=>r.mover === m && r.aspect === a && r.target === g);
		expect(has(back, 'Sun', 0, 'Venus')).toBe(true);
		expect(has(fwd, 'Sun', 0, 'Venus')).toBe(false);
	});
	test('波斯向运应期年数五档:表里只列到所选年数为止,且列到接近上限', async ()=>{
		const values = optsOf('maxYears').map((o)=>o.value);
		expect(values).toEqual([50, 90, 120, 150, 200]);
		for(const cap of values){
			const { rows } = await table({ maxYears: cap }, { persianMaxYears: cap === 90 ? 120 : 90 });
			const ages = rows.map((r)=>r.age);
			expect([cap, Math.max(...ages) <= cap]).toEqual([cap, true]);
			expect([cap, Math.max(...ages) > cap - 8]).toEqual([cap, true]);
			// 每一行都在定义里:全部 1°/年 精确年龄 ≤ 上限的组合恰好都列出(不多不少)
			const want = [];
			SEVEN.forEach((m)=>Object.keys(LONS).forEach((g)=>{ if(g === m){ return; } [0, 60, 90, 120, 180].forEach((a)=>{
				exactAges({ mover: m, target: g, aspect: a }, ()=>1, false, cap).filter((x)=>x > 0).forEach(()=>want.push(1)); }); }));
			expect([cap, rows.length]).toEqual([cap, want.length]);
		}
	});
	test('波斯向运年长五档:每行日期 = 出生 + 精确年龄 × 标签年长(日)', async ()=>{
		const opts = optsOf('persianYear');
		expect(opts.map((o)=>o.value)).toEqual(['solar', 'sidereal', 'hellenistic', 'bija', 'bijaClassic']);
		const datesBy = {};
		for(const { value, label } of opts){
			const days = Number(/（([\d.]+) 日）/.exec(label)[1]);
			const { rows, text } = await table({ persianYear: value, maxYears: 200 }, { persianYear: value === 'solar' ? 'hellenistic' : 'solar' });
			if(value !== 'solar'){ expect(text).toContain(`年长：${label}`); }
			rows.forEach((r)=>{
				const age = matchAge(r, exactAges(r, ()=>1, false, 200.5));
				// 标签年长取到 4 位小数:200 年内差 < 0.01 日,两端各算一次
				const a = dateAfter(age, days - 0.00005); const b = dateAfter(age, days + 0.00005);
				expect([value, r.date === a || r.date === b]).toEqual([value, true]);
			});
			datesBy[value] = rows.map((r)=>r.date).join(',');
		}
		// 五档两两之间都有日期不同的行(恒星年与 Bija 年只差 0.0024 日 ⁄ 年,两百年里也会跨到不同的日子)
		const keys = Object.keys(datesBy);
		keys.forEach((a, i)=>keys.slice(i + 1).forEach((b)=>expect([a, b, datesBy[a] !== datesBy[b]]).toEqual([a, b, true])));
	});
});
