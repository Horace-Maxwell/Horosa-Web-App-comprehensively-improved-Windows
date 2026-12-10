// 太乙:算局用的四柱 = 盘上显示的四柱。显示的四柱按出生地时区与所选时间基准排(交节按绝对时刻,与八字同口径);
// 此前计算服务一律按东八区自己取柱、判节气,本地引擎读历法服务那份 —— 出生地不在东八区或真太阳时跨交节时,
// 盘上四柱与算局的四柱差一柱。现在起盘请求带上显示的四柱、钟面时刻与时区,本地引擎同用这份四柱。
import moment from 'moment';
import { postKentang } from '../../../services/kentangPost';
import { fetchTaiyiPan, calcTaiyi } from '../TaiYiCalc';
import { calcTaiyiPanFromKintaiyi } from '../core/TaiYiCore';

jest.mock('../../../services/kentangPost', ()=>({ postKentang: jest.fn() }));

// 纽约 2026-02-03 16:30(-05:00)= 北京时间 02-04 05:30,已过立春(北京时间 02-04 04:02)
const fields = {
	date: { value: moment('2026-02-03', 'YYYY-MM-DD') },
	time: { value: moment('16:30:00', 'HH:mm:ss') },
	zone: { value: '-05:00' },
	lon: { value: '74w00' },
	lat: { value: '40n43' },
	gpsLat: { value: 40.72 },
	gpsLon: { value: -74.0 },
};
// 历法服务那份若按东八区排(假设的旧口径):乙巳年己丑月
const staleNongli = { yearJieqi: '乙巳', year: '乙巳', monthGanZi: '己丑', dayGanZi: '戊申', time: '庚申', monthInt: 12, dayInt: 16 };

describe('太乙起盘四柱单一来源', ()=>{
	beforeEach(()=>{
		postKentang.mockReset();
		postKentang.mockResolvedValue({ palace16: [], ganzhi: { year: '乙巳', month: '己丑', day: '戊申', time: '庚申', minute: '' } });
	});

	test('请求带上显示的四柱、钟面时刻与时区;盘上四柱与之逐柱相同', async ()=>{
		const pan = await fetchTaiyiPan(fields, staleNongli, { style: 0, tn: 0, timeBasis: 'direct' });
		const payload = postKentang.mock.calls[0][2];
		expect(payload.zone).toBe('-05:00');
		expect(payload.clock).toMatchObject({ year: 2026, month: 2, day: 3, hour: 16, minute: 30 });
		expect(payload.pillars.year).toBe('丙午');     // 绝对时刻已过立春
		expect(payload.pillars.month).toBe('庚寅');
		['year', 'month', 'day', 'time'].forEach((k)=>expect(pan.ganzhi[k]).toBe(payload.pillars[k]));
	});

	test('本地引擎同用显示的四柱:历法服务那份旧了也不影响局数', ()=>{
		const a = calcTaiyi(fields, staleNongli, { style: 0, tn: 0, timeBasis: 'direct' });
		const fresh = { ...staleNongli, yearJieqi: a.ganzhi.year, monthGanZi: a.ganzhi.month, dayGanZi: a.ganzhi.day, time: a.ganzhi.time };
		const b = calcTaiyi(fields, fresh, { style: 0, tn: 0, timeBasis: 'direct' });
		expect(a.ganzhi.year).toBe('丙午');
		expect(typeof a.accNum).toBe('number');
		expect(a.accNum).toBe(b.accNum);
		// 判据自证:直接喂旧四柱给引擎,年计积年差一(此前的样子)
		expect(calcTaiyiPanFromKintaiyi(fields, staleNongli, { style: 0, tn: 0 }).accNum).toBe(a.accNum - 1);
		expect(a.kook).toEqual(b.kook);
	});

	test('本地八字缺席(公元前)且选直接时间:日柱、时柱不取历法服务那份(恒按真太阳时排),由计算服务按直接时间排', async ()=>{
		const bc = {
			...fields,
			date: { value: { format: ()=>'-0500-06-10', year: ()=>-500 } },
			time: { value: moment('01:05:00', 'HH:mm:ss') },
			zone: { value: '+08:00' },
			lon: { value: '87e36' }, lat: { value: '43n48' },
		};
		const solarNongli = { yearJieqi: '庚申', monthGanZi: '壬午', dayGanZi: '甲子', time: '乙亥', birth: '-0500-06-09 22:55:00' };
		postKentang.mockResolvedValue({ palace16: [], ganzhi: { year: '庚申', month: '壬午', day: '乙丑', time: '丙子', minute: '' } });
		const direct = await fetchTaiyiPan(bc, solarNongli, { style: 3, tn: 0, timeBasis: 'direct' });
		const p1 = postKentang.mock.calls[0][2].pillars;
		expect(p1.year).toBe('庚申');
		expect(p1.month).toBe('壬午');
		expect(p1.day).toBe('');
		expect(p1.time).toBe('');
		expect(direct.ganzhi.day).toBe('乙丑');     // 盘上显示计算服务按直接时间排的那份
		expect(direct.ganzhi.time).toBe('丙子');
		postKentang.mockClear();
		await fetchTaiyiPan(bc, solarNongli, { style: 3, tn: 0, timeBasis: 'trueSolar' });
		const p2 = postKentang.mock.calls[0][2].pillars;
		expect(p2.day).toBe('甲子');                // 真太阳时档:历法服务那份与起盘时刻同口径
		expect(p2.time).toBe('乙亥');
	});
});
