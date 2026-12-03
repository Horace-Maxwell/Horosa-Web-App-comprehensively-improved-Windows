// 八字挂载齿轮「多运限」四项(流年 / 流月 / 流日 / 流时)档位语义证:每档进快照的那一段,干支与日期按古法独立推得。
// 走挂载真路径:齿轮值 → mergeOptionsIntoRecord → regenerateChartTechniqueSnapshot('bazi')
//   (buildChartBaziParams 把多选解析成 period → buildBaziSnapshotForParams 本地引擎),读 [多运限·指定时段] 段。
// 独立期望:
//   年干支 = 六十甲子按 (公历年 − 4) 取序(立春后);
//   流月「节气月序 N」= 自立春起第 N 个「节」(立春 惊蛰 清明 立夏 芒种 小暑 立秋 白露 寒露 立冬 大雪 小寒),
//     月柱按五虎遁(甲己丙作首、乙庚戊为头、丙辛寻庚上、丁壬壬寅顺、戊癸甲寅求),交节日按 2020 年历书(北京时)逐月写死;
//   流日「公历日 d」= 锚定流月所在公历月的第 d 日,日柱按儒略日数 (JDN + 49) mod 60(1949-10-01 甲子日为锚);
//   流时「时辰序 h(子起)」= 地支第 h 位,时柱按五鼠遁(甲己还加甲、乙庚丙作初、丙辛从戊起、丁壬庚子居、戊癸何方发,壬子是真途)。
import { mergeOptionsIntoRecord, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { regenerateChartTechniqueSnapshot } from '../aiAnalysisContext/regenChart';

const GAN = '甲乙丙丁戊己庚辛壬癸'.split('');
const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
const gz60 = (i)=>`${GAN[((i % 60) + 60) % 60 % 10]}${ZHI[((i % 60) + 60) % 60 % 12]}`;
const yearGz = (y)=>gz60(y - 4);
// 公历(格里历)日 → 儒略日数
function jdn(y, m, d){
	const a = Math.floor((14 - m) / 12); const yy = y + 4800 - a; const mm = m + 12 * a - 3;
	return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}
const dayGz = (y, m, d)=>gz60(jdn(y, m, d) + 49);
// 五虎遁:年干 → 寅月月干序
const TIGER_START = { 甲: 2, 己: 2, 乙: 4, 庚: 4, 丙: 6, 辛: 6, 丁: 8, 壬: 8, 戊: 0, 癸: 0 };
const monthGz = (yearGan, ord)=>`${GAN[(TIGER_START[yearGan] + ord - 1) % 10]}${ZHI[(2 + ord - 1) % 12]}`;
// 五鼠遁:日干 → 子时时干序
const RAT_START = { 甲: 0, 己: 0, 乙: 2, 庚: 2, 丙: 4, 辛: 4, 丁: 6, 壬: 6, 戊: 8, 癸: 8 };
const hourGz = (dayGan, h)=>`${GAN[(RAT_START[dayGan] + h) % 10]}${ZHI[h]}`;
const JIE = ['立春', '惊蛰', '清明', '立夏', '芒种', '小暑', '立秋', '白露', '寒露', '立冬', '大雪', '小寒'];
// 2020 年十二节交节日(北京时,历书)
const JIE_2020 = ['2020-02-04', '2020-03-05', '2020-04-04', '2020-05-05', '2020-06-05', '2020-07-06', '2020-08-07', '2020-09-07', '2020-10-08', '2020-11-07', '2020-12-07', '2021-01-05'];

const REC = { birth: '1990-05-18 10:00:00', zone: '+08:00', lat: '31n14', lon: '121e28', gender: 1 };
const fieldOf = (name)=>getTechniqueSettingsSchema('bazi').fields.find((f)=>f.name === name);
async function periodLines(gear){
	const merged = mergeOptionsIntoRecord(REC, 'bazi', gear);
	const txt = `${await regenerateChartTechniqueSnapshot(merged, 'bazi')}`;
	const i = txt.indexOf('[多运限·指定时段]');
	if(i < 0){ return []; }
	const lines = txt.slice(i).split('\n').slice(1);
	const end = lines.findIndex((l)=>!/^(流年|流月|流日|流时)：/.test(l));
	return end < 0 ? lines : lines.slice(0, end);
}

describe('八字多运限:档位表 = 标签所写的值域', ()=>{
	test('流月 1–12 / 流日 1–31 / 流时 0–11 档值连续,档名写明月序 / 日 / 时辰', ()=>{
		expect(fieldOf('liuyueSel').options.map((o)=>o.value)).toEqual(Array.from({ length: 12 }, (_, i)=>i + 1));
		expect(fieldOf('liuriSel').options.map((o)=>o.value)).toEqual(Array.from({ length: 31 }, (_, i)=>i + 1));
		expect(fieldOf('liushiSel').options.map((o)=>o.value)).toEqual(Array.from({ length: 12 }, (_, i)=>i));
		fieldOf('liuyueSel').options.forEach((o)=>expect(o.label).toBe(`${o.value}月`));
		fieldOf('liuriSel').options.forEach((o)=>expect(o.label).toBe(`${o.value}日`));
		fieldOf('liushiSel').options.forEach((o)=>expect(o.label).toBe(`${ZHI[o.value]}时(${o.value})`));
	});
});

describe('八字多运限逐档:段内干支 / 日期 = 古法独立推得', ()=>{
	test('八字流年:逗号分隔的公历年各出一段,年干支 = 六十甲子 (年−4) 序', async ()=>{
		const lines = await periodLines({ liunianSel: '2020,2024,2033' });
		const want = [2020, 2024, 2033].map((y)=>`流年：${y}年 ${yearGz(y)}，`);
		expect(lines.length).toBe(3);
		lines.forEach((l, i)=>expect(l.indexOf(want[i])).toBe(0));
		expect(yearGz(2020)).toBe('庚子');   // 判别:公式本身对得上已知年
	});
	test('八字流月逐档:节气月序 N = 立春起第 N 节,月柱五虎遁', async ()=>{
		const bad = [];
		for(let ord = 1; ord <= 12; ord += 1){
			const lines = await periodLines({ liunianSel: '2020', liuyueSel: [ord] });
			const ln = lines.find((l)=>l.indexOf('流月：') === 0) || '';
			const want = `流月：2020年 第${ord}月（${JIE[ord - 1]}，${JIE_2020[ord - 1]}${ord === 12 ? '（跨次年初）' : ''}）${monthGz('庚', ord)}`;
			if(ln.indexOf(want) !== 0){ bad.push(`${ord}: ${ln} ≠ ${want}`); }
		}
		expect(bad).toEqual([]);
	});
	test('八字流日逐档:锚定首流年首流月(2020 第 2 月 = 惊蛰月,3-05 起、4-04 清明前),窗口里公历日 d 的日柱', async ()=>{
		const bad = [];
		for(let d = 1; d <= 31; d += 1){
			const lines = await periodLines({ liunianSel: '2020', liuyueSel: [2], liuriSel: [d] });
			const ln = lines.find((l)=>l.indexOf('流日：') === 0) || '';
			// 5–31 号在三月;1–3 号在四月(清明前);4 号已是清明月,不列
			const want = d >= 5 ? `流日：2020-03-${String(d).padStart(2, '0')} ${dayGz(2020, 3, d)}`
				: (d <= 3 ? `流日：2020-04-0${d} ${dayGz(2020, 4, d)}` : '流日：4日（不在惊蛰月内，未列）');
			if(ln.indexOf(want) !== 0){ bad.push(`${d}: ${ln} ≠ ${want}`); }
		}
		expect(bad).toEqual([]);
		expect(dayGz(1949, 10, 1)).toBe('甲子');   // 判别:儒略日锚
	});
	test('八字流时逐档:锚定首流日(2020-03-15),时辰序 h 子起,时柱五鼠遁', async ()=>{
		const dg = dayGz(2020, 3, 15).charAt(0);
		const bad = [];
		for(let h = 0; h <= 11; h += 1){
			const lines = await periodLines({ liunianSel: '2020', liuyueSel: [2], liuriSel: [15], liushiSel: [h] });
			const ln = lines.find((l)=>l.indexOf('流时：') === 0) || '';
			const want = `流时：2020-3-15 ${ZHI[h]}时 ${hourGz(dg, h)}`;
			if(ln.indexOf(want) !== 0){ bad.push(`${h}: ${ln} ≠ ${want}`); }
		}
		expect(bad).toEqual([]);
	});
});
