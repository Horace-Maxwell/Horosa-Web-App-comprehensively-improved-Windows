import {
	TECHNIQUE_SETTINGS_SCHEMA,
	getTechniqueSettingsSchema,
	getTechniqueSettingsDefaults,
	isSectionsOnlyTechnique,
	hasMountSettingsFields,
	pruneOptionsToNonDefault,
	mergeOptionsIntoRecord,
	effectiveMountBaseline,
	mergeOptionsIntoPayload,
	loadMountTechniqueDefaults,
	saveMountTechniqueDefaults,
	resolveEffectiveTechniqueOptions,
	getMountTechniqueDefault,
	applyLocalStorageSettings,
	snapshotLocalStorageSettings,
	restoreLocalStorageSettings,
	getMountableTechniqueAuditEntry,
	MOUNT_TECHNIQUE_DEFAULTS_KEY,
} from '../techniqueMountSettings';
import {
	ANALYSIS_CHART_TECHNIQUES,
	ANALYSIS_CASE_TECHNIQUES,
} from '../aiAnalysisContext';
// 源组件常量（techniqueMountSettings 因循环导入改内联镜像；此处导入源以断言无漂移）。
import { QI_METHODS } from '../../components/lrzhan/LiuRengMain';
import { HORARY_CATEGORIES } from '../../components/horary/HoraryMain';
import { ELECTION_TOPICS } from '../../components/election/ElectionMain';
import { SU28_MODE_GROUPS } from '../../components/guolao/guolaoData';

// germany 本轮改为可重算 record（fieldsToParams→/chart 真实重算中点盘），故移出只读集。
// wuzhao/taixuan/jingjue/shenyishu：可存事盘(CASE_TYPE_OPTIONS)却此前挂不上，补 sectionsOnly 缓存挂载（不重算）。
// huangji：双栖(命盘侧按出生重算+可存事盘)，由 record→sectionsOnly，与 4 姊妹法同列(事盘读 payload.snapshot 不重算；
//   命盘侧重算不受 schema.kind 影响)，去掉事盘上误显的 TIME_FIELDS 覆盖坏边界。
// wuzhao/taixuan/jingjue/shenyishu 已从 sectionsOnly 升级为 payload(builder 收 opts → 用户挂载设置生效)。
// huangji 保持 sectionsOnly:命盘侧 buildHuangJiSnapshotForFields 已按出生重算,事盘侧读已存 snapshot 不重算。
// auxchart 已除名:页面键在挂载链恒被映射为子 tab 技法键,孤儿 schema 永不命中(挂载链未接)。
// huangli(纯日期确定,无齿轮)为 sectionsOnly 新成员。
// 🔴 sixyao/geomancy/tarot 已按正口径转 payload:旧「sectionsOnly 不可重算」定性过宽 ——
// 卦象/figure/牌面恒冻结(payload.gua / seedMode:manual+seed),判读口径重算恒安全。
const SECTIONS_ONLY = ['tongshefa',   // (恒驻成员 tongshefa 须与常量同行;世俗盘可按起课时间现算,不在此列)
	'astrochart_like',   // 派生盘聚合键=辅盘页模块快照只读
	'huangli',
	'huanglizeri', // 黄历择日:日课零可调参数(与 huangli 同理),择吉三段随快照实时产出
	'bazizeri', // 八字择日:口径随工作台冻结,快照实时产出
	'taiyizeri', // 太乙择日:同律
	'ziweizeri', // 紫微择日:同律
	'liurengzeri', // 六壬择日:同律
	'sanshizeri', // 三式择日:同律
	'qizhengzeri', // 七政择日:同律
	'indiazeri', // 印度择日:同律
	'relative', // 合盘:两盘技法只读(快照单源=合盘页,选项在合盘页改即重存)
	'tianxing', // 天星择日:征象搜索结果为一次性产物,按存档快照直读不按时间复算(v3.7.0 并入)
	'qimenzeri', // 奇门择日:找局结果为一次性产物,按存档快照直读不按时间复算(与 tianxing 同范式)

	// 派生盘五键独立技法键(读辅盘页本键模块快照,只认本命主;内容勾选走各键 preset)
	// 调波盘 / 龙盘 / 重置盘已改为可按参数现算(调波数 / 宫位口径 / 重置地点),不再是只读
	// 变换盘 / 黄道制同样改为可按单次覆盖现算
	'hellenastro', 'dwadasamsa',
];

beforeEach(()=>{
	window.localStorage.clear();
});

describe('techniqueMountSettings schema 覆盖', ()=>{
	it('每个可挂载技法(命盘类 + 事盘类)都在 schema 有登记(schema 或 sectionsOnly)——无遗漏', ()=>{
		const mountable = Array.from(new Set([...ANALYSIS_CHART_TECHNIQUES, ...ANALYSIS_CASE_TECHNIQUES]));
		const missing = mountable.filter((key)=>!getTechniqueSettingsSchema(key));
		expect(missing).toEqual([]);
	});

	it('sectionsOnly 集合 = {sixyao,tongshefa,mundane,huangji,…,relative}(变更需显式改测试,防误把可重算技法标只读)', ()=>{
		const flagged = Object.keys(TECHNIQUE_SETTINGS_SCHEMA)
			.filter((key)=>TECHNIQUE_SETTINGS_SCHEMA[key].kind === 'sectionsOnly')
			.sort();
		expect(flagged).toEqual(SECTIONS_ONLY.slice().sort());
		SECTIONS_ONLY.forEach((key)=>{
			expect(isSectionsOnlyTechnique(key)).toBe(true);
			expect(hasMountSettingsFields(key)).toBe(false);
		});
	});

	it('每个 schema 的 kind 都合法,record/payload/localStorage 类的 field 必含 name/type/default', ()=>{
		const VALID_KINDS = new Set(['record', 'payload', 'localStorage', 'sectionsOnly']);
		Object.keys(TECHNIQUE_SETTINGS_SCHEMA).forEach((key)=>{
			const schema = TECHNIQUE_SETTINGS_SCHEMA[key];
			expect(VALID_KINDS.has(schema.kind)).toBe(true);
			if(schema.kind === 'sectionsOnly'){
				return;
			}
			expect(Array.isArray(schema.fields)).toBe(true);
			schema.fields.forEach((field)=>{
				expect(field.name).toBeTruthy();
				expect(field.type).toBeTruthy();
				expect(Object.prototype.hasOwnProperty.call(field, 'default')).toBe(true);
				if(field.type === 'select'){
					expect(Array.isArray(field.options)).toBe(true);
					expect(field.options.length).toBeGreaterThan(0);
					// 默认值必须在选项里(否则下拉显示空 / 无法回到默认)。
					const vals = field.options.map((o)=>`${o.value}`);
					expect(vals).toContain(`${field.default}`);
				}
			});
		});
	});

	it('payload 类必有 optionsPath(options 或 顶层空串)', ()=>{
		Object.keys(TECHNIQUE_SETTINGS_SCHEMA).forEach((key)=>{
			const schema = TECHNIQUE_SETTINGS_SCHEMA[key];
			if(schema.kind === 'payload'){
				// 嵌套命名空间白名单:'options'(六壬子组)/'tongshu'(通书,读点 {...defaults,...p.tongshu});
				// ''=顶层铺平。新增路径必须与对应 regenerate 读点同构并在此登记。
				expect(['options', '', 'tongshu', 'liuyaoSettings']).toContain(schema.optionsPath);
			}
		});
	});
});

describe('默认即现状(prune / merge 等价性)', ()=>{
	it('用默认值组成的 options → prune 后为空(不产生任何覆盖)', ()=>{
		Object.keys(TECHNIQUE_SETTINGS_SCHEMA).forEach((key)=>{
			const defaults = getTechniqueSettingsDefaults(key);
			expect(pruneOptionsToNonDefault(key, defaults)).toEqual({});
		});
	});

	it('mergeOptionsIntoRecord 默认 options → record 不变(浅比较关键键)', ()=>{
		const record = { cid: 'c1', hsys: undefined };
		const merged = mergeOptionsIntoRecord(record, 'astrochart', getTechniqueSettingsDefaults('astrochart'));
		// 默认全等 → 不写入任何 schema 字段(record 仅保留原键)。
		expect(merged.cid).toBe('c1');
		Object.keys(getTechniqueSettingsDefaults('astrochart')).forEach((name)=>{
			expect(merged[name]).toBeUndefined();
		});
	});

	it('mergeOptionsIntoRecord 自定义项 → 写进 record.*(A 类生效前提)', ()=>{
		const merged = mergeOptionsIntoRecord({ cid: 'c1' }, 'astrochart', { hsys: 3, zodiacal: 1 });
		expect(merged.hsys).toBe(3);
		expect(merged.zodiacal).toBe(1);
		expect(merged.cid).toBe('c1');
	});

	it('mergeOptionsIntoPayload(options 路径) 写 payload.options;顶层路径写 payload 顶层', ()=>{
		const qimen = mergeOptionsIntoPayload({}, 'qimen', { qijuMethod: 'chaijbu' });
		expect(qimen.options.qijuMethod).toBe('chaijbu');
		const liureng = mergeOptionsIntoPayload({}, 'liureng', { castMethod: 'xuanshi' });
		expect(liureng.castMethod).toBe('xuanshi');
		expect(liureng.options).toBeUndefined();
	});

	it('mergeOptionsIntoPayload 默认 options → payload 不变', ()=>{
		const base = { foo: 1 };
		expect(mergeOptionsIntoPayload(base, 'qimen', getTechniqueSettingsDefaults('qimen'))).toEqual({ foo: 1 });
		expect(mergeOptionsIntoPayload(base, 'liureng', getTechniqueSettingsDefaults('liureng'))).toEqual({ foo: 1 });
	});

	it('sectionsOnly 技法 merge/prune 不产生覆盖', ()=>{
		expect(pruneOptionsToNonDefault('sixyao', { anything: 1 })).toEqual({});
		expect(mergeOptionsIntoPayload({ x: 1 }, 'tongshefa', { anything: 1 })).toEqual({ x: 1 });
	});
});

