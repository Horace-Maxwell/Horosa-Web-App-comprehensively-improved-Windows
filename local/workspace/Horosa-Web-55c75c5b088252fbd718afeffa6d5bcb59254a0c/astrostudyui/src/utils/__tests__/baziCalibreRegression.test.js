// 八字口径回归:流年按立春换年、域外不出错月柱、三刑两两成立、六合化神单一来源、调候与三元神煞不再恒空、
// 起运不写恒为 0 的小时、九丑十日、建禄 / 阳刃按禄刃位、宿主重排套本页口径、取数回空不再无限重取。
const { readSource } = require('./helpers/sourceSet');   // 拆成子模块的大文件按「门面 + 子模块」全集读,其余文件原样读
const path = require('path');
import { baziFlowYearOfDate, buildFlowMonthsByYear, buildLocalBaziResult, ZHI_LIUHE_PAIRS } from '../baziLunarLocal';
import { calcFourPillarShenSha } from '../baziShenShaLocal';
import { computeGejuYongShen } from '../baziGejuYongShen';

const SRC = path.resolve(__dirname, '..', '..');
const BASE = { date: '1990-05-18', time: '10:00:00', zone: '+08:00', lon: 118.45, gpsLon: 118.45, lat: 31.63, gpsLat: 31.63, gender: 1, timeAlg: 1, after23NewDay: 1 };

describe('今天所在的流年按立春换年', ()=>{
	test('1 月 1 日到立春前仍属上一年', ()=>{
		expect(baziFlowYearOfDate(new Date(2027, 0, 15, 12, 0, 0), '+08:00')).toBe(2026);
		expect(baziFlowYearOfDate(new Date(2027, 1, 2, 12, 0, 0), '+08:00')).toBe(2026);
	});
	test('立春之后是当年', ()=>{
		expect(baziFlowYearOfDate(new Date(2027, 1, 10, 12, 0, 0), '+08:00')).toBe(2027);
		expect(baziFlowYearOfDate(new Date(2026, 10, 30, 12, 0, 0), '+08:00')).toBe(2026);
	});
	test('行运轴与细盘的「今天」都走这个判法', ()=>{
		const panel = readSource(path.join(SRC, 'components/cntradition/BaZiLuckFlowPanel.js'));
		expect(panel).toContain('const flowYear = baziFlowYearOfDate(now, zone);');
		expect(panel).not.toContain('years.find((item)=>item.year === now.getFullYear())');
		const fine = readSource(path.join(SRC, 'components/cntradition/BaZiFineChart.js'));
		expect(fine).toContain('baziFlowYearOfDate(DateTime.wallClockForChart(zone), zone)');   // 与行运轴同按本盘时区
	});
});

describe('本地历法域外不出错月柱', ()=>{
	test('公元前 / 万年后的流月返回空(交给后端节气)', ()=>{
		expect(buildFlowMonthsByYear(-500, null, '甲')).toEqual([]);
		expect(buildFlowMonthsByYear(9999, null, '甲')).toEqual([]);
		const ok = buildFlowMonthsByYear(2026, null, '甲');
		expect(ok.length).toBe(12);
		expect(new Set(ok.map((m)=>m.ganzi)).size).toBe(12);
	});
	test('域内不白发后端节气请求;次年按历史纪年加(无公元 0 年);域外月轴读后端节气', ()=>{
		const panel = readSource(path.join(SRC, 'components/cntradition/BaZiLuckFlowPanel.js'));
		expect(panel).toContain('if(isLunarJsYearReliable(year) && isLunarJsYearReliable(year + 1)){');
		expect(panel).toContain('const years = [year, addDisplayYears(year, 1)]');
		// horosa_bazi_monthitems_memo_form_v1(Windows 侧,#119):渲染期月轴可经我方记忆层 monthItemsOf 取(memoDerive 按全部输入记忆,
		// 同参转发 buildMonthItems)—— 两种写法同一口径;记忆层那一形还要钉住它把三个参数原样交给 buildMonthItems。
		expect(panel).toMatch(/const monthItems = (?:buildMonthItems|this\.monthItemsOf)\(year, dayStem, this\.state\.jieqiYears\);/);
		if(panel.includes('const monthItems = this.monthItemsOf(')){
			expect(panel).toContain('()=>buildMonthItems(yearItem, dayStem, jieqiYears));');
		}
	});
});

