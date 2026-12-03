// AI 择日搜索的扫描口径与择日宿主同一构参:紫微读你的紫微设置(与紫微择日宿主 ziweiZeriScanOptions 同一函数),
// 八字读八字页的南半球月令 / 命宫起法;回包 calibre 写明所用口径。缺省设置时与旧口径逐盘相同。
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { setAgentEnabled } from '../aiAgent/prefs';
import { loadZeriSchool } from '../aiTools/zeriSchools';
import { currentZiweiSettings } from '../ziweiRecordSettings';
import { ziweiEngineFromSettings, computeZiweiScanPan } from '../../divination/zeri/ziweiZeriScanEngine';
import { ziweiZeriScanOptions, ziweiZeriFullDefaultOptions, ziweiZeriDefaultOptions } from '../../components/zeri/ZiweiZeriMain';

const ctx = ()=>({ origin: 'mcp', requestId: 'turnZC:0:c1', dispatch: jest.fn() });
beforeEach(()=>{
	window.localStorage.clear(); __resetToolsForTests(); __resetWorkspaceBridgeForTests();
	registerWorkspaceBridge({ dispatch: jest.fn(), changeCond: jest.fn() });
	registerBuiltinTools();
	setAgentEnabled(true);
});

describe('紫微', ()=>{
	test('口径 = 紫微择日宿主同一构参(读紫微设置)', async ()=>{
		window.localStorage.setItem('ziweiYearBoundary', 'lichun');
		window.localStorage.setItem('ziweiSanPan', 'ren');
		window.localStorage.setItem('ziweiHuoling', 'nanpai');
		const sch = await loadZeriSchool('ziwei');
		const o = sch.defaults();
		expect(o).toEqual(ziweiZeriScanOptions(ziweiZeriFullDefaultOptions(), ziweiEngineFromSettings(currentZiweiSettings())));
		expect([o.yearBoundary, o.sanPan, o.huoling]).toEqual(['lichun', 'ren', 'nanpai']);
		const r = await runTool('search_zeri', { school: 'ziwei', start: '2026-03-01', end: '2026-03-01', place: '北京', conditions: { type: 'wuxing_ju', params: { values: ['2', '3', '4', '5', '6'] } } }, ctx());
		expect(r.ok).toBe(true);
		['定年界线', '火铃起宫', '三盘'].forEach((w)=>expect(r.data.calibre).toContain(w));
		const e = await runTool('explain_zeri', { school: 'ziwei', time: '2026-03-01 10:00', place: '北京', conditions: { type: 'wuxing_ju', params: { values: ['2'] } } }, ctx());
		expect(e.data.calibre).toBe(r.data.calibre);
	});
	test('紫微设置全缺省:回包写明全缺省,扫描口径与旧缺省逐盘相同', async ()=>{
		const sch = await loadZeriSchool('ziwei');
		const geo = { zone: '+08:00', lon: '116e24', lat: '39n54', gpsLon: 116.4, gpsLat: 39.9, ad: 1 };
		[['2026-02-05', '10:30:00'], ['2026-06-18', '23:30:00']].forEach(([d, t])=>{
			expect(JSON.stringify(computeZiweiScanPan(geo, sch.defaults(), d, t))).toBe(JSON.stringify(computeZiweiScanPan(geo, ziweiZeriDefaultOptions(), d, t)));
		});
		expect(sch.calibreOf(sch.defaults())).toContain('全缺省');
	});
});

describe('八字', ()=>{
	test('口径带八字页的南半球月令 / 命宫起法;回包写明', async ()=>{
		window.localStorage.setItem('baziopt', JSON.stringify({ southMonth: 'chong', minggongMethod: 'shufa' }));
		const sch = await loadZeriSchool('bazi');
		const o = sch.defaults();
		expect([o.southMonth, o.minggongMethod]).toEqual(['chong', 'shufa']);
		const r = await runTool('search_zeri', { school: 'bazi', start: '2026-03-01', end: '2026-03-03', place: '北京', conditions: { type: 'day_ganzhi', params: { values: ['甲'] } } }, ctx());
		expect(r.ok).toBe(true);
		expect(r.data.calibre).toContain('南半球月令对冲');
		expect(r.data.calibre).toContain('命宫子平数法');
	});
	test('八字页没设:出厂值', async ()=>{
		const sch = await loadZeriSchool('bazi');
		const o = sch.defaults();
		expect([o.southMonth, o.minggongMethod]).toEqual(['none', 'tongxing']);
		expect(sch.calibreOf(o)).toContain('全缺省');
	});
});

