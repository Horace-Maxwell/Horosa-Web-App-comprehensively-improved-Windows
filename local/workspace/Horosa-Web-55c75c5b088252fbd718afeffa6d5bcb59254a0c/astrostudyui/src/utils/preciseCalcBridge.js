import request from './request';
import { responseCacheable } from './resultEnvelope';
import { ServerRoot, ResultKey } from './constants';
import {
	getNongliLocalCache,
	setNongliLocalCache,
	getJieqiYearLocalCache,
	setJieqiYearLocalCache,
	getJieqiSeedLocalCache,
	setJieqiSeedLocalCache,
} from './localCalcCache';
import { buildLocalBaziResult } from './baziLunarLocal';
import { buildLocalJieqiYearSeed, getDayGanZhi } from './localNongliAdapter';
import { neighborPrefetchEnabled } from './perfFlags';
import { registerProcessCache } from './processCacheRegistry';
import { dateKeyOfStr, parseDateParts } from './dateStrSafe';
import { normalizeZone } from './zoneText';

const NONG_LI_KEYS = ['date', 'time', 'zone', 'lon', 'lat', 'gpsLat', 'gpsLon', 'ad', 'gender', 'after23NewDay', 'lateZiHourUseNextDay', 'timeAlg'];
const JIE_QI_SEED_KEYS = ['year', 'ad', 'zone', 'lon', 'lat', 'gpsLat', 'gpsLon', 'timeAlg', 'jieqis', 'seedOnly'];
const JIE_QI_YEAR_KEYS = ['year', 'ad', 'zone', 'lon', 'lat', 'gpsLat', 'gpsLon', 'timeAlg', 'hsys', 'zodiacal', 'doubingSu28', 'jieqis', 'seedOnly', 'needBazi', 'needCharts', 'after23NewDay', 'lateZiHourUseNextDay'];
const MAX_CACHE_SIZE = 192;
// 全 24 节气精确交节时刻种子。大雪/芒种:时家置闰(buildYinyangdunMap);冬至/夏至:日家60日块定半年/至甲子;
//   其余 20:茅山布局(qimenJuNameMaoshan 须任意节气的精确交节时刻,否则非锚点节气退拆补)。
//   后端 /jieqi/year 与本地 buildLocalJieqiYearSeed 本就一次算齐 24,扩列零额外请求、不影响速度。
const DEFAULT_SEED_TERMS = [
	'立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑',
	'立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至', '小寒', '大寒',
];
const PRECISE_REQ_TIMEOUT_MS = 45000;

const nongliMem = new Map();
const nongliInflight = new Map();
const jieqiYearMem = new Map();
const jieqiYearInflight = new Map();
const jieqiSeedMem = new Map();
const jieqiSeedInflight = new Map();
registerProcessCache('preciseCalc.nongliJieqi', ()=>{
	[nongliMem, nongliInflight, jieqiYearMem, jieqiYearInflight, jieqiSeedMem, jieqiSeedInflight].forEach((m)=>m.clear());
});

function safe(v, d = ''){
	return v === undefined || v === null ? d : `${v}`;
}

function normalizeAd(ad, date){
	const text = safe(ad).trim().toUpperCase();
	if(text === 'BC' || text === 'BCE'){
		return -1;
	}
	if(text === 'AD' || text === 'CE'){
		return 1;
	}
	if(text){
		const n = parseInt(text, 10);
		if(!Number.isNaN(n) && n !== 0){
			return n > 0 ? 1 : -1;
		}
	}
	const dateText = safe(date).trim();
	return dateText.startsWith('-') ? -1 : 1;
}

function normalizeBit(value, def = 0){
	if(value === undefined || value === null || value === ''){
		return def === 1 ? 1 : 0;
	}
	if(value === true){
		return 1;
	}
	if(value === false){
		return 0;
	}
	const text = safe(value).trim().toLowerCase();
	if(text === '1' || text === 'true' || text === 'yes'){
		return 1;
	}
	return 0;
}

// 时间算法四档 → 农历换算实际口径:0 真太阳时 / 1 直接时间 / 3 平太阳时;2 春分定卯时尚无独立换算,按直接时间
// (与后端 TimeZiAlg.calcBasis、本地八字引擎同口径)。此前按 0/1 二值归一,2 / 3 都被折成真太阳时。
export function normalizeNongliTimeAlg(value){
	const n = Number(value);
	if(n === 1 || n === 2){ return 1; }
	if(n === 3){ return 3; }
	return normalizeBit(value, 0);
}