describe('mount defaults 持久化(独立键,与 aiExport 互不冲突)', ()=>{
	it('🔴 saveMountTechniqueDefaults 只滤字段不比值;空对象才删键(契约升级)', ()=>{
		// 旧契约「只存非默认项」是双层锚不同构的病根:外层按盘现状剪过的显式改动
		// (含「恰=schema 默认」的合法值,如盘存整宫制拨 Alcabitius)在店内被二次剪掉删键,
		// UI 却按外层结果报「已设为持久」。新契约:店只做 schema 字段过滤+归一,值全保留;
		// no-op 剪枝是调用方(按盘现状三参 prune)的职责。
		saveMountTechniqueDefaults('qimen', { qijuMethod: 'chaijbu', paiPanType: 3 });
		expect(getMountTechniqueDefault('qimen')).toEqual({ qijuMethod: 'chaijbu', paiPanType: 3 });
		// 判别例:「=schema 默认」的显式值必须存活(退化回旧契约此断言当场红)。
		saveMountTechniqueDefaults('astrochart', { hsys: 1 });
		expect(getMountTechniqueDefault('astrochart')).toEqual({ hsys: 1 });
		// 非 schema 字段被滤掉(店的字段过滤职责仍在)。
		saveMountTechniqueDefaults('qimen', { qijuMethod: 'chaijbu', notAField: 9 });
		expect(getMountTechniqueDefault('qimen')).toEqual({ qijuMethod: 'chaijbu' });
		// 空对象 → 删键(「清除同类默认」的唯一触发形态)。
		saveMountTechniqueDefaults('qimen', {});
		expect(getMountTechniqueDefault('qimen')).toEqual({});
		saveMountTechniqueDefaults('astrochart', {});
		expect(getMountTechniqueDefault('astrochart')).toEqual({});
	});

	it('mount defaults 存在独立 localStorage 键,不写 aiExport 设置键', ()=>{
		saveMountTechniqueDefaults('astrochart', { hsys: 3 });
		expect(window.localStorage.getItem(MOUNT_TECHNIQUE_DEFAULTS_KEY)).toBeTruthy();
		expect(window.localStorage.getItem('horosa.ai.export.settings.v1')).toBeNull();
		const loaded = loadMountTechniqueDefaults();
		expect(loaded.techniques.astrochart).toEqual({ hsys: 3 });
	});

	it('损坏的存储 → 回退空默认(不抛)', ()=>{
		window.localStorage.setItem(MOUNT_TECHNIQUE_DEFAULTS_KEY, '{bad json');
		expect(loadMountTechniqueDefaults()).toEqual({ version: 1, techniques: {} });
	});
});

describe('C 类 localStorage 写入(七政四余命度/罗计)', ()=>{
	it('applyLocalStorageSettings 仅写非默认项到对应全局键', ()=>{
		applyLocalStorageSettings('guolao', { lifeMode: 'yumao' });
		expect(window.localStorage.getItem('horosaGuolaoLifeMode')).toBe('yumao');
		// nodeMode 用默认 → 不写。
		expect(window.localStorage.getItem('horosaGuolaoNodeMode')).toBeNull();
	});

	it('非 localStorage 类技法调用 applyLocalStorageSettings 无副作用', ()=>{
		applyLocalStorageSettings('astrochart', { hsys: 3 });
		expect(window.localStorage.getItem('horosaGuolaoLifeMode')).toBeNull();
	});
});

