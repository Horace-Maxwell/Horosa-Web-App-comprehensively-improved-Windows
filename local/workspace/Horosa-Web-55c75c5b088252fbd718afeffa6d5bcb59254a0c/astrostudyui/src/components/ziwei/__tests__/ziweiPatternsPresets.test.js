// WP-G 格局检测(本地盘)+ WP-D 流派预设 golden。
import { assembleNatalChart } from '../ZiweiCalc';
import { detectPatterns } from '../ziweiPatterns';
import { ZIWEI_SCHOOL_PRESETS, presetMatches, presetOf, ZIWEI_PRESET_OPT_KEYS as ZIWEI_PRESET_OPT_KEYS_LIST } from '../ziweiPresets';
import GE_PATTERNS from '../data/tables/ziweige.json';

const PATTERN_NAMES = new Set(Object.keys(GE_PATTERNS));

describe('WP-G 格局检测(ziweiPatterns)', () => {
	test('对合法盘输出与 Java 同形数组(name/category/duanyi/broken)', () => {
		const c = assembleNatalChart({ yearGan: '甲', yearZi: '子', monthInt: 6, leap: false, dayInt: 10, timeZi: '卯', male: true });
		const ps = detectPatterns(c);
		expect(Array.isArray(ps)).toBe(true);
		ps.forEach((p)=>{
			expect(PATTERN_NAMES.has(p.name)).toBe(true);
			expect(typeof p.category).toBe('string');
			expect(typeof p.duanyi).toBe('string');
			expect(typeof p.broken).toBe('boolean');
			expect('conditions' in p).toBe(true);
		});
	});
	test('确定性:同盘两次检测结果一致', () => {
		const mk = ()=>assembleNatalChart({ yearGan: '壬', yearZi: '辰', monthInt: 5, leap: false, dayInt: 20, timeZi: '卯', male: true });
		const a = detectPatterns(mk()).map((p)=>p.name + ':' + p.broken).join('|');
		const b = detectPatterns(mk()).map((p)=>p.name + ':' + p.broken).join('|');
		expect(a).toBe(b);
	});
	test('命无正曜盘 → 命中「命无正曜」类(若 JSON 含该 op 规则)', () => {
		// 扫年/月/时找一个命宫无主星的盘,断言 mingNoMainStar 规则(若存在)被命中。
		let found = false;
		const hasMingNoMain = Object.values(GE_PATTERNS).some((r)=>JSON.stringify(r.conditions || '').indexOf('mingNoMainStar') >= 0);
		if(!hasMingNoMain){ return; }   // JSON 无该规则则跳过
		outer:
		for(let m = 1; m <= 12 && !found; m++){
			for(let t = 0; t < 12; t++){
				const c = assembleNatalChart({ yearGan: '甲', yearZi: '子', monthInt: m, leap: false, dayInt: 10, timeZi: ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'][t], male: true });
				if((c.houses[c.lifeHouseIndex].starsMain || []).length === 0){
					const ps = detectPatterns(c).map((p)=>p.name);
					const names = Object.keys(GE_PATTERNS).filter((k)=>JSON.stringify(GE_PATTERNS[k].conditions || '').indexOf('mingNoMainStar') >= 0);
					expect(names.some((nm)=>ps.indexOf(nm) >= 0)).toBe(true);
					found = true; break outer;
				}
			}
		}
	});
	test('压测:全 60 甲子年 × 月1/6/12 × 时子午 不抛 + 输出合法', () => {
		const GAN = '甲乙丙丁戊己庚辛壬癸'.split(''); const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
		for(let n = 0; n < 60; n++){
			const c = assembleNatalChart({ yearGan: GAN[n % 10], yearZi: ZHI[n % 12], monthInt: [1, 6, 12][n % 3], leap: false, dayInt: 1 + (n % 28), timeZi: n % 2 ? '午' : '子', male: n % 2 === 0 });
			const ps = detectPatterns(c);
			expect(Array.isArray(ps)).toBe(true);
			ps.forEach((p)=>expect(PATTERN_NAMES.has(p.name)).toBe(true));
		}
	});
	// WP-G 新增 11 格局:各一触发命例 golden(命例经全域枚举搜出;缺一格局即回归)。
	const NEW_GE_TRIGGERS = {
		武贪同行: { yearGan: '甲', yearZi: '子', monthInt: 1, dayInt: 20, timeZi: '丑', male: true },
		紫府朝垣: { yearGan: '甲', yearZi: '子', monthInt: 1, dayInt: 1, timeZi: '申', male: true },
		日月夹命: { yearGan: '甲', yearZi: '子', monthInt: 1, dayInt: 5, timeZi: '丑', male: true },
		紫府夹命: { yearGan: '甲', yearZi: '子', monthInt: 1, dayInt: 5, timeZi: '子', male: true },
		禄合鸳鸯: { yearGan: '甲', yearZi: '子', monthInt: 1, dayInt: 18, timeZi: '丑', male: true },
		君子在野: { yearGan: '甲', yearZi: '子', monthInt: 1, dayInt: 1, timeZi: '丑', male: true },
		两重华盖: { yearGan: '甲', yearZi: '子', monthInt: 2, dayInt: 7, timeZi: '丑', male: true },
		铃昌陀武: { yearGan: '乙', yearZi: '丑', monthInt: 1, dayInt: 1, timeZi: '辰', male: true },
		杀拱廉贞: { yearGan: '丙', yearZi: '子', monthInt: 1, dayInt: 1, timeZi: '子', male: true },
		日月藏辉: { yearGan: '甲', yearZi: '子', monthInt: 1, dayInt: 3, timeZi: '酉', male: true },
		文星失位: { yearGan: '甲', yearZi: '子', monthInt: 1, dayInt: 1, timeZi: '子', male: true },
	};
	test('新增 11 格局全部在 JSON 中且各有一触发命例', () => {
		Object.keys(NEW_GE_TRIGGERS).forEach((name)=>{
			expect(PATTERN_NAMES.has(name)).toBe(true);
			const b = NEW_GE_TRIGGERS[name];
			const c = assembleNatalChart({ ...b, leap: false });
			const hit = detectPatterns(c).map((p)=>p.name);
			expect(hit.indexOf(name) >= 0).toBe(true);
		});
	});
	test('君子在野按《全书》两说:紫微孤君逢诸杀,或四杀守身命临陷地;两者都不满足不命中', () => {
		const { STAR_LIGHT } = require('../data/ziweiTables');
		const SHA = ['擎羊', '陀罗', '火星', '铃星'];
		const where = (c, n)=>c.houses.findIndex((h)=>[...h.starsMain, ...h.starsAssist, ...h.starsEvil].some((s)=>(s.name || '').replace(/^副/, '') === n));
		let pos = 0; let negChecked = 0;
		[1, 4, 7, 10].forEach((m)=>[1, 9, 17, 25].forEach((d)=>['子', '卯', '午', '酉'].forEach((t)=>{
			const c = assembleNatalChart({ yearGan: '甲', yearZi: '子', monthInt: m, leap: false, dayInt: d, timeZi: t, male: true });
			const hit = detectPatterns(c).some((p)=>p.name === '君子在野');
			const shaXian = SHA.some((n)=>{ const i = where(c, n); const z = i >= 0 ? c.houses[i].ganzi.charAt(1) : null; return (i === c.lifeHouseIndex || i === c.bodyHouseIndex) && STAR_LIGHT[n] && STAR_LIGHT[n][z] === '陷'; });
			const ziweiInMing = where(c, '紫微') === c.lifeHouseIndex;
			if(shaXian){ expect(hit).toBe(true); pos += 1; }
			if(!shaXian && !ziweiInMing){ expect(hit).toBe(false); negChecked += 1; }
		})));
		expect(pos).toBeGreaterThan(0);
		expect(negChecked).toBeGreaterThan(0);
	});
	test('本命盘上天马与擎羊不会同宫(卷一「马头带剑 谓马有刃」作不了判法的依据)', () => {
		const GANS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸']; const ZHIS = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
		const where = (c, n)=>c.houses.findIndex((h)=>[...h.starsAssist, ...h.starsEvil, ...h.starsOthersGood, ...h.starsOthersBad].some((st)=>(st.name || '').replace(/^副/, '') === n));
		let checked = 0;
		for(let y = 0; y < 60; y++){
			[1, 5, 9].forEach((m)=>['month', 'year'].forEach((tb)=>{
				const c = assembleNatalChart({ yearGan: GANS[y % 10], yearZi: ZHIS[y % 12], monthInt: m, leap: false, dayInt: 10, timeZi: '午', male: true, tianmaBasis: tb });
				expect(where(c, '天马')).not.toBe(where(c, '擎羊'));
				checked += 1;
			}));
		}
		expect(checked).toBe(360);
	});
	test('按《全书》卷一定贵局 / 定贫贱局对齐的条件形状', () => {
		const ops = (name)=>JSON.stringify(GE_PATTERNS[name].conditions);
		expect(ops('坐贵向贵')).not.toContain('sandwichMing');                 // 「魁钺在命迭相坐拱」:一坐命一来拱,夹命不算
		expect(ops('马头带箭')).toContain('"op":"mingZhi","branches":["午"]');   // 卷三「天同贪羊陀居午位……为马头带箭」
		expect(ops('马头带箭')).not.toContain('天马');                          // 卷一「谓马有刃」在本命盘上无从成立(见下),不作判法
		expect(ops('火贪格')).toContain('"op":"inMing","star":"贪狼"');         // 「二星守命同居庙旺」
		expect(ops('两重华盖')).toContain('"op":"inMing","star":"禄存"');       // 「禄存化禄坐命遇空劫」
		expect(ops('日月藏辉')).toContain('"star":"巨门"');                     // 「日月反背又逢巨暗」
		[['坐贵向贵', { yearGan: '甲', yearZi: '子', monthInt: 1, dayInt: 1, timeZi: '丑', male: true }],
			['火贪格', { yearGan: '甲', yearZi: '子', monthInt: 5, dayInt: 14, timeZi: '申', male: true }],
			['马头带箭', { yearGan: '丙', yearZi: '寅', monthInt: 1, dayInt: 1, timeZi: '申', male: true }]].forEach(([name, b])=>{
			expect(`${name}:${detectPatterns(assembleNatalChart({ ...b, leap: false })).some((p)=>p.name === name)}`).toBe(`${name}:true`);
		});
	});
});

describe('旧版预设组合识别(升级迁移用)', () => {
	const { legacyPresetMatches } = require('../ziweiPresets');
	const asOpts = (p)=>{ const o = {}; ZIWEI_PRESET_OPT_KEYS_LIST.forEach((k)=>{ o[k] = p[k]; }); return o; };
	test('旧三合派(月马 / 生年支)认得出;新三合派不算旧组合', () => {
		const neo = asOpts(ZIWEI_SCHOOL_PRESETS.sanhe);
		expect(legacyPresetMatches('sanhe', 'beipai', { ...neo, tianmaBasis: 'month', lifeMasterBy: 'year_branch' })).toBe(true);
		expect(legacyPresetMatches('sanhe', 'beipai', neo)).toBe(false);
		expect(legacyPresetMatches('sanhe', 'beipai', { ...neo, tianmaBasis: 'month', lifeMasterBy: 'year_branch', huoling: 'nanpai' })).toBe(false);   // 改过别的项:不迁
	});
	test('旧钦天派 = 局数年;旧全书派 = 长生分阴阳顺逆', () => {
		const q = asOpts(ZIWEI_SCHOOL_PRESETS.qintian);
		expect(legacyPresetMatches('qintian', 'beipai', { ...q, tianmaBasis: 'month', lifeMasterBy: 'year_branch', daxianSpan: 'ju' })).toBe(true);
		const w = asOpts(ZIWEI_SCHOOL_PRESETS.quanshu);
		expect(legacyPresetMatches('quanshu', 'quanshu', { ...w, tianmaBasis: 'month', lifeMasterBy: 'year_branch', changshengDirection: 'yinyang' })).toBe(true);
		expect(legacyPresetMatches('quanshu', 'beipai', { ...w, tianmaBasis: 'month', lifeMasterBy: 'year_branch', changshengDirection: 'yinyang' })).toBe(false);   // 四化流派不同:不迁
	});
});

describe('WP-D 流派预设', () => {
	test('10 预设结构齐(sihua + 全开关含亮度/overlay)', () => {
		const keys = ['daxianSpan', 'tianmaBasis', 'starSet', 'sanPan', 'shangShi', 'leapMonth', 'lateZi', 'yearBoundary', 'huoling', 'kongNaming', 'brightnessSource', 'childLimit', 'zhongxian', 'huoPan', 'qishuWei', 'borrowPalace', 'taiSuiRuGua'];
		['sanhe', 'feixing', 'zhongzhou', 'qintian', 'quanshu', 'heluo', 'ziyun', 'shenshi', 'toupai', 'zhanyan'].forEach((k)=>{
			const p = ZIWEI_SCHOOL_PRESETS[k];
			expect(p).toBeTruthy();
			expect(typeof p.sihua).toBe('string');
			keys.forEach((kk)=>expect(p[kk] !== undefined).toBe(true));
		});
	});
	test('招牌 preset:中州借宫+阴阳互换/河洛气数位/紫云太岁/沈氏三限/透派活盘/占验立极', () => {
		expect(ZIWEI_SCHOOL_PRESETS.zhongzhou.sihua).toBe('zhongzhou');
		expect(ZIWEI_SCHOOL_PRESETS.zhongzhou.shangShi).toBe('yinyang');
		expect(ZIWEI_SCHOOL_PRESETS.zhongzhou.borrowPalace).toBe(true);
		expect(ZIWEI_SCHOOL_PRESETS.qintian.daxianSpan).toBe(10);   // 钦天四化也是十年一运,局数年不是钦天之说
		expect(ZIWEI_SCHOOL_PRESETS.quanshu.sihua).toBe('quanshu');
		// 全书派四化+亮度同套(修「选全书派不切全书亮度」接线洞);中州派亮度=默认表(基表即中州口径)
		expect(ZIWEI_SCHOOL_PRESETS.quanshu.brightnessSource).toBe('quanshu');
		expect(ZIWEI_SCHOOL_PRESETS.zhongzhou.brightnessSource).toBe('zi_jian');
		expect(ZIWEI_SCHOOL_PRESETS.heluo.starSet).toBe('north18');
		expect(ZIWEI_SCHOOL_PRESETS.heluo.qishuWei).toBe(true);
		expect(ZIWEI_SCHOOL_PRESETS.ziyun.taiSuiRuGua).toBe(true);
		expect(ZIWEI_SCHOOL_PRESETS.shenshi.zhongxian).toBe(true);
		expect(ZIWEI_SCHOOL_PRESETS.toupai.huoPan).toBe(true);
		expect(ZIWEI_SCHOOL_PRESETS.zhanyan.huoPan).toBe(true);
		expect(ZIWEI_SCHOOL_PRESETS.zhanyan.starSet).toBe('north18');
	});
	test('presetMatches/presetOf:默认=三合;改一项→custom', () => {
		const dflt = { daxianSpan: 10, tianmaBasis: 'year', starSet: 'full', sanPan: 'tian', shangShi: 'fixed', leapMonth: 'mid_split', lateZi: 'global', yearBoundary: 'lunar_1_1', huoling: 'sanhe', kongNaming: 'modern', brightnessSource: 'zi_jian', lifeMasterBy: 'ming_branch', liuYueBasis: 'doujun', liunianSihuaGan: 'year_gan', changshengStart: 'shui_tu', changshengDirection: 'yinyang', kuiYue: 'jia_wu_geng', kongwangStyle: 'double', xiaoxianMode: '0', flowLuanXi: false, flowHuoLing: false, flowShenshaOnChart: false, childLimit: false, zhongxian: false, huoPan: false, qishuWei: false, borrowPalace: false, taiSuiRuGua: false };
		expect(presetMatches('sanhe', 'beipai', dflt)).toBe(true);
		expect(presetOf('beipai', dflt, 'sanhe')).toBe('sanhe');
		expect(presetOf('beipai', dflt, 'feixing')).toBe('feixing');   // 同源消歧:保留用户所选
		const tweaked = { ...dflt, daxianSpan: 'ju' };
		expect(presetOf('beipai', tweaked, 'sanhe')).toBe('custom');   // 局数年不属任何流派预设→自定义
		const offAll = { ...dflt, starSet: 'north18', huoling: 'nanpai' };
		expect(presetOf('beipai', offAll, 'sanhe')).toBe('custom');    // 无单一 preset 匹配→自定义
	});
});
