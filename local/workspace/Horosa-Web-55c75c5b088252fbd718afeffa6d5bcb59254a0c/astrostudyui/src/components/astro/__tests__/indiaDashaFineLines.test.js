// 印占大运快照往下细分到第 3–5 级(子运 / 微运 / 息运):与印占页「大运钻取」同一个细分函数;只展开「当下」那一支。
import moment from 'moment';
import { buildDashaFineLines } from '../indiaChart/dashaLines';
import { buildDashaSubPeriods, DASHA_LEVEL_LABELS } from '../indiaMain/dasha';

// 造一条以「此刻」为中心的金星大运(20 年),小运按 Vimshottari 比例排,当下落在其中一支里
const iso = (m)=>m.format('YYYY-MM-DDTHH:mm:ss');
function mahaAroundNow(){
	const start = moment().subtract(7, 'years');
	const maha = { lord: { key: 'Venus', label: '金星' }, years: 20, active: true, start: start.format('YYYY-MM-DD'), startIso: iso(start) };
	maha.end = moment(start).add(20 * 365.25, 'days').format('YYYY-MM-DD');
	maha.endIso = iso(moment(start).add(20 * 365.25, 'days'));
	// 小运:取页面同一函数在「大运 → 小运」那一级的算法(后端不给时页面就这么排)
	const subs = buildDashaSubPeriods({ ...maha, start: moment(start), end: moment(start).add(20 * 365.25, 'days') }, 'vimshottari', null);
	maha.antardashas = subs.map((s)=>({ lord: s.lord, years: s.years, start: s.start.format('YYYY-MM-DD'), end: s.end.format('YYYY-MM-DD'), startIso: iso(s.start), endIso: iso(s.end) }));
	return maha;
}

describe('印占大运细分到第 3–5 级', ()=>{
	test('🔴 当下那一支:子运全列(9 段)、当前子运里的微运全列(9 段)、当下息运一行;▶ 各级恰一处', ()=>{
		const lines = buildDashaFineLines([{ lord: { key: 'Sun', label: '太阳' }, years: 6, active: false }, mahaAroundNow()], 'vimshottari');
		const text = lines.join('\n');
		expect(text).toContain(`${DASHA_LEVEL_LABELS[2].cn}序列(Pratyantar;当前小运 `);
		expect(text).toContain(`${DASHA_LEVEL_LABELS[3].cn}序列(Sūkṣma;当前子运 `);
		expect(text).toMatch(/当下息运\(Prāṇa\):.+(\d{2}:\d{2}) → .+\d{2}:\d{2},/);
		const rows = lines.filter((l)=>/^\| (▶)? \|/.test(l));
		expect(rows).toHaveLength(18);
		expect(rows.filter((l)=>l.startsWith('| ▶ |'))).toHaveLength(2);
		rows.forEach((r)=>expect(r).toMatch(/\| -?\d{4}-\d{2}-\d{2} \d{2}:\d{2} \| -?\d{4}-\d{2}-\d{2} \d{2}:\d{2} \| \d/));
	});
	test('子运各段首尾相接、合起来正好是当前小运(与页面钻取同一细分)', ()=>{
		const maha = mahaAroundNow();
		const lines = buildDashaFineLines([maha], 'vimshottari');
		const rows = lines.slice(3, 12).map((l)=>l.split('|').map((x)=>x.trim()));
		for(let i = 1; i < rows.length; i += 1){ expect(rows[i][3]).toBe(rows[i - 1][4]); }
		const antar = maha.antardashas.find((a)=>moment(a.startIso).valueOf() <= Date.now() && Date.now() < moment(a.endIso).valueOf());
		expect(rows[0][3]).toBe(moment(antar.startIso).format('YYYY-MM-DD HH:mm'));
		expect(rows[8][4]).toBe(moment(antar.endIso).format('YYYY-MM-DD HH:mm'));
		expect(rows[0][2]).toBe(antar.lord.label);   // 子运从小运主星起排
	});
	test('没有当前大运 / 当前大运里找不到当下小运 / 列表为空:不出这一块', ()=>{
		expect(buildDashaFineLines([], 'vimshottari')).toEqual([]);
		expect(buildDashaFineLines(null, 'vimshottari')).toEqual([]);
		const past = mahaAroundNow();
		past.active = false;
		expect(buildDashaFineLines([past], 'vimshottari')).toEqual([]);
		const noSub = { ...mahaAroundNow(), antardashas: [] };
		expect(buildDashaFineLines([noSub], 'vimshottari')).toEqual([]);
	});
});
