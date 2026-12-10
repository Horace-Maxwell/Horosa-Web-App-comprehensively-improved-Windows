// 太乙定算:从盘上的定目起数(《太乙淘金歌·主客定计》「依数筭来太乙前,亦如主客推之法」;
// 《太乙秘书》「计算与主客算同」)。独立期望 = 同一数法本身(主算 / 客算立成表逐局复现即为数法正确的证据),
// 另锁原书实例与立成表纠正的八局。
import { buildLocalNongliLite } from '../../../utils/baziLunarLocal';
import { liteToTaiyiNongli } from '../../../divination/zeri/taiyiZeriScanEngine';
import { calcTaiyi } from '../TaiYiCalc';
import { countSuanFromMu, findCal } from '../core/TaiYiCore';
import { applyTaiyiSchool } from '../core/taiyiSchool';
import { suanFrom } from '../core/taiyiDuanfa';

function localPan(dateStr, timeStr, style, tn){
	const lite = buildLocalNongliLite({ zone: '+08:00', ad: 1, date: dateStr, time: timeStr, gender: 1, timeAlg: 1, after23NewDay: 1, lateZiHourUseNextDay: 1 });
	const nongli = liteToTaiyiNongli(lite);
	const fields = {
		date: { value: { format: ()=>dateStr } },
		time: { value: { format: ()=>timeStr } },
		zone: { value: '+08:00' },
	};
	return calcTaiyi(fields, nongli, { style, tn, sex: '男', timeBasis: 'clock', after23NewDay: 1, lateZiHourUseNextDay: 1 });
}

const pad = (n)=>`${n}`.padStart(2, '0');
function samples(){
	const out = [];
	const base = Date.UTC(2023, 0, 3);
	for(let k = 0; k < 160; k++){
		const d = new Date(base + k * 7.37 * 86400000);
		const dateStr = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
		out.push([dateStr, `${pad((k * 5) % 24)}:${pad((k * 13) % 60)}:00`]);
	}
	return out;
}

describe('太乙定算 = 从定目按主客算同一数法起数', ()=>{
	it('原书实例:《淘金歌》建安五年阳遁十七局 —— 定目吕申(寅)、太乙七宫(坤),定算十六,计大将六宫、参将八宫', ()=>{
		expect(countSuanFromMu('寅', '坤')).toBe(16);
		expect(findCal('阳', 17)).toEqual([7, 27, 16]);	// 原书同局:主算单七、客算二十七
		const general = 16 % 10 || 5;
		expect(general).toBe(6);
		expect((general * 3) % 10 || 5).toBe(8);
	});

	it('数法细节:目在间神记一、途经间神不计、目落太乙宫取该宫数、到太乙前一宫止', ()=>{
		expect(countSuanFromMu('丑', '艮')).toBe(1);	// 间神起、紧挨太乙
		expect(countSuanFromMu('乾', '子')).toBe(1);	// 正宫起、紧挨太乙
		expect(countSuanFromMu('坤', '坤')).toBe(7);	// 目即太乙宫
		expect(countSuanFromMu('申', '午')).toBe(1 + 6 + 1 + 8 + 3 + 4 + 9);
		expect(countSuanFromMu('', '午')).toBe(0);
		expect(countSuanFromMu('寅', '中')).toBe(0);
	});

	it('立成表纠正的八局(原表值有三局从任何起点都数不出)', ()=>{
		expect(findCal('阳', 6)[2]).toBe(32);
		expect(findCal('阳', 27)[2]).toBe(24);
		expect(findCal('阳', 57)[2]).toBe(1);
		expect(findCal('阳', 58)[2]).toBe(37);
		expect(findCal('阴', 6)[2]).toBe(30);
		expect(findCal('阴', 13)[2]).toBe(13);
		expect(findCal('阴', 27)[2]).toBe(16);
		expect(findCal('阴', 60)[2]).toBe(23);
	});

	it('四种计(年 / 月 / 日 / 时)× 两档积年:主算、客算立成表与数法逐盘相同,定算按盘上定目起数', ()=>{
		let checked = 0;
		let tableDiffers = 0;
		const kooks = new Set();
		for(const style of [0, 1, 2, 3]){
			for(const tn of [0, 1]){
				for(const [d, t] of samples()){
					const p = localPan(d, t, style, tn);
					expect(p).toBeTruthy();
					expect(p.homeCal).toBe(countSuanFromMu(p.skyeyes, p.taiyiPalace));
					expect(p.awayCal).toBe(countSuanFromMu(p.sf, p.taiyiPalace));
					expect(p.se).toBeTruthy();
					expect(p.setCal).toBe(countSuanFromMu(p.se, p.taiyiPalace));
					expect(p.setGeneral).toBe(p.setCal % 10 || 5);
					const yy = (p.kook && p.kook.yinYang) || '';
					if(p.setCal !== findCal(yy, p.kook.num)[2]){ tableDiffers += 1; }
					kooks.add(`${yy}${p.kook.num}`);
					checked += 1;
				}
			}
		}
		expect(checked).toBe(4 * 2 * 160);
		expect(kooks.size).toBeGreaterThan(100);	// 覆盖面:阴阳遁大部分局都被走到
		// 积数随柱同步后,四计的太岁 = 积数之支,与立成表所设逐局相同(统宗「岁月日时四计皆同」);分计太岁取分钟干支另论
		expect(tableDiffers).toBe(0);
	});
});

