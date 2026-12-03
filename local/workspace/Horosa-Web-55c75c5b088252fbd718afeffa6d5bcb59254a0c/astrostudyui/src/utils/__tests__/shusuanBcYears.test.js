// 河洛理数 / 参评流年的公元前年份:显示年(公元前 1 年 = -1、没有 0 年)按天文年排干支,逐年推算不出「0 年」。
import { yearGanzhi, daYun, liuNian } from '../heluoLocal';
import { liunianSeries } from '../canpingLocal';

describe('河洛理数公元前流年', ()=>{
	test('公元前 500 年辛丑、公元前 1 年庚申、公元 1 年辛酉', ()=>{
		expect(yearGanzhi(-500)).toBe('辛丑');
		expect(yearGanzhi(-1)).toBe('庚申');
		expect(yearGanzhi(1)).toBe('辛酉');
	});
	test('大限起止年与流年跨公元元年连续', ()=>{
		const g = { name: '乾為天', lines: [1, 1, 1, 1, 1, 1], yuan: 1 };
		const dy = daYun(g, g, -3);
		expect(dy.all[0].yearStart).toBe(-3);
		expect(dy.all[1].yearStart).toBe(7);   // -3 起 9 年:-3,-2,-1,1,…,6 → 下一段 7
		const rows = liuNian(dy.all[0], -3);
		expect(rows.map((r)=>r.year)).toEqual([-3, -2, -1, 1, 2, 3, 4, 5, 6]);
		expect(rows[2].ganzhi).toBe('庚申');
		expect(rows[3].ganzhi).toBe('辛酉');
	});
});

describe('参评流年公元前', ()=>{
	test('流年年份跳过 0 年、干支与太岁按天文年', ()=>{
		const out = liunianSeries({ yearGz: '辛丑', monthBranch: '寅', dayBranch: '子', hourBranch: '子', birthYear: -500, startAge: 1, endAge: 3 });
		expect(out.rows.map((r)=>r.year)).toEqual([-500, -499, -498]);
		expect(out.rows[0].ganzhi).toBe('辛丑');
		expect(out.rows[0].taisuiBranch).toBe('丑');
		const cross = liunianSeries({ yearGz: '庚申', monthBranch: '寅', dayBranch: '子', hourBranch: '子', birthYear: -1, startAge: 1, endAge: 2 });
		expect(cross.rows.map((r)=>`${r.year}${r.ganzhi}`)).toEqual(['-1庚申', '1辛酉']);
	});
});
