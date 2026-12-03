// 世俗盘无头复算(十类盘种,与世俗盘页同一套求根 / 取数 / 正文构建):按起课时间与地点定出起盘时刻,
// 正文交给世俗盘页同一个 buildAiSnapshot(页面类方法;页面按需拉取的段落经同一组页面方法现取,写进临时 state)。
// 起盘时刻怎么定:
//   入宫盘 = 起课时间所在年份(或指定年份)的指定节气入宫时刻;新满月 / 日月食 = 起课时间之前最近的一次(当令的那一次);
//   地区盘 = 预置 / 自定义地区的建置时刻与地点(不给地区 = 本盘时间地点即建置);行星周期 = 起课时间(木土纪元与周期表随页面口径现取);
//   恒星派入境 / 吠陀世运 = 指定年份(缺省起课那年)的恒星入境求根时刻;世运卜卦 = 起课时间本身(问主 = 公众 / 国家)。
// 宫制 / 黄道 / 规则集等口径:事盘存档里有的(盘壳 settings / extra)为准,没有的取世俗盘页保存值,挂载设置可单次覆盖;
// 恒星派与吠陀两类的黄道 / 宫制是盘种固定设计(与页面同)。
import { buildFieldObject } from './recordFields';
import { flattenMundaneStored } from '../techniqueMountSettings/divinationFields';
import { datePartOf, parseDateParts, formatSignedDate, civilJdnOfDateStr, civilDateStrOfJdn, toSlashDate, leadingYearOf } from '../dateStrSafe';
import { registerProcessCache } from '../processCacheRegistry';
import { mundaneCastTimeOf } from '../mundaneCastTime';

export const MUNDANE_HEADLESS_TYPES = ['ingress', 'newmoon', 'fullmoon', 'solecl', 'lunecl', 'region', 'cycles', 'solunar', 'vedicmundane', 'mundanehorary'];
export const MUNDANE_VEDIC_EVENTS = ['ingress_0', 'ingress_90', 'ingress_180', 'ingress_270'];
export const MUNDANE_INGRESS_TERMS = ['春分', '夏至', '秋分', '冬至'];
// 往前找事件的窗口(天):新满月一个朔望月内必有;日月食约半年一组,取一年半保证至少一次
const LOOKBACK_DAYS = { newmoon: 35, fullmoon: 35, solecl: 550, lunecl: 550 };

// 事件表取数的短时记忆:建档时「整形定事件时刻」与「冻结正文」各求一次同一窗口(日月食一次就是 550 天星历,单次超时 90 秒),
// 同一组请求 2 分钟内只取一次;取失败的不记(下次照取)
const EVENTS_MEMO_MS = 2 * 60 * 1000;
const EVENTS_MEMO_MAX = 8;
const eventsMemo = new Map();
// 同一组参数 2 分钟内只求一次(取失败 / 没取到的不记)。恒星派 / 吠陀入境求根同样走这里
function memoCall(tag, args, run, okOf){
	const key = `${tag}|${JSON.stringify(args)}`;
	const hit = eventsMemo.get(key);
	if(hit && Date.now() - hit.at < EVENTS_MEMO_MS){ return hit.promise; }
	const promise = Promise.resolve().then(run).then((res)=>{
		if(!okOf(res)){ eventsMemo.delete(key); }
		return res;
	}, (e)=>{ eventsMemo.delete(key); throw e; });
	eventsMemo.set(key, { at: Date.now(), promise });
	while(eventsMemo.size > EVENTS_MEMO_MAX){ eventsMemo.delete(eventsMemo.keys().next().value); }
	return promise;
}
// 记不记:请求成功且真取到了事件才记 —— 后端以业务错误回包(HTTP 200 + Result.err)时 fetchMundaneEvents 回空列表、不带 err,
// 照「成功」记下就是 2 分钟内重试都拿这份空结果(说了可重试、重试却注定失败)
export function mundaneEventsUsable(res){
	return !!res && !res.err && ['lunations', 'eclipses'].some((k)=>Array.isArray(res[k]) && res[k].length > 0);
}
function fetchMundaneEventsMemo(mp, opts){
	return memoCall('events', opts, ()=>mp.fetchMundaneEvents(opts), mundaneEventsUsable);
}
// 进程内结果缓存照登记处约定登记(审计仪器每次取样前清空,每一遍都真发一次请求;产品运行期从不清)
registerProcessCache('mundane.eventsAndIngress', ()=>eventsMemo.clear());
export function __resetMundaneEventsMemoForTests(){ eventsMemo.clear(); }

function shiftDate(dateStr, days){
	const j = civilJdnOfDateStr(dateStr);
	return Number.isFinite(j) ? civilDateStrOfJdn(j + days) : dateStr;
}