describe('干支关系与神煞', ()=>{
	test('三刑两支即成立(寅巳),与细盘逐对判同口径', async ()=>{
		// 1990-05-18 10:00:庚午 辛巳 癸未 丁巳,胎元壬申:巳申相刑
		const r = buildLocalBaziResult(BASE);
		expect(Object.keys(r.bazi.fourColumns.ziXing)).toContain('巳申相刑（寅巳申三刑之二支）');   // 只到两支,不写成三刑已全
	});
	test('六合化神单一来源:细盘读引擎表,午未合土', ()=>{
		expect(ZHI_LIUHE_PAIRS).toContainEqual(['午', '未', '土']);
		const fine = readSource(path.join(SRC, 'components/cntradition/BaZiFineChart.js'));
		expect(fine).toContain('const ZHI_LIUHE = ZHI_LIUHE_PAIRS;');
	});
	test('调候不再恒空,与调候派同一来源', ()=>{
		const b = buildLocalBaziResult(BASE).bazi;
		expect(b.tiaohou).toEqual(b.gejuYongShen.tiaohou.yong);
		expect(b.tiaohou.length).toBeGreaterThan(0);
	});
	test('胎元 / 命宫 / 身宫有神煞', ()=>{
		const four = buildLocalBaziResult(BASE).bazi.fourColumns;
		expect(four.tai.shenSha).toEqual(expect.arrayContaining(['驿马', '孤辰']));
		expect(four.shen.shenSha).toEqual(expect.arrayContaining(['文昌贵人', '月破']));
	});
	test('九丑十日:乙卯 / 辛酉在内,癸卯 / 癸酉不在', ()=>{
		const p = (g, z)=>({ stem: { cell: g }, branch: { cell: z } });
		const four = (day)=>({ year: p('甲', '子'), month: p('丙', '寅'), day, time: p('甲', '子') });
		const has = (g, z)=>(calcFourPillarShenSha(four(p(g, z)), '年').day || []).indexOf('九丑') >= 0;
		['乙卯', '辛卯', '乙酉', '辛酉', '己卯', '己酉', '戊子', '戊午', '壬子', '壬午'].forEach((gz)=>expect([gz, has(gz[0], gz[1])]).toEqual([gz, true]));
		['癸卯', '癸酉'].forEach((gz)=>expect([gz, has(gz[0], gz[1])]).toEqual([gz, false]));
	});
});

describe('建禄 / 阳刃按禄位刃位', ()=>{
	const st = (cell, element, relative)=>({ cell, element, relative });
	const geju = (dayGan, dayEl, monZhi, cang, tou)=>computeGejuYongShen({
		day: { stem: st(dayGan, dayEl, '日元') },
		year: { stem: st(tou || '甲', 'Wood', '') },
		month: { stem: st('丙', 'Fire', ''), branch: { cell: monZhi }, stemInBranch: cang },
		time: { stem: st('丙', 'Fire', '') },
	}, { dayMaster: { verdict: '中和' } }).geju;
	test('戊日巳月、己日午月 = 建禄格(戊寄巳、己寄午)', ()=>{
		expect(geju('戊', 'Earth', '巳', [st('丙', 'Fire', '枭'), st('庚', 'Metal', '食'), st('戊', 'Earth', '比')]).name).toBe('建禄格');
		expect(geju('己', 'Earth', '午', [st('丁', 'Fire', '枭'), st('己', 'Earth', '比')]).name).toBe('建禄格');
	});
	test('戊日午月 = 阳刃格;乙日寅月不是阳刃(五阴干无刃)', ()=>{
		expect(geju('戊', 'Earth', '午', [st('丁', 'Fire', '印'), st('己', 'Earth', '劫')]).name).toBe('阳刃格');
		expect(geju('乙', 'Wood', '寅', [st('甲', 'Wood', '劫'), st('丙', 'Fire', '伤'), st('戊', 'Earth', '财')]).name).toBe('月劫格');
	});
	test('戊日辰月(四库无禄)按杂气透干取格', ()=>{
		const g = geju('戊', 'Earth', '辰', [st('戊', 'Earth', '比'), st('乙', 'Wood', '官'), st('癸', 'Water', '财')], '乙');
		expect(g.name).toBe('正官格');
		expect(g.via).toBe('杂气透干');
	});
});

describe('起运与大运步序', ()=>{
	test('起运不写恒为 0 的小时', ()=>{
		const info = buildLocalBaziResult(BASE).bazi.directInfo;
		expect(info).toMatch(/^出生后\d+年\d+个月\d+天起运$/);
	});
});

