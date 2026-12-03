// 择日宿主(*ZeriMain)共用的小工具:日期补零 / 今日日期串 / fields 单项 / 按 'YYYY-MM-DD HH:mm:ss' 建 DateTime。
// 各宿主原先各抄一份,逐字相同,收成单一来源。
import DateTime from '../comp/DateTime';
import { resolveGeoZone } from '../../utils/timezone';
import { convertLatToStr, convertLonToStr } from '../astro/AstroHelper';

export function pad2(n){
	return n < 10 ? `0${n}` : `${n}`;
}

// 「今天 / 此刻」按宿主地点的时区取钟面(缺省地点北京 +08:00):此前取的是本机钟面却配 +08:00 时区,
// 不在东八区的电脑上起盘时刻错开时差那么多小时(与「此刻」按钮同一个入口 DateTime.nowInZone)
export function zeriNow(zone){
	const dt = DateTime.nowInZone(zone || '+08:00');
	const today = `${dt.year}-${pad2(dt.month)}-${pad2(dt.date)}`;
	return { today, nowText: `${today} ${pad2(dt.hour)}:${pad2(dt.minute)}:00` };
}

export function todayStr(zone){
	return zeriNow(zone).today;
}

export function mkField(v){
	return { value: v };
}

export function mkDT(text){
	const dt = new DateTime();
	return dt.parse ? dt.parse(text, 'YYYY-MM-DD HH:mm:ss') : dt;
}

// 地点依赖键:择日浮窗各卡取数 / 排盘的 effect / memo 都按它重算 —— 浮窗开着时宿主换了地点(返回条件改地点后重扫,
// 预览地点跟着换成新的冻结地点),盘必须跟着换。按值比,不按引用:宿主每次渲染新拼一个同值对象不白算。
export function geoDepKey(geo){
	const g = geo || {};
	return JSON.stringify([g.zone, g.lon, g.lat, g.gpsLon, g.gpsLat, g.pos]);
}

// 缺省地点(主盘没有可用地点时):北京,东八区
export const ZERI_DEFAULT_GEO = Object.freeze({ zone: '+08:00', lon: '116e28', lat: '39n54', gpsLon: 116.46, gpsLat: 39.9, ad: 1, pos: '北京' });

// 主盘(全局命盘 fields)的地点 → 择日工作台地点;主盘没有经纬或时区 → null。
// 时区按地点在 refDate 那天求(缺省 = 该地的今天;含夏令时)、标「按地点自动」(zoneAuto),工作台按时间范围起始日再求 ——
// 主盘的时区是出生那天的,夏令时可能不同(纽约夏天出生是 −04:00,十二月该是 −05:00),不能直接拿来当「此刻」或起始日的时区
export function zeriGeoFromFields(fields, refDate){
	const v = (k)=>(fields && fields[k] && typeof fields[k] === 'object' ? fields[k].value : undefined);
	const gpsLat = Number(v('gpsLat'));
	const gpsLon = Number(v('gpsLon'));
	const zone = v('zone');
	if(v('gpsLat') === undefined || v('gpsLon') === undefined || !Number.isFinite(gpsLat) || !Number.isFinite(gpsLon) || zone === undefined || zone === null || zone === ''){ return null; }
	const day = refDate || zeriNow(zone).today;
	const auto = resolveGeoZone({ gpsLat, gpsLng: gpsLon }, day);
	return { zone: auto || zone, lon: v('lon') || convertLonToStr(gpsLon), lat: v('lat') || convertLatToStr(gpsLat), gpsLon, gpsLat, ad: 1, pos: `${v('pos') || ''}`, zoneAuto: !!auto };
}

// 宿主构造用:起始地点(主盘地点优先,没有 = 北京)与该地此刻的日期 / 时刻(时区按该地今天求)
export function zeriInitialGeo(fields){
	const seeded = zeriGeoFromFields(fields);
	const geo = seeded || { ...ZERI_DEFAULT_GEO };
	return { geo, ...zeriNow(geo.zone) };
}

// 存下来的地点对象(方案 / 存案 / 最近记录)没有 zoneAuto 这一项 = 旧数据,当时的时区是定下的:并入时显式记成手动,
// 否则会话里的 zoneAuto:true 被带进来,手动设的时区随即按坐标重求(+06:00 被改成 +08:00)、存案载回后黄条误亮
export function zeriSavedGeo(saved){
	if(!saved || typeof saved !== 'object'){ return saved; }
	return Object.prototype.hasOwnProperty.call(saved, 'zoneAuto') ? { ...saved } : { ...saved, zoneAuto: false };
}

// 内嵌盘起盘用的时区:点选起盘(冻结)按扫描口径;否则时区按地点自动的,按起盘那一天求(起始日换了、工作台时区跟着变,
// 「此刻」那张盘不能按旧钟面配新时区重排,差一个夏令时)
export function zeriPlotZone(geo, pickText, frozen){
	const g = geo || {};
	const fallback = g.zone !== undefined && g.zone !== null ? g.zone : '+08:00';
	if(frozen || !g.zoneAuto){ return fallback; }
	return zeriAutoZoneAt(g, `${pickText || ''}`.slice(0, 10)) || fallback;
}

// 选地点弹窗回传 → 工作台地点(九家宿主与天星同一口径):
//   时区:手动改过时区(rec.zone)照它;否则按新坐标、在 refDate(时间范围起始日)那天求(含夏令时)—— 此前沿用旧时区,
//   在北京选了纽约仍按 +08:00 扫;求不出来才留旧值。
//   地名:rec.name 缺席 = 只改了时区,留旧地名;空串 = 坐标没有地名,据实清空(utils/geoName 同一语义)。
// 不带坐标的(方案 / 存案里的地点对象、从主盘重载)整份并入。
export function zeriGeoFromPick(prev, rec, refDate){
	if(!rec){ return null; }
	const base = prev || {};
	// 带了时区却没写 zoneAuto 的(存下的地点对象)= 定下的时区,不沿用会话里的「按地点自动」
	if(rec.gpsLng === undefined && rec.lng === undefined){
		const zoneGiven = rec.zone !== undefined && !Object.prototype.hasOwnProperty.call(rec, 'zoneAuto');
		return zoneGiven ? { ...base, ...rec, zoneAuto: false } : { ...base, ...rec };
	}
	const gpsLat = rec.gpsLat !== undefined ? rec.gpsLat : rec.lat;
	const gpsLon = rec.gpsLng !== undefined ? rec.gpsLng : rec.lng;
	const manual = rec.zone !== undefined && rec.zone !== null && rec.zone !== '';
	const auto = manual ? null : resolveGeoZone({ gpsLat, gpsLng: gpsLon }, refDate || null);
	return {
		...base,
		gpsLat,
		gpsLon,
		lat: convertLatToStr(gpsLat),
		lon: convertLonToStr(gpsLon),
		pos: rec.name !== undefined ? `${rec.name || ''}` : (base.pos || ''),
		zone: manual ? rec.zone : (auto || base.zone),
		zoneAuto: !manual && !!auto,
	};
}

// 按地点自动的时区在某天的值(时间范围改了起始日 / 跨夏令时提示用);不是自动时区或求不出 → null
export function zeriAutoZoneAt(geo, dateStr){
	const g = geo || {};
	if(!g.zoneAuto || !Number.isFinite(Number(g.gpsLat)) || !Number.isFinite(Number(g.gpsLon)) || !dateStr){ return null; }
	return resolveGeoZone({ gpsLat: Number(g.gpsLat), gpsLng: Number(g.gpsLon) }, dateStr) || null;
}