describe('本轮缺漏修复——每技法选项与主页面对齐(防"对不上")', ()=>{
	const optVals = (key, name)=>{
		const f = getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);
		return f ? f.options.map((o)=>`${o.value}`) : null;
	};
	const defOf = (key, name)=>{
		const f = getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);
		return f ? f.default : undefined;
	};

	it('germany 改为可重算 record(不再 sectionsOnly),字段面=真下发键+uranian 显示仓覆盖(timeAlg inert→不放)', ()=>{
		expect(isSectionsOnlyTechnique('germany')).toBe(false);
		expect(hasMountSettingsFields('germany')).toBe(true);
		// 🔴 旧断言只锁 hsys/zodiacal 两键 —— 该覆盖面已被证伪:builder 亲读 getStoredUranianDisplay()
		// 的 school/orb/orbPersonal/strictFactors/showDeclination/frames 且 fieldsToParams 真下发
		// siderealAyanamsa/虚点。改锁全集(缺一键=齿轮盖不住的死角复发)。
		// 再勘误:判据是「快照里有载体」而非「请求里有这个键」。量化盘快照只截
		// [宫位宫头][行星] + 中点后端段,接纳段/相位段不在其中 → tradition / strongRecption / simpleAsp
		// 三键齿轮差分实测正文不变(12 次),已从齿轮表撤下;此处同步锁住「不得再出现」。
		const names = getTechniqueSettingsSchema('germany').fields.map((f)=>f.name).sort();
		expect(names).toEqual([
			'dialBase', 'diffTargetAge', 'ephemEnd', 'ephemStart', 'focusFactor', 'formula', 'hsys', 'mpCoord', 'orb', 'orbPersonal', 'progressedAt', 'rectifyEvents', 'saKey', 'school',
			'showComposite', 'showDavison', 'showDeclination', 'showDiffList', 'showEastPoint', 'showHouseFrames', 'showTnp', 'showVertex',
			'siderealAyanamsa', 'strictFactors', 'synastryPartnerId', 'transitAt', 'virtualPointReceiveAsp', 'zodiacal',
		]);   // 时间层七键:行运时刻 / 差值表开关 / 目标年龄 / 太阳弧换算 / 盘基 / 图形星历起止(快照有载体:[行运接触] [图形星历] 段与 [汉堡学派要素] 里的差值表)
		// 点集开关(TNP 关 = 剔虚星 / 宿命点开 = 入点集)/ 公式求解与聚焦(focusFactor / formula;聚焦同时筛 [行星图])/
		// 校时事件(rectifyEvents)/ 叠盘对象(showComposite / showDavison / synastryPartnerId)/ 次限推运(progressedAt):每键快照都有载体,齿轮差分闸逐键核过
		['tradition', 'strongRecption', 'simpleAsp'].forEach((dead)=>{ expect(names).not.toContain(dead); });
		// 拨了正文不变的七个页面显示开关不得回到齿轮:映点 / 中点排序表 / 行星图三段正文恒出,和点 / 差距 / 十字指针是指针读数,
		// 扩展映点轴只在 360° 盘有别(快照只有 ≤90° 折叠盘)
		['showAntiscia', 'showMidpointList', 'showPlanetPicture', 'showSumPoints', 'showArcOpenings', 'crossPointer', 'extendedAxes'].forEach((dead)=>{ expect(names).not.toContain(dead); });
	});

	it('自检修复:germany 不含 inert 的 timeAlg / 印占暴露岁差制+分宫制(已接入挂载设置)', ()=>{
		expect(getTechniqueSettingsSchema('germany').fields.map((f)=>f.name)).not.toContain('timeAlg');
		// 印占岁差制/分宫制现已接入挂载设置(buildFieldObject→fieldsToParams 读 indiaAyanamsa/indiaHsys)。
		expect(hasMountSettingsFields('indiachart')).toBe(true);
		const indiaNames = getTechniqueSettingsSchema('indiachart').fields.map((f)=>f.name);
		expect(indiaNames).toContain('indiaAyanamsa');
		expect(indiaNames).toContain('indiaHsys');
	});

	it('印占挂载设置暴露 Sthira 座运起座(lagna 默认/brahma;默认 prune 不写 record→Sthira 座运零回归)', ()=>{
		const indiaNames = getTechniqueSettingsSchema('indiachart').fields.map((f)=>f.name);
		expect(indiaNames).toContain('indiaSthiraStart');
		expect(defOf('indiachart', 'indiaSthiraStart')).toBe('lagna');
		expect(optVals('indiachart', 'indiaSthiraStart')).toEqual(expect.arrayContaining(['lagna', 'brahma']));
		// 选 brahma → 落 record.indiaSthiraStart(buildFieldObject 读 → IndiaChart.fieldsToParams 下发 sthiraStart)
		expect(mergeOptionsIntoRecord({ cid: 'x' }, 'indiachart', { indiaSthiraStart: 'brahma' }).indiaSthiraStart).toBe('brahma');
		// 默认 lagna → prune → 不写 record(守「默认即现状」:后端缺键即 lagna,Sthira 座运字节零回归)
		expect(pruneOptionsToNonDefault('indiachart', { indiaSthiraStart: 'lagna' })).toEqual({});
	});

	it('西洋盘挂载设置暴露 siderealAyanamsa 岁差制覆盖(与印占两段式一致;默认空=随盘,prune 不覆盖存盘)', ()=>{
		const names = getTechniqueSettingsSchema('astrochart').fields.map((f)=>f.name);
		expect(names).toContain('siderealAyanamsa');
		expect(defOf('astrochart', 'siderealAyanamsa')).toBe('');
		expect(optVals('astrochart', 'siderealAyanamsa')).toEqual(expect.arrayContaining(['', 'raman', 'fagan_bradley']));
		// 选具体 ayanāṃśa → 落 record.siderealAyanamsa(buildFieldObject 读 → fieldsToParams 下发)
		// 岁差制只在黄道 = 恒星时生效(显示条件同页面;隐藏项不下发)
		expect(mergeOptionsIntoRecord({ cid: 'x', zodiacal: 1 }, 'astrochart', { siderealAyanamsa: 'fagan_bradley' }).siderealAyanamsa).toBe('fagan_bradley');
		expect(mergeOptionsIntoRecord({ cid: 'x', zodiacal: 0 }, 'astrochart', { siderealAyanamsa: 'fagan_bradley' }).siderealAyanamsa).toBeUndefined();
		// 🔴 契约升级「非默认」→「非现状」:比较锚 = record 现值。
		// 空档标「默认（随盘 / Lahiri）」= 跟这张盘走(盘没设才是 Lahiri):盘存 raman 时选空档不算覆盖、仍按 raman;
		// 要调回 Lahiri 选显式的 Lahiri 档(后端空串与显式 Lahiri 结果逐度相同,可表达性不少)
		expect(mergeOptionsIntoRecord({ cid: 'x', zodiacal: 1, siderealAyanamsa: 'raman' }, 'astrochart', { siderealAyanamsa: '' }).siderealAyanamsa).toBe('raman');
		expect(mergeOptionsIntoRecord({ cid: 'x', zodiacal: 1, siderealAyanamsa: 'raman' }, 'astrochart', { siderealAyanamsa: 'lahiri' }).siderealAyanamsa).toBe('lahiri');
		// 拨的值 = 盘现状 → 不覆盖(「默认即现状」的正确实现:现状是盘的现状)。
		expect(mergeOptionsIntoRecord({ cid: 'x', zodiacal: 1, siderealAyanamsa: 'raman' }, 'astrochart', { siderealAyanamsa: 'raman' }).siderealAyanamsa).toBe('raman');
		// 🔴 用户实锤例红转绿:盘存 Alcabitus(hsys=1) + 选整宫制(0=旧 schema 默认) → 必须写入生效。
		expect(mergeOptionsIntoRecord({ cid: 'x', hsys: 1 }, 'astrochart', { hsys: 0 }).hsys).toBe(0);
	});

	it('西洋盘挂载设置暴露 termsVariant 界系(埃及默认/托勒密/莉莉/迦勒底;默认0=现状,prune 不覆盖)', ()=>{
		const names = getTechniqueSettingsSchema('astrochart').fields.map((f)=>f.name);
		expect(names).toContain('termsVariant');
		expect(defOf('astrochart', 'termsVariant')).toBe(0);
		// 含本会话新增的迦勒底界(value 3),四档齐全。
		expect(optVals('astrochart', 'termsVariant')).toEqual(expect.arrayContaining(['0', '1', '2', '3']));
		// 选托勒密界 → 落 record.termsVariant(buildFieldObject 读 → 下发 /chart)
		expect(mergeOptionsIntoRecord({ cid: 'x' }, 'astrochart', { termsVariant: 1 }).termsVariant).toBe(1);
		// 迦勒底界(3)同样落 record。
		expect(mergeOptionsIntoRecord({ cid: 'x' }, 'astrochart', { termsVariant: 3 }).termsVariant).toBe(3);
		// 默认 0(埃及)→ prune → 不写 record(守「默认即现状」零回归)
		expect(pruneOptionsToNonDefault('astrochart', { termsVariant: 0 })).toEqual({});
	});
	it('条件字段补 showWhen;隐藏字段不计覆盖不下发(策天书法档下改过的 lunarMode 不再计「已自定义」)', ()=>{
		const { isMountFieldVisible } = require('../techniqueMountSettings');
		const f = (k, n)=>TECHNIQUE_SETTINGS_SCHEMA[k].fields.find((x)=>x.name === n);
		expect(isMountFieldVisible(f('xianqin', 'lunarYear'), { calendarMode: 'autoLunar' })).toBe(false);
		expect(isMountFieldVisible(f('xianqin', 'lunarYear'), { calendarMode: 'manualLunar' })).toBe(true);
		expect(isMountFieldVisible(f('chunzi', 'chunziLunarDay'), { chunziLunarMode: 'auto' })).toBe(false);
		expect(isMountFieldVisible(f('ziwei', 'ziweiXiaoxianYinyang'), { liunianSel: '' })).toBe(false);
		expect(isMountFieldVisible(f('ziwei', 'ziweiXiaoxianYinyang'), { liunianSel: '2024' })).toBe(true);
		expect(isMountFieldVisible(f('ziwei', 'taiSuiRelatives'), { taiSuiRuGua: 0 })).toBe(false);
		expect(isMountFieldVisible(f('ziwei', 'taiSuiRelatives'), { taiSuiRuGua: 1 })).toBe(true);
		expect(isMountFieldVisible(f('yizhangjing', 'after23NewDay'), { shenshaLayer: 0 })).toBe(false);
		expect(isMountFieldVisible(f('guice', 'jiGongMode'), { qiguaShu: 'xiantian' })).toBe(false);
		expect(isMountFieldVisible(f('guice', 'jiGongMode'), { qiguaShu: 'houtian' })).toBe(true);
		expect(isMountFieldVisible(f('tongshu', 'liexiuUse'), { school: 'donggong' })).toBe(false);
		expect(isMountFieldVisible(f('wuzhao', 'manual'), { mode: 'ganzhi' })).toBe(false);
		expect(isMountFieldVisible(f('wuzhao', 'manual'), { mode: 'tang' })).toBe(true);
		expect(isMountFieldVisible(f('wuzhao', 'qianThrows'), { mode: 'qian', qianAuto: 1 })).toBe(false);
		expect(isMountFieldVisible(f('wuzhao', 'qianThrows'), { mode: 'qian', qianAuto: 0 })).toBe(true);
		expect(isMountFieldVisible(f('tarot', 'edVersion'), { dignities: 0 })).toBe(false);
		expect(isMountFieldVisible(f('tarot', 'edVersion'), { dignities: 1 })).toBe(true);
		// 剪枝剔除隐藏字段:策天 lunarMode 在书法档(method 非 kentang)下不计
		const cet = TECHNIQUE_SETTINGS_SCHEMA.cetian;
		const lm = cet && cet.fields.find((x)=>x.name === 'lunarMode');
		if(lm && lm.when){
			const parent = Object.keys(lm.when)[0];
			const other = (cet.fields.find((x)=>x.name === parent).options.find((o)=>`${o.value}` !== `${lm.when[parent]}`) || {}).value;
			const alt = (lm.options.find((o)=>`${o.value}` !== `${lm.default}`) || {}).value;
			expect(pruneOptionsToNonDefault('cetian', { [parent]: other, lunarMode: alt })).not.toHaveProperty('lunarMode');
			expect(pruneOptionsToNonDefault('cetian', { [parent]: lm.when[parent], lunarMode: alt })).toHaveProperty('lunarMode');
		}
		expect(pruneOptionsToNonDefault('xianqin', { calendarMode: 'autoLunar', lunarYear: 1990 })).toEqual({ calendarMode: 'autoLunar' });
	});
	it('奇门/三式八个布尔存档键归一 0/1:存档 false 当基线时选「默认档」(0)不再记成覆盖;显示值可匹配下拉档', ()=>{
		const keys = ['feiXingShun', 'feiMenShun', 'feiShenShun', 'feiMenZhongCan', 'feiMenZhongShow', 'kongMarkBoth', 'showAllKong', 'keZiZhengHuanShi'];
		keys.forEach((k)=>{
			const f = TECHNIQUE_SETTINGS_SCHEMA.qimen.fields.find((x)=>x.name === k);
			expect(typeof f.normalize).toBe('function');
			expect(f.normalize(false)).toBe(0); expect(f.normalize(true)).toBe(1); expect(f.normalize('1')).toBe(1); expect(f.normalize(0)).toBe(0);
		});
		expect(pruneOptionsToNonDefault('qimen', { kongMarkBoth: 0 }, { kongMarkBoth: false })).toEqual({});
		expect(pruneOptionsToNonDefault('qimen', { kongMarkBoth: 1 }, { kongMarkBoth: false })).toEqual({ kongMarkBoth: 1 });
		expect(pruneOptionsToNonDefault('qimen', { feiMenZhongCan: 1 }, { feiMenZhongCan: true })).toEqual({});
		// 三式合一继承同字段(reTagSanshi)
		expect(typeof TECHNIQUE_SETTINGS_SCHEMA.sanshiunited.fields.find((x)=>x.name === 'kongMarkBoth').normalize).toBe('function');
	});
	it('无盘模板/逐源草稿锚=全局现值:全局改过界系后只改 hsys → 剪枝只剩 hsys(此前把 termsVariant 钉成 schema 默认)', ()=>{
		const { setClassicalChartGlobal } = require('../classicalChartGlobals');
		const { getTechniqueSettingsCurrentDefaults } = require('../techniqueMountSettings');
		setClassicalChartGlobal('termsVariant', 1);
		try{
			const cur = getTechniqueSettingsCurrentDefaults('astrochart');
			expect(cur.termsVariant).toBe(1);                       // 草稿显示全局现值而非 schema 默认 0
			expect(getTechniqueSettingsDefaults('astrochart').termsVariant).toBe(0);
			// 旧草稿锚(裸 schema 默认)改一项 → termsVariant:0 被记成覆盖;新锚 → 只剩真改的 hsys
			expect(pruneOptionsToNonDefault('astrochart', { ...getTechniqueSettingsDefaults('astrochart'), hsys: 0 })).toEqual(expect.objectContaining({ termsVariant: 0 }));
			expect(pruneOptionsToNonDefault('astrochart', { ...cur, hsys: 0 })).toEqual({ hsys: 0 });
		}finally{
			setClassicalChartGlobal('termsVariant', 0);
		}
	});
	it('三分主星 system 基线=record.triplicity 别名 → 全局 → 默认;别名只读不写回排盘参数', ()=>{
		expect(effectiveMountBaseline('triplicityrulers', { cid: 'x' }).system).toBe('Dorothean');
		const rec = { cid: 'x', triplicity: 'Ptolemaic' };
		expect(effectiveMountBaseline('triplicityrulers', rec).system).toBe('Ptolemaic');
		// 拨回盘现状(Ptolemaic)=不覆盖;拨 Dorothean(≠盘现状)=真覆盖且落短名 system,不动 record.triplicity
		expect(pruneOptionsToNonDefault('triplicityrulers', { system: 'Ptolemaic' }, rec)).toEqual({});
		const merged = mergeOptionsIntoRecord(rec, 'triplicityrulers', { system: 'Dorothean' });
		expect(merged.system).toBe('Dorothean');
		expect(merged.triplicity).toBe('Ptolemaic');
		expect(mergeOptionsIntoRecord(rec, 'triplicityrulers', { system: 'Ptolemaic' }).system).toBeUndefined();
		// 非法别名值不采信(回默认)
		expect(effectiveMountBaseline('triplicityrulers', { cid: 'x', triplicity: 'Bogus' }).system).toBe('Dorothean');
	});

	it('🔴 prune 第三参基线直测:比较锚=盘现状而非 schema 默认(判别向量单元级)', ()=>{
		// 盘存 hsys=0(整宫制),拨 1(恰=schema 默认 Alcabitius):对现状 0 是真覆盖必须保留——
		// 退化(丢三参/体内 baseline 分支被删)时锚回落 schema 默认 1,拨 1 被剪空,此断言当场红。
		expect(pruneOptionsToNonDefault('astrochart', { hsys: 1 }, { hsys: 0 })).toEqual({ hsys: 1 });
		// 对偶:拨值≡盘现状(哪怕≠schema 默认)= 无覆盖剪空。
		expect(pruneOptionsToNonDefault('astrochart', { hsys: 0 }, { hsys: 0 })).toEqual({});
		// 基线缺该键 → 回落 schema 默认锚(向后兼容旧语义)。
		expect(pruneOptionsToNonDefault('astrochart', { hsys: 1 }, {})).toEqual({});
	});

	it('西洋盘挂载设置暴露本会话希腊化新设置(月交点真平/区分缓冲/狮子土星/三分集含水象变体/福点反转)', ()=>{
		const names = getTechniqueSettingsSchema('astrochart').fields.map((f)=>f.name);
		// G12/G13/G15/G20-P2 五项均在 record schema(挂载抽屉可调)。
		['westNodeType', 'sectBuffer', 'leoBoundFirst', 'triplicity', 'lotReversal'].forEach((n)=>{
			expect(names).toContain(n);
		});
		// 默认 === 现状(平交点/几何/关/Dorothean/反转ON):prune 后皆不写 record → 字节零回归。
		expect(defOf('astrochart', 'westNodeType')).toBe('mean');
		expect(defOf('astrochart', 'sectBuffer')).toBe('geo');
		expect(defOf('astrochart', 'leoBoundFirst')).toBe(0);
		expect(defOf('astrochart', 'triplicity')).toBe('Dorothean');
		expect(defOf('astrochart', 'lotReversal')).toBe(1);
		expect(pruneOptionsToNonDefault('astrochart', {
			westNodeType: 'mean', sectBuffer: 'geo', leoBoundFirst: 0, triplicity: 'Dorothean', lotReversal: 1,
		})).toEqual({});
		// 三分集含本会话新增的托勒密·水象变体(真 sect-aware 后端换表)。
		expect(optVals('astrochart', 'triplicity')).toEqual(expect.arrayContaining(['Dorothean', 'Ptolemaic', 'PtolemaicWaterVariant']));
		// 非默认 → 落 record(buildFieldObject→fieldsToParams 下发 /chart 复算)。
		expect(mergeOptionsIntoRecord({ cid: 'x' }, 'astrochart', { triplicity: 'PtolemaicWaterVariant' }).triplicity).toBe('PtolemaicWaterVariant');
		expect(mergeOptionsIntoRecord({ cid: 'x' }, 'astrochart', { lotReversal: 0 }).lotReversal).toBe(0);
	});

	it('三分主星/Balbillus/关键点 不再空 schema,暴露推运参数', ()=>{
		expect(hasMountSettingsFields('triplicityrulers')).toBe(true);
		expect(optVals('triplicityrulers', 'division')).toEqual(expect.arrayContaining(['thirds', 'halves']));
		expect(defOf('triplicityrulers', 'lifespan')).toBeGreaterThan(0);
		expect(hasMountSettingsFields('balbillus')).toBe(true);
		expect(optVals('balbillus', 'yearType')).toEqual(expect.arrayContaining(['solar', 'hellenistic']));
		expect(optVals('balbillus', 'mode')).toEqual(expect.arrayContaining(['nearest', 'forward']));
		expect(hasMountSettingsFields('keypoints')).toBe(true);
		expect(optVals('keypoints', 'mode')).toEqual(expect.arrayContaining(['soul', 'body']));
	});

	it('八字 timeAlg 4 档(含平太阳时=3/春分定卯时=2,对齐 CnTraditionInput) / phaseType 3 档(含值2) / godKeyPos 含「年日」', ()=>{
		expect(optVals('bazi', 'timeAlg').slice().sort()).toEqual(['0', '1', '2', '3']);
		expect(optVals('bazi', 'phaseType')).toEqual(['0', '1', '2']);
		expect(optVals('bazi', 'godKeyPos')).toContain('年日');
	});

	it('卜卦 topicId=20 类(批2 lost/message;2026-07-31 father/mother;卜卦 H6 增 lost_animal/trade)', ()=>{
		// 历史注记:lost 曾是无引擎支撑的假值被本测试拦截;2026-07 批2 落地失物专题
		// (CATEGORY_DEF.lost + topicModule.buildLostObject)后转正,与 message(B3 消息真假)一并入册。
		// 走失活物(6/12 宫专题)+通用买卖(7 宫四角专题)——两类均有 CATEGORY_DEF+topicModule 真支撑。
		const vals = optVals('horary', 'topicId');
		expect(vals.length).toBe(20);
		expect(vals).toContain('theft');
		expect(vals).toContain('lost');
		expect(vals).toContain('message');
		expect(vals).toContain('lost_animal');
		expect(vals).toContain('trade');
	});

	it('择日 topicId=33 类(含 renovation/surgery/medication、六个新分科与拆开的七个后半用事,无假值 construction/medical)', ()=>{
		const vals = optVals('election', 'topicId');
		expect(vals.length).toBe(33);
		expect(vals).toEqual(expect.arrayContaining(['deliver_car', 'application', 'quit_habit', 'job_hunt', 'inauguration', 'altar', 'ritual']));
		expect(vals).toContain('medication');
		expect(vals).toEqual(expect.arrayContaining(['planting', 'sailing', 'litigation', 'release', 'haircut', 'talisman']));
		expect(vals).toEqual(expect.arrayContaining(['renovation', 'surgery']));
		expect(vals).not.toContain('construction');
		expect(vals).not.toContain('medical');
	});

	it('大六壬 起课法=26 法(全 QI_METHODS,含报数/端法活时)', ()=>{
		expect(optVals('liureng', 'castMethod').length).toBe(26);
		expect(optVals('liureng', 'castMethod')).toEqual(expect.arrayContaining(['zheng', 'xuanshi', 'yanshu', 'baoshu', 'bake2', 'cike1', 'alnr']));
	});

	it('内联镜像常量 === 源组件常量(防漂移:起课法/卜卦类别/择日类别)', ()=>{
		const castOpts = getTechniqueSettingsSchema('liureng').fields.find((f)=>f.name === 'castMethod').options;
		expect(castOpts).toEqual(QI_METHODS.map((m)=>({ value: m.key, label: m.name })));
		const horaryOpts = getTechniqueSettingsSchema('horary').fields.find((f)=>f.name === 'topicId').options;
		expect(horaryOpts).toEqual(HORARY_CATEGORIES);
		const electionOpts = getTechniqueSettingsSchema('election').fields.find((f)=>f.name === 'topicId').options;
		expect(electionOpts).toEqual(ELECTION_TOPICS);
	});

	it('七政宿度制 挂载选项值集 === SU28_MODE_GROUPS 全值(防漏新宿度制,如赤道回归实时=8)', ()=>{
		const su28Vals = optVals('guolao', 'su28Mode').slice().sort((a, b)=>a - b);
		const sourceVals = SU28_MODE_GROUPS.reduce((acc, g)=>acc.concat(g.options.map((o)=>`${o.value}`)), []).sort((a, b)=>a - b);
		expect(su28Vals).toEqual(sourceVals);
		// 回归锚点子项须在 赤道回归 元明(7) 与 实时(8) 下都揭示。
		const anchorField = getTechniqueSettingsSchema('guolao').fields.find((f)=>f.name === 'guolaoEqTropicalAnchor');
		expect(anchorField.showWhen({ su28Mode: 7 })).toBe(true);
		expect(anchorField.showWhen({ su28Mode: 8 })).toBe(true);
		expect(anchorField.showWhen({ su28Mode: 2 })).toBe(false);
	});

	it('金口诀 guireng 默认=0(六壬法,对齐组件 state) + diFen 默认 sentinel auto(含 auto+12 支)', ()=>{
		expect(defOf('jinkou', 'guireng')).toBe(0);
		// 坑修：diFen 默认 'auto'（按占时支）而非具体「子」，否则选「子」会被 prune 误丢、钉不成子。
		expect(defOf('jinkou', 'diFen')).toBe('auto');
		const diFenVals = optVals('jinkou', 'diFen');
		expect(diFenVals.length).toBe(13); // auto + 12 支
		expect(diFenVals).toContain('auto');
		['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'].forEach((zi)=>{
			expect(diFenVals).toContain(zi);
		});
	});

	it('金口诀 diFen round-trip：默认 auto 被 prune 丢(=现状走占时支)，选具体地支保留(真钉地分)', ()=>{
		// 默认 'auto' → prune 后为空对象 → payload.diFen 缺省 → regen 走占时支(=现状)。
		expect(pruneOptionsToNonDefault('jinkou', { diFen: 'auto' })).toEqual({});
		// 选「子」(≠ 默认 'auto') → prune 保留 → regen 的 resolveJinKouDiFen 首分支 currentZi='子' → 真落子。
		expect(pruneOptionsToNonDefault('jinkou', { diFen: '子' })).toEqual({ diFen: '子' });
		expect(pruneOptionsToNonDefault('jinkou', { diFen: '午' })).toEqual({ diFen: '午' });
	});

	it('太乙 暴露 日界/晚子时', ()=>{
		const names = getTechniqueSettingsSchema('taiyi').fields.map((f)=>f.name);
		expect(names).toEqual(expect.arrayContaining(['after23NewDay', 'lateZiHourUseNextDay']));
	});

	it('紫微 暴露 四化流派 + 多选运限(批A) / 主限法 暴露 pdYears 默认100', ()=>{
		const ziweiNames = getTechniqueSettingsSchema('ziwei').fields.map((f)=>f.name);
		// 批A：单值 periodLevel + 5 number 子项 → 改为多选集合字段。
		expect(ziweiNames).toEqual(expect.arrayContaining(['sihuaSchool', 'daxianSel', 'liunianSel', 'liuyueSel', 'liuriSel', 'liushiSel']));
		expect(ziweiNames).not.toContain('periodLevel');
		expect(defOf('primarydirect', 'pdYears')).toBe(100);
	});
});

