// 世俗盘「问事时刻」成对判定(挂载重算 / 建档整形 / 事盘编辑表单同用):castTime 只在记录起课时间仍是它替换掉的那个事件时刻
// (castTimeFor,比到分钟)时作数;改过起课时间、只有 castTime、没有这一对 → 不作数(以记录起课时间为准)。
import { castMinuteOf, mundaneCastTimeOf } from '../mundaneCastTime';
import { caseAskMomentOf } from '../../components/user/CaseData';

const PAIR = { castTime: '2026-05-01 10:00:00', castTimeFor: '2026-04-17 11:51:00' };

test('时刻读到分钟:斜杠日期、缺秒、只给日期(按 12:00)、公元前', ()=>{
	expect(castMinuteOf('2026/4/17 11:51:30')).toBe('2026-04-17 11:51');
	expect(castMinuteOf('2026-04-17 9:05')).toBe('2026-04-17 09:05');
	expect(castMinuteOf('2026-04-17')).toBe('2026-04-17 12:00');
	expect(castMinuteOf('-0500-03-20 06:00:00')).toBe('-0500-03-20 06:00');
	expect(castMinuteOf('')).toBe('');
});

test('成对且对得上 → 问事时刻;改过起课时间 / 只有 castTime / 空 → 不作数', ()=>{
	expect(mundaneCastTimeOf(PAIR, '2026-04-17 11:51:00')).toBe('2026-05-01 10:00:00');
	expect(mundaneCastTimeOf(PAIR, '2026/04/17 11:51')).toBe('2026-05-01 10:00:00');
	expect(mundaneCastTimeOf(PAIR, '2026-08-20 12:00:00')).toBe('');
	expect(mundaneCastTimeOf({ castTime: '2026-05-01 10:00:00' }, '2026-04-17 11:51:00')).toBe('');
	expect(mundaneCastTimeOf(null, '2026-04-17 11:51:00')).toBe('');
});

test('事盘编辑表单:payload(串或对象)带成对有效的问事时刻才显示;改了表单里的起课时间就不显示', ()=>{
	const fmt = (s)=>({ format: ()=>s });
	const flds = (payload, div)=>({ payload: { value: payload }, divTime: { value: fmt(div) } });
	expect(caseAskMomentOf(flds(JSON.stringify({ extra: PAIR }), '2026-04-17 11:51:00'))).toBe('2026-05-01 10:00:00');
	expect(caseAskMomentOf(flds({ extra: PAIR }, '2026-04-17 11:51:00'))).toBe('2026-05-01 10:00:00');
	expect(caseAskMomentOf(flds({ extra: PAIR }, '2026-08-20 12:00:00'))).toBe('');
	expect(caseAskMomentOf(flds('不是 JSON', '2026-04-17 11:51:00'))).toBe('');
	expect(caseAskMomentOf({ divTime: { value: fmt('2026-04-17 11:51:00') } })).toBe('');
});