describe('流派覆盖层:文昌一动,定目 / 定算 / 三将 / 布神表同源跟着动', ()=>{
	const RING16 = '子丑艮寅卯辰巽巳午未坤申酉戌乾亥'.split('');
	const seOf = (p)=>{
		const h = RING16.indexOf(p.hegod), t = RING16.indexOf(p.taishui), w = RING16.indexOf(p.skyeyes);
		return RING16[(w + ((t - h) % 16 + 16) % 16) % 16];
	};
	const tail = (v, z)=>(v % 10) || z;
	const palaceOf = (marks, label)=>{
		const hit = (marks || []).find((m)=>m.label === label);
		return hit ? hit.palace : undefined;
	};

	it('底盘定目本身满足「合神加太岁看文昌」(独立期望的前提)', ()=>{
		for(const [d, t] of samples().slice(0, 40)){
			const p = localPan(d, t, 3, 0);
			expect(p.se).toBe(seOf(p));
		}
	});

	it('文昌重留 / 无重留:定目按新文昌重推,定算从新定目起数,主客定三将取各自尾数,布神表随之重建', ()=>{
		let moved = 0;
		for(const mode of ['重留', '无重留']){
			for(const [d, t] of samples().slice(0, 60)){
				const base = localPan(d, t, 3, 0);
				const { pan, overrides } = applyTaiyiSchool(base, { wenchang: mode });
				expect(pan.se).toBe(seOf(pan));
				expect(pan.setCal).toBe(suanFrom(pan.se, pan.taiyiPalace, true));
				expect(pan.homeCal).toBe(suanFrom(pan.skyeyes, pan.taiyiPalace, true));
				expect(pan.homeGeneral).toBe(tail(pan.homeCal, 1));
				expect(pan.awayGeneral).toBe(tail(pan.awayCal, 5));
				expect(pan.setGeneral).toBe(tail(pan.setCal, 5));
				expect(pan.setVGen).toBe((pan.setGeneral * 3) % 10 || 5);
				// 布神表与三将同源:定大 / 主大 标在新落宫
				expect(palaceOf(pan.palaceMarks, '定大')).toBe(pan.setGeneralPalace);
				expect(palaceOf(pan.palaceMarks, '主大')).toBe(pan.homeGeneralPalace);
				expect(palaceOf(pan.palaceMarks, '文昌')).toBe(pan.skyeyes);
				if(base.skyeyes !== pan.skyeyes){
					moved += 1;
					expect(overrides.has('skyeyes')).toBe(true);
				}
			}
		}
		expect(moved).toBeGreaterThan(0);	// 判别力:确有盘的文昌被流派挪动
	});

	it('缺省流派:底盘逐字段不动(零回归)', ()=>{
		const [d, t] = samples()[7];
		const base = localPan(d, t, 3, 0);
		const snap = JSON.stringify(base);
		const { pan, overrides } = applyTaiyiSchool(base, {});
		expect(overrides.size).toBe(0);
		expect(JSON.stringify(pan)).toBe(snap);
	});
});

describe('suanFrom 边界:间神起点紧挨太乙不绕环', ()=>{
	it('间神后一正宫即太乙:加一档得 1,不加档恰少一得 0(都不绕一整圈)', ()=>{
		expect(suanFrom('丑', '艮', true)).toBe(1);
		expect(suanFrom('丑', '艮', false)).toBe(0);
		// 两档之差处处为一(间神起点)
		'丑寅辰巳未申戌亥'.split('').forEach((s)=>'子艮卯巽午坤酉乾'.split('').forEach((t)=>expect(suanFrom(s, t, true) - suanFrom(s, t, false)).toBe(1)));
		expect(suanFrom('亥', '子', true)).toBe(1);
	});
	it('正宫起点即太乙:取本宫数;正宫起点在太乙后一宫:绕七宫', ()=>{
		expect(suanFrom('坤', '坤')).toBe(7);
		expect(suanFrom('艮', '子')).toBe(3 + 4 + 9 + 2 + 7 + 6 + 1);
	});
});
