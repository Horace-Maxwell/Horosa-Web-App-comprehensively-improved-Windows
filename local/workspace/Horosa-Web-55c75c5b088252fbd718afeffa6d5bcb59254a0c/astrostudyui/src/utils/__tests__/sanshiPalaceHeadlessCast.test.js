// 三式合一挂载重算的「八宫逐宫」段:六壬天盘 / 神将随六壬流派(换将 / 分昼夜)走,与页面同口径。
// 页面在 recalc 里用 buildSanshiLiuRengCastOverride 得出流派覆盖再排六壬盘;无头重算此前传空 → 非缺省档下八宫段仍按缺省月将与昼夜。
// 期望在本文件另算:月将 = 按三法取太阳所在之宫的将(中气过宫取本宫;节气换将提前半月;日躔减岁差);贵人 = 昼用昼贵、夜用夜贵。
// 另与同一份快照里六壬子组的「十二地盘/十二天盘/十二贵神对应」逐支相同(同一张盘不该写出两种天盘)。
jest.mock('../request', () => ({ __esModule: true, default: jest.fn(async (url)=>{
	if(`${url}`.indexOf('/liureng/gods') >= 0){ return { Result: { liureng: JSON.parse(JSON.stringify(global.__palaceLr)) } }; }
	// 起课参照盘(起课时刻按当前排盘设置起的星盘):末一例才给,其余取不到 → 退回六壬回包
	if(`${url}`.indexOf('/chart') >= 0 && global.__castChart){ return { Result: { chart: JSON.parse(JSON.stringify(global.__castChart)) } }; }
	return { Result: null };
}) }));

const TMS = require('../techniqueMountSettings');
const { regenerateSanshiUnifiedSnapshot } = require('../aiAnalysisContext/regenDivination');
const LRConst = require('../../components/liureng/LRConst');

const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const SIGN_ZHI = ['戌', '酉', '申', '未', '午', '巳', '辰', '卯', '寅', '丑', '子', '亥'];
const signZhiOf = (lon)=>SIGN_ZHI[Math.floor((((lon % 360) + 360) % 360) / 30)];
const DAY = '戊戌';
const fixture = (time, isDiurnal, sunLon)=>({
	nongli: { time, dayGanZi: DAY, monthGanZi: '己亥', yearGanZi: '丙午', yearJieqi: '丙午', jieqi: '立冬', birth: '2026-11-20' },
	objects: [{ id: 'Sun', sign: SIGNS[Math.floor(sunLon / 30)], lon: sunLon }], isDiurnal,
});
const REC = (divTime)=>({ cid: 'palace-cast', name: 'QA', zone: '+08:00', lat: '39n54', lon: '116e23', gpsLat: 39.9, gpsLon: 116.4, gender: 1, divTime });

