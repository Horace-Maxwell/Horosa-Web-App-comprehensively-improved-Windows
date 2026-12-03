// 小运表每一格的「流年」= 该公历年的流年干支,与大运下的流年同一份。
// 曾取「该年 + 生日月日」那天的立春年干支,生日在立春前的整列差一年。
import { buildLocalBaziResult } from '../baziLunarLocal';

const smallOf = (date, time, gender)=>{
	const r = buildLocalBaziResult({ date, time, zone: '+08:00', lon: '116e24', lat: '39n54', gpsLon: 116.4, gpsLat: 39.9, ad: 1, gender, timeAlg: 0, after23NewDay: 0 });
	const bazi = r && r.bazi ? r.bazi : r;
	const map = {};
	(bazi.smallDirection || []).forEach((x)=>{ map[x.year] = x.yearGanzi && x.yearGanzi.ganzi; });
	const big = {};
	(bazi.direction || []).forEach((d)=>(d.subDirect || []).forEach((y)=>{ big[y.year] = y.ganzi; }));
	return { map, big };
};

describe('小运表的流年', ()=>{
	it('立春前生日(1990-01-15 女):1996 丙子、2024 甲辰', ()=>{
		const { map } = smallOf('1990-01-15', '10:00:00', 0);
		expect(map[1996]).toBe('丙子');
		expect(map[2024]).toBe('甲辰');
	});
	// 2024 立春交节在北京时间 16:27:07:同一天交节前 / 交节后出生,年柱不同(癸卯 / 甲辰),小运各格的流年都按公历年取、相同
	it('立春当天交节前生(2024-02-04 16:20 男):2024 甲辰、2104 甲子', ()=>{
		const { map } = smallOf('2024-02-04', '16:20:00', 1);
		expect(map[2024]).toBe('甲辰');
		expect(map[2104]).toBe('甲子');
	});
	it('立春当天交节后生(2024-02-04 16:40 男):2024 甲辰、2104 甲子', ()=>{
		const { map } = smallOf('2024-02-04', '16:40:00', 1);
		expect(map[2024]).toBe('甲辰');
		expect(map[2104]).toBe('甲子');
	});
	it('与大运下的流年逐年同一份', ()=>{
		const { map, big } = smallOf('1990-01-15', '10:00:00', 0);
		const years = Object.keys(map).filter((y)=>big[y]);
		expect(years.length).toBeGreaterThan(10);
		years.forEach((y)=>expect(`${y}:${map[y]}`).toBe(`${y}:${big[y]}`));
	});
});