describe('六壬 / 太乙 / 七政 / 印度:工作台口径取宿主的出厂完整缺省单源(不另抄一份稀疏缺省)', ()=>{
	const geo = { zone: '+08:00', lon: '116e24', lat: '39n54', gpsLon: 116.4, gpsLat: 39.9, ad: 1 };
	const SAMPLES = [['2026-02-05', '10:30:00'], ['2026-06-18', '23:30:00'], ['2026-09-23', '00:10:00'], ['2027-01-01', '13:00:00']];
	test('六壬:= 出厂完整缺省 + 内嵌六壬页出厂的页面口径键;逐盘与旧稀疏缺省相同', async ()=>{
		const host = require('../../components/zeri/LiurengZeriMain');
		const { LIURENG_PAGE_SETTINGS } = require('../../components/lrzhan/main/castLayout');
		const { LIURENG_PAGE_SCAN_KEYS, pickKeys } = require('../../divination/zeri/zeriPageCalibre');
		const { computeLiurengScanPan } = require('../../divination/zeri/liurengZeriScanEngine');
		const sch = await loadZeriSchool('liureng');
		expect(sch.defaults()).toEqual({ ...host.liurengZeriFullDefaultOptions(), ...pickKeys(LIURENG_PAGE_SETTINGS.defaults(), LIURENG_PAGE_SCAN_KEYS) });
		// 课体逐盘相同;只差起课覆盖的记录里多写明了出厂的昼夜阳阴归属(单母)—— 旧稀疏缺省不写、引擎按同一出厂值起课
		const bodyOf = (p)=>{ const c = { ...p }; delete c.castOverride; return JSON.stringify(c); };
		SAMPLES.forEach(([d, t])=>{
			const a = computeLiurengScanPan(geo, sch.defaults(), d, t);
			const b = computeLiurengScanPan(geo, host.liurengZeriDefaultOptions(), d, t);
			expect(bodyOf(a)).toBe(bodyOf(b));
			expect({ ...(a.castOverride || {}), yinyangSystem: undefined }).toEqual({ ...(b.castOverride || {}), yinyangSystem: undefined });
		});
	});
	test('太乙:= 出厂完整缺省 + 出厂流派;逐盘与旧稀疏缺省相同', async ()=>{
		const host = require('../../components/zeri/TaiyiZeriMain');
		const { TAIYI_PAGE_SETTINGS } = require('../../components/taiyi/TaiYiMain');
		const { computeTaiyiScanPan } = require('../../divination/zeri/taiyiZeriScanEngine');
		const sch = await loadZeriSchool('taiyi');
		const school = TAIYI_PAGE_SETTINGS.defaults().school;
		expect(sch.defaults()).toEqual({ school, ...host.taiyiZeriFullDefaultOptions() });
		SAMPLES.forEach(([d, t])=>{
			expect(JSON.stringify(computeTaiyiScanPan(geo, sch.defaults(), d, t))).toBe(JSON.stringify(computeTaiyiScanPan(geo, { school, ...host.taiyiZeriDefaultOptions() }, d, t)));
		});
	});
	test('七政 / 印度:= 宿主出厂完整缺省(含旧手抄的那几键,值不变)', async ()=>{
		const qz = await loadZeriSchool('qizheng');
		expect(qz.defaults()).toEqual(require('../../components/zeri/QizhengZeriMain').qizhengZeriFullDefaultOptions());
		expect(qz.defaults()).toMatchObject({ su28Mode: 2, nodeType: 'mean', lilithType: 'mean' });
		const ind = await loadZeriSchool('india');
		expect(ind.defaults()).toEqual(require('../../components/zeri/IndiaZeriMain').indiaZeriFullDefaultOptions());
		expect(ind.defaults()).toMatchObject({ ayanamsa: 'lahiri', nodeType: 'mean' });
	});
});

