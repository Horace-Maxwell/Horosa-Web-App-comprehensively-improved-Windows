// 扫描编排器:把 [起,止] 按自然月切段顺序请求后端,段界区间无缝拼接。
// 顺序而非并发:后端逐段本就要满算,并发只会挤占本地 CPU;顺序还天然给出进度与可取消点。
import { fetchElectionScan } from '../../services/electionScan';
import { splitByMonth, stitchIntervals } from './intervalOps';
import { wallTextToMs, msToWallText, nonexistentWallDateMessage } from './hourlyScanEngine';
import { civilJdnOfDateStr, civilDateStrOfJdn } from '../../utils/dateStrSafe';

const dashDate = (d)=>`${d}`.replace(/\//g, '-');
// 一段扫完「已扫到哪」:段终点是下一段的起点(自然月边界 = 下月 1 日 00:00,开区间),算到前一天;末段按终点日期时刻
function scannedThrough(seg){
	const t = `${seg.endTime || ''}`;
	if(/^00:00(:00)?$/.test(t)){
		const jdn = civilJdnOfDateStr(seg.endDate);
		return Number.isFinite(jdn) ? civilDateStrOfJdn(jdn - 1) : dashDate(seg.endDate);
	}
	return `${dashDate(seg.endDate)} ${t.slice(0, 5)}`.trim();
}

export const MAX_TOTAL_HITS = 1000;
export const MAX_SPAN_DAYS_TOTAL = 1830; // 前端总范围 ≤5 年(后端每段另有 93 天硬限)

// 起止先后连时刻一起比(此前只比日期:同一天 18:00 → 06:00 放行,后端回英文工程串)。文案与本地引擎同一句
export const RANGE_INVALID_MSG = '时间范围无效:结束须晚于起始';
function rangeEndAfterStart(b){
	const ms = (d, t)=>wallTextToMs(`${dashDate(d)} ${`${t || '00:00'}`.slice(0, 5)}`);
	const a = ms(b.startDate, b.startTime);
	const z = ms(b.endDate, b.endTime || '23:59');
	return !(Number.isFinite(a) && Number.isFinite(z)) || z > a;
}

function spanDays(startDate, endDate){
	const p = (d)=>wallTextToMs(String(d).replace(/\//g, '-'));   // 墙钟单一来源(0-99 年不走 Date.UTC)
	return (p(endDate) - p(startDate)) / 86400000;
}

/**
 * runScan({ base, tree, onProgress, signal })
 *  base = { startDate,startTime,endDate,endTime,zone,gpsLat,gpsLon,lat,lon,hsys,zodiacal,ad,precision,口径覆盖... }
 *  tree = compileTree 产物(后端条件树)
 * 返回 { intervals, truncated, stats:{segments, evalPoints} };取消抛 AbortError。
 */
export async function runScan({ base, tree, onProgress, signal }){
	const missing = nonexistentWallDateMessage(base.startDate, base.endDate);
	if(missing){
		throw new Error(missing);
	}
	const total = spanDays(base.startDate, base.endDate);
	if(!(total >= 0) || !rangeEndAfterStart(base)){
		throw new Error(RANGE_INVALID_MSG);
	}
	if(total > MAX_SPAN_DAYS_TOTAL){
		throw new Error(`时间段过长(${Math.round(total)} 天):最长支持 ${MAX_SPAN_DAYS_TOTAL} 天(约 5 年),请缩小范围`);
	}
	const segs = splitByMonth(base.startDate, base.startTime, base.endDate, base.endTime);
	const lists = [];
	let truncated = false;
	let evalPoints = 0;
	let hits = 0;
	for(let i = 0; i < segs.length; i++){
		if(signal && signal.aborted){
			const err = new Error('scan aborted');
			err.name = 'AbortError';
			throw err;
		}
		// _v=响应协议版本盐:区间行结构变更(如 pick/pickEnd 字段)时 bump,
		// 使 kentangCache 旧版响应键失配自然失效(真机实抓:旧缓存行无 pick→起盘/判读
		// 回退到分钟截断 start,恰落征象边界外 0.001°)。
		const body = { ...base, ...segs[i], conditions: tree, _v: 2 };
		delete body.onProgress;
		const rsp = await fetchElectionScan(body, { signal });
		lists.push(rsp.intervals || []);
		hits += (rsp.intervals || []).length;
		evalPoints += (rsp.stats && rsp.stats.evalPoints) || 0;
		if(rsp.truncated){ truncated = true; }
		if(typeof onProgress === 'function'){
			// 流式:每段完成即回传已拼接的部分区间(真机实抓:重叶多段扫描时结果区恒空白,
			// 用户等不到全段完成就判定「搜不出来」——命中必须边扫边上屏)。
			onProgress({ done: i + 1, total: segs.length, hits, partial: stitchIntervals(lists), at: scannedThrough(segs[i]) });
		}
		if(hits >= MAX_TOTAL_HITS){
			truncated = true;
			break;
		}
	}
	return {
		intervals: stitchIntervals(lists),
		truncated,
		stats: { segments: segs.length, evalPoints },
	};
}

// ── 远端家通用分段编排(七政/印度;用户实报 395 天被 93 天单请求上限拒)──
// 与上面天星 runScan 同思想:前端按自然月切段顺序请求、拼接、流式进度、可取消;
// py 端 93 天硬限保留为单段防呆(段=自然月 ≤31 天,永不触)。总上限与本地家同 5 年。
// 响应行为纯字符串 {start,end,pick}(无 Jd)→ 拼接按分钟差 ≤1 判段界共点(py 输出
// 分钟粒度截断,段界收在月首 00:00 两侧精确相接;1 分钟容差兜秒截断偏差)。
const wallMinuteMs = (s)=>{
	const m = /^(-?\d+-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(`${s}`);
	return m ? wallTextToMs(`${m[1]} ${m[2]}`) : NaN;   // 墙钟单一来源(0-99 年不走 Date.UTC)
};
function stitchTextIntervals(lists){
	const all = [];
	(lists || []).forEach((list)=>{ (list || []).forEach((iv)=>{ all.push(iv); }); });
	all.sort((a, b)=>wallMinuteMs(a.start) - wallMinuteMs(b.start));
	const out = [];
	all.forEach((iv)=>{
		const last = out[out.length - 1];
		if(last && Number.isFinite(wallMinuteMs(iv.start)) && wallMinuteMs(iv.start) - wallMinuteMs(last.end) <= 60001){
			if(wallMinuteMs(iv.end) > wallMinuteMs(last.end)){
				last.end = iv.end;	// pick 保留首段(区间任一点等判,首段 pick 恒在合并区间内)
			}
		}else{
			out.push({ ...iv });
		}
	});
	return out;
}

export async function runSegmentedRemoteScan({ payload, fetchFn, onProgress, signal, maxTotalHits = MAX_TOTAL_HITS, maxSpanDaysTotal = MAX_SPAN_DAYS_TOTAL }){
	const missing = nonexistentWallDateMessage(payload.startDate, payload.endDate);
	if(missing){
		throw new Error(missing);
	}
	const total = spanDays(payload.startDate, payload.endDate);
	if(!(total >= 0) || !rangeEndAfterStart(payload)){
		throw new Error(RANGE_INVALID_MSG);
	}
	if(total > maxSpanDaysTotal){
		throw new Error(`时间段过长(${Math.round(total)} 天):最长支持 ${maxSpanDaysTotal} 天(约 5 年),请缩小范围`);
	}
	const segs = splitByMonth(payload.startDate, payload.startTime, payload.endDate, payload.endTime);
	const lists = [];
	let truncated = false;
	let evalPoints = 0;
	let hits = 0;
	let lastStats = null;
	for(let i = 0; i < segs.length; i++){
		if(signal && signal.aborted){
			const err = new Error('scan aborted');
			err.name = 'AbortError';
			throw err;
		}
		const body = {
			...payload,
			startDate: dashDate(segs[i].startDate),
			startTime: segs[i].startTime,
			endDate: dashDate(segs[i].endDate),
			endTime: segs[i].endTime,
		};
		const rsp = await fetchFn(body, { signal });
		lists.push(rsp.intervals || []);
		hits += (rsp.intervals || []).length;
		evalPoints += (rsp.stats && rsp.stats.evalPoints) || 0;
		lastStats = rsp.stats || lastStats;
		if(rsp.truncated){ truncated = true; }
		if(typeof onProgress === 'function'){
			onProgress({ done: i + 1, total: segs.length, hits, partial: stitchTextIntervals(lists), at: scannedThrough(segs[i]) });
		}
		if(hits >= maxTotalHits){
			truncated = true;
			break;
		}
	}
	const intervals = stitchTextIntervals(lists);
	if(intervals.length > maxTotalHits){
		intervals.length = maxTotalHits;
		truncated = true;
	}
	return {
		intervals,
		truncated,
		stats: { ...(lastStats || {}), segments: lists.length, evalPoints },
	};
}

// 远端家(七政 / 印度)的区间串 → 结果行(流式部分结果与完成时同一套):
// durationMin 按扫描 zone 的墙钟串手动差分(本机处夏令时时区且区间跨换令时刻,new Date 字符串解析会偏 ±60 分);
// pickEnd = end 内缩 1 分钟(边界分钟是判定翻转瞬间,本地引擎同律;恰在边界起盘可能落界外侧出上一时辰盘)
export function remoteIntervalRows(intervals){
	return (intervals || []).map((iv)=>{
		const sMs = wallMinuteMs(iv.start);
		const eMs = wallMinuteMs(iv.end);
		const ok = Number.isFinite(sMs) && Number.isFinite(eMs);
		return {
			start: iv.start,
			end: iv.end,
			pick: iv.pick,
			pickEnd: ok && eMs - sMs > 60000 ? msToWallText(eMs - 60000) : iv.pick,
			startMs: 0,
			endMs: 0,
			durationMin: ok ? Math.max(1, Math.round((eMs - sMs) / 60000)) : 1,
		};
	});
}
