import { applyTaiyiSchool, isDefaultSchool, normalizeTaiyiSchool, DEFAULT_TAIYI_SCHOOL, TAIYI_SCHOOL_OPTIONS } from '../core/taiyiSchool';
import { deriveShiji } from '../core/TaiYiCore';

const basePan = () => ({
	taiyiPalace: '艮', taiyiNum: 3, skyeyes: '申', sf: '艮', jigod: '寅',
	homeCal: 16, awayCal: 3, setCal: 22, homeGeneral: 6, awayGeneral: 3,
	kingbase: '子', officerbase: '亥', pplbase: '寅', wufuNum: 1, bigyoNum: 9, smyoNum: 9,
	kook: { num: 55, year: '阳33局' }, ganzhi: { year: '丙午' }, dateStr: '2026-06-22', tn: 0,
});

describe('太乙 流派覆盖层(§33/§44)', () => {
	test('默认 = 空操作(字节不变)', () => {
		const p = basePan();
		const r = applyTaiyiSchool(p, DEFAULT_TAIYI_SCHOOL);
		expect(r.overrides.size).toBe(0);
		expect(r.pan.homeCal).toBe(16);
		expect(r.pan.awayCal).toBe(3);
		expect(r.pan.skyeyes).toBe('申');
		expect(r.pan.kingbase).toBe('子');
		expect(isDefaultSchool(DEFAULT_TAIYI_SCHOOL)).toBe(true);
		expect(isDefaultSchool({ jishen: '逆' })).toBe(false);
	});
	// 底盘各值故意与重算结果不同(sf / 文昌 / 主客算),重算真动了才记覆盖
	test('计神方向=逆 → 计神/始击 重算 + 主客算改几何', () => {
		const r = applyTaiyiSchool({ ...basePan(), sf: '乾', homeCal: 99, awayCal: 99 }, { jishen: '逆' });
		expect(r.pan.jigod).toBe('申'); // 丙午年支午,逆:(2-6+12)%12=8→申
		expect(r.overrides.has('jigod')).toBe(true);
		expect(r.pan.sf).toBe('艮');
		expect(r.overrides.has('sf')).toBe(true);
		expect(r.geoSuan).toBe(true);
		expect(r.overrides.has('homeCal')).toBe(true);
		expect(r.overrides.has('awayCal')).toBe(true);
		expect(typeof r.pan.homeCal).toBe('number');
	});
	test('文昌重留=无重留 → 文昌重算', () => {
		const r = applyTaiyiSchool({ ...basePan(), skyeyes: '乾' }, { wenchang: '无重留' });
		expect(r.pan.skyeyes).toBe('申');
		expect(r.overrides.has('skyeyes')).toBe(true);
		expect(r.geoSuan).toBe(true);
	});
	test('客算间辰=无加一 → 客算几何重算', () => {
		const r = applyTaiyiSchool({ ...basePan(), awayCal: 99 }, { keJianChen: '无加一' });
		expect(r.geoSuan).toBe(true);
		expect(r.overrides.has('awayCal')).toBe(true);
		expect(r.overrides.has('awayGeneral')).toBe(true);
	});
	test('重算得与底盘同值:不记覆盖、三将不换、分段原样(此前一律记成「流派改了」)', () => {
		const base = basePan();
		['jishen:逆', 'wenchang:无重留', 'keJianChen:无加一'].forEach((kv)=>{
			const [k, val] = kv.split(':');
			const r = applyTaiyiSchool({ ...base, sections: [{ title: '主客定算', rows: [{ sourceKey: '主算', value: '16；次和' }] }] }, { [k]: val });
			Array.from(r.overrides).forEach((o)=>expect(String(r.pan[o])).not.toBe(String(base[o])));
			['skyeyes', 'sf', 'homeCal', 'awayCal', 'setCal'].forEach((o)=>{ if(String(r.pan[o]) === String(base[o])){ expect(r.overrides.has(o)).toBe(false); } });
			expect(r.overrides.has('homeGeneral')).toBe(r.overrides.has('homeCal') && r.pan.homeGeneral !== base.homeGeneral);
			expect(r.pan.sections[0].rows[0].value).toBe('16；次和');
		});
	});
	test('三基起宫=金镜 → 君臣基重算(起戌)', () => {
		const r = applyTaiyiSchool(basePan(), { sanji: '金镜' });
		expect(r.overrides.has('kingbase')).toBe(true);
		expect(r.overrides.has('officerbase')).toBe(true);
		expect(r.pan.kingbase).not.toBe('子'); // 起戌 ≠ 原值
	});
	test('游神方向=顺 → 大小游重算', () => {
		const r = applyTaiyiSchool(basePan(), { youshen: '顺' });
		expect(r.overrides.has('bigyoNum')).toBe(true);
		expect(r.overrides.has('smyoNum')).toBe(true);
	});
	test('附流派注记 _schoolNote(供AI快照)', () => {
		const r = applyTaiyiSchool(basePan(), { jishen: '逆', sanji: '金镜' });
		expect(r.pan._schoolNote).toContain('计神');
		expect(r.pan._schoolNote).toContain('三基起宫');
	});
	test('normalizeTaiyiSchool 补全默认', () => {
		expect(normalizeTaiyiSchool({ jishen: '顺' })).toEqual({ ...DEFAULT_TAIYI_SCHOOL, jishen: '顺' });
	});
	// —— 始击坐标实验开关已撤(与《太乙局》相悖);始击恒按「计神加和德,视天目所临」随文昌 / 计神推 ——
	test('旧存案里的始击坐标值读回时丢掉:不进注记、不动盘', () => {
		expect(normalizeTaiyiSchool({ shijiCoord: '九宫', jishen: '顺' })).toEqual({ ...DEFAULT_TAIYI_SCHOOL, jishen: '顺' });
		expect(isDefaultSchool({ shijiCoord: '九宫' })).toBe(true);
		const r = applyTaiyiSchool({ ...basePan(), sf: '寅' }, { shijiCoord: '九宫' });
		expect(r.pan.sf).toBe('寅');
		expect(r.overrides.size).toBe(0);
		expect(TAIYI_SCHOOL_OPTIONS.shijiCoord).toBeUndefined();
	});
	test('认不出的值回默认', () => {
		expect(normalizeTaiyiSchool({ jishen: '乱填' }).jishen).toBe('default');
	});
	test('文昌一动始击跟着动(计神不动也要动)', () => {
		// 阳遁五局:重留(乾坤各留一筭)数到乾,不重留数到亥;计神寅加艮 → 天目亥下为乾
		const p = { ...basePan(), kook: { num: 5, text: '陽遁五局' }, skyeyes: '乾', sf: '戌' };
		expect(deriveShiji('乾', '寅')).toBe('戌');
		const r = applyTaiyiSchool(p, { wenchang: '无重留' });
		expect(r.pan.skyeyes).toBe('亥');
		expect(r.pan.sf).toBe('乾');
		expect(r.overrides.has('sf')).toBe(true);
		expect(r.overrides.has('jigod')).toBe(false);
	});
	test('计神改向:始击 = 计神加和德,视天目所临', () => {
		const r = applyTaiyiSchool(basePan(), { jishen: '顺' });
		expect(r.pan.sf).toBe(deriveShiji(r.pan.skyeyes, r.pan.jigod));
	});
});