function normalizeNongliParams(params){
	const src = params || {};
	return {
		...src,
		zone: normalizeZone(src.zone, '+08:00'),
		ad: normalizeAd(src.ad, src.date),
		timeAlg: normalizeNongliTimeAlg(src.timeAlg),
		after23NewDay: normalizeBit(src.after23NewDay, 0),
		// v2.2.1: 默认 1 = 跟现行 lunar.js Exact 行为一致(用次日干起子时);=0 才是新行为(用今日干起子时)。
		lateZiHourUseNextDay: normalizeBit(src.lateZiHourUseNextDay, 1),
	};
}

function normalizeJieqiParams(params){
	const src = params || {};
	return {
		...src,
		zone: normalizeZone(src.zone, '+08:00'),
		ad: normalizeAd(src.ad),
		timeAlg: normalizeBit(src.timeAlg, 0),
	};
}

function pushCache(cacheMap, key, val){
	if(!key || val === undefined || val === null){
		return;
	}
	if(cacheMap.has(key)){
		cacheMap.delete(key);
	}
	cacheMap.set(key, val);
	if(cacheMap.size > MAX_CACHE_SIZE){
		const first = cacheMap.keys().next().value;
		if(first){
			cacheMap.delete(first);
		}
	}
}

function buildKey(params, keys){
	return keys.map((k)=>{
		if(k === 'jieqis'){
			const list = params && Array.isArray(params.jieqis) ? params.jieqis : [];
			return list.join(',');
		}
		return safe(params && params[k]);
	}).join('|');
}

function toDateKey(time){
	const txt = safe(time);
	if(!txt){
		return '';
	}
	const date = txt.split(' ')[0] || '';
	return dateKeyOfStr(date);
}

function normalizeDayGanzhi(entry){
	if(entry && entry.dayGanzhi){
		return safe(entry.dayGanzhi);
	}
	if(entry && entry.dayGanZhi){
		return safe(entry.dayGanZhi);
	}
	const bazi = entry && entry.bazi ? entry.bazi : null;
	const four = bazi && bazi.fourColumns ? bazi.fourColumns : null;
	const day = four && four.day ? four.day : null;
	return safe((day && (day.ganzi || day.ganZhi)) || '');
}

function jieqiFromText(text){
	const source = safe(text);
	const after = source.indexOf('后第');
	if(after > 0){
		return source.substring(0, after);
	}
	const before = source.indexOf('前第');
	if(before > 0){
		return source.substring(0, before);
	}
	return source.length >= 2 ? source.substring(0, 2) : '';
}

function buildLocalNongliFallback(params){
	try{
		const local = buildLocalBaziResult(params || {});
		const bazi = local && local.bazi ? local.bazi : null;
		const nongli = bazi && bazi.nongli ? bazi.nongli : null;
		const four = bazi && bazi.fourColumns ? bazi.fourColumns : {};
		if(!bazi || !nongli){
			return null;
		}
		const result = {
			...nongli,
			bazi,
			yearGanZi: safe(four.year && four.year.ganzi),
			yearJieqi: safe(four.year && four.year.ganzi),
			monthGanZi: safe(four.month && four.month.ganzi),
			dayGanZi: safe(four.day && four.day.ganzi),
			time: safe(four.time && four.time.ganzi),
			timeGanZi: safe(four.time && four.time.ganzi),
			local: true,
		};
		if(!result.jieqi){
			result.jieqi = jieqiFromText(result.jiedelta);
		}
		// 与后端 /nongli/time 同形:year=干支年(本地 buildNongli 的 year 是汉字数字)、monthInt/dayInt=农历数字月日
		// (六爻 genTimeGua/buildTimeGua 读这三键;此前回落形态 year 汉字→支序 -1、月日 undefined → NaN 抛错/返回 null)。
		result.year = result.yearGanZi || result.year;
		if(result.monthInt === undefined || result.monthInt === null){ result.monthInt = nongli.monthNum != null ? nongli.monthNum : (result.monthNum != null ? result.monthNum : undefined); }
		if(result.dayInt === undefined || result.dayInt === null){ result.dayInt = nongli.dayNum != null ? nongli.dayNum : (result.dayNum != null ? result.dayNum : undefined); }
		return result;
	}catch(e){
		return null;
	}
}