// 在 [startDate, endDate] 里找 ≤ 截止时刻的最后一次事件
export function pickLatestEvent(events, cutoff){
	const list = (events || []).filter((e)=>e && e.localTime && e.localTime <= cutoff);
	return list.length ? list[list.length - 1] : null;
}

// 起课时间 → 'YYYY-MM-DD HH:mm:ss'(起盘时刻串)
function cutoffOf(divTime){
	const s = `${divTime || ''}`.replace(/\//g, '-').trim();
	return /\d{1,2}:\d{2}/.test(s) ? (s.split(' ').length > 1 && s.split(' ')[1].length === 5 ? `${s}:00` : s) : `${s} 12:00:00`;
}

// 年份类参数:给了整数用它,空 / 非数用缺省
function yearOr(v, dflt){
	return (v !== undefined && v !== null && `${v}` !== '' && Number.isFinite(Number(v))) ? Math.trunc(Number(v)) : dflt;
}

// 页面方法的临时宿主:setState 直接并进 state(页面按需拉取的方法照原样跑,结果留在这里供 buildAiSnapshot 读)
function makeHost(state){
	const host = { state: { ...(state || {}) } };
	host.setState = (patch, cb)=>{ Object.assign(host.state, typeof patch === 'function' ? patch(host.state) : (patch || {})); if(typeof cb === 'function'){ cb(); } };
	return host;
}
const asFields = (geo)=>({ zone: { value: geo.zone }, lat: { value: geo.lat }, lon: { value: geo.lon }, gpsLat: { value: geo.gpsLat }, gpsLon: { value: geo.gpsLon } });

// 起盘时刻怎么定(见文件头)+ 页面 extra(入宫时刻 / 所选时刻 / 地区名…)+ 起盘地点:挂载重算与 AI 建档共用 ——
// AI 建世俗盘事盘时按同一取法把事件时刻写进起课时间(与世俗盘页「存为事盘」同形),页面打开即同一张盘。取不到 = null
export async function resolveMundaneMoment(record, payload){
	// 存档层(盘壳 extra:世俗盘页存为事盘、AI 按页面形状建档同形)打底,顶层齿轮键覆盖 —— 与齿轮基线同一份展平(flattenMundaneStored)
	const p0 = payload || {};
	const p = { ...p0, ...flattenMundaneStored(p0) };
	const ex = p0.extra && typeof p0.extra === 'object' ? p0.extra : {};
	const st = p0.settings && typeof p0.settings === 'object' ? p0.settings : {};
	const has = (v)=>v !== undefined && v !== null && v !== '';
	const r = record || {};
	const type = MUNDANE_HEADLESS_TYPES.indexOf(p.mundaneType) >= 0 ? p.mundaneType : 'ingress';
	// 问事时刻:AI 建档把起课时间换成事件时刻时,原问事那一刻另存在 extra.castTime(连同它替换掉的事件时刻 castTimeFor)——
	// 齿轮里「空 = 问事那年 / 问事之前最近一次」这些缺省都按它算(此前按换过的事件时刻算:地区盘推运目标年成了建置那年、盘龄 0;
	// 新月盘改满月盘取的是新月之前那次满月)。记录里的起课时间之后改过(不再是 castTimeFor 那一刻)、页面载 AI 案后存成别的时刻、
	// 或没有这一对(页面存的、早先的档)= 问事时刻就是记录里的起课时间(mundaneCastTimeOf 判)
	const recDivTime = `${r.divTime || r.birth || ''}`.trim();
	const castTime = mundaneCastTimeOf(ex, recDivTime);
	const divTime = castTime || recDivTime;
	const dateStr = datePartOf(divTime).replace(/\//g, '-');
	const dp = parseDateParts(dateStr);
	if(!dp){ return null; }
	const [{ default: MundaneMain, MUNDANE_PAGE_SETTINGS }, mp, bridge, regionMod, solunarMod, vedicMod, horaryMod] = await Promise.all([
		import(/* webpackChunkName: "mundane-headless" */ '../../components/mundane/MundaneMain'),
		import('../../divination/mundane/momentPipeline'),
		import('../preciseCalcBridge'),
		import('../../divination/data/regionCharts'),
		import('../../divination/mundane/solunar'),
		import('../../divination/mundane/vedicMundane'),
		import('../../divination/mundane/mundaneHorary'),
	]);
	const mod = {
		allRegions: regionMod.allRegions, regionCandidates: regionMod.regionCandidates,
		solveSiderealIngress: solunarMod.solveSiderealIngress, SOLUNAR_TYPE_KEYS: solunarMod.SOLUNAR_TYPES.map((x)=>x.key),
		solveVedicSolarIngress: vedicMod.solveVedicSolarIngress,
		MUNDANE_HORARY_KIND_KEYS: horaryMod.MUNDANE_HORARY_KINDS.map((x)=>x.key),
	};
	// 页面口径:存档里有的(事盘存下的当时口径)为准,没有的取世俗盘页保存值
	const saved = MUNDANE_PAGE_SETTINGS.load();
	const page = { ...saved };
	['mundaneOrbScheme', 'mundaneIngressRule', 'solunarWeights', 'solunarOrb', 'vedicDashaYearLen'].forEach((k)=>{ if(has(ex[k])){ page[k] = ex[k]; } });
	['hsys', 'zodiacal', 'siderealAyanamsa'].forEach((k)=>{ if(st[k] !== undefined && st[k] !== null){ page[k] = st[k]; } });
	const fields = buildFieldObject(r);
	const fv = (k, d)=>(fields[k] && fields[k].value !== undefined && fields[k].value !== null ? fields[k].value : d);
	const zone = fv('zone', r.zone || '+08:00');
	const geo = { zone, lat: fv('lat', r.lat || '0n00'), lon: fv('lon', r.lon || '0e00'), gpsLat: fv('gpsLat', 0), gpsLon: fv('gpsLon', 0) };
	const extra = {
		mundaneType: type,
		mundaneRuleset: p.mundaneRuleset || page.mundaneRuleset,
		mundaneOrbScheme: p.mundaneOrbScheme || page.mundaneOrbScheme,
		mundaneIngressRule: p.mundaneIngressRule || page.mundaneIngressRule,
	};
	let moment = '';
	let chartGeo = geo;
	let host = makeHost({});
	const baseChartOpts = { hsys: page.hsys !== undefined ? page.hsys : 0, zodiacal: page.zodiacal !== undefined ? page.zodiacal : 0, siderealAyanamsa: page.siderealAyanamsa || '' };
	if(type === 'ingress'){
		const year = yearOr(p.ingressYear, dp.year);
		const term = MUNDANE_INGRESS_TERMS.indexOf(p.ingressTerm) >= 0 ? p.ingressTerm : '春分';
		// 与世俗盘页「排入宫盘」同一请求(入宫时刻只看经度与时区)
		const seed = await bridge.fetchPreciseJieqiSeed({ year: String(year), ad: 1, zone, lon: geo.lon, lat: '23n26', gpsLat: 23.43, gpsLon: geo.gpsLon, timeAlg: 0, jieqis: [term] });
		const hit = seed && seed[term];
		if(!hit || !hit.time){ return null; }
		moment = hit.time;
		Object.assign(extra, { ingressTerm: term, ingressYear: year, ingressMoment: moment });
	}else if(type === 'newmoon' || type === 'fullmoon' || type === 'solecl' || type === 'lunecl'){
		const back = LOOKBACK_DAYS[type];
		const isEcl = type === 'solecl' || type === 'lunecl';
		const res = await fetchMundaneEventsMemo(mp, { ...geo, startDate: shiftDate(formatSignedDate(dp.year, dp.month, dp.day), -back), endDate: formatSignedDate(dp.year, dp.month, dp.day), kinds: [isEcl ? 'eclipses' : 'lunations'] });
		const cutoff = divTime.replace(/\//g, '-');
		const pool = isEcl
			? (res.eclipses || []).filter((e)=>e.kind === (type === 'solecl' ? 'solar' : 'lunar'))
			: (res.lunations || []).filter((e)=>`${e.phase || ''}`.toLowerCase().indexOf(type === 'newmoon' ? 'new' : 'full') >= 0);
		const ev = pickLatestEvent(pool, cutoff);
		if(!ev){ return null; }
		moment = ev.localTime;
		extra.selectedMoment = moment;
		if(isEcl){ extra.eclipseTypeText = ev.eclipseType || ''; }
	}else if(type === 'region'){
		// 地区盘:给了地区键 = 该地区的建置时刻与地点(多候选取指定的,缺省首候选);没给 = 本盘时间地点即建置
		const regions = mod.allRegions();
		const rec = p.regionKey ? regions[p.regionKey] : null;
		if(p.regionKey && !rec){ return null; }
		if(rec){
			const cands = mod.regionCandidates(p.regionKey);
			const cand = cands ? (cands.find((c)=>c.key === p.regionCandidate) || cands[0]) : null;
			moment = `${rec.date} ${(cand && cand.time) || rec.time || '12:00:00'}`;
			chartGeo = { zone: rec.zone || '+00:00', lat: rec.lat, lon: rec.lon, gpsLat: rec.gpsLat, gpsLon: rec.gpsLon, pos: rec.cn };
			Object.assign(extra, { regionKey: p.regionKey, regionCn: rec.cn + (cand ? ` · ${cand.label}` : ''), regionFoundingYear: leadingYearOf(rec.date) || null });
		}else{
			moment = cutoffOf(divTime);
			Object.assign(extra, { regionKey: null, regionCn: (r.name || r.title) ? `${r.name || r.title}(本盘时间地点为建置)` : '本盘时间地点为建置', regionFoundingYear: dp.year });
		}
		// 推运目标年:指定的优先;给了地区 = 起课那年,本盘即建置 = 今年(与页面缺省同)。
		// 页面存的地区盘事盘起课时间就是建置时刻(没有另存的起课时刻):那一刻的「起课那年」= 建置年、盘龄 0 —— 这时按页面缺省取今年
		const atFounding = rec && !castTime && cutoffOf(recDivTime).slice(0, 16) === cutoffOf(moment).slice(0, 16);
		host = makeHost({ progTargetYear: yearOr(p.regionTargetYear, rec && !atFounding ? dp.year : new Date().getFullYear()) });
	}else if(type === 'cycles' || type === 'mundanehorary'){
		moment = cutoffOf(divTime);
		if(type === 'mundanehorary'){ extra.mhKind = mod.MUNDANE_HORARY_KIND_KEYS.indexOf(p.mhKind) >= 0 ? p.mhKind : 'war'; }
	}else if(type === 'solunar'){
		const typeKey = mod.SOLUNAR_TYPE_KEYS.indexOf(p.solunarType) >= 0 ? p.solunarType : 'capsolar';
		const year = yearOr(p.ingressYear, dp.year);
		const res = await memoCall('solunar', [typeKey, year, geo], ()=>mod.solveSiderealIngress(typeKey, year, geo), (x)=>!!(x && x.moment));
		if(!res || !res.moment){ return null; }
		moment = res.moment;
		Object.assign(extra, { solunarType: typeKey, solunarYear: year, solunarWeights: page.solunarWeights, solunarOrb: page.solunarOrb });
		Object.assign(baseChartOpts, { zodiacal: 1, siderealAyanamsa: 'fagan_bradley', hsys: 10, tradition: 0 });
	}else if(type === 'vedicmundane'){
		const ev = MUNDANE_VEDIC_EVENTS.indexOf(p.vedicEvent) >= 0 ? p.vedicEvent : 'ingress_0';
		const year = yearOr(p.ingressYear, dp.year);
		const res = await memoCall('vedic', [ev, year, geo], ()=>mod.solveVedicSolarIngress(ev, year, geo), (x)=>!!(x && x.moment));
		if(!res || !res.moment){ return null; }
		moment = res.moment;
		Object.assign(extra, { vedicYear: year, vedicDashaYearLen: page.vedicDashaYearLen });
		Object.assign(baseChartOpts, { zodiacal: 1, siderealAyanamsa: 'lahiri', hsys: 0, tradition: 0 });
		host = makeHost({ vedicMoment: moment });
		// 年之九主:与页面「九主」页签同一方法
		try{ await MundaneMain.prototype.computeVedicNavanayaka.call(host, extra, asFields(geo)); }catch(e){ /* 取不到只少这一段 */ }
	}
	if(!moment){ return null; }
	return { type, moment, extra, chartGeo, geo, host, baseChartOpts, r, mp, MundaneMain };
}

export async function buildMundaneSnapshotForRecord(record, payload){
	const c = await resolveMundaneMoment(record, payload);
	if(!c){ return ''; }
	const { type, moment, extra, chartGeo, geo, baseChartOpts, r, mp, MundaneMain } = c;
	let { host } = c;
	let chart = null;
	chart = await mp.chartAtMoment(moment, { ...chartGeo, ...baseChartOpts });
	if(!chart){ return ''; }
	if(type === 'cycles'){
		// 木土纪元(页面进页即算的缺省年段)与周期表(存案前补取的同一方法)
		host = makeHost({ gcStart: 1300, gcEnd: 2200, gcPair: 'jupiter-saturn', gcAspect: 0, gcMode: 'ages', gcResults: null });
		try{ await MundaneMain.prototype.computeGreatConj.call(host); }catch(e){ /* 取不到只少这一段 */ }
		try{ await MundaneMain.prototype.ensureCycleTableText.call(host, chart, extra); }catch(e){ /* 同上 */ }
	}
	// 快照里的起盘时刻 / 地点 = 事件时刻 / 起盘地点
	const [d, t] = `${moment}`.split(' ');
	const evFields = buildFieldObject({ ...r, birth: `${toSlashDate(d)} ${t || '12:00:00'}`, divTime: undefined, ...(chartGeo !== geo ? chartGeo : {}) });
	try{
		return `${MundaneMain.prototype.buildAiSnapshot.call(host, chart, evFields, extra) || ''}`.trim();
	}catch(e){
		return '';
	}
}