// 八宫段逐支:「子-水瓶座」下一行(或隔一行虚实)是「六壬：天盘：X；神将：Y」
const palaceRows = (text)=>{
	const rows = {};
	const re = /「(.)-[^」]*」\n(?:虚实：[^\n]*\n)?六壬：天盘：(.)；神将：([^\n]*)/g;
	let m;
	while((m = re.exec(`${text || ''}`)) !== null){ rows[m[1]] = { tian: m[2], god: m[3].trim() }; }
	return rows;
};
const tableRows = (text)=>{
	const t = `${text || ''}`; const head = '■ 十二地盘/十二天盘/十二贵神对应';
	const i = t.indexOf(head);
	if(i < 0){ return {}; }
	const rows = {};
	for(const l of t.slice(i + head.length).split('\n').slice(1)){
		if(/^(\[|■)/.test(l)){ break; }
		const m = l.match(/^\| \d+ \| (.) \| (.) \| ([^|]+) \|/);
		if(m){ rows[m[1]] = { tian: m[2], god: m[3].trim() }; }
	}
	return rows;
};
const run = (divTime, gear)=>regenerateSanshiUnifiedSnapshot(REC(divTime), TMS.mergeOptionsIntoPayload({ options: { timeAlg: 1 } }, 'sanshiunited', gear));

beforeEach(()=>{ window.localStorage.clear(); });

test('换将三法:八宫段占时支上所临之将 = 按该法另取的月将,且十二支与六壬子组的天盘表逐支相同', async ()=>{
	const LON = 232;   // 天蝎 2°:中气 → 卯将;节气(+15°)→ 寅将;日躔(减岁差约 24°)→ 辰将
	global.__palaceLr = fixture('己未', true, LON);
	const WANT = { zhongqi: signZhiOf(LON), jieqi: signZhiOf(LON + 15), richan: signZhiOf(LON - 24.2) };
	expect(new Set(Object.values(WANT)).size).toBe(3);
	for(const v of ['zhongqi', 'jieqi', 'richan']){
		const text = await run('2026-11-20 14:30:00', { yueJiangMethod: v });
		const pal = palaceRows(text);
		expect(Object.keys(pal).length).toBe(12);
		expect(`${v}:${pal['未'].tian}`).toBe(`${v}:${WANT[v]}`);
		expect(pal).toEqual(tableRows(text));
	}
});

test('分昼夜:酉时日未落(星历昼)—— 晨昏档取昼贵、卯酉档(酉为夜)取夜贵,八宫段贵人临其支', async ()=>{
	const gui = { day: LRConst.DayGui[DAY[0]], night: LRConst.NightGui[DAY[0]] };
	expect(gui.day).not.toBe(gui.night);
	// 2026-05-24 与 11-20 同为戊戌日(相隔 180 天);太阳双子约 63°,17:30 日在天。八宫段的日时取奇门四柱,盘的日子须是真日子
	global.__palaceLr = fixture('辛酉', true, 63);
	// 贵人临其支 = 神将为贵人的那一支,其天盘正是所取的昼贵 / 夜贵
	const guiAt = (rows)=>Object.keys(rows).filter((z)=>rows[z].god === '贵人').map((z)=>rows[z].tian);
	const chen = palaceRows(await run('2026-05-24 17:30:00', { fenZhouYe: 'chenhun' }));
	const mao = palaceRows(await run('2026-05-24 17:30:00', { fenZhouYe: 'maoyou' }));
	expect(guiAt(chen)).toEqual([gui.day]);
	expect(guiAt(mao)).toEqual([gui.night]);
	expect(chen).toEqual(tableRows(await run('2026-05-24 17:30:00', { fenZhouYe: 'chenhun' })));
});

test('起课参照盘与六壬回包太阳不同宫(如恒星黄道):缺省档与只开分昼夜,八宫段与子组都按参照盘取月将,逐支相同', async ()=>{
	// 页面六壬层与断卦层都用起课参照盘;此前子组用六壬回包的回归黄道盘、八宫段在开了任一流派轴时才改用参照盘 → 同一份内容两种天盘
	global.__palaceLr = fixture('己未', true, 232);   // 六壬回包:天蝎 → 卯将
	global.__castChart = { objects: [{ id: 'Sun', sign: SIGNS[Math.floor(208 / 30)], lon: 208 }], isDiurnal: true };   // 参照盘:天秤 → 辰将
	try{
		for(const gear of [{}, { fenZhouYe: 'yinshen' }]){
			const text = await run('2026-11-20 14:30:00', gear);
			const pal = palaceRows(text);
			expect(Object.keys(pal).length).toBe(12);
			expect(`${JSON.stringify(gear)}:${pal['未'].tian}`).toBe(`${JSON.stringify(gear)}:${signZhiOf(208)}`);
			expect(pal).toEqual(tableRows(text));
		}
		// 参照盘缺昼夜:两处同样退回六壬回包(天蝎 → 卯将),仍逐支相同
		global.__castChart = { objects: [{ id: 'Sun', sign: SIGNS[Math.floor(208 / 30)], lon: 208 }] };
		const text = await run('2026-11-20 14:45:00', { fenZhouYe: 'yinshen' });   // 仍是未时;与上面不同刻,免得取到缓存里的整盘
		const pal = palaceRows(text);
		expect(pal['未'] ? pal['未'].tian : '').toBe(signZhiOf(232));
		expect(pal).toEqual(tableRows(text));
	}finally{
		global.__castChart = null;
	}
});