describe('页面取数', ()=>{
	const src = ()=>readSource(path.join(SRC, 'components/cntradition/BaZi.js'));
	test('宿主重排套本页口径覆盖层', ()=>{
		expect(src()).toContain('this.requestBazi(applyBaziCalibreOverride(fields, this.props.baziCalibreOverride));');
	});
	test('取数回空当出错:四柱给原因与重试、行运停在出错态不再重取', ()=>{
		const s = src();
		expect(s).toContain("this.setState({ baziError: '这次没算出来（本地计算与计算服务都没有给出结果）', baziErrorFields: fields });");
		expect(s).toContain("this.setState({ directLoading: false, directError: '本地计算与计算服务都没有给出行运结果' });");
		expect(s).toContain('onRetry={this.retryBaziDirect}');
	});
	test('回退 Java 时「通行版」映射为同式的 xingming', ()=>{
		const s = src();
		expect(s).toContain("return JSON.stringify(p.minggongMethod === 'shufa' ? p : { ...p, minggongMethod: 'xingming' });");
		expect(s).not.toContain('子平数法(本域回退)');
	});
});

describe('年柱 / 月柱 / 起运按出生的绝对时刻比交节', ()=>{
	// 乌鲁木齐(87°36′E,东八区):钟表 2024-02-04 17:30 已过立春(16:27,北京时间);真太阳时约 15:06
	const U = { date: '2024-02-04', time: '17:30:00', zone: '+08:00', lon: '87e36', lat: '43n48', gender: 1, after23NewDay: 1 };
	const gz = (p)=>`${p.stem.cell}${p.branch.cell}`;
	test('真太阳时与直接时间的年柱、月柱、起运一致,只有时柱随换算变', ()=>{
		const sun = buildLocalBaziResult({ ...U, timeAlg: 0 }).bazi;
		const clk = buildLocalBaziResult({ ...U, timeAlg: 1 }).bazi;
		expect(gz(sun.fourColumns.year) + gz(sun.fourColumns.month)).toBe('甲辰丙寅');
		expect(gz(clk.fourColumns.year) + gz(clk.fourColumns.month)).toBe('甲辰丙寅');
		expect(sun.directInfo).toBe(clk.directInfo);
		expect(gz(sun.fourColumns.time)).toBe('庚申');
		expect(gz(clk.fourColumns.time)).toBe('辛酉');
	});
	test('交运时刻按当地钟表写', ()=>{
		const sun = buildLocalBaziResult({ ...U, timeAlg: 0 }).bazi;
		const clk = buildLocalBaziResult({ ...U, timeAlg: 1 }).bazi;
		expect(sun.directTime).toBe(clk.directTime);
	});
});

describe('公元前 / 万年以后由计算服务排盘时如实标注', ()=>{
	test('快照首段写明哪些设置未应用,天医口径不冒称已按所选', ()=>{
		const s = readSource(path.join(SRC, 'components/cntradition/BaZi.js'));
		expect(s).toContain('lines.push(BAZI_JAVA_DOMAIN_NOTE);');
		expect(s).toContain("(javaDomain || javaFallback) ? '未应用所选口径（按计算服务排出的神煞）'");
	});
	test('左栏天医口径 / 月律分野 / 藏干版本 / 主用流派在域外置灰并说明', ()=>{
		const s = readSource(path.join(SRC, 'components/cntradition/CnTraditionInput.js'));
		['onTianyiSchoolChange', 'onFenyeVersionChange', 'onCangVersionChange', 'onSchoolChange'].forEach((h)=>{
			expect([h, s.indexOf(`onChange={this.${h}} disabled={outOfDomain} title={outOfDomain ? OUT_OF_DOMAIN_TITLE : undefined}`) >= 0]).toEqual([h, true]);
		});
	});
});

