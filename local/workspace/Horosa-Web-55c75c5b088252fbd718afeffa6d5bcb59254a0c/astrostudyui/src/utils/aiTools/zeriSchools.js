// AI 助手·各流派择日搜索的适配表:黄历 / 八字 / 紫微 / 六壬 / 太乙 / 奇门(本机算)+ 七政 / 印度(本机服务算)。
// 与各择日页同一条件注册表、同一编译、同一扫描引擎;盘面口径 = 各择日宿主同一构参(工作台出厂参数;紫微读你的紫微设置、八字读八字页的南半球月令 / 命宫起法,与内嵌页同源;页面与本表共用同一函数),
// 用事人本命(可选)用各页自己的 resolveNatal 解析;后端两家与择日页同一按月切段编排。只读、不写任何记录。
// 奇门择日的盘面口径 = 内嵌奇门页的整套排盘设置(你在奇门页亲手设的,没存过 = 出厂值;与择日工作台首开播种同一口径)。
// 三式择日:每个时刻只排条件涉及的那几家(六壬 / 奇门 / 太乙),跨度上限比单家小。
import { defaultAfter23NewDay, defaultLateZiHourUseNextDay } from '../dayBoundary';
import { indiaNatalPayload } from '../../divination/zeri/indiaZeriNatal';
import { wallTextToMs, msToWallText } from '../../divination/zeri/hourlyScanEngine';

export const ZERI_SCHOOLS = ['huangli', 'bazi', 'ziwei', 'liureng', 'taiyi', 'qimen', 'sanshi', 'qizheng', 'india'];
export const ZERI_UNSUPPORTED = {};
// AI 一次搜索的跨度上限(天):逐时扫描的本机引擎压到一年内(外部调用有时间预算),逐日的黄历与后端两家同择日页
export const ZERI_AI_MAX_SPAN_DAYS = { huangli: 1830, bazi: 366, ziwei: 366, liureng: 366, taiyi: 366, qimen: 366, sanshi: 184, qizheng: 1830, india: 1830 };

