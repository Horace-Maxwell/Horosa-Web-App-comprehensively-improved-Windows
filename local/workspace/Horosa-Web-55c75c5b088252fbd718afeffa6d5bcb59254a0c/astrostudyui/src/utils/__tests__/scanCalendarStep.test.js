// 区间扫描逐月 / 逐年取点:第 k 点从起点算,目标月没有起点那一天时取该月末日。
// 逐点累加的旧写法从 1 月 31 日起逐月会溢到 3 月 1 日,此后一路落在 1 日 —— 二月整月被跳过;2 月 29 日起逐年同理。
// 推运 / 卜卦择日挂载扫描(buildDatetimeScanPoints)第 k 点 = 起点.clone().addCalendar(k, 步长)。
import DateTime from '../../components/comp/DateTime';
import { buildDatetimeScanPoints } from '../aiAnalysisContext/regenHoraryElection';

const DAY = 'YYYY-MM-DD';
const step = (from, k, t)=>{ const d = new DateTime().parse(from, DAY); d.addCalendar(k, t); return d.format(DAY); };

test('addCalendar:逐月落到没有的日子取月末(闰年二月 29、平年 28),逐年 2 月 29 日 → 平年 2 月 28 日', ()=>{
	expect([1, 2, 3, 4].map((k)=>step('2024-01-31', k, 'm'))).toEqual(['2024-02-29', '2024-03-31', '2024-04-30', '2024-05-31']);
	expect(step('2023-01-31', 1, 'm')).toBe('2023-02-28');
	expect(step('2024-12-31', 2, 'm')).toBe('2025-02-28');                        // 跨年
	expect(step('2024-03-31', -1, 'm')).toBe('2024-02-29');                       // 往回也取月末
	expect([1, 4].map((k)=>step('2024-02-29', k, 'y'))).toEqual(['2025-02-28', '2028-02-29']);
	expect(step('2024-01-15', 1, 'm')).toBe('2024-02-15');                        // 不越月末的日子原样
	expect(step('2024-01-31', 3, 'd')).toBe('2024-02-03');                        // 逐日不受影响
});

test('addCalendar:界面翻月用的 addMonth 不变(仍溢到下月 1 日)', ()=>{
	const d = new DateTime().parse('2024-01-31', DAY); d.addMonth(1);
	expect(d.format(DAY)).toBe('2024-03-01');
});

test('推运 / 卜卦择日挂载扫描:1 月 31 日起逐月,二月不再被跳过;时分秒原样保留', ()=>{
	const fmt = 'YYYY-MM-DD HH:mm';
	const { points, truncated } = buildDatetimeScanPoints('2024-01-31 10:30', '2024-06-30 23:59', 'm', fmt, ()=>'');
	expect(points).toEqual(['2024-01-31 10:30', '2024-02-29 10:30', '2024-03-31 10:30', '2024-04-30 10:30', '2024-05-31 10:30', '2024-06-30 10:30']);
	expect(truncated).toBe(false);
	// 2 月 29 日起逐年:平年取 2 月 28 日,闰年回到 29 日
	expect(buildDatetimeScanPoints('2024-02-29 08:00', '2028-03-01 00:00', 'y', fmt, ()=>'').points)
		.toEqual(['2024-02-29 08:00', '2025-02-28 08:00', '2026-02-28 08:00', '2027-02-28 08:00', '2028-02-29 08:00']);
});

test('推运 / 卜卦择日挂载扫描:截断判定也按同一步法(上限 30 点,第 31 点仍在区间内才报截断)', ()=>{
	const fmt = 'YYYY-MM-DD HH:mm';
	const exact = buildDatetimeScanPoints('2024-01-31 00:00', '2026-06-30 00:00', 'm', fmt, ()=>'');
	expect(exact.points.length).toBe(30);
	expect(exact.points[29]).toBe('2026-06-30 00:00');
	expect(exact.truncated).toBe(false);
	const over = buildDatetimeScanPoints('2024-01-31 00:00', '2026-07-31 00:00', 'm', fmt, ()=>'');
	expect([over.points.length, over.truncated]).toEqual([30, true]);
});

test('addCalendar 跨公元前后:无 0 年(公元前 1 年 + 1 = 公元 1 年、+ 2 = 公元 2 年),公元前闰年按儒略历', ()=>{
	expect([1, 2, 3, 4].map((k)=>step('-1-06-15', k, 'y'))).toEqual(['1-06-15', '2-06-15', '3-06-15', '4-06-15']);
	expect([1, 2, 5].map((k)=>step('-3-06-15', k, 'y'))).toEqual(['-2-06-15', '-1-06-15', '3-06-15']);
	expect(step('2-06-15', -3, 'y')).toBe('-2-06-15');                            // 往回同样跳过 0 年
	expect(step('-1-12-31', 1, 'm')).toBe('1-01-31');                             // 逐月跨过公元元年
	expect(step('-2-12-31', 14, 'm')).toBe('1-02-28');                            // 公元前 2 年 12 月 + 14 月 = 公元 1 年 2 月(平年取月末)
	expect(step('-1-02-29', 1, 'y')).toBe('1-02-28');                             // 公元前 1 年闰(天文 0 年),公元 1 年平
	expect(step('-1-02-29', 4, 'y')).toBe('4-02-29');
	expect(step('-5-02-29', 4, 'y')).toBe('-1-02-29');
});

test('推运 / 卜卦择日挂载扫描:公元前起逐年跨过公元元年,不出「公元 0 年」', ()=>{
	const fmt = 'YYYY-MM-DD HH:mm';
	const { points } = buildDatetimeScanPoints('-2-03-01 09:00', '3-03-01 09:00', 'y', fmt, ()=>'');
	expect(points).toEqual(['-2-03-01 09:00', '-1-03-01 09:00', '1-03-01 09:00', '2-03-01 09:00', '3-03-01 09:00']);
});

test('改历跳日只在公元 1582 年:公元前 1582 年 10 月 5–14 日逐年 / 逐月翻到不跳', ()=>{
	const add = (from, k, t)=>{ const d = new DateTime().parse(from, DAY); if(t === 'y'){ d.addYear(k); }else{ d.addMonth(k); } return d.format(DAY); };
	expect(add('-1583-10-07', 1, 'y')).toBe('-1582-10-07');
	expect(add('-1582-09-07', 1, 'm')).toBe('-1582-10-07');
	expect(add('1581-10-07', 1, 'y')).toBe('1582-10-17');      // 公元 1582 年照旧按改历顺延(10 月 5–14 日不存在)
});