describe('太乙 流派覆盖层 · 积年常数随古法公式(tn)', () => {
	test('tn=2(淘金歌)=10154193:三基起宫按淘金歌常数;此前缺表回落统宗 10153917(差 276 年)→ 君基/臣基错位', () => {
		const r0 = applyTaiyiSchool({ ...basePan(), tn: 0 }, { sanji: '淘金歌' });
		const r2 = applyTaiyiSchool({ ...basePan(), tn: 2 }, { sanji: '淘金歌' });
		const r3 = applyTaiyiSchool({ ...basePan(), tn: 3 }, { sanji: '淘金歌' });
		// 2026 年:统宗 (10153917+2026)%360=343 → 343/30=11 → 午+11=巳;343/3=114 → 114%12=6 → 午+6=子
		expect(r0.pan.kingbase).toBe('巳');
		expect(r0.pan.officerbase).toBe('子');
		// 淘金歌 (10154193+2026)%360=259 → 259/30=8 → 午+8=寅;259/3=86 → 86%12=2 → 午+2=申
		expect(r2.pan.kingbase).toBe('寅');
		expect(r2.pan.officerbase).toBe('申');
		// 太乙局(3)≈统宗:与 tn=0 同
		expect(r3.pan.kingbase).toBe(r0.pan.kingbase);
		expect(r3.pan.officerbase).toBe(r0.pan.officerbase);
		expect(r2.overrides.has('kingbase') && r2.overrides.has('officerbase')).toBe(true);
	});
	test('tn=2 游神方向覆盖同样吃淘金歌常数(与 tn=0 不再逐字相同)', () => {
		const y0 = applyTaiyiSchool({ ...basePan(), tn: 0 }, { youshen: '顺' });
		const y2 = applyTaiyiSchool({ ...basePan(), tn: 2 }, { youshen: '顺' });
		expect(y0.overrides.has('bigyoNum')).toBe(true);
		expect(y2.overrides.has('bigyoNum')).toBe(true);
		expect(`${y0.pan.bigyoNum}/${y0.pan.smyoNum}`).not.toBe(`${y2.pan.bigyoNum}/${y2.pan.smyoNum}`);
	});
});