describe('批3——推运/数算 builder 加 opts + 接线（schema 字段 + 默认对 + 真改输出前提）', ()=>{
	const optVals = (key, name)=>{
		const f = getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);
		return f ? f.options.map((o)=>`${o.value}`) : null;
	};
	const defOf = (key, name)=>{
		const f = getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);
		return f ? f.default : undefined;
	};
	const hasField = (key, name)=>!!getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);

	it('黄道星释 zodialrelease：基点23(11 点 + 十二星座) + 输出层级4 + 逐层钻取 idx；不再空 schema', ()=>{
		expect(hasMountSettingsFields('zodialrelease')).toBe(true);
		// 页面基点是「福点/行星/四轴 11 项 + 十二星座」两列;挂载此前只收前 11 项,
		// 页面选星座起时挂载表达不了、无头恒回落福点。锁 23 项并点名星座档在列。
		expect(optVals('zodialrelease', 'basePoint').length).toBe(23);
		expect(optVals('zodialrelease', 'basePoint')).toEqual(expect.arrayContaining(['Aries', 'Libra', 'Pisces']));
		// 默认基点=福点（builder 现状）。
		expect(defOf('zodialrelease', 'basePoint')).toBe('Pars Fortuna');
		expect(optVals('zodialrelease', 'aiMode')).toEqual(expect.arrayContaining(['l1_all', 'l2_in_l1', 'l3_in_l2', 'l4_in_l3']));
		expect(defOf('zodialrelease', 'aiMode')).toBe('l1_all');
		['aiL1Idx', 'aiL2Idx', 'aiL3Idx'].forEach((n)=>expect(defOf('zodialrelease', n)).toBe(0));
	});

	it('十年大运 decennials：起运/次序/日限/历法 + 输出层级；默认=本光起运/黄道序/Valens/360日', ()=>{
		expect(hasMountSettingsFields('decennials')).toBe(true);
		expect(defOf('decennials', 'startMode')).toBe('sect_light');
		expect(defOf('decennials', 'orderType')).toBe('zodiacal');
		expect(defOf('decennials', 'dayMethod')).toBe('valens');
		expect(defOf('decennials', 'calendarType')).toBe('calendar_360');
		expect(optVals('decennials', 'orderType')).toEqual(expect.arrayContaining(['zodiacal', 'chaldean']));
		expect(optVals('decennials', 'calendarType')).toEqual(expect.arrayContaining(['calendar_360', 'calendar_365_25']));
		expect(defOf('decennials', 'aiMode')).toBe('l1_all');
	});

	it('行星弧 planetaryarc：弧源7 + 目标时刻 + 容许度；默认 月亮/空/1', ()=>{
		expect(optVals('planetaryarc', 'arcSource').length).toBe(7);
		expect(defOf('planetaryarc', 'arcSource')).toBe('Moon');
		expect(defOf('planetaryarc', 'targetDatetime')).toBe('');
		expect(defOf('planetaryarc', 'asporb')).toBe(1);
	});

	it('波斯向运 persiandirected：速率3 + 方向2 + 应期年数5；默认 persian/direct/90', ()=>{
		expect(optVals('persiandirected', 'rateKey')).toEqual(expect.arrayContaining(['persian', 'prophected', 'naibod']));
		expect(defOf('persiandirected', 'rateKey')).toBe('persian');
		expect(optVals('persiandirected', 'direction')).toEqual(['direct', 'converse']);
		expect(defOf('persiandirected', 'direction')).toBe('direct');
		// 应期年数：5 档（50/90/120/150/200），默认 90 → prune 丢弃 → builder/挂载缺省 90 = 现状。
		expect(optVals('persiandirected', 'maxYears')).toEqual(['50', '90', '120', '150', '200']);
		expect(defOf('persiandirected', 'maxYears')).toBe(90);
	});

	it('恒星推运/赤纬推运 vedicprog/jaynesprog：targetDate + targetTime，默认空(→today/12:00)', ()=>{
		['vedicprog', 'jaynesprog'].forEach((k)=>{
			expect(hasField(k, 'targetDate')).toBe(true);
			expect(hasField(k, 'targetTime')).toBe(true);
			expect(defOf(k, 'targetDate')).toBe('');
			expect(defOf(k, 'targetTime')).toBe('');
		});
	});

	it('目标时刻型5法：profection/solararc 4 基项；3返照另加 dirLat/dirLon(且无「南北交逆移」)', ()=>{
		['profection', 'solararc', 'solarreturn', 'lunarreturn', 'givenyear'].forEach((k)=>{
			expect(hasField(k, 'datetime')).toBe(true);
			expect(defOf(k, 'datetime')).toBe('');
			expect(hasField(k, 'tmType')).toBe(false);   // 全链死开关已撤
			expect(defOf(k, 'asporb')).toBe(1);
		});
		// 返照三法页面已隐藏「南北交逆移」、Python 三端点不读 → schema 同形撤该字段;年限/太阳弧保留
		['profection', 'solararc'].forEach((k)=>{ expect(defOf(k, 'nodeRetrograde')).toBe(0); });
		['solarreturn', 'lunarreturn', 'givenyear'].forEach((k)=>{ expect(hasField(k, 'nodeRetrograde')).toBe(false); });
		// profection/solararc 无异地经纬。
		['profection', 'solararc'].forEach((k)=>{
			expect(hasField(k, 'dirLat')).toBe(false);
			expect(hasField(k, 'dirLon')).toBe(false);
		});
		// 3 返照有异地经纬。
		['solarreturn', 'lunarreturn', 'givenyear'].forEach((k)=>{
			expect(hasField(k, 'dirLat')).toBe(true);
			expect(hasField(k, 'dirLon')).toBe(true);
		});
	});

	it('金口诀 yueJiang/zhanShi（功能项,12 支+auto,默认 auto）；timeBasis 入 schema(重算按它取时间算法,缺省直接时间)', ()=>{
		expect(defOf('jinkou', 'yueJiang')).toBe('auto');
		expect(defOf('jinkou', 'zhanShi')).toBe('auto');
		expect(optVals('jinkou', 'yueJiang').length).toBe(13); // auto + 12 支
		expect(optVals('jinkou', 'zhanShi').length).toBe(13);
		expect(hasField('jinkou', 'timeBasis')).toBe(true);
		expect(defOf('jinkou', 'timeBasis')).toBe('direct');
	});

	it('数算参评数 canping：method(明法ming/古法gu,默认 ming) 已加且保留时间换算', ()=>{
		expect(defOf('canping', 'method')).toBe('ming');
		expect(optVals('canping', 'method')).toEqual(['ming', 'gu']);
		expect(hasField('canping', 'timeAlg')).toBe(true);
	});

	it('河洛 quHuaGong（土王寄坤艮tuWangKunGen 默认/直取四方伯siFangBoOnly）已加且保留时间换算', ()=>{
		expect(defOf('heluo', 'quHuaGong')).toBe('tuWangKunGen');
		expect(optVals('heluo', 'quHuaGong')).toEqual(['tuWangKunGen', 'siFangBoOnly']);
		expect(hasField('heluo', 'timeAlg')).toBe(true);
	});

	it('容许度 orbScale(数字,默认1) + useStoredOrbs(开关,默认0) 加入 astrochart(宿占已按 M-21 剔除死键)', ()=>{
		['astrochart'].forEach((k)=>{   // astrochart_like 已改 sectionsOnly;suzhan 的 40 个古典判读键正文零消费 → 过滤
			expect(defOf(k, 'orbScale')).toBe(1);
			expect(defOf(k, 'useStoredOrbs')).toBe(0);
		});
		// 宿占只留正文真消费键(宫制/黄道/岁差/宿度制/交点/宫头前移/Lilith/站心月/南半球/人事宫起盘/ASC 起盘的上升取法)
		const suzhanNames = TECHNIQUE_SETTINGS_SCHEMA.suzhan.fields.map((f)=>f.name);
		// 星盘条目撤 doubingSu28(快照零消费);宿占仍暴露(九档与页面同源)
		expect(hasField('astrochart', 'doubingSu28')).toBe(false);
		expect(hasField('suzhan', 'doubingSu28')).toBe(true);
		expect(suzhanNames).toEqual(['hsys', 'zodiacal', 'siderealAyanamsa', 'doubingSu28', 'westNodeType', 'houseCuspAdvance', 'westLilithType', 'topocentricMoon', 'southchart', 'houseStartMode', 'ascRaMode']);
		// germany 只 hsys/zodiacal（timeAlg inert 已移除；不含容许度 orbScale/useStoredOrbs）。
		expect(hasField('germany', 'orbScale')).toBe(false);
		expect(hasField('germany', 'useStoredOrbs')).toBe(false);
	});

	it('round-trip：批3 各技法默认 options → prune 后为空（守「默认即现状」字节级一致）', ()=>{
		['zodialrelease', 'decennials', 'planetaryarc', 'persiandirected', 'vedicprog', 'jaynesprog',
			'profection', 'solararc', 'solarreturn', 'lunarreturn', 'givenyear',
			'jinkou', 'canping', 'heluo', 'astrochart'].forEach((k)=>{
			expect(pruneOptionsToNonDefault(k, getTechniqueSettingsDefaults(k))).toEqual({});
		});
	});

	it('round-trip：改非默认 → prune 保留该项（确保真能驱动重算）', ()=>{
		expect(pruneOptionsToNonDefault('zodialrelease', { basePoint: 'Asc' })).toEqual({ basePoint: 'Asc' });
		expect(pruneOptionsToNonDefault('decennials', { orderType: 'chaldean' })).toEqual({ orderType: 'chaldean' });
		expect(pruneOptionsToNonDefault('persiandirected', { direction: 'converse' })).toEqual({ direction: 'converse' });
		expect(pruneOptionsToNonDefault('persiandirected', { maxYears: 200 })).toEqual({ maxYears: 200 });
		expect(pruneOptionsToNonDefault('planetaryarc', { arcSource: 'Sun' })).toEqual({ arcSource: 'Sun' });
		expect(pruneOptionsToNonDefault('givenyear', { dirLat: '40.0' })).toEqual({ dirLat: '40.0' });
		expect(pruneOptionsToNonDefault('jinkou', { yueJiang: '午', zhanShi: '卯' })).toEqual({ yueJiang: '午', zhanShi: '卯' });
		expect(pruneOptionsToNonDefault('canping', { method: 'gu' })).toEqual({ method: 'gu' });
		expect(pruneOptionsToNonDefault('heluo', { quHuaGong: 'siFangBoOnly' })).toEqual({ quHuaGong: 'siFangBoOnly' });
		expect(pruneOptionsToNonDefault('astrochart', { orbScale: 1.5 })).toEqual({ orbScale: 1.5 });
		expect(pruneOptionsToNonDefault('astrochart', { useStoredOrbs: 1 })).toEqual({ useStoredOrbs: 1 });
		// orbScale=1（默认）→ 丢弃，不下发=现状。
		expect(pruneOptionsToNonDefault('astrochart', { orbScale: 1 })).toEqual({});
	});

	it('mergeOptionsIntoRecord：批3 自定义项写进 record.*（A 类生效前提）', ()=>{
		const m = mergeOptionsIntoRecord({ cid: 'c1' }, 'decennials', { calendarType: 'calendar_365_25', aiMode: 'l2_in_l1' });
		expect(m.calendarType).toBe('calendar_365_25');
		expect(m.aiMode).toBe('l2_in_l1');
	});
});

