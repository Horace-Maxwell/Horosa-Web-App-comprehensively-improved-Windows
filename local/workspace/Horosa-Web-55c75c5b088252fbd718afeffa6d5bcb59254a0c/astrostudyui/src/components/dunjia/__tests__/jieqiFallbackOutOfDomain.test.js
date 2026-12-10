// 本地节气表(公元 1–9999 年)之外、又没有后端种子时的「当令节气」兜底:读计算服务农历的「当日 0 点当令节气」
// jieqiAtDayStart(节与中气都算),当日有交气的按钟表时刻比交气时刻 —— 此前只剩 jiedelta「某节后第 N 天」(只认节),
// 中气到下一个节之间的半个月错一气:奇门局数 / 阴阳遁跟着错,金口诀按中气换将的月将晚一宫;当日交气则一律算已交。
import { resolveCurrentJieqi } from '../calc/basics';
import { getYueJiang } from '../../jinkou/calc/basics';

const BC = (h, mi = 0)=>({ year: -500, month: 3, day: 10, hour: h, minute: mi });

describe('域外兜底:当日 0 点当令节气 + 当日交气按钟表时刻比', ()=>{
	it('非交气日:取当日 0 点当令的中气,不再退成 jiedelta 里的节', ()=>{
		const nongli = { jieqi: null, jiedelta: '立春后第20天', jieqiAtDayStart: '雨水', jieqiAtDayStartTime: '-500-02-19 03:12:00' };
		expect(resolveCurrentJieqi(nongli, BC(10), null, '+08:00')).toBe('雨水');
	});
	it('交气当天:交气时刻之前仍是上一气,之后才换', ()=>{
		const nongli = { jieqi: '春分', jieqiTime: '-500-03-24 14:30:00', jieqiAtDayStart: '惊蛰', jiedelta: '惊蛰后第15天' };
		expect(resolveCurrentJieqi(nongli, BC(14, 29), null, '+08:00')).toBe('惊蛰');
		expect(resolveCurrentJieqi(nongli, BC(14, 30), null, '+08:00')).toBe('春分');
		expect(resolveCurrentJieqi(nongli, BC(18), null, '+08:00')).toBe('春分');
	});
	it('比不出时刻(缺时刻 / 缺起盘时刻)按旧口径算已交', ()=>{
		const nongli = { jieqi: '春分', jieqiTime: '', jieqiAtDayStart: '惊蛰' };
		expect(resolveCurrentJieqi(nongli, BC(9), null, '+08:00')).toBe('春分');
		expect(resolveCurrentJieqi({ ...nongli, jieqiTime: '-500-03-24 14:30:00' }, null, null, '+08:00')).toBe('春分');
	});
	it('旧版计算服务(没有 jieqiAtDayStart):照旧回落 jiedelta 的节', ()=>{
		expect(resolveCurrentJieqi({ jieqi: null, jiedelta: '立春后第20天' }, BC(10), null, '+08:00')).toBe('立春');
	});
	it('本地节气表域内照旧走本地表(兜底字段不改域内结果)', ()=>{
		// 2026-02-25 在雨水(2-18)之后、惊蛰(3-05)之前;给一个故意错的兜底字段,域内不该被它带偏
		const nongli = { jieqiAtDayStart: '冬至', jiedelta: '立春后第20天' };
		expect(resolveCurrentJieqi(nongli, { year: 2026, month: 2, day: 25, hour: 12, minute: 0 }, null, '+08:00')).toBe('雨水');
	});
});

describe('金口诀月将(按中气换将)在公元前的盘上跟着对', ()=>{
	const liureng = (nongli)=>({ nongli: { clockTime: '-500-03-10 10:00:00', zone: '+08:00', ...nongli } });
	it('雨水之后、惊蛰之前:亥将(此前按 jiedelta 的立春取子将,晚一宫)', ()=>{
		expect(getYueJiang(liureng({ jiedelta: '立春后第20天', jieqiAtDayStart: '雨水' }), '寅', 'zhongqi', '+08:00')).toBe('亥');
	});
	it('春分当天:交气前仍亥将,交气后戌将', ()=>{
		const base = { jieqi: '春分', jieqiTime: '-500-03-10 14:30:00', jieqiAtDayStart: '惊蛰', jiedelta: '惊蛰后第15天' };
		expect(getYueJiang(liureng(base), '卯', 'zhongqi', '+08:00')).toBe('亥');
		expect(getYueJiang({ nongli: { ...liureng(base).nongli, clockTime: '-500-03-10 15:00:00' } }, '卯', 'zhongqi', '+08:00')).toBe('戌');
	});
});