function natalFromBirth(birth, zone, gender){
	const m = /^(-?\d{1,4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?/.exec(`${birth || ''}`.trim());
	if(!m){ return null; }
	return { date: m[1], time: `${m[2]}:${m[3] || '00'}`, zone: zone || '+08:00', gender: gender === 0 ? 0 : 1 };
}

const SPECS = {
	huangli: {
		label: '黄历择日', granularity: 'day', where: false, natal: false,
		async load(){
			const [ct, eng] = await Promise.all([import('../../divination/zeri/huangliZeriConditionTypes'), import('../../divination/zeri/huangliZeriScanEngine')]);
			return { registry: ct.HUANGLI_CONDITION_TYPES, compile: ct.compileHuangliTree, scan: eng.scanHuangli, explain: eng.explainHuangliAt, defaults: ()=>({}) };
		},
	},
	bazi: {
		label: '八字择日', granularity: 'hour', where: true, natal: true,
		async load(){
			const [ct, eng, host, opt, cal] = await Promise.all([import('../../divination/zeri/baziZeriConditionTypes'), import('../../divination/zeri/baziZeriScanEngine'), import('../../components/zeri/BaziZeriMain'), import('../baziStoredOpt'), import('../../divination/zeri/zeriPageCalibre')]);
			// 与八字择日宿主同一扫描口径:工作台出厂参数 + 八字页保存的南半球月令 / 命宫起法 / 天医口径(内嵌八字页起盘就读这一份)
			const pageOpts = ()=>{ const o = {}; cal.BAZI_PAGE_SCAN_KEYS.forEach((k)=>{ o[k] = opt.storedBaziOptValue(k) || cal.BAZI_PAGE_FACTORY[k]; }); return o; };
			const calibreOf = (o)=>{ const d = cal.BAZI_PAGE_SCAN_KEYS.filter((k)=>o[k] !== cal.BAZI_PAGE_FACTORY[k]); return d.length ? `工作台出厂参数;八字页设置:${d.map((k)=>({ southMonth: '南半球月令对冲', minggongMethod: '命宫子平数法', tianyiSchool: '天医子平口径' })[k] || k).join(' · ')}` : '工作台出厂参数;八字页设置全缺省'; };
			return { registry: ct.BAZI_CONDITION_TYPES, compile: ct.compileBaziTree, scan: eng.scanBazi, explain: eng.explainBaziAt, resolveNatal: host.resolveNatal, defaults: ()=>({ ...host.baziZeriFullDefaultOptions(), ...pageOpts() }), calibreOf };
		},
	},
	ziwei: {
		label: '紫微择日', granularity: 'hour', where: true, natal: true,
		async load(){
			const [ct, eng, host, zs, zo] = await Promise.all([import('../../divination/zeri/ziweiZeriConditionTypes'), import('../../divination/zeri/ziweiZeriScanEngine'), import('../../components/zeri/ZiweiZeriMain'), import('../ziweiRecordSettings'), import('../../components/ziwei/ziweiOptions')]);
			// 与紫微择日宿主同一构参(ziweiZeriScanOptions):工作台出厂参数 + 你的紫微设置(无头没有内嵌页,读本机偏好 = 紫微页读的那一份)
			const engine = ()=>eng.ziweiEngineFromSettings(zs.currentZiweiSettings());
			return {
				registry: ct.ZIWEI_CONDITION_TYPES, compile: ct.compileZiweiTree, scan: eng.scanZiwei, explain: eng.explainZiweiAt,
				// 本命与扫描用同一份口径:这一次给了工作台参数(年界 / 闰月 / 晚子时…)就按合并后的那一份排本命(与紫微择日页上两者恒同源一致)
				natalUsesOptions: true,
				// 显式给了安星农历(扫描照它走)就本命也照它,不按晚子时重推 —— 本命与扫描同一份口径
				resolveNatal: (n, o)=>{
					const natalOpts = eng.ziweiPageScanOptions(o ? { ...engine(), ...o } : engine());
					if(o && o.ziweiLunarBasis){ natalOpts.ziweiLunarBasis = o.ziweiLunarBasis; }
					return host.resolveNatal(n, natalOpts);
				},
				// 只改了晚子时、没给安命农历日口径:按页面同一条规则(ziweiPageScanOptions)从晚子时推出来,不留着页面原值
				afterOptions: (o, applied)=>((applied && 'lateZi' in applied && !('ziweiLunarBasis' in applied)) ? { ...o, ziweiLunarBasis: zo.lunarBasisFromLateZi(o.lateZi) } : o),
				defaults: ()=>host.ziweiZeriScanOptions(host.ziweiZeriFullDefaultOptions(), engine()),
				calibreOf: (o)=>`工作台出厂参数;${zo.ziweiZeriCalibreText(o)}`,
			};
		},
	},
	liureng: {
		label: '六壬择日', granularity: 'hour', where: true, natal: true,
		async load(){
			const [ct, eng, host, layout, cal] = await Promise.all([import('../../divination/zeri/liurengZeriConditionTypes'), import('../../divination/zeri/liurengZeriScanEngine'), import('../../components/zeri/LiurengZeriMain'), import('../../components/lrzhan/main/castLayout'), import('../../divination/zeri/zeriPageCalibre')]);
			// 与六壬择日宿主同一构参:工作台出厂完整缺省(单源)+ 内嵌六壬页的页面口径键(择日内嵌页恒从出厂值起,不读保存值)
			const pageOpts = ()=>cal.pickKeys(layout.LIURENG_PAGE_SETTINGS.defaults(), cal.LIURENG_PAGE_SCAN_KEYS);
			return { registry: ct.LIURENG_CONDITION_TYPES, compile: ct.compileLiurengTree, scan: eng.scanLiureng, explain: eng.explainLiurengAt, resolveNatal: host.resolveNatal, defaults: ()=>({ ...host.liurengZeriFullDefaultOptions(), ...pageOpts() }) };
		},
	},
	taiyi: {
		label: '太乙择日', granularity: 'hour', where: true, natal: false,
		async load(){
			const [ct, eng, host, page] = await Promise.all([import('../../divination/zeri/taiyiZeriConditionTypes'), import('../../divination/zeri/taiyiZeriScanEngine'), import('../../components/zeri/TaiyiZeriMain'), import('../../components/taiyi/TaiYiMain')]);
			// 择日内嵌的太乙页恒从出厂缺省起(扫描口径钉死,不读保存值)→ 流派取出厂缺省,与择日页同
			const school = (page.TAIYI_PAGE_SETTINGS && page.TAIYI_PAGE_SETTINGS.defaults().school) || undefined;
			return { registry: ct.TAIYI_CONDITION_TYPES, compile: ct.compileTaiyiTree, scan: eng.scanTaiyi, explain: eng.explainTaiyiAt, defaults: ()=>({ ...(school ? { school: { ...school } } : {}), ...host.taiyiZeriFullDefaultOptions() }) };
		},
	},
	qimen: {
		label: '奇门择日', granularity: 'hour', where: true, natal: false,
		async load(){
			const [ct, eng, page] = await Promise.all([import('../../divination/zeri/qimenConditionTypes'), import('../../divination/zeri/qimenScanEngine'), import('../../components/dunjia/DunJiaMain')]);
			return { registry: ct.QIMEN_CONDITION_TYPES, compile: ct.compileQimenTree, scan: eng.scanQimen, explain: eng.explainQimenAt, defaults: page.dunjiaZeriOptions };
		},
	},
	sanshi: {
		label: '三式择日', granularity: 'hour', where: true, natal: true,
		async load(){
			const [ct, eng, host] = await Promise.all([import('../../divination/zeri/sanshiZeriConditionTypes'), import('../../divination/zeri/sanshiZeriScanEngine'), import('../../components/zeri/SanshiZeriMain')]);
			// 条件可跨三家混排(lr_ / qm_ / ty_ 前缀);本命只给六壬家的本命类条件用
			return { registry: ct.SANSHI_CONDITION_TYPES, compile: ct.compileSanshiTree, scan: eng.scanSanshi, explain: eng.explainSanshiAt, resolveNatal: host.resolveNatal, defaults: ()=>host.sanshiZeriHeadlessScanOptions(), calibreOf: ()=>'工作台出厂参数;三式页出厂口径' };
		},
	},
	qizheng: {
		label: '七政择日', granularity: 'remote', where: true, natal: false,
		async load(){
			const [ct, svc, host] = await Promise.all([import('../../divination/zeri/qizhengZeriConditionTypes'), import('../../services/electionScan'), import('../../components/zeri/QizhengZeriMain')]);
			// 工作台出厂完整缺省与七政择日宿主同一单源(此前手抄三键)
			return { registry: ct.QIZHENG_CONDITION_TYPES, compile: ct.compileQizhengTree, fetchScan: svc.fetchQizhengElectionScan, fetchExplain: svc.fetchQizhengElectionExplain, defaults: ()=>host.qizhengZeriFullDefaultOptions() };
		},
	},
	india: {
		label: '印度择日', granularity: 'remote', where: true, natal: 'moon',
		async load(){
			const [ct, svc, host] = await Promise.all([import('../../divination/zeri/indiaZeriConditionTypes'), import('../../services/electionScan'), import('../../components/zeri/IndiaZeriMain')]);
			// 工作台出厂完整缺省与印度择日宿主同一单源(此前手抄两键)
			return { registry: ct.INDIA_CONDITION_TYPES, compile: ct.compileIndiaTree, fetchScan: svc.fetchIndiaElectionScan, fetchExplain: svc.fetchIndiaElectionExplain, defaults: ()=>host.indiaZeriFullDefaultOptions() };
		},
	},
};

export function zeriSchoolMeta(school){
	const s = SPECS[school];
	return s ? { school, label: s.label, granularity: s.granularity, needsPlace: s.where, natal: s.natal, maxSpanDays: ZERI_AI_MAX_SPAN_DAYS[school] } : null;
}

const cache = new Map();
export async function loadZeriSchool(school){
	if(!SPECS[school]){ return null; }
	if(cache.has(school)){ return cache.get(school); }
	const impl = await SPECS[school].load();
	const out = { ...zeriSchoolMeta(school), ...impl };
	cache.set(school, out);
	return out;
}

// 本命:命盘档案 → 各页 resolveNatal 的入参;解析失败 = null(调用方报码)
export function natalArgsOfRecord(rec){
	if(!rec){ return null; }
	const g = rec.gender === 0 || rec.gender === '0' ? 0 : 1;
	return natalFromBirth(rec.birth, rec.zone, g);
}
export { natalFromBirth };

// 后端两家:与择日页同一请求体(时刻串带秒、地点、口径)+ 印度的本命月宿 / 月座
export function remotePayloadOf(school, cfg, geo, options, compiled, indiaNatal){
	const base = {
		startDate: cfg.startDate, startTime: `${cfg.startTime || '00:00'}:00`, endDate: cfg.endDate, endTime: `${cfg.endTime || '23:59'}:59`,
		zone: geo.zone || '+08:00', gpsLat: geo.gpsLat, gpsLon: geo.gpsLon, ...options, conditions: compiled,
	};
	if(school === 'india' && indiaNatal){
		const natal = indiaNatalPayload(indiaNatal.moonNak, indiaNatal.moonSign);   // 与择日页同一出处(月座后端 0..11)
		if(natal){ base.natal = natal; }
	}
	return base;
}

// 后端区间 → 与本机引擎同形的行(pickEnd = 末尾内缩一分钟;按扫描时区墙钟手算分钟数,不经本机时区)
export function normalizeRemoteRows(intervals){
	// 墙钟轴与本机扫描引擎同一单源(民用历:0–99 年不当 19xx、1582 以前儒略历;年补足 4 位)
	const wallMs = (s)=>wallTextToMs(`${s}`.replace('T', ' '));
	const fmt = (ms)=>msToWallText(ms);
	return (intervals || []).map((iv)=>{
		const sMs = wallMs(iv.start);
		const eMs = wallMs(iv.end);
		const ok = Number.isFinite(sMs) && Number.isFinite(eMs);
		return { start: iv.start, end: iv.end, pick: iv.pick, pickEnd: ok && eMs - sMs > 60000 ? fmt(eMs - 60000) : iv.pick, durationMin: ok ? Math.max(1, Math.round((eMs - sMs) / 60000)) : 1 };
	});
}

// ── 工作台扫描参数(与各择日页工作台同一份字段描述:八字 / 六壬 / 太乙 / 三式 / 七政 / 印度)──
// 黄历没有工作台参数;奇门择日的口径就是奇门页的整套排盘设置(set_settings facet=page page=dunjia 改)。八字 / 紫微另收各自技法页的扫描口径键,只对这一次。
const PARAM_FIELD_LOADERS = {
	// 八字:工作台五项 + 八字页的扫描口径三项(南半球月令 / 命宫起法 / 天医口径;字段与可选值取八字挂载设置同一份描述)
	bazi: ()=>Promise.all([import('../../components/zeri/BaziZeriWorkbench'), import('../techniqueMountSettings/schema'), import('../../divination/zeri/zeriPageCalibre')]).then(([wb, sc, cal])=>()=>{
		const page = ((sc.TECHNIQUE_SETTINGS_SCHEMA.bazi || {}).fields || []).filter((f)=>cal.BAZI_PAGE_SCAN_KEYS.indexOf(f.name) >= 0)
			.map((f)=>({ key: f.name, label: f.label, dv: f.default, options: (f.options || []).map((o)=>({ value: o.value, label: o.label })) }));
		return [...wb.baziWorkbenchParamFields(), ...page];
	}),
	// 紫微:扫描口径全集(工作台的性别 / 时间算法 + 紫微页的排盘口径;与紫微择日同一份字段表)
	ziwei: ()=>import('../../components/ziwei/ziweiOptions').then((m)=>()=>[...m.ZIWEI_ZERI_SCAN_FIELDS, ...m.ZERI_EXTRA_CALIBRE_FIELDS]),
	// 六壬:工作台三项 + 六壬页的扫描口径四项(分昼夜 / 涉害取舍 / 涉害起讫 / 始入课;扫描起课同读,择日页存方案也带着;
	// 字段与可选值取六壬挂载设置同一份描述)。此前只认工作台三项,方案交回时这四项进 ignoredOptions、扫描按出厂口径跑
	liureng: ()=>Promise.all([import('../../components/zeri/LiurengZeriWorkbench'), import('../techniqueMountSettings/schema'), import('../../divination/zeri/zeriPageCalibre')]).then(([wb, sc, cal])=>()=>{
		const page = ((sc.TECHNIQUE_SETTINGS_SCHEMA.liureng || {}).fields || []).filter((f)=>cal.LIURENG_PAGE_SCAN_KEYS.indexOf(f.name) >= 0)
			.map((f)=>({ key: f.name, label: f.label, dv: f.default, options: (f.options || []).map((o)=>({ value: o.value, label: o.label })) }));
		return [...wb.liurengWorkbenchParamFields(), ...page];
	}),
	taiyi: ()=>import('../../components/zeri/TaiyiZeriWorkbench').then((m)=>m.taiyiWorkbenchParamFields),
	sanshi: ()=>import('../../components/zeri/SanshiZeriWorkbench').then((m)=>m.sanshiWorkbenchParamFields),
	qizheng: ()=>import('../../components/zeri/QizhengZeriWorkbench').then((m)=>m.qizhengWorkbenchParamFields),
	india: ()=>import('../../components/zeri/IndiaZeriWorkbench').then((m)=>m.indiaWorkbenchParamFields),
};
export const ZERI_PARAM_SCHOOLS = Object.keys(PARAM_FIELD_LOADERS);
export async function loadZeriParamFields(school){
	const ld = PARAM_FIELD_LOADERS[school];
	if(!ld){ return null; }
	const fn = await ld();
	return typeof fn === 'function' ? (fn() || []) : [];
}

// 某一字段在给定口径下的可选值(静态 options,或随别的项变的 optionsFor);输入框字段 = null
function fieldChoices(f, opts){
	if(f.kind === 'input'){ return null; }
	const list = typeof f.optionsFor === 'function' ? f.optionsFor(opts || {}) : f.options;
	return Array.isArray(list) ? list.filter((x)=>x && x.value !== undefined) : [];
}

// 工作台参数目录(给外部 AI 看:键、名、出厂值、可选值、何时才起作用)
export function zeriParamCatalog(fields, defaults){
	const d = defaults || {};
	return (fields || []).filter((f)=>f && f.key).map((f)=>{
		const choices = fieldChoices(f, d);
		const row = { key: f.key, label: f.label || f.key, default: d[f.key] !== undefined ? d[f.key] : f.dv };
		if(choices){ row.options = choices.map((x)=>({ value: x.value, label: x.label })); }else{ row.input = true; }
		if(typeof f.optionsFor === 'function'){ row.note = '可选值随其它项变(按给的组合校验)'; }
		if(typeof f.when === 'function' || typeof f.disabled === 'function'){ row.note = `${row.note ? `${row.note};` : ''}只在相关项取特定值时起作用`; }
		return row;
	});
}

// 把 AI 给的工作台参数叠在出厂口径上:逐项按工作台同一份字段校验(键要认得、值要在可选值里;随别的项变的按叠好的组合判),
// 合法的进口径、其余逐项写明原因与可选值。返回 { options, applied, ignored }
export function applyZeriOptions(fields, base, given){
	const out = { ...(base || {}) };
	const applied = {};
	const ignored = [];
	const byKey = {};
	(fields || []).forEach((f)=>{ if(f && f.key){ byKey[f.key] = f; } });
	const g = given && typeof given === 'object' && !Array.isArray(given) ? given : {};
	const keys = Object.keys(g);
	// 先放静态可选值的项,再放随别的项变的(它们的合法值看前者)
	keys.sort((a, b)=>(byKey[a] && typeof byKey[a].optionsFor === 'function' ? 1 : 0) - (byKey[b] && typeof byKey[b].optionsFor === 'function' ? 1 : 0));
	keys.forEach((k)=>{
		const f = byKey[k];
		const v = g[k];
		if(!f){ ignored.push({ key: k, reason: '这一流派的工作台没有这一项', allowed: Object.keys(byKey) }); return; }
		const choices = fieldChoices(f, { ...out, [k]: v });
		if(choices === null){
			if(typeof v === 'string' || typeof v === 'number'){ out[k] = typeof v === 'string' ? v.slice(0, 40) : v; applied[k] = out[k]; }
			else{ ignored.push({ key: k, reason: '要给字符串或数字' }); }
			return;
		}
		const hit = choices.find((x)=>x.value === v || `${x.value}` === `${v}`);
		if(!hit){ ignored.push({ key: k, reason: '不是可选值', allowed: choices.map((x)=>x.value) }); return; }
		out[k] = hit.value;
		applied[k] = hit.value;
	});
	// 给了却在这一组合下不起作用的(只在别的项取特定值时生效)如实标出,值照收
	Object.keys(applied).forEach((k)=>{
		const f = byKey[k];
		const off = (typeof f.when === 'function' && !f.when(out)) || (typeof f.disabled === 'function' && f.disabled(out));
		if(off){ ignored.push({ key: k, reason: '已收下,但在这一组合下不起作用(与择日页置灰同一判据)' }); }
	});
	return { options: out, applied, ignored };
}

// 口径说明里写上 AI 指定的那几项(名 = 值名)
export function zeriOptionsCalibre(fields, applied){
	const byKey = {};
	(fields || []).forEach((f)=>{ if(f && f.key){ byKey[f.key] = f; } });
	const parts = Object.keys(applied || {}).map((k)=>{
		const f = byKey[k] || {};
		const choices = fieldChoices(f, applied) || [];
		const hit = choices.find((x)=>`${x.value}` === `${applied[k]}`);
		return `${f.label || k}=${hit ? hit.label : applied[k]}`;
	});
	return parts.length ? `本次指定:${parts.join('、')}` : '';
}