describe('批4 三式合一复合 + 条件揭示', ()=>{
	it('三式合一 sanshiunited 合并 六壬+奇门+太乙 子组(去重共享时间键,字段名无冲突)', ()=>{
		const names = getTechniqueSettingsSchema('sanshiunited').fields.map((f)=>f.name);
		expect(names).toEqual(expect.arrayContaining(['guireng', 'yinyangSystem']));   // 六壬子组
		// 合一六壬层锁正时正将(页面不出起课法);占事类型 / 十二长生合一页也不设
		['castMethod', 'xuanShiZhi', 'yanShuNum', 'zhanCategory', 'wuxing'].forEach((n)=>expect(names).not.toContain(n));
		expect(names).toEqual(expect.arrayContaining(['paiPanType', 'qijuMethod']));          // 奇门子组
		// 🔴 太乙子组必须用存档键名 taiyiStyle/taiyiAccum/taiyiSchool_*(页面 state.options 同名),
		// 且绝不得再出现裸 style/tn/sex(与奇门 school 字符串/sex 数字域撞键 → 存档挂载全落默认的旧病)。
		expect(names).toEqual(expect.arrayContaining(['taiyiStyle', 'taiyiAccum', 'taiyiSchool_jishen']));
		expect(names).not.toEqual(expect.arrayContaining(['style']));
		expect(names).not.toEqual(expect.arrayContaining(['tn']));
		expect(names.filter((n)=>n === 'sex').length).toBe(1);       // 仅奇门一份(1/0 域;太乙侧 regenerate 归一男/女)
		expect(names.filter((n)=>n === 'school').length).toBe(1);    // 仅奇门盘式一份(太乙流派走 taiyiSchool_*)
		// 共享时间键各只一份(去重)
		expect(names.filter((n)=>n === 'after23NewDay').length).toBe(1);
		expect(names.filter((n)=>n === 'lateZiHourUseNextDay').length).toBe(1);
		expect(names.filter((n)=>n === 'timeAlg').length).toBe(1);
		// 整体无重名(分桶路由前提)
		expect(names.length).toBe(new Set(names).size);
	});

	it('三式合一默认 options → prune 为空(默认即现状)', ()=>{
		expect(pruneOptionsToNonDefault('sanshiunited', getTechniqueSettingsDefaults('sanshiunited'))).toEqual({});
	});

	it('大六壬/三式合一 选时支·演数 条件揭示(showWhen 按 castMethod)', ()=>{
		const xsz = getTechniqueSettingsSchema('liureng').fields.find((f)=>f.name === 'xuanShiZhi');
		expect(typeof xsz.showWhen).toBe('function');
		expect(xsz.showWhen({ castMethod: 'xuanshi' })).toBe(true);
		expect(xsz.showWhen({ castMethod: 'zheng' })).toBe(false);
		const ysn = getTechniqueSettingsSchema('liureng').fields.find((f)=>f.name === 'yanShuNum');
		expect(ysn.showWhen({ castMethod: 'yanshu' })).toBe(true);
		expect(ysn.showWhen({ castMethod: 'zheng' })).toBe(false);
	});
});

