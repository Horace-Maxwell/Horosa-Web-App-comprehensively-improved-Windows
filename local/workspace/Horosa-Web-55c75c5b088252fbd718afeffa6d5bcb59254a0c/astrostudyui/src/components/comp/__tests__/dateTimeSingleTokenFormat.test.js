// DateTime.format 认单个格式符(与 moment 同义,大小写敏感):此前落到末尾整串,
// 地占 / 灵棋「时间起卦」种子只随年份变(同一年起出同一盘)、六爻「附加时辰动爻」取不到时辰。三处消费方一并锁住。
import DateTime from '../DateTime';
import { buildFieldObject } from '../../../utils/aiAnalysisContext/recordFields';
import { computeTimeSeed as geoSeed } from '../../geomancy/main/tables';
import { computeTimeSeed as lingqiSeed } from '../../lingqi/core/lingqiCast';

const f = (t)=>buildFieldObject({ divTime: t, zone: '+08:00' });

test('单个格式符:MM 月 / mm 分大小写分开;其余格式照旧', ()=>{
	const dt = f('2026-05-01 09:07:03').time.value;
	expect(dt instanceof DateTime).toBe(true);
	expect([dt.format('YYYY'), dt.format('MM'), dt.format('DD'), dt.format('HH'), dt.format('mm'), dt.format('ss')]).toEqual(['2026', '05', '01', '09', '07', '03']);
	expect(dt.format('YYYY-MM-DD')).toBe('2026-05-01');
	expect(dt.format('HH:mm:ss')).toBe('09:07:03');
});

test('时间起卦种子按分钟变、同一分钟同种子(地占 / 灵棋同一公式)', ()=>{
	const a = geoSeed(f('2026-05-01 10:00:00'));
	expect(a).toBe((26 * 100000000 + 5 * 1000000 + 1 * 10000 + 10 * 100 + 0) % 2147483647);
	expect(geoSeed(f('2026-05-01 10:00:59'))).toBe(a);
	expect(geoSeed(f('2026-05-01 10:01:00'))).not.toBe(a);
	expect(geoSeed(f('2026-07-01 10:00:00'))).not.toBe(a);   // 此前同一年任何时刻都是同一种子
	expect(lingqiSeed(f('2026-05-01 10:00:00'))).toBe(a);
});
