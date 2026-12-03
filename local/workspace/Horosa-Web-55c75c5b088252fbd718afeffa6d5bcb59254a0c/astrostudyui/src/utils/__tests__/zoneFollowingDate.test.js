// 改了日期、地点没换:地点选来的自动时区按新日期跟上(夏令时);手改过的时区不动。
// 曾:先选纽约(12 月,西 5 区)再把日期改到 8 月,仍按西 5 区排,时柱(遇交节时月柱)差一小时。
import { zoneFollowingDate } from '../timezone';
import { followZoneForNewDate } from '../../components/comp/SpaceTimePanel';
import DateTime from '../../components/comp/DateTime';

const NY = [40.7128, -74.006];

describe('zoneFollowingDate', ()=>{
	it('纽约:12 月的自动时区 → 改到 8 月换成夏令时;反过来也换', ()=>{
		expect(zoneFollowingDate(...NY, '-05:00', '2025-12-01', '2024-08-06')).toBe('-04:00');
		expect(zoneFollowingDate(...NY, '-04:00', '2024-08-06', '2024-12-06')).toBe('-05:00');
	});
	it('手改过的时区(不等于旧日期的自动时区)不动;同日、同偏移、缺坐标都不动', ()=>{
		expect(zoneFollowingDate(...NY, '+08:00', '2025-12-01', '2024-08-06')).toBe(null);
		expect(zoneFollowingDate(...NY, '-05:00', '2025-12-01', '2025-12-01')).toBe(null);
		expect(zoneFollowingDate(...NY, '-05:00', '2025-12-01', '2025-01-15')).toBe(null);
		expect(zoneFollowingDate(undefined, undefined, '-05:00', '2025-12-01', '2024-08-06')).toBe(null);
	});
});

it('左栏时间改日期:传出的时间带上新时区,钟面时刻不动', ()=>{
	const old = new DateTime().parse('2025-12-01 10:00:00', 'YYYY-MM-DD HH:mm:ss');
	old.setZone('-05:00');
	const fields = { date: { value: old }, zone: { value: '-05:00' }, gpsLat: { value: NY[0] }, gpsLon: { value: NY[1] } };
	const tm = new DateTime().parse('2024-08-06 20:00:00', 'YYYY-MM-DD HH:mm:ss');
	tm.setZone('-05:00');
	followZoneForNewDate(fields, { time: tm });
	expect(tm.zone).toBe('-04:00');
	expect(tm.format('YYYY-MM-DD HH:mm:ss')).toBe('2024-08-06 20:00:00');
});
