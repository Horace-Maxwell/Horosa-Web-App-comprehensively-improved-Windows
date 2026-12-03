// 金口诀月将按中气换将:取起课时刻已过的最近一个节气(含中气)查表。
// 曾只认后端 jiedelta(「某节后第 N 天」,只写节),中气到下一个节之间的半个月月将晚一宫(雨水后仍按立春取子)。
import { getYueJiang, stampLessonZone } from '../calc/basics';

const lr = (clockTime, jiedelta)=>({ nongli: { clockTime, zone: '+08:00', jiedelta } });

describe('金口诀月将 · 中气换将', ()=>{
	it('中气之后、下一个节之前:按中气取', ()=>{
		expect(getYueJiang(lr('2026-02-25 10:00:00', '立春后第21天'), '寅', 'zhongqi')).toBe('亥');   // 雨水(2-18)后
		expect(getYueJiang(lr('2026-07-25 10:00:00', '小暑后第18天'), '未', 'zhongqi')).toBe('午');   // 大暑(7-23)后
		expect(getYueJiang(lr('2026-12-01 03:00:00', '立冬后第24天'), '亥', 'zhongqi')).toBe('寅');   // 小雪(11-22)后
	});
	it('节之后、中气之前:仍是上一将', ()=>{
		expect(getYueJiang(lr('2026-02-10 10:00:00', '立春后第6天'), '寅', 'zhongqi')).toBe('子');
	});
	it('交节即换一派:节一交即换', ()=>{
		expect(getYueJiang(lr('2026-02-10 10:00:00', '立春后第6天'), '寅', 'jiaojie')).toBe('亥');
		expect(getYueJiang(lr('2026-02-25 10:00:00', '立春后第21天'), '寅', 'jiaojie')).toBe('亥');
	});
	it('中气交气那一刻前后(雨水 2026-02-18 23:51 东八区)', ()=>{
		expect(getYueJiang(lr('2026-02-18 23:40:00', '立春后第14天'), '寅', 'zhongqi')).toBe('子');
		expect(getYueJiang(lr('2026-02-19 00:10:00', '立春后第15天'), '寅', 'zhongqi')).toBe('亥');
	});
	it('没有钟表时刻(旧存档)才退回旧兜底', ()=>{
		expect(getYueJiang({ nongli: { jiedelta: '立春后第21天' } }, '寅', 'zhongqi')).toBe('子');
	});
	// 节气时刻表按起课所在时区生成:同一钟表时刻,东八区还在雨水前,纽约(西五区)已过雨水(北京 23:51:56 = 纽约 10:51:56)
	it('非东八区按当地时区比节气时刻(计算服务的农历不带时区,时区由调用方给或取数时记上)', ()=>{
		const noZone = { nongli: { clockTime: '2026-02-18 18:00:00', jiedelta: '立春后第14天' } };
		expect(getYueJiang(noZone, '寅', 'zhongqi')).toBe('子');                     // 无时区 = 东八区:雨水前
		expect(getYueJiang(noZone, '寅', 'zhongqi', '+08:00')).toBe('子');
		expect(getYueJiang(noZone, '寅', 'zhongqi', '-05:00')).toBe('亥');           // 纽约:雨水后
		// 惊蛰:北京 03-05 21:59 = 纽约 08:59;交节即换一派纽约 12:00 应已换(戌)
		const jz = { nongli: { clockTime: '2026-03-05 12:00:00', jiedelta: '立春后第29天' } };
		expect(getYueJiang(jz, '卯', 'jiaojie', '-05:00')).toBe('戌');
		expect(getYueJiang(jz, '寅', 'jiaojie', '+08:00')).toBe('亥');
	});
	it('取数时把起课时区记在农历上;已带的不改,写法不对的不记', ()=>{
		const r = { liureng: { nongli: { clockTime: '2026-02-18 18:00:00' } } };
		stampLessonZone(r, '-05:00');
		expect(r.liureng.nongli.zone).toBe('-05:00');
		expect(getYueJiang(r.liureng, '寅', 'zhongqi')).toBe('亥');
		stampLessonZone(r, '+08:00');
		expect(r.liureng.nongli.zone).toBe('-05:00');
		const bad = { nongli: {} };
		stampLessonZone(bad, 'abc');
		expect(bad.nongli.zone).toBeUndefined();
		expect(()=>stampLessonZone(null, '+08:00')).not.toThrow();
	});
});
