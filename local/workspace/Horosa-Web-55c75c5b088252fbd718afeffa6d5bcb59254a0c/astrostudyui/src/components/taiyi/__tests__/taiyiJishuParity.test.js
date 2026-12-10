// 年 / 月 / 日计积数:本地引擎与计算服务逐值一致(立春 / 正月初一 / 节气换月 / 闰月前后都在内)。
// 真值夹具由计算服务一侧的 tests/test_taiyi_jishu_align.py 生成(积数随年柱、月柱、日柱同一交界)。
// 失败 = 两份引擎漂移,先查哪边改了积数,勿改夹具将就。
import { buildLocalNongliLite } from '../../../utils/baziLunarLocal';
import { liteToTaiyiNongli } from '../../../divination/zeri/taiyiZeriScanEngine';
import { calcTaiyi } from '../TaiYiCalc';
import rows from './taiyiJishuParity.fixture.json';

const NI_FROM_YIN = '寅丑子亥戌酉申未午巳辰卯'.split('');

function localPan(dateStr, timeStr, style, tn){
	const lite = buildLocalNongliLite({ zone: '+08:00', ad: 1, date: dateStr, time: timeStr, gender: 1, timeAlg: 1, after23NewDay: 1, lateZiHourUseNextDay: 1 });
	const fields = { date: { value: { format: ()=>dateStr } }, time: { value: { format: ()=>timeStr } }, zone: { value: '+08:00' } };
	return calcTaiyi(fields, liteToTaiyiNongli(lite), { style, tn, sex: '男', timeBasis: 'direct', after23NewDay: 1, lateZiHourUseNextDay: 1, gameTheory: 0 });
}

describe('太乙年 / 月 / 日计积数 本地引擎 == 计算服务', ()=>{
	it.each(rows.map((r)=>[r.date, r.time, r.acc]))('%s %s', (date, time, acc)=>{
		[0, 1, 2].forEach((style)=>{
			[0, 1, 2, 3].forEach((tn)=>{
				const p = localPan(date, time, style, tn);
				expect([style, tn, p.accNum]).toEqual([style, tn, acc[`${style}`][tn]]);
				// 统宗「四计皆同」:计神 = 入局积数除十二,命起寅逆行
				expect(p.jigod).toBe(NI_FROM_YIN[(((p.accNum - 1) % 12) + 12) % 12]);
			});
		});
	});
});