describe('批A 多运限多选字段（紫微/八字）+ 数组 prune 顺序无关', ()=>{
	const defOf = (key, name)=>{
		const f = getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);
		return f ? f.default : undefined;
	};
	const typeOf = (key, name)=>{
		const f = getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);
		return f ? f.type : undefined;
	};

	it('紫微多选运限字段默认 [] / 文本默认 ""（守「默认即现状」）', ()=>{
		expect(defOf('ziwei', 'daxianSel')).toEqual([]);
		expect(typeOf('ziwei', 'daxianSel')).toBe('multiselect');
		expect(defOf('ziwei', 'liuyueSel')).toEqual([]);
		expect(defOf('ziwei', 'liuriSel')).toEqual([]);
		expect(defOf('ziwei', 'liushiSel')).toEqual([]);
		// 流年是开放年份 → 文本逗号列表，默认空串。
		expect(defOf('ziwei', 'liunianSel')).toBe('');
		expect(typeOf('ziwei', 'liunianSel')).toBe('text');
	});

	it('八字多选运限字段默认 [] / 文本默认 ""', ()=>{
		expect(defOf('bazi', 'liuyueSel')).toEqual([]);
		expect(defOf('bazi', 'liuriSel')).toEqual([]);
		expect(defOf('bazi', 'liushiSel')).toEqual([]);
		expect(defOf('bazi', 'liunianSel')).toBe('');
	});

	it('getTechniqueSettingsDefaults 数组默认返回新副本（防共享引用被污染）', ()=>{
		const a = getTechniqueSettingsDefaults('ziwei');
		const b = getTechniqueSettingsDefaults('ziwei');
		expect(a.daxianSel).toEqual([]);
		expect(a.daxianSel).not.toBe(b.daxianSel); // 不同引用
		a.daxianSel.push(99); // 改一份不应影响 schema/另一份
		expect(getTechniqueSettingsDefaults('ziwei').daxianSel).toEqual([]);
	});

	it('紫微/八字 全默认 options → prune 为空（多段不挂 = 现状）', ()=>{
		expect(pruneOptionsToNonDefault('ziwei', getTechniqueSettingsDefaults('ziwei'))).toEqual({});
		expect(pruneOptionsToNonDefault('bazi', getTechniqueSettingsDefaults('bazi'))).toEqual({});
	});

	it('选多个 → prune 保留该多选数组；空数组等价默认 → 剪掉', ()=>{
		expect(pruneOptionsToNonDefault('ziwei', { daxianSel: [2, 8] })).toEqual({ daxianSel: [2, 8] });
		expect(pruneOptionsToNonDefault('ziwei', { liuyueSel: [3, 6] })).toEqual({ liuyueSel: [3, 6] });
		expect(pruneOptionsToNonDefault('ziwei', { daxianSel: [] })).toEqual({});
		expect(pruneOptionsToNonDefault('bazi', { liushiSel: [0, 6, 11] })).toEqual({ liushiSel: [0, 6, 11] });
		expect(pruneOptionsToNonDefault('bazi', { liuyueSel: [] })).toEqual({});
	});

	it('数组 prune 顺序无关：[8,2] 与 [2,8] 都视为非默认且彼此 prune 结果等价（不误判）', ()=>{
		const p1 = pruneOptionsToNonDefault('ziwei', { daxianSel: [8, 2] });
		const p2 = pruneOptionsToNonDefault('ziwei', { daxianSel: [2, 8] });
		// 都保留（非空 ≠ 默认空）。
		expect(p1.daxianSel).toBeDefined();
		expect(p2.daxianSel).toBeDefined();
		// 排序后等价（证明比较是顺序无关的）。
		expect([...p1.daxianSel].sort()).toEqual([...p2.daxianSel].sort());
	});

	it('文本年份列表（liunianSel）：逗号串非空 → 保留；空串 → 剪掉', ()=>{
		expect(pruneOptionsToNonDefault('ziwei', { liunianSel: '1996,2000' })).toEqual({ liunianSel: '1996,2000' });
		expect(pruneOptionsToNonDefault('ziwei', { liunianSel: '' })).toEqual({});
	});

	it('mergeOptionsIntoRecord：多选数组写进 record.*（A 类生效前提）', ()=>{
		const m = mergeOptionsIntoRecord({ cid: 'c1' }, 'ziwei', { daxianSel: [2, 8], liuyueSel: [3] });
		expect(m.daxianSel).toEqual([2, 8]);
		expect(m.liuyueSel).toEqual([3]);
		expect(m.cid).toBe('c1');
	});
});