describe('本次指定的工作台参数(options)', ()=>{
	test('八字:合法项叠在出厂口径上、改变扫描结果;回包写明用上的与没用上的', async ()=>{
		const base = await runTool('search_zeri', { school: 'bazi', start: '2026-03-01 22:00', end: '2026-03-02 02:00', place: '北京', conditions: { type: 'day_ganzhi', params: { values: ['乙'] } } }, ctx());
		const alt = await runTool('search_zeri', { school: 'bazi', start: '2026-03-01 22:00', end: '2026-03-02 02:00', place: '北京', conditions: { type: 'day_ganzhi', params: { values: ['乙'] } },
			options: { after23NewDay: 0, nope: 1, timeAlg: 7 } }, ctx());
		expect(base.ok && alt.ok).toBe(true);
		expect(alt.data.appliedOptions).toEqual({ after23NewDay: 0 });
		expect(alt.data.ignoredOptions.map((x)=>x.key).sort()).toEqual(['nope', 'timeAlg']);
		expect(alt.data.ignoredOptions.find((x)=>x.key === 'timeAlg').allowed).toEqual([0, 3, 1]);
		expect(alt.data.calibre).toContain('本次指定:换日=24点算第二天');
		expect(JSON.stringify(alt.data.intervals)).not.toBe(JSON.stringify(base.data.intervals));   // 23 点换日与 24 点换日,乙日的区间不同
		expect(base.data.appliedOptions).toBeUndefined();
	});
	test('紫微:紫微页的排盘口径可只对这一次指定(与紫微择日同一份字段表),回包口径随之写明', async ()=>{
		const r = await runTool('explain_zeri', { school: 'ziwei', time: '2026-03-01 10:00', place: '北京', conditions: { type: 'wuxing_ju', params: { values: ['2'] } }, options: { sanPan: 'ren', yearBoundary: 'lichun', huoling: 'bogus' } }, ctx());
		expect(r.ok).toBe(true);
		expect(r.data.appliedOptions).toEqual({ sanPan: 'ren', yearBoundary: 'lichun' });
		expect(r.data.ignoredOptions.map((x)=>x.key)).toEqual(['huoling']);
		expect(r.data.calibre).toContain('三盘');
		expect(r.data.calibre).toContain('定年界线');
	});
	test('八字:八字页的扫描口径(南半球月令 / 命宫起法 / 天医口径)也可只对这一次指定', async ()=>{
		const r = await runTool('search_zeri', { school: 'bazi', start: '2026-03-01', end: '2026-03-01', place: '北京', conditions: { type: 'day_ganzhi', params: { values: ['甲'] } }, options: { southMonth: 'chong' } }, ctx());
		expect(r.ok).toBe(true);
		expect(r.data.appliedOptions).toEqual({ southMonth: 'chong' });
		expect(r.data.calibre).toContain('南半球月令对冲');
	});
	test('奇门没有工作台参数:如实回报去哪改', async ()=>{
		const r = await runTool('explain_zeri', { school: 'qimen', time: '2026-03-01 10:00', place: '北京', conditions: { type: 'ju_yinyang', params: { value: 'yang' } }, options: { school: '飞盘' } }, ctx());
		expect(r.data && r.data.ignoredOptions ? r.data.ignoredOptions[0].reason : (r.message || '')).toMatch(/奇门页|条件/);
	});
	test('list_zeri_conditions 回工作台参数目录(键 / 出厂值 / 可选值)', async ()=>{
		const r = await runTool('list_zeri_conditions', { school: 'qizheng' }, ctx());
		expect(r.ok).toBe(true);
		const node = r.data.params.find((x)=>x.key === 'nodeMode');
		expect(node.default).toBe('northKetuSouthRahu');
		expect(node.options.map((x)=>x.value)).toEqual(['northKetuSouthRahu', 'northRahuSouthKetu']);
		const h = await runTool('list_zeri_conditions', { school: 'huangli' }, ctx());
		expect(h.data.params).toBeUndefined();
	});
});

describe('六壬择日参数目录含六壬页的扫描口径四项(方案交回 search_zeri 时不再进 ignoredOptions)', ()=>{
	it('分昼夜 / 涉害取舍 / 涉害起讫 / 始入课 都在', async ()=>{
		const { loadZeriParamFields } = require('../aiTools/zeriSchools');
		const keys = (await loadZeriParamFields('liureng')).map((f)=>f.key);
		['fenZhouYe', 'seHaiMethod', 'seHaiBoundary', 'shiRuKe'].forEach((k)=>expect(keys).toContain(k));
	});
});