describe('计神覆盖沿用底盘计式基准只改方向', () => {
	const { jishenBaseZhi } = require('../core/taiyiSchool');
	test('基准支按计式:時計取时支 / 年計取年支 / 月計 / 日計;缺柱回落年支', () => {
		const gz = { year: '丙午', month: '甲辰', day: '戊申', time: '甲子' };
		expect(jishenBaseZhi({ ganzhi: gz, options: { style: 3 } })).toBe('子');
		expect(jishenBaseZhi({ ganzhi: gz })).toBe('子');   // 缺省時計
		expect(jishenBaseZhi({ ganzhi: gz, options: { style: 0 } })).toBe('午');
		expect(jishenBaseZhi({ ganzhi: gz, options: { style: 1 } })).toBe('辰');
		expect(jishenBaseZhi({ ganzhi: gz, options: { style: 2 } })).toBe('申');
		expect(jishenBaseZhi({ ganzhi: { year: '丙午' }, options: { style: 3 } })).toBe('午');   // 无时柱 → 回落年支(旧行为)
	});
	test('阳遁起寅 / 阴遁起申,只改方向:時計 子时 阳遁 顺=寅 逆=寅;阴遁 丑时 顺=酉 逆=未', () => {
		const yang = { ...basePan(), ganzhi: { year: '丙午', time: '甲子' }, options: { style: 3 }, kook: { num: 55, text: '陽遁三十三局' } };
		expect(applyTaiyiSchool(yang, { jishen: '顺' }).pan.jigod).toBe('寅');
		expect(applyTaiyiSchool(yang, { jishen: '逆' }).pan.jigod).toBe('寅');
		const yin = { ...basePan(), ganzhi: { year: '丙午', time: '乙丑' }, options: { style: 3 }, kook: { num: 55, text: '陰遁三十三局' } };
		expect(applyTaiyiSchool(yin, { jishen: '顺' }).pan.jigod).toBe('酉');
		expect(applyTaiyiSchool(yin, { jishen: '逆' }).pan.jigod).toBe('未');
	});
});