describe('批B P4 推运 datetime 优雅化 + 区间扫描', ()=>{
	const defOf = (key, name)=>{
		const f = getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);
		return f ? f.default : undefined;
	};
	const typeOf = (key, name)=>{
		const f = getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);
		return f ? f.type : undefined;
	};
	const hasField = (key, name)=>!!getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);

	it('目标时刻型5法 + planetaryarc：datetime 字段 type 已是 datetime（default 仍 ""）', ()=>{
		['profection', 'solararc', 'solarreturn', 'lunarreturn', 'givenyear'].forEach((k)=>{
			expect(typeOf(k, 'datetime')).toBe('datetime');
			expect(defOf(k, 'datetime')).toBe('');
		});
		expect(typeOf('planetaryarc', 'targetDatetime')).toBe('datetime');
		expect(defOf('planetaryarc', 'targetDatetime')).toBe('');
	});

	it('vedicprog/jaynesprog：targetDate=date 型 / targetTime=time 型（default 仍 ""）', ()=>{
		['vedicprog', 'jaynesprog'].forEach((k)=>{
			expect(typeOf(k, 'targetDate')).toBe('date');
			expect(typeOf(k, 'targetTime')).toBe('time');
			expect(defOf(k, 'targetDate')).toBe('');
			expect(defOf(k, 'targetTime')).toBe('');
		});
	});

	it('区间扫描字段 datetimeEnd + scanStep 加入各 datetime 型技法，default 全空（守「默认即现状」=单点）', ()=>{
		['profection', 'solararc', 'solarreturn', 'lunarreturn', 'givenyear', 'planetaryarc', 'vedicprog', 'jaynesprog'].forEach((k)=>{
			expect(hasField(k, 'datetimeEnd')).toBe(true);
			expect(hasField(k, 'scanStep')).toBe(true);
			expect(defOf(k, 'datetimeEnd')).toBe('');
			expect(defOf(k, 'scanStep')).toBe('');
		});
		// scanStep 是 select（关闭/年/月/日 4 选项），datetimeEnd 在 datetime 型走 datetime picker、date 型走 date picker。
		expect(typeOf('profection', 'scanStep')).toBe('select');
		expect(typeOf('profection', 'datetimeEnd')).toBe('datetime');
		expect(typeOf('vedicprog', 'datetimeEnd')).toBe('date');
	});

	it('round-trip 现状：区间扫描默认空 → prune 后为空（单点=现状，字节级一致）', ()=>{
		['profection', 'solararc', 'solarreturn', 'lunarreturn', 'givenyear', 'planetaryarc', 'vedicprog', 'jaynesprog'].forEach((k)=>{
			expect(pruneOptionsToNonDefault(k, getTechniqueSettingsDefaults(k))).toEqual({});
		});
		// 单独喂空区间扫描字段也 prune 为空（不会误挂多段）。
		expect(pruneOptionsToNonDefault('profection', { datetimeEnd: '', scanStep: '' })).toEqual({});
	});

	it('round-trip 改区间：datetimeEnd/scanStep 非默认 → prune 保留（真能驱动多段扫描）', ()=>{
		expect(pruneOptionsToNonDefault('profection', { scanStep: 'm' })).toEqual({ scanStep: 'm' });
		expect(pruneOptionsToNonDefault('planetaryarc', { datetimeEnd: '2030-01-01 12:00', scanStep: 'y' }))
			.toEqual({ datetimeEnd: '2030-01-01 12:00', scanStep: 'y' });
		expect(pruneOptionsToNonDefault('vedicprog', { datetimeEnd: '2030-01-01', scanStep: 'd' }))
			.toEqual({ datetimeEnd: '2030-01-01', scanStep: 'd' });
	});
});

describe('批B P5 主限法 盘/表格 字段拆分', ()=>{
	const defOf = (key, name)=>{
		const f = getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);
		return f ? f.default : undefined;
	};
	const typeOf = (key, name)=>{
		const f = getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);
		return f ? f.type : undefined;
	};
	const hasField = (key, name)=>!!getTechniqueSettingsSchema(key).fields.find((x)=>x.name === name);

	it('主限法·表格 primarydirect：有 pdYears(默认100) / 无 datetime（年限范围非单一时刻）', ()=>{
		expect(hasField('primarydirect', 'pdYears')).toBe(true);
		expect(defOf('primarydirect', 'pdYears')).toBe(100);
		expect(hasField('primarydirect', 'datetime')).toBe(false);
		// 方位法/度数换算保留。
		expect(hasField('primarydirect', 'pdMethod')).toBe(true);
		expect(hasField('primarydirect', 'pdTimeKey')).toBe(true);
	});

	it('主限法·盘 primarydirchart：有 datetime(type datetime,默认"") / 无 pdYears；含向运方向 direction', ()=>{
		expect(hasField('primarydirchart', 'datetime')).toBe(true);
		expect(typeOf('primarydirchart', 'datetime')).toBe('datetime');
		expect(defOf('primarydirchart', 'datetime')).toBe('');
		expect(hasField('primarydirchart', 'pdYears')).toBe(false);
		// 拆分后盘有独立的「向运方向」(direct 默认/converse)。
		expect(defOf('primarydirchart', 'direction')).toBe('direct');
		// 外圈宫头由盘面宫制定(与表格同键 pdFrame);弧算法不影响外圈,不在盘的齿轮里;旧单维「推运方法」已撤
		expect(hasField('primarydirchart', 'pdFrame')).toBe(true);
		expect(defOf('primarydirchart', 'pdFrame')).toBe('alcabitius');
		expect(hasField('primarydirchart', 'pdMethod')).toBe(false);
		expect(hasField('primarydirchart', 'pdTimeKey')).toBe(true);
	});

	it('round-trip 现状：盘/表格默认 options → prune 后均为空（默认即现状）', ()=>{
		expect(pruneOptionsToNonDefault('primarydirect', getTechniqueSettingsDefaults('primarydirect'))).toEqual({});
		expect(pruneOptionsToNonDefault('primarydirchart', getTechniqueSettingsDefaults('primarydirchart'))).toEqual({});
	});

	it('round-trip 改值：盘 datetime/direction 非默认 → prune 保留；表格 pdYears 非默认 → prune 保留', ()=>{
		expect(pruneOptionsToNonDefault('primarydirchart', { datetime: '2025-06-05 10:00', direction: 'converse' }))
			.toEqual({ datetime: '2025-06-05 10:00', direction: 'converse' });
		expect(pruneOptionsToNonDefault('primarydirect', { pdYears: 50 })).toEqual({ pdYears: 50 });
	});
});

describe('C 类挂载覆盖快照/还原（防一次覆盖永久改写全局设置）', ()=>{
	it('apply → restore 后全局 key 回到先前值,原本不存在的 key 被删除', ()=>{
		// 先置场景:lifeMode 有用户自定值,nodeMode 不存在
		window.localStorage.setItem('horosaGuolaoLifeMode', 'yumao');
		window.localStorage.removeItem('horosaGuolaoNodeMode');
		window.localStorage.removeItem('horosaGuolaoSu28Mode');
		const snap = snapshotLocalStorageSettings('guolao');
		// 施加非默认覆盖(会写 3 个全局 key)
		applyLocalStorageSettings('guolao', { lifeMode: 'cotrans', nodeMode: 'northRahuSouthKetu', su28Mode: 4 });
		expect(window.localStorage.getItem('horosaGuolaoLifeMode')).toBe('cotrans');
		expect(window.localStorage.getItem('horosaGuolaoNodeMode')).toBe('northRahuSouthKetu');
		// 还原:已有值回原值,原本不存在的回到不存在(null)
		restoreLocalStorageSettings(snap);
		expect(window.localStorage.getItem('horosaGuolaoLifeMode')).toBe('yumao');
		expect(window.localStorage.getItem('horosaGuolaoNodeMode')).toBeNull();
		expect(window.localStorage.getItem('horosaGuolaoSu28Mode')).toBeNull();
	});

	it('snapshot 对非 localStorage 技法返回 null,restore(null) 安全无操作', ()=>{
		expect(snapshotLocalStorageSettings('ziwei')).toBeNull();
		expect(()=>restoreLocalStorageSettings(null)).not.toThrow();
	});
});