function buildLocalJieqiYearFallback(params){
	const year = parseInt(safe(params && params.year), 10);
	if(!year || Number.isNaN(year)){
		return null;
	}
	const seed = buildLocalJieqiYearSeed(year, params && params.zone);
	if(!seed){
		return null;
	}
	const jieqi24 = Object.keys(seed).map((term)=>({
		jieqi: term,
		time: safe(seed[term] && seed[term].time),
		bazi: {
			fourColumns: {
				day: {
					ganzi: safe(seed[term] && seed[term].dayGanzhi),
				},
			},
		},
	}));
	return {
		year,
		jieqi24,
		local: true,
	};
}

function fillJieqiDayGanzhiFromLocal(result, params){
	if(!result || !Array.isArray(result.jieqi24)){
		return result;
	}
	const year = parseInt(safe((params && params.year) || result.year), 10);
	if(!year || Number.isNaN(year)){
		return result;
	}
	let localSeed = null;
	const getLocalDayGanzhi = (term, time)=>{
		// 按交节日自身的日期取日柱:本地节气表的「冬至」是上年 12 月那个,后端 /jieqi/year 的冬至是本年 12 月,
		// 按节气名去本地表捡,冬至的日柱恒错一年(置闰至锚随之错、奇门本地路由局数跑偏)。
		const dp = parseDateParts(safe(time));
		if(dp && dp.year > 0 && Math.abs(dp.year - year) <= 1){
			return getDayGanZhi(dp.year, dp.month, dp.day);
		}
		if(!localSeed){
			localSeed = buildLocalJieqiYearSeed(year, params && params.zone);
		}
		return safe(localSeed && localSeed[term] && localSeed[term].dayGanzhi);
	};
	let changed = false;
	const jieqi24 = result.jieqi24.map((entry)=>{
		const term = safe(entry && entry.jieqi);
		if(!term || normalizeDayGanzhi(entry)){
			return entry;
		}
		const localDay = getLocalDayGanzhi(term, entry && entry.time);
		if(!localDay){
			return entry;
		}
		changed = true;
		return {
			...(entry || {}),
			dayGanzhi: localDay,
			bazi: {
				...((entry && entry.bazi) || {}),
				fourColumns: {
					...(((entry && entry.bazi && entry.bazi.fourColumns) || {})),
					day: {
						...(((entry && entry.bazi && entry.bazi.fourColumns && entry.bazi.fourColumns.day) || {})),
						ganzi: localDay,
					},
				},
			},
		};
	});
	return changed ? { ...result, jieqi24, localDayGanzhiFilled: true } : result;
}

function normalizeSeedTerms(params){
	const terms = params && Array.isArray(params.jieqis) ? params.jieqis : DEFAULT_SEED_TERMS;
	const uniq = [];
	terms.forEach((term)=>{
		const t = safe(term);
		if(t && uniq.indexOf(t) < 0){
			uniq.push(t);
		}
	});
	if(!uniq.length){
		return [...DEFAULT_SEED_TERMS];
	}
	return uniq;
}

function buildJieqiSeedRequestParams(params){
	const terms = normalizeSeedTerms(params);
	return {
		...(params || {}),
		jieqis: terms,
		seedOnly: true,
	};
}

function hasSeedTerms(seed, terms){
	if(!seed || !Array.isArray(terms) || !terms.length){
		return false;
	}
	for(let i=0; i<terms.length; i++){
		if(!seed[terms[i]]){
			return false;
		}
	}
	return true;
}

// 联机路径也要有「正月初一口径年干支」:后端 /nongli/time 不产 yearGZByLunar,六爻「定年界线=正月初一」在联机时
// 恒回落立春(死开关),只有离线回落才生效。缺键时按同一份本地历法补上(与离线回落同源、同口径),其余字段一字不动;
// 本地历法域外(极端年份)补不出就保持原样。已带该键的结果(离线回落 / 新后端)不碰。
// 同一次本地历法顺带补 dayBoundaryLunar:随日界进位后的农历月日(「23 点算第二天」时 23 点后取次日;后端结果没有 ziwei* 键)。
//   只给按「农历年月日 + 时支」起数、且要与本地择日扫描同口径的技法读(奇门阴盘·时间起局);别的技法照旧读后端字段,结果不变。
function ensureYearGZByLunar(result, reqParams){
	if(!result || typeof result !== 'object'){
		return result;
	}
	const needYear = !result.yearGZByLunar;
	const needRoll = (result.ziweiDayNum === undefined || result.ziweiDayNum === null) && !result.dayBoundaryLunar;
	if(!needYear && !needRoll){
		return result;
	}
	try{
		const local = buildLocalNongliFallback(reqParams);
		const add = {};
		if(local && needYear && local.yearGZByLunar){ add.yearGZByLunar = local.yearGZByLunar; }
		if(local && needRoll && local.ziweiDayNum !== undefined && local.ziweiDayNum !== null){
			add.dayBoundaryLunar = {
				monthNum: local.ziweiMonthNum,
				dayNum: local.ziweiDayNum,
				leap: !!local.ziweiLeap,
			};
		}
		if(Object.keys(add).length){
			return { ...result, ...add };
		}
	}catch(e){
		// 本地历法失败 → 不补,行为与此前一致
	}
	return result;
}

