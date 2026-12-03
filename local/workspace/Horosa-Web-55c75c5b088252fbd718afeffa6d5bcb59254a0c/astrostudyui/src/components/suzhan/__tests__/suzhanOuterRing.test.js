// 宿占快照的外盘对照:与盘面外圈同一张常量表;无外盘不出;二十八宿各归一段、不重不漏(四方八卦三类)。
import * as SZConst from '../SZConst';
import { suzhanOuterRingLines } from '../SuZhanMain';

const SU28 = '角亢氐房心尾箕斗牛女虚危室壁奎娄胃昴毕觜参井鬼柳星张翼轸'.split('');
const suOf = (lines)=>lines.filter((l)=>/^\| /.test(l) && !/^\| (外盘|---)/.test(l)).map((l)=>l.split('|')[2].trim()).join('、').split('、').filter(Boolean);

describe('宿占外盘对照', ()=>{
	test('无外盘不出;星座外盘写十二次与地支', ()=>{
		expect(suzhanOuterRingLines(SZConst.SZChart_NoExternChart)).toEqual([]);
		expect(suzhanOuterRingLines(99)).toEqual([]);
		const s = suzhanOuterRingLines(SZConst.SZChart_SignChart);
		expect(s[0]).toContain('星座外盘');
		expect(s).toContain('| 降娄 | 戌 | 白羊 |');
		expect(s.filter((l)=>/^\| [^-十]/.test(l))).toHaveLength(12);
	});
	test('🔴 分野外盘:与盘面外圈同一张表(娵訾室壁归卫)', ()=>{
		const f = suzhanOuterRingLines(SZConst.SZChart_FengYeChart);
		expect(f[0]).toContain('分野外盘');
		expect(f).toContain('| 卫并州 | 室、壁 | 双鱼 |');
		expect(f).toContain('| 吴越扬州 | 斗、牛 | 摩羯 |');
	});
	test('八卦 / 遁甲 / 分野:二十八宿各归一段,不重不漏', ()=>{
		[SZConst.SZChart_BaGuaChart, SZConst.SZChart_DunJiaChart, SZConst.SZChart_FengYeChart].forEach((t)=>{
			const got = suOf(suzhanOuterRingLines(t));
			expect(got.slice().sort()).toEqual(SU28.slice().sort());
		});
	});
	test('方位 / 逆向:同样的宿分段、方位互为反向', ()=>{
		const a = suzhanOuterRingLines(SZConst.SZChart_FangWeiChart);
		const b = suzhanOuterRingLines(SZConst.SZChart_NiXiangChart);
		expect(a).toContain('| 西之北 | 奎、娄、胃 | 白羊 |');
		expect(b).toContain('| 东之南 | 奎、娄、胃 | 白羊 |');
		expect(a.length).toBe(b.length);
	});
});