describe('卦释配卦:天干纳甲、地支二十四方位,本地与计算服务同一张表', ()=>{
	const { BAZI_GANZHI_GUA_NAMES } = require('../baziLunarLocal');
	test('纳甲:丙艮、己离(此前配反);二十四方位:寅艮、巳巽、申坤、亥乾', ()=>{
		expect([BAZI_GANZHI_GUA_NAMES.丙, BAZI_GANZHI_GUA_NAMES.己, BAZI_GANZHI_GUA_NAMES.戊, BAZI_GANZHI_GUA_NAMES.丁]).toEqual(['艮', '离', '坎', '兑']);
		expect([BAZI_GANZHI_GUA_NAMES.寅, BAZI_GANZHI_GUA_NAMES.巳, BAZI_GANZHI_GUA_NAMES.申, BAZI_GANZHI_GUA_NAMES.亥]).toEqual(['艮', '巽', '坤', '乾']);
	});
	test('计算服务 gua.json「干支」与本地逐项相同', ()=>{
		const fs = require('fs');
		const file = path.resolve(SRC, '..', '..', 'astrostudysrv', 'astrostudycn', 'src', 'main', 'java', 'spacex', 'astrostudycn', 'helper', 'gua.json');
		const javaMap = JSON.parse(fs.readFileSync(file, 'utf8'))['干支'];
		expect(javaMap).toEqual({ ...BAZI_GANZHI_GUA_NAMES });
	});
});

describe('三奇排布顺逆', ()=>{
	const { sanqiArrangement } = require('../baziShenShaLocal');
	const p = (g)=>({ stem: { cell: g }, branch: { cell: '子' } });
	test('年月日乙丙丁顺布、丁丙乙逆布、乱序为乱布', ()=>{
		expect(sanqiArrangement({ year: p('乙'), month: p('丙'), day: p('丁'), time: p('甲') })).toEqual([{ pillars: '年月日', stems: '乙丙丁', set: '乙丙丁', order: '顺布', note: '《广录》：乙丙丁似不论顺逆（乙时丙日丁年反为贵）' }]);
		expect(sanqiArrangement({ year: p('丁'), month: p('丙'), day: p('乙'), time: p('甲') })[0].order).toBe('逆布');
		expect(sanqiArrangement({ year: p('甲'), month: p('庚'), day: p('戊'), time: p('癸') })[0].order).toBe('乱布');
		expect(sanqiArrangement({ year: p('甲'), month: p('乙'), day: p('丙'), time: p('丁') })).toEqual([{ pillars: '月日时', stems: '乙丙丁', set: '乙丙丁', order: '顺布', note: '《广录》：乙丙丁似不论顺逆（乙时丙日丁年反为贵）' }]);
	});
});

describe('界面与说法', ()=>{
	test('行运轴每行是单选组:选中格 aria-checked、整行一个 Tab 停顿、方向键换选', ()=>{
		const s = readSource(path.join(SRC, 'components/cntradition/BaZiLuckFlowPanel.js'));
		expect(s).toContain('role="radiogroup" aria-label={label}');
		expect(s).toContain('aria-checked={selected}');
		expect(s).toContain('onAxisKeyDown(e, items, selectedId, onClick){');
	});
	test('盘式按钮带 aria-pressed;右栏不再有与「阳历」同值的「直接时间」行;旧版第四张三元卡叫「串宫」', ()=>{
		expect(readSource(path.join(SRC, 'components/cntradition/PaiBaZi.js'))).toContain('aria-pressed={chartStyle === style}');
		expect(readSource(path.join(SRC, 'components/cntradition/BaZiAppInfoPanel.js'))).not.toContain("infoPair('直接时间'");
		const legacy = readSource(path.join(SRC, 'components/cntradition/BaZiLegacyView.js'));
		expect(legacy).toContain("['ming12', '串宫']");
		expect(legacy).toContain("line('星运', item.ganziPhase)");
	});
	test('五行金改银灰,与土棕不再同一色相(亮 / 暗两套)', ()=>{
		const less = readSource(path.join(SRC, 'layouts/app.less'));   // 全站样式门面按全集读(区段原位展开)
		expect(less).toContain('--horosa-bazi-metal: #5e6266;');
		expect(less).toContain('--horosa-bazi-metal: #aab9c9;');
		expect(less).not.toContain('--horosa-bazi-metal: #ab5500;');
	});
});