// 别处拿到的农历(Java /chart 随盘下发的 nongli、旧版本落下的本地缓存条目)补上同一份本地历法字段后再用:
// 奇门阴盘·时间起局读的 dayBoundaryLunar(随日界进位后的农历月日)只在这条桥上补,绕过它的取法在「23 点算第二天」
// 的那一小时会少一天(三式择日概览浮窗、三式页读旧缓存 / 主盘兜底都踩过)。已带键的结果原样返回
export function completeNongliLocalFields(result, params){
	return ensureYearGZByLunar(result, normalizeNongliParams(params));
}

export async function fetchPreciseNongli(params){
	const reqParams = normalizeNongliParams(params);
	const key = buildKey(reqParams, NONG_LI_KEYS);
	if(key && nongliMem.has(key)){
		return nongliMem.get(key);
	}
	const localHit = ensureYearGZByLunar(getNongliLocalCache(reqParams), reqParams);
	if(localHit){
		if(key){
			pushCache(nongliMem, key, localHit);
		}
		return localHit;
	}
	if(key && nongliInflight.has(key)){
		return nongliInflight.get(key);
	}
	const req = (async()=>{
		try{
			const rsp = await request(`${ServerRoot}/nongli/time`, {
				body: JSON.stringify(reqParams),
				silent: true,
				timeoutMs: PRECISE_REQ_TIMEOUT_MS,
			});
			const result = ensureYearGZByLunar(rsp && rsp[ResultKey] ? rsp[ResultKey] : null, reqParams);
			// 业务错误(Result.err / 顶层 err)不是结果:不进缓存、不写本机缓存,走下面的本地兜底(判据单一出处 resultEnvelope)
			if(result && responseCacheable(rsp)){
				pushCache(nongliMem, key, result);
				setNongliLocalCache(reqParams, result);
				return result;
			}
			// 软失败:后端返非 0 码 / 网络抖动会让 request 返回 undefined(不抛异常),
			// 原本写在下面 catch 里的本地兜底永不触发 → 奇门/太乙离线即空、改经纬度(缓存未命中)即暴露。
			// 故对 !result 的软失败也走一次本地兜底,与 /liureng/gods 行为对齐。
			const softFallback = buildLocalNongliFallback(reqParams);
			if(softFallback){
				pushCache(nongliMem, key, softFallback);
				setNongliLocalCache(reqParams, softFallback);
			}
			return softFallback;
		}catch(e){
			const fallback = buildLocalNongliFallback(reqParams);
			if(fallback){
				pushCache(nongliMem, key, fallback);
				setNongliLocalCache(reqParams, fallback);
			}
			return fallback;
		}
	})().finally(()=>{
		if(key){
			nongliInflight.delete(key);
		}
	});
	if(key){
		nongliInflight.set(key, req);
	}
	return req;
}

