// 六爻「定年界线=正月初一」联机路径:后端 /nongli/time 不产 yearGZByLunar 时,桥按本地历法补键(与离线回落同源);
// 后端已带该键则一字不动;补键只加不改其余字段。
import request from '../request';
import { fetchPreciseNongli } from '../preciseCalcBridge';
import { buildLocalBaziResult } from '../baziLunarLocal';

jest.mock('../request', ()=>jest.fn());

const params = { date: '2026-01-25', time: '10:00', zone: '+08:00', lon: '116e24', lat: '39n54', ad: 1, gender: 1 };

describe('联机 nongli 补 yearGZByLunar', ()=>{
	beforeEach(()=>{ request.mockReset(); window.localStorage.clear(); });

	test('后端缺键 → 按本地历法补上(2026-01-25 尚未过正月初一 → 乙巳年);其余字段不动', async()=>{
		request.mockResolvedValue({ Result: { year: '丙午', yearGanZi: '丙午', monthInt: 12, dayInt: 7, dayGanZi: '甲子' } });
		const r = await fetchPreciseNongli({ ...params, date: '2026-01-25' });
		const local = buildLocalBaziResult({ ...params, date: '2026-01-25' });
		expect(local.bazi.nongli.yearGZByLunar).toBe('乙巳');
		expect(r.yearGZByLunar).toBe('乙巳');
		expect(r.yearGanZi).toBe('丙午');
		expect(r.dayGanZi).toBe('甲子');
	});

	test('后端已带键 → 原样保留', async()=>{
		request.mockResolvedValue({ Result: { year: '丙午', yearGZByLunar: '测试值', monthInt: 12, dayInt: 7 } });
		const r = await fetchPreciseNongli({ ...params, date: '2026-01-26' });
		expect(r.yearGZByLunar).toBe('测试值');
	});
});

describe('联机 nongli 补 dayBoundaryLunar(随日界进位的农历月日)', ()=>{
	beforeEach(()=>{ request.mockReset(); window.localStorage.clear(); });
	test('「23 点算第二天」23:30:后端只给当日 → 补次日;不进位档补当日;后端字段不动', async()=>{
		request.mockResolvedValue({ Result: { year: '二〇〇六', month: '四月', day: '廿六', monthInt: 4, dayInt: 26, dayGanZi: '壬子' } });
		const on = await fetchPreciseNongli({ ...params, date: '2006-05-23', time: '23:30', after23NewDay: 1 });
		expect(on.dayBoundaryLunar).toEqual({ monthNum: 4, dayNum: 27, leap: false });
		expect(on.dayInt).toBe(26);
		const off = await fetchPreciseNongli({ ...params, date: '2006-05-23', time: '23:31', after23NewDay: 0 });
		expect(off.dayBoundaryLunar).toEqual({ monthNum: 4, dayNum: 26, leap: false });
	});
	test('除夕 23:30「23 点算第二天」:补的是正月初一', async()=>{
		request.mockResolvedValue({ Result: { monthInt: 12, dayInt: 30 } });
		const r = await fetchPreciseNongli({ ...params, date: '2007-02-17', time: '23:30', after23NewDay: 1 });
		expect(r.dayBoundaryLunar).toEqual({ monthNum: 1, dayNum: 1, leap: false });
	});
	test('本地历法结果自带 ziwei* 键 → 不另补', async()=>{
		request.mockResolvedValue({ Result: { monthInt: 4, dayInt: 26, ziweiMonthNum: 4, ziweiDayNum: 26, yearGZByLunar: '丙戌' } });
		const r = await fetchPreciseNongli({ ...params, date: '2006-05-22', time: '10:00' });
		expect(r.dayBoundaryLunar).toBeUndefined();
	});
});