describe('流派覆盖层同步改写计算服务的分段行', ()=>{
	const { patchSchoolSections } = require('../core/taiyiSchool');
	const SECS = [
		{ title: '太乙诸神', rows: [{ sourceKey: '文昌', label: '文昌', value: '申' }, { sourceKey: '處境', label: '处境', value: '始擊掩' }, { sourceKey: '定目', label: '定目', value: '寅' }, { sourceKey: '君基', label: '君基', value: '子' }] },
		{ title: '主客定算', rows: [{ sourceKey: '主算', label: '主算', value: '16；次和' }, { sourceKey: '主將', label: '主将', value: '酉宫（6）' }, { sourceKey: '定算', label: '定算', value: '22；純陰' }] },
		{ title: '断法', rows: [{ sourceKey: '推多少以占勝負', label: '胜负', value: '主人勝。' }, { sourceKey: '明天子巡狩之期術', label: '巡狩', value: '某年' },
			{ sourceKey: '推三門具不具', label: '三门', value: '三門具。' }, { sourceKey: '明君基太乙所主術', label: '君基', value: '君基與太乙同宮。' },
			{ sourceKey: '明民基太乙所主術', label: '民基', value: '民基與五福同宮。' }, { sourceKey: '推五將發不發', label: '五将', value: '始擊掩。五將不發。' }] },
		{ title: '七大兵法', rows: [{ sourceKey: '推白雲捲空', label: '白云', value: '甲' }, { sourceKey: '推回軍無言', label: '回军', value: '乙' }] },
	];
	const v = (out, t, k)=>out.find((s)=>s.title === t).rows.find((r)=>r.sourceKey === k).value;
	test('动过的神与数换成新值、依赖动过之量的各条注明动了哪几样;不依赖的原样', ()=>{
		const pan = { taiyiPalace: '艮', skyeyes: '酉', se: '卯', homeCal: 7, homeGeneral: 7, homeGeneralPalace: '坤', homeVGen: 1, homeVGenPalace: '乾', setCal: 13,
			sf: '艮', awayGeneral: 3, awayGeneralPalace: '艮', awayVGen: 9, awayVGenPalace: '巽' };
		const out = patchSchoolSections(SECS, pan, new Set(['skyeyes', 'se', 'homeCal', 'homeGeneral', 'setCal']));
		expect(v(out, '太乙诸神', '文昌')).toBe('酉');
		expect(v(out, '太乙诸神', '處境')).toBe('主大将对、始击掩、客大将掩');   // 同一判法按覆盖后的落点重写
		expect(v(out, '太乙诸神', '定目')).toBe('卯');
		expect(v(out, '太乙诸神', '君基')).toBe('子');
		expect(v(out, '主客定算', '主算')).toBe('7（按所选流派重算）');
		expect(v(out, '主客定算', '主將')).toBe('坤宫（7）');
		expect(v(out, '主客定算', '定算')).toBe('13（按所选流派重算）');
		expect(v(out, '断法', '推多少以占勝負')).toBe('主人勝。〔按底盘推出；所选流派改了主算、主将，此条未重推〕');
		expect(v(out, '断法', '明天子巡狩之期術')).toBe('某年〔按底盘推出；所选流派改了文昌，此条未重推〕');   // 只看文昌
		expect(v(out, '断法', '推三門具不具')).toBe('三門具。');   // 只看八门与太乙,流派动不到
		expect(v(out, '断法', '明君基太乙所主術')).toBe('君基與太乙同宮。');
		expect(v(out, '断法', '推五將發不發')).toBe('主将发;客将不发(始击掩、客大将掩)。');
		expect(v(out, '七大兵法', '推白雲捲空')).toBe('甲〔按底盘推出；所选流派改了主将，此条未重推〕');
		expect(v(out, '七大兵法', '推回軍無言')).toBe('乙');   // 只看客将
		expect(out.find((s)=>s.title === '断法').rows.some((r)=>r.sourceKey === '流派说明')).toBe(false);
		expect(SECS[0].rows[0].value).toBe('申');   // 不改入参
		expect(SECS[0].rows[1].value).toBe('始擊掩');
	});
	test('只动了三基:三算断法不加注;「明…所主術」只注读君基 / 臣基的那几条,底盘缺的也只说依赖动了的', ()=>{
		const out = patchSchoolSections(SECS, { kingbase: '寅', officerbase: '卯' }, new Set(['kingbase', 'officerbase']));
		expect(out[0].rows[3].value).toBe('寅');
		expect(v(out, '断法', '推多少以占勝負')).toBe('主人勝。');
		expect(v(out, '断法', '明君基太乙所主術')).toBe('君基與太乙同宮。〔按底盘推出；所选流派改了君基、臣基，此条未重推〕');
		expect(v(out, '断法', '明民基太乙所主術')).toBe('民基與五福同宮。');   // 民基只与五福 / 天乙 / 游神比,三基档动不到
		// 底盘缺的:明臣基(读臣基)、明五福(读君基臣基)要说;明天乙 / 地乙 / 值符只读游神等,不说
		expect(v(out, '断法', '流派说明')).toBe('所选流派改了君基、臣基；底盘「明臣基、明五福」各条没有断语，换宫后可能应有，此处未补推');
		expect(v(out, '七大兵法', '推白雲捲空')).toBe('甲');
		expect(v(out, '太乙诸神', '文昌')).toBe('申');   // 三基与处境无关
		expect(v(out, '太乙诸神', '處境')).toBe('始擊掩');
	});
	test('只动了游神:明…所主術一族都读游神;底盘缺的那几条另起一行', ()=>{
		const out = patchSchoolSections(SECS, { bigyoNum: 7 }, new Set(['bigyoNum']));
		expect(v(out, '断法', '明民基太乙所主術')).toBe('民基與五福同宮。〔按底盘推出；所选流派改了大游，此条未重推〕');
		expect(v(out, '断法', '流派说明')).toMatch(/^所选流派改了大游；底盘「明臣基、明五福、明天乙、明地乙、明值符」各条没有断语/);
	});
	const SF_PAN = { taiyiPalace: '艮', sf: '艮', skyeyes: '申', homeGeneral: 6, homeGeneralPalace: '酉', awayGeneral: 3, awayGeneralPalace: '艮' };
	test('只动了始击:文昌落点不变,处境与五将发不发按新落点重写', ()=>{
		const out = patchSchoolSections(SECS, SF_PAN, new Set(['sf']));
		expect(v(out, '太乙诸神', '文昌')).toBe('申');
		expect(v(out, '太乙诸神', '處境')).toBe('始击掩、客大将掩');
		expect(v(out, '断法', '推五將發不發')).toBe('主将发;客将不发(始击掩、客大将掩)。');
		expect(v(out, '断法', '明民基太乙所主術')).toBe('民基與五福同宮。');
		expect(out.find((x)=>x.title === '断法').rows.some((r)=>r.sourceKey === '流派说明')).toBe(false);
	});
	test('旧存案(处境还拼在文昌一行):落点与处境一并换成覆盖后的', ()=>{
		const legacy = [{ title: '太乙诸神', rows: [{ sourceKey: '文昌', label: '文昌', value: '申、掩' }] }];
		expect(patchSchoolSections(legacy, SF_PAN, new Set(['sf']))[0].rows[0].value).toBe('申、始击掩、客大将掩');
		expect(patchSchoolSections(legacy, SF_PAN, new Set(['kingbase']))[0].rows[0].value).toBe('申、掩');
	});
	test('applyTaiyiSchool:底盘带分段时随覆盖改写;缺省流派原样', ()=>{
		const p = { ...basePan(), homeCal: 99, sections: SECS };
		expect(applyTaiyiSchool(p, DEFAULT_TAIYI_SCHOOL).pan.sections).toBe(SECS);
		const r = applyTaiyiSchool(p, { keJianChen: '无加一' });
		const away = r.pan.sections.find((s)=>s.title === '主客定算');
		expect(away.rows.find((x)=>x.sourceKey === '主算').value).toBe(`${r.pan.homeCal}（按所选流派重算）`);
	});
});