export async function fetchPreciseJieqiYear(params){
	const reqParams = normalizeJieqiParams(params);
	const key = buildKey(reqParams, JIE_QI_YEAR_KEYS);
	if(key && jieqiYearMem.has(key)){
		return jieqiYearMem.get(key);
	}
	const localHit = getJieqiYearLocalCache(reqParams);
	if(localHit){
		if(key){
			pushCache(jieqiYearMem, key, localHit);
		}
		return localHit;
	}
	if(key && jieqiYearInflight.has(key)){
		return jieqiYearInflight.get(key);
	}
	const req = (async()=>{
		try{
			const rsp = await request(`${ServerRoot}/jieqi/year`, {
				body: JSON.stringify(reqParams),
				silent: true,
				timeoutMs: PRECISE_REQ_TIMEOUT_MS,
			});
			const result = rsp && rsp[ResultKey] ? rsp[ResultKey] : null;
			if(result && responseCacheable(rsp)){   // 业务错误不进缓存、不写本机缓存(判据单一出处 resultEnvelope)
				const filledResult = fillJieqiDayGanzhiFromLocal(result, reqParams);
				pushCache(jieqiYearMem, key, filledResult);
				setJieqiYearLocalCache(reqParams, filledResult);
			}
			return result ? fillJieqiDayGanzhiFromLocal(result, reqParams) : result;
		}catch(e){
			const fallback = localHit || buildLocalJieqiYearFallback(reqParams);
			if(fallback){
				pushCache(jieqiYearMem, key, fallback);
				setJieqiYearLocalCache(reqParams, fallback);
			}
			return fallback || null;
		}
	})().finally(()=>{
		if(key){
			jieqiYearInflight.delete(key);
		}
	});
	if(key){
		jieqiYearInflight.set(key, req);
	}
	return req;
}

// PERF-R8 P3(邻位预取):分至图年份步进的 year±1 静默预取 —— 只在「当前年已取到」之后
// 由调用方(JieQiChartsMain)显式触发(用户已进入分至页=已表达意图;重端点 /jieqi/year
// 因此不进排盘后的默认预热组)。同参仅换 year,经 fetchPreciseJieqiYear 自身的
// L1/localStorage/inflight 三层幂等;顺序发(+1 先,步进多为前进)→ 任意时刻在途邻位 ≤1。
// generation 门控:连点步进时旧邻位任务自动失格,绝无预取风暴。
// 闸 horosa.perf.neighborPrefetch(默认开);失败静默,绝不影响业务。
let jieqiNeighborGeneration = 0;
export function prefetchJieqiYearNeighbors(params){
	try{
		if(!neighborPrefetchEnabled()){ return; }
		const base = normalizeJieqiParams(params);
		const year = parseInt(base.year, 10);
		if(!Number.isFinite(year)){ return; }
		const gen = ++jieqiNeighborGeneration;
		const fire = (y)=>{
			if(gen !== jieqiNeighborGeneration){ return Promise.resolve(null); }
			return fetchPreciseJieqiYear({ ...base, year: `${y}` }).catch(()=>null);
		};
		// 250ms 让当前年的渲染先行;随后顺序预取 +1、-1。
		setTimeout(()=>{ fire(year + 1).then(()=>fire(year - 1)); }, 250);
	}catch(e){ /* 预取失败静默 */ }
}

export async function fetchPreciseJieqiSeed(params){
	const reqParams = buildJieqiSeedRequestParams(normalizeJieqiParams(params));
	const requiredTerms = reqParams.jieqis;
	const key = buildKey(reqParams, JIE_QI_SEED_KEYS);
	if(key && jieqiSeedMem.has(key)){
		const memHit = jieqiSeedMem.get(key);
		if(hasSeedTerms(memHit, requiredTerms)){
			return memHit;
		}
	}
	const localHit = getJieqiSeedLocalCache(reqParams);
	if(hasSeedTerms(localHit, requiredTerms)){
		if(key){
			pushCache(jieqiSeedMem, key, localHit);
		}
		return localHit;
	}
	if(key && jieqiSeedInflight.has(key)){
		return jieqiSeedInflight.get(key);
	}
	const req = (async()=>{
		const yearRes = await fetchPreciseJieqiYear(reqParams);
		if(!yearRes || !Array.isArray(yearRes.jieqi24)){
			return null;
		}
		const seed = {};
		yearRes.jieqi24.forEach((entry)=>{
			const term = safe(entry && entry.jieqi);
			if(!term){
				return;
			}
			const time = safe(entry && entry.time);
			seed[term] = {
				term,
				time,
				dateKey: toDateKey(time),
				dayGanzhi: normalizeDayGanzhi(entry),
			};
		});
		const result = Object.keys(seed).length ? seed : null;
		if(result && hasSeedTerms(result, requiredTerms)){
			pushCache(jieqiSeedMem, key, result);
			setJieqiSeedLocalCache(reqParams, result);
			return result;
		}
		return null;
	})().finally(()=>{
		if(key){
			jieqiSeedInflight.delete(key);
		}
	});
	if(key){
		jieqiSeedInflight.set(key, req);
	}
	return req;
}