describe('补漏', ()=>{
	const gz = (p)=>`${p.stem.cell}${p.branch.cell}`;
	test('午夜整点、东经大于时区中央经线:真太阳时不抛错,交运时刻是整秒', ()=>{
		[['1990-06-02', '121e28'], ['1990-03-14', '126e38'], ['1990-01-18', '126e38'], ['1990-11-03', '116e24']].forEach(([date, lon])=>{
			const b = buildLocalBaziResult({ date, time: '00:00:00', zone: '+08:00', lon, lat: '31n14', gender: 1, timeAlg: 0, after23NewDay: 1 }).bazi;
			expect([date, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(b.directTime)]).toEqual([date, true]);
		});
	});
	test('起运 / 交运 / 年柱月柱三种时间算法一致(时辰切分在当地钟表坐标里取)', ()=>{
		const cases = [
			{ date: '1987-01-17', time: '01:37:00', zone: '+08:00', lon: '87e36', lat: '43n48' },
			{ date: '1987-01-03', time: '01:37:00', zone: '+08:00', lon: '87e36', lat: '43n48' },
			{ date: '1987-03-17', time: '10:12:00', zone: '+08:00', lon: '126e38', lat: '45n45' },
			{ date: '2024-02-04', time: '13:50:00', zone: '+05:30', lon: '72e50', lat: '18n58' },
		];
		cases.forEach((c)=>{
			const outs = [1, 0, 3].map((ta)=>{
				const b = buildLocalBaziResult({ ...c, gender: 1, timeAlg: ta, after23NewDay: 0 }).bazi;
				return [b.directInfo, b.directTime, gz(b.fourColumns.year) + gz(b.fourColumns.month), b.nongli.jiedelta].join(' | ');
			});
			expect([c.date, c.lon, outs[1], outs[2]]).toEqual([c.date, c.lon, outs[0], outs[0]]);
		});
	});
	test('阳刃格的干是劫财之干;月劫格记作劫、取用同建禄', ()=>{
		const st = (cell, element, relative)=>({ cell, element, relative });
		const g = computeGejuYongShen({
			day: { stem: st('戊', 'Earth', '日元') }, year: { stem: st('甲', 'Wood', '杀') },
			month: { stem: st('戊', 'Earth', '比'), branch: { cell: '午' }, stemInBranch: [st('丁', 'Fire', '印'), st('己', 'Earth', '劫')] },
			time: { stem: st('丙', 'Fire', '枭') },
		}, { dayMaster: { verdict: '中和' } });
		expect([g.geju.name, g.geju.gan, g.geju.tenGod]).toEqual(['阳刃格', '己', '劫']);
		const y = computeGejuYongShen({
			day: { stem: st('乙', 'Wood', '日元') }, year: { stem: st('庚', 'Metal', '官') },
			month: { stem: st('戊', 'Earth', '财'), branch: { cell: '寅' }, stemInBranch: [st('甲', 'Wood', '劫'), st('丙', 'Fire', '伤'), st('戊', 'Earth', '财')] },
			time: { stem: st('丙', 'Fire', '伤') },
		}, { dayMaster: { verdict: '中和' } });
		expect([y.geju.name, y.geju.tenGod]).toEqual(['月劫格', '劫']);
		const gj = y.schools.find((s)=>s.school === '格局派');
		expect(gj.note).toContain('禄劫不立格');   // 取用同建禄,不按阳刃逆用
	});
	test('三元神煞与四柱同一套查法(含日干恒查一组),不带整盘三奇', ()=>{
		const four = buildLocalBaziResult(BASE).bazi.fourColumns;
		['tai', 'ming', 'shen'].forEach((k)=>{
			const want = (calcFourPillarShenSha({ ...four, time: four[k] }, '年').time || []).filter((x)=>x !== '三奇');
			expect([k, four[k].shenSha]).toEqual([k, want]);
		});
	});
	test('人中三奇按连珠辛壬癸判顺;各组顺逆另说写进快照', ()=>{
		const { sanqiArrangement } = require('../baziShenShaLocal');
		const p = (g)=>({ stem: { cell: g }, branch: { cell: '子' } });
		const r = sanqiArrangement({ year: p('辛'), month: p('壬'), day: p('癸'), time: p('甲') })[0];
		expect([r.order, r.note]).toEqual(['顺布', '人间三奇，原书谓其说无据；辛壬癸连珠谓之三台']);
		expect(sanqiArrangement({ year: p('丁'), month: p('丙'), day: p('乙'), time: p('甲') })[0].note).toContain('似不论顺逆');
	});
	test('本地没算出退到计算服务、但年份在域内:快照另写说明,不冒称公元前', ()=>{
		const s = readSource(path.join(SRC, 'components/cntradition/BaZi.js'));
		expect(s).toContain('const javaDomain = !!result && !result.local && baziYearOutOfLocalDomain(params);');
		expect(s).toContain("title={this.state.result ? '没算出新盘' : '没算出来'}");
	});
});