describe('R3 挂载大修覆盖面锁(2026-07-30)', ()=>{
	it('金口诀合占镜像 === JinKouCalc 源常量(内联断循环导入,漂移即红)', ()=>{
		// eslint-disable-next-line global-require
		const { JINKOU_HEZHAN_FOCUS, JINKOU_HEZHAN_TIME } = require('../../components/jinkou/JinKouCalc');
		const ask = getTechniqueSettingsSchema('jinkou').fields.find((f)=>f.name === 'askKey');
		expect(ask.options.slice(1)).toEqual(Object.keys(JINKOU_HEZHAN_FOCUS).map((k)=>({ value: k, label: JINKOU_HEZHAN_FOCUS[k].label })));
		const ts = getTechniqueSettingsSchema('jinkou').fields.find((f)=>f.name === 'timeScope');
		expect(ts.options).toEqual(Object.keys(JINKOU_HEZHAN_TIME).map((k)=>({ value: k, label: JINKOU_HEZHAN_TIME[k].label })));
	});

	it('六爻:payload(liuyaoSettings) 23 键判读层;起卦输入/纯显示五键绝不入齿轮', ()=>{
		const sc = getTechniqueSettingsSchema('sixyao');
		expect(sc.kind).toBe('payload');
		expect(sc.optionsPath).toBe('liuyaoSettings');
		const names = sc.fields.map((f)=>f.name);
		['school', 'askType', 'yongOverride', 'tuChangsheng', 'bianyaoScope', 'fushen', 'yuepoMode', 'shishen',
			'jinTuiTu', 'tianshiSchool', 'yearBoundary', 'benming', 'guashen', 'sixGods', 'yuqi', 'yingqi',
			'doctrine', 'gufa', 'yueLiushen', 'shenshaOn', 'shenshaBase', 'shenshaSet', 'shenshaExOn']
			.forEach((k)=>expect(names).toContain(k));
		// 起卦输入(coinFace)/装卦行序(writeDir)/中栏页签(biangua)/纯显示(changshengUse/changshengYinYang)恒不入。
		['coinFace', 'writeDir', 'biangua', 'changshengUse', 'changshengYinYang'].forEach((k)=>expect(names).not.toContain(k));
	});
	it('地占/塔罗:payload 判读轴;种子/牌阵/问句(可伪造新卦面)绝不入齿轮', ()=>{
		['geomancy', 'tarot'].forEach((k)=>{
			const sc = getTechniqueSettingsSchema(k);
			expect(sc.kind).toBe('payload');
			expect(sc.optionsPath).toBe('options');
			const names = sc.fields.map((f)=>f.name);
			['seed', 'seedMode', 'question', 'deckId', 'spreadType'].forEach((bad)=>expect(names).not.toContain(bad));
		});
	});
	it('卜卦/择日:hp_/ep_ 扁平键与 SPEC 单源等长(漏一键=判读参数在挂载里蒸发)', ()=>{
		const h = getTechniqueSettingsSchema('horary').fields.filter((f)=>f.name.indexOf('hp_') === 0);
		expect(h.length).toBeGreaterThanOrEqual(20);   // HORARY_PARAM_SPEC scope='horary' 现 22 键
		h.forEach((f)=>expect(`${f.default}`).toBe(''));  // 恒 '' = 随流派(prune 剪掉零回归)
		const e = getTechniqueSettingsSchema('election').fields.filter((f)=>f.name.indexOf('ep_') === 0);
		expect(e.length).toBeGreaterThanOrEqual(13);
		e.forEach((f)=>expect(`${f.default}`).toBe(''));
	});
	it('奇门:sex/chartCategory 在位(命式:undefined 病灶),jieQiType 三重死项不复活', ()=>{
		const names = getTechniqueSettingsSchema('qimen').fields.map((f)=>f.name);
		expect(names).toContain('sex');
		expect(names).toContain('chartCategory');
		expect(names).not.toContain('jieQiType');
	});
	it('太乙流派六轴/通书 event+mingYear(zuoShan 幽灵不复活)/皇极 historyYear', ()=>{
		const ty = getTechniqueSettingsSchema('taiyi').fields.map((f)=>f.name);
		['school_jishen', 'school_wenchang', 'school_keJianChen', 'school_sanji', 'school_youshen', 'school_shijiCoord']
			.forEach((k)=>expect(ty).toContain(k));
		const tsu = getTechniqueSettingsSchema('tongshu').fields.map((f)=>f.name);
		expect(tsu).toContain('event');
		expect(tsu).toContain('mingYear');
		expect(tsu).not.toContain('zuoShan');
		expect(getTechniqueSettingsSchema('huangji').fields.map((f)=>f.name)).toContain('historyYear');
	});
	it('kinastro 族:齿轮全为哨兵默认(prune 后空 = 无头 payload 不带键 = 现状零回归)', ()=>{
		['xianqin', 'shaozi', 'tieban', 'fendjing', 'beiji', 'nanji', 'chunzi'].forEach((k)=>{
			const sc = getTechniqueSettingsSchema(k);
			expect(sc.kind).toBe('record');
			expect(sc.fields.length).toBeGreaterThan(0);
			expect(pruneOptionsToNonDefault(k, getTechniqueSettingsDefaults(k))).toEqual({});
		});
		// qizhengkin 已接线七齿轮(后端 pan() 读 qizhengKin* 七键,与无头同端点)。
		expect(getTechniqueSettingsSchema('qizhengkin').fields.map((f)=>f.name)).toEqual(['qizhengKinCurrentYear', 'qizhengKinTransitMode', 'qizhengKinTransitDate', 'qizhengKinTransitTime', 'qizhengKinElectionalStartDate', 'qizhengKinElectionalCriteria', 'qizhengKinElectionalDays']);
	});
	it('量化盘/七政显示三键/紫微小限顺逆:齿轮在位且默认即现状', ()=>{
		expect(getTechniqueSettingsSchema('babylon').fields.map((f)=>f.name)).toEqual(
			// babylonEphemerisSource 已撤(无头无消费点=死开关)
			['babylonScheme', 'babylonEra']);   // 分至规范齿轮已撤
		expect(pruneOptionsToNonDefault('babylon', getTechniqueSettingsDefaults('babylon'))).toEqual({});
		const gl = getTechniqueSettingsSchema('guolao').fields.map((f)=>f.name);
		['guolaoLifeMasterMode', 'guolaoMinorLimitType', 'guolaoTongxianBase', 'guolaoLimitChildBase'].forEach((k)=>expect(gl).toContain(k));   // 定童限入齿轮
		expect(getTechniqueSettingsSchema('ziwei').fields.map((f)=>f.name)).toContain('ziweiXiaoxianYinyang');
		expect(pruneOptionsToNonDefault('ziwei', getTechniqueSettingsDefaults('ziwei'))).toEqual({});
	});
	it('astrochart:古典 10 键+geminiBoundEmended+lotsDocReverse 在位;PD 界系标签与 chart 单源(莉莉界绝迹)', ()=>{
		const an = getTechniqueSettingsSchema('astrochart').fields.map((f)=>f.name);
		['houseCuspAdvance', 'cazimiOrb', 'combustOrb', 'underBeamsOrb', 'vocMode', 'vocIncludeOuter',
			'fixedStarOrb', 'fixedStarOrbMode', 'antisciaOrb', 'viaCombustaVariant', 'geminiBoundEmended', 'lotsDocReverse']
			.forEach((k)=>expect(an).toContain(k));
		expect(an).not.toContain('timeAlg');
		const pd = getTechniqueSettingsSchema('primarydirect').fields.find((f)=>f.name === 'termsVariant');
		expect(pd.options.map((o)=>o.label).join('')).not.toContain('莉莉');
		expect(pd.options.length).toBe(5);   // 含迦勒底+自定义(显式升级;与 BOUNDS_SYSTEM_OPTIONS 单源)
	});
});

describe('挂载审计条目', ()=>{
	it('supportsMountSettings 与 schema 一致', ()=>{
		expect(getMountableTechniqueAuditEntry('astrochart').supportsMountSettings).toBe(true);
		expect(getMountableTechniqueAuditEntry('qimen').supportsMountSettings).toBe(true);
		expect(getMountableTechniqueAuditEntry('guolao').supportsMountSettings).toBe(true);
		expect(getMountableTechniqueAuditEntry('sixyao').supportsMountSettings).toBe(true); // 判读层 23 键(卦恒冻结)
		// 纯推运空 schema(参数固定=现状)→ 无可调项。
		expect(getMountableTechniqueAuditEntry('firdaria').supportsMountSettings).toBe(false);
		expect(getMountableTechniqueAuditEntry('firdaria').kind).toBe('record');
	});
});

// tongshu 齿轮 → payload.tongshu(此前 aiAnalysisContext 读点 {...defaults,...p.tongshu} 无任何写入方)
describe('tongshu optionsPath 嵌套命名空间', ()=>{
	const { mergeOptionsIntoPayload, getTechniqueSettingsSchema } = require('../techniqueMountSettings');
	it('齿轮值写进 payload.tongshu.<name>,与 regenerate 读点同构;默认值被剪除', ()=>{
		const out = mergeOptionsIntoPayload({ some: 1 }, 'tongshu', { school: 'wutu', liexiuUse: '建宅', event: '安葬', mingYear: '甲子' });
		expect(out.some).toBe(1);
		// liexiuUse=默认被 prune;mingYear=默认(甲子)同剪;用事只在董公流派出现(页面同),天元乌兔下的用事是隐藏项、不下发。
		// zuoShan 已从 schema 删除(无流派声明 needs、builder 全文不消费的双重幽灵) —— 不得再出现。
		expect(out.tongshu).toEqual({ school: 'wutu' });
		const dg = mergeOptionsIntoPayload({ some: 1 }, 'tongshu', { school: 'donggong', event: '安葬' });
		expect(dg.tongshu).toEqual({ event: '安葬' });
	});
	it('全默认 → payload 原样(不产生空 tongshu 命名空间)', ()=>{
		const out = mergeOptionsIntoPayload({ a: 1 }, 'tongshu', { school: 'donggong' });
		expect(out).toEqual({ a: 1 });
	});
	it('huangli schema 在位且为 sectionsOnly;astrochart 埃及七键入组', ()=>{
		expect(getTechniqueSettingsSchema('huangli').kind).toBe('sectionsOnly');
		const astro = getTechniqueSettingsSchema('astrochart');
		const names = astro.fields.map((f)=>f.name);
		['egypt_decanRuler','egypt_decanAnchor','egypt_decanNaming','egypt_starClock','egypt_calendarAnchor','egypt_petosirisMod','egypt_godEdition']
			.forEach((k)=>expect(names).toContain(k));
	});
});

describe('resolveEffectiveTechniqueOptions:对话页与无头入口共用的「生效挂载设置」解析', ()=>{
	it('会话覆盖(锚盘现状剪 no-op)?? 同类默认;空 → 不进映射;非对象覆盖走同类默认', ()=>{
		window.localStorage.clear();
		saveMountTechniqueDefaults('qimen', { qijuMethod: 'chaijbu', paiPanType: 3 });
		expect(resolveEffectiveTechniqueOptions(['qimen', 'astrochart'], { record: null, sessionOverrides: {} })).toEqual({ qimen: { qijuMethod: 'chaijbu', paiPanType: 3 } });
		// 会话覆盖优先:同类默认被覆盖替换;覆盖里恰=schema 默认的项(qijuMethod 'zhirun' / paiPanType 3)被剪
		const eff = resolveEffectiveTechniqueOptions(['qimen'], { record: null, sessionOverrides: { qimen: { qijuMethod: 'chaijbu', paiPanType: 3 } } });
		expect(eff.qimen).toEqual({ qijuMethod: 'chaijbu' });
		expect(resolveEffectiveTechniqueOptions(['qimen'], { record: null, sessionOverrides: { qimen: { qijuMethod: 'zhirun' } } })).toEqual({});
		expect(resolveEffectiveTechniqueOptions(['qimen'], { record: null, sessionOverrides: { qimen: 'bad' } })).toEqual({ qimen: { qijuMethod: 'chaijbu', paiPanType: 3 } });
		saveMountTechniqueDefaults('qimen', {});
		expect(resolveEffectiveTechniqueOptions(['qimen'], {})).toEqual({});
		expect(resolveEffectiveTechniqueOptions(null, {})).toEqual({});
	});
});

