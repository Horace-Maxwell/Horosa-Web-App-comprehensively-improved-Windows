import { Component } from 'react';
import MidpointMain from './MidpointMain';
import request from '../../utils/request';
import * as Constants from '../../utils/constants';
import * as AstroConst from '../../constants/AstroConst';
import * as AstroText from '../../constants/AstroText';
import { signDegMin, astroMsgText as msg } from '../astro/AstroHelper';
import { classicalBackendOverridesFromFields, chartOrbOverridesFromFields } from '../../utils/classicalChartGlobals';
import { buildAstroSnapshotContent, } from '../../utils/astroAiSnapshot';
import { saveModuleAISnapshot, } from '../../utils/moduleAiSnapshot';
import { focusedPlanetaryPictures, midpointList, spiegelContacts, extendedAxesDistinct, solarArcDirections, compositeChart, SA_RATE, planetHouse, rectificationHits, crossContacts } from '../../utils/uranianDial';
import { parseDateParts, datePartOf, toSlashDate, civilJdnOfDateStr, civilDateStrOfJdn } from '../../utils/dateStrSafe';
import { DEFAULT_PLANETS as GEPHEM_DEFAULT_PLANETS, natalLines as gephemNatalLines, storedGephemDisp, graphicEphemerisCrossings } from './UranianGraphicEphemeris';
import moment from 'moment';
import { momentOfCivilDateTimeStr } from '../../utils/civilMoment';
import { tieSort } from '../../utils/stableOrder';
// 太阳弧速率三档人话(与 90°盘工具条同名;naibod 为缺省不成行)。
const SA_KEY_LABEL = { naibod: '均日弧(0°59′08″/年)', oneDeg: '1°/年', cardan: '59′12″(0°59′12″/年)' };   // 与左栏「太阳弧换算」同名
import { getStoredUranianDisplay, URANIAN_DISPLAY_EVENT, dialBaseDegText, dialBaseLabel } from './UranianDialStyle';
import { solveFormula, formulaHitText } from '../../utils/uranianFormula';
import { personalSetForSchool, schoolToBackendParams, SCHOOL_OPTIONS, germanyMidpointRequestParams } from './UranianSchools';
import { medicalMeaning, factorLabel } from '../../data/uranianMeanings';
import { tnpReferenceList, TNP_CALIBRE_NOTE, TNP_GROUP_LABEL } from '../../data/uranianTnpReference';
import { chartToPoints, firstSynastryPartnerParams, LIB_PREFIX, uranianOptionalPoints } from './UranianDialMain';
import { markPanelReady } from '../../utils/perfMark';

// AI 快照口径:个人点集随「90°中点盘」当前流派派生(与盘交互层一致,防口径分叉);TNP 集恒定。
const SNAP_URANIAN = new Set(AstroConst.LIST_URANIAN);

function fieldsToParams(fields){
	const params = {
		date: fields.date.value.format('YYYY/MM/DD'),
		time: fields.time.value.format('HH:mm:ss'),
		// zone 出口兜底:坏态(undefined)时与界面时区选择器显示一致落 +08:00,绝不发缺键请求(Java miss.zone)
		zone: fields.zone.value || '+08:00',
		lat: fields.lat.value,
		lon: fields.lon.value,
		gpsLat: fields.gpsLat.value,
		gpsLon: fields.gpsLon.value,
		hsys: fields.hsys.value,
		zodiacal: fields.zodiacal.value,
		siderealAyanamsa: fields.siderealAyanamsa ? fields.siderealAyanamsa.value : '',
		// user 岁差三元(R4u 第三域):germany 双腿此前 'user' 档同回落 Lahiri
		// (页面与 AI 挂载共用本函数=两侧一致地错,一并修)。
		...((`${fields.siderealAyanamsa ? fields.siderealAyanamsa.value : ''}` === 'user')
			? require('../../utils/customCalibreStores').userAyanParamsFrom((k) => (fields[k] ? fields[k].value : undefined))
			: {}),
		tradition: fields.tradition.value,
		strongRecption: fields.strongRecption.value,
		simpleAsp: fields.simpleAsp.value,
		virtualPointReceiveAsp: fields.virtualPointReceiveAsp.value,
		predictive: 0,
		name: fields.name.value,
		pos: fields.pos.value,
		// 古典设置单源接入(量化盘本地构参副本此前零古典键);条件发送=默认态字节不变。
		...classicalBackendOverridesFromFields(fields),
		...chartOrbOverridesFromFields(fields),
	};

	return params;
}

function round3(val){
	if(val === undefined || val === null || Number.isNaN(Number(val))){
		return '';
	}
	return `${Math.round(Number(val) * 1000) / 1000}`;
}

function aspectText(asp){
	const n = Number(asp);
	if(Number.isNaN(n)){
		return `${asp || ''}`;
	}
	return `${n}˚`;
}

function formatSignDegree(sign, signlon){
	const sd = signDegMin(signlon);
	return `${sd[0]}˚${msg(sign)}${sd[1]}分`;
}

function pickAstroSections(text, sectionNames){
	const wanted = new Set(sectionNames || []);
	const blocks = [];
	const parts = (text || '').split(/\n{2,}(?=\[)/);
	for(let i=0; i<parts.length; i++){
		const part = parts[i].trim();
		if(!part){
			continue;
		}
		const firstLine = part.split('\n')[0] || '';
		const m = firstLine.match(/^\[([^\]]+)\]$/);
		if(!m){
			continue;
		}
		const title = m[1];
		if(wanted.has(title)){
			blocks.push(part);
		}
	}
	return blocks.join('\n\n').trim();
}

// 汉堡学派要素(WP-8):流派 / 六宫框 / 差值表 / 医学四液,聚合入快照供 AI 读盘(赤纬接触另成独立段,见 buildDeclinationSection)。
// 门控 showHamburg:只认与本段内容有关的介入——非默认流派 / 差值表 / 已选合盘叠加对象 / 严格因子集 / 东点 / 宿命点
// (组合盘 / 戴维森盘两层要先选合盘叠加对象才有内容,单开不算);映点 / 中点列表 / 行星图 / 和点 / 差距 / 十字指针等显示开关
// 的正文各自成段,拨了不顺带打开本段。
// 注:只纳入「默认 false 的用户主动开关」;showHouseFrames/showDeclination 在 classic 默认即 true,不能进门控
// (否则 classic 默认就触发汉堡段,破坏零回归)。默认 classic 且无任一开关 → 空数组,既有快照逐字零回归
// (硬证见 __tests__/germanyHamburgSnapshot)。
export function buildHamburgLines(disp, dialPoints, result, snapOrb, extras){
	const out = [];
	if(!disp){
		return out;
	}
	const synLen = Array.isArray(disp.synastryPeople) ? disp.synastryPeople.length : 0;
	// 门控追加第3组新开关:任一介入即附汉堡段(默认 classic 全关 → 返回空,金标零回归)。
	// 只认与本段内容有关的介入(流派 / 差值表 / 合盘叠加 / 严格因子集 / 东点 / 宿命点);页面上的映点 / 中点列表 / 行星图 /
	// 和点 / 差距 / 十字指针 / 扩展映点轴七个显示开关与本段内容无关(那几段正文自己成段),拨了不再顺带把本段打开
	// 组合盘 / 戴维森盘开关不单独计入:没选合盘叠加对象时这两层没有内容(选了就已由 synLen > 0 计入)
	const showHamburg = disp.school !== 'classic' || disp.showDiffList || synLen > 0
		|| disp.strictFactors || disp.showEastPoint || disp.showVertex;
	if(!showHamburg){
		return out;
	}
	const orb = Number.isFinite(Number(snapOrb)) && Number(snapOrb) > 0 ? Number(snapOrb) : 1;
	const pts = Array.isArray(dialPoints) ? dialPoints : [];
	out.push('[汉堡学派要素]');

	// 流派(classic 不进入此分支;此处必为非默认派或显式开关)。
	const schoolOpt = (SCHOOL_OPTIONS || []).find((o)=>o.value === disp.school);
	if(schoolOpt){
		out.push(`流派：${schoolOpt.label}`);
	}

	// 口径行(第3组):开启的口径开关列出,使 AI 判读有据。
	const calibres = [];
	if(disp.strictFactors) calibres.push('严格因子集(剔黑月/紫气)');
	if(disp.extendedAxes) calibres.push('扩展映点轴(15°固定星座;盘基不整除 90° 时才与基本轴有别)');
	if(disp.showEastPoint) calibres.push('东点入点集');
	if(disp.showVertex) calibres.push('宿命点入点集');
	// saKey 三档(naibod 默认 / oneDeg / cardan)与 SA_RATE 单源同名;非默认、且真有消费方(差值表开着 / 有校时事件)才成行(缺省字节不变)。
	const saUsed = !!disp.showDiffList || (Array.isArray(disp.rectifyEvents) && disp.rectifyEvents.some((e)=>e && e.date));
	if(disp.saKey && disp.saKey !== 'naibod' && saUsed) calibres.push(`太阳弧速率:${SA_KEY_LABEL[disp.saKey] || disp.saKey}`);
	if(calibres.length){
		out.push(`口径：${calibres.join('；')}`);
	}

	// 六宫框(WP-2):后端 houseFrames.frames[key].placements[id]→宫号;报太阳局四点落宫。
	const frames = result && result.houseFrames && result.houseFrames.frames ? result.houseFrames.frames : null;
	const sunFrame = frames ? frames.sun : null;
	if(sunFrame && sunFrame.placements){
		const pl = sunFrame.placements;
		const hps = [AstroConst.SUN, AstroConst.MOON, AstroConst.ASC, AstroConst.MC]
			.filter((id)=>pl[id])
			.map((id)=>`${msg(id)}→${pl[id]}宫`);
		if(hps.length){
			out.push(`六宫框(太阳局)：${hps.join('、')}`);
		}
	}

	// 差值表(WP-3):太阳弧到期(naibod),目标年龄命中标★。
	if(disp.showDiffList){
		const targetAge = Number.isFinite(Number(disp.diffTargetAge)) ? Number(disp.diffTargetAge) : 30;
		// 差值表吃用户太阳弧速率与盘基(此前钉死 naibod/90°,与盘面差值表口径分叉);缺省档逐字同旧。
		const saKey = SA_RATE[disp.saKey] ? disp.saKey : 'naibod';
		const dialBase = Number(disp.dialBase) > 0 ? Number(disp.dialBase) : 90;
		const diffs = solarArcDirections(pts, dialBase, { saKey, targetAge, win: 1, maxAge: 90 });
		if(diffs && diffs.length){
			out.push(`差值表(太阳弧到期${saKey !== 'naibod' ? `·${SA_KEY_LABEL[saKey]}` : ''}${dialBase !== 90 ? `·${dialBaseDegText(dialBase)}盘` : ''}，目标年龄${targetAge}岁)：`);
			// 目标年龄到期(★)的排前面,同一行文字只列一次(三档八度在 0 岁常重合成同一行;南北交恒对冲,不是到期信息)
			const seen = new Set();
			const rows = diffs.filter((d)=>d.due).concat(diffs.filter((d)=>!d.due))
				.filter((d)=>!((d.a === AstroConst.NORTH_NODE && d.b === AstroConst.SOUTH_NODE) || (d.a === AstroConst.SOUTH_NODE && d.b === AstroConst.NORTH_NODE)))
				.map((d)=>`  ${factorLabel(d.a)}∠${factorLabel(d.b)} 弧${Number(d.arc).toFixed(2)}° → ${Number(d.age).toFixed(1)}岁${d.due ? ' ★到期' : ''}`)
				.filter((line)=>{ if(seen.has(line)){ return false; } seen.add(line); return true; });
			rows.slice(0, 8).forEach((line)=>out.push(line));
		}
	}

	// 医学四液(WP-4):四液中点被本盘因子激活(某点落该中点折叠位,90°盘 orb 内)则报体质倾向。
	const foldOf = (id)=>{
		const p = pts.find((x)=>x && x.id === id);
		return p && Number.isFinite(Number(p.lon)) ? ((Number(p.lon) % 90) + 90) % 90 : null;
	};
	const dialDist = (x, y)=>{ const dd = Math.abs(x - y) % 90; return Math.min(dd, 90 - dd); };
	const MED_PAIRS = [
		[AstroConst.SUN, AstroConst.MARS],
		[AstroConst.VENUS, AstroConst.JUPITER],
		[AstroConst.MERCURY, AstroConst.SATURN],
		[AstroConst.MOON, AstroConst.NEPTUNE],
	];
	const medHits = [];
	MED_PAIRS.forEach(([a, b])=>{
		const fa = foldOf(a);
		const fb = foldOf(b);
		if(fa === null || fb === null){
			return;
		}
		let mid = (fa + fb) / 2;
		if(Math.abs(fa - fb) > 45){
			mid = (mid + 45) % 90;
		}
		const hit = pts.some((p)=>{
			if(!p || p.id === a || p.id === b || !Number.isFinite(Number(p.lon))){
				return false;
			}
			const fp = ((Number(p.lon) % 90) + 90) % 90;
			return dialDist(fp, mid) <= orb;
		});
		if(hit){
			const m = medicalMeaning(a, b);
			if(m){
				medHits.push(`${factorLabel(a)}/${factorLabel(b)}=${m.temperament}`);
			}
		}
	});
	if(medHits.length){
		out.push(`医学四液中点(本盘激活)：${medHits.join('；')}`);
		out.push('（仅为体质倾向参考，不替代医疗诊断）');
	}

	// ── [组合盘](B5):开启且伙伴点集可得时附(extras.compositePts 由异步快照链拉取;页面中点 Tab 无此数据则跳)。 ──
	const cpts = extras && Array.isArray(extras.compositePts) ? extras.compositePts : null;
	if(disp.showComposite && cpts && cpts.length){
		out.push('[组合盘]');
		out.push(`与「${extras.partnerLabel || '叠盘对象'}」逐因子取近中点(关系本身之盘);点位如下：`);
		cpts.slice(0, 24).forEach((pt)=>{
			out.push(`  ${msg(pt.id)}：${Number(pt.lon).toFixed(2)}°`);
		});
	}

	// ── [戴维森盘](B5):开启且后端返回时附(时空中点真实起盘;数据随 /germany/midpoint 的 davison 字段)。 ──
	const dav = result && result.davison && typeof result.davison === 'object' ? result.davison : null;
	if(disp.showDavison && dav && Array.isArray(dav.points) && dav.points.length){
		out.push('[戴维森盘]');
		out.push(`时空中点真实起盘：UT ${dav.utc || '—'} · 纬 ${Number(dav.lat).toFixed(3)}° · 经 ${Number(dav.lon).toFixed(3)}°`);
		dav.points.slice(0, 24).forEach((pt)=>{
			out.push(`  ${msg(pt.id)}：${Number(pt.lon).toFixed(2)}°${Number(pt.lonspeed) < 0 ? '（逆）' : ''}`);
		});
		if(dav.angles){
			Object.keys(dav.angles).forEach((aid)=>out.push(`  ${msg(aid)}：${Number(dav.angles[aid]).toFixed(2)}°`));
		}
	}

	// ── [虚星参考](A2):启用虚星的流派下附三套周期口径,使 AI 知晓位置计算基准。 ──
	if(disp.showTnp !== false && disp.school !== 'cosmo'){
		out.push('[虚星参考]');
		out.push(TNP_CALIBRE_NOTE);
		tnpReferenceList().forEach((r)=>{
			const pc = r.periodC != null ? `/丙${r.periodC}` : '';
			out.push(`  ${r.label}(${TNP_GROUP_LABEL[r.group]})：周期 甲${r.periodA}/乙${r.periodB}${pc} 年 · ${r.au}AU · ${r.keyword}`);
		});
	}

	return out;
}

// PERF-R8 P2(数据层空闲预热):按当前盘 fields 预热 /germany/midpoint —— 与量化盘
// (germanytech,辅盘默认子页)首点的 requestChart 同一构造:fieldsToParams(fields) +
// 显示口径出参 germanyMidpointRequestParams(与 AstroMidpoint.midpointDisplayParams 同一单源,
// 含 declination / frames / strictFactors / davison;此前自拼 school/orb/personalOrb 三键,上游扩键后
// body 不再同键 ⇒ 预热静默落空)→ url+body 逐字节一致 → requestDedupe L1/L2 命中。silent 丢结果,
// 绝不 setState/dispatch。失败静默。
export async function warmGermanyMidpoint(fields){
	try{
		if(!fields || !fields.date || !fields.date.value || !fields.date.value.format){ return null; }
		const params = fieldsToParams(fields);
		const disp = getStoredUranianDisplay();
		const schoolParams = germanyMidpointRequestParams(disp, disp.showDavison ? firstSynastryPartnerParams(disp) : null);
		return await request(`${Constants.ServerRoot}/germany/midpoint`, {
			body: JSON.stringify({ ...params, ...schoolParams }),
			silent: true,
			// PERF-R9 Ship 7:预热/预取一律零重试(显式声明,不吃调用链上的任何重试默认值)。
			retry: { retries: 0 },
		});
	}catch(e){
		return null; // 预热失败静默:首点回到冷即付的现状
	}
}

// /germany/midpoint 的显示口径出参单源在 UranianSchools(中点页 / 90° 中点盘 / AI 无头重算三路共用;此处转出,旧引用路径不变)。
export { germanyMidpointRequestParams };

// 赤纬接触(平行 / 反平行)全表:左栏「赤纬接触」开着(disp.showDeclination≠false,缺省开)即进快照,不受汉堡门控 ——
// 与 90°中点盘右栏同一份后端 declination 数据、同一开关(此前只在汉堡段里报前 6 对,缺省 classic 不进汉堡段 → 页面列着、AI 看不见,
// 挂载齿轮开 / 关也对正文零作用)。后端没给该字段(关了赤纬 / 旧后端)= 不产段。
export function buildDeclinationSection(disp, result){
	const out = [];
	if(!disp || disp.showDeclination === false){ return out; }
	const decl = result && result.declination && typeof result.declination === 'object' ? result.declination : null;
	if(!decl){ return out; }
	const par = Array.isArray(decl.parallel) ? decl.parallel : [];
	const cp = Array.isArray(decl.contraParallel) ? decl.contraParallel : [];
	const deg = (v)=>(Number.isFinite(Number(v)) ? `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(2)}°` : '—');
	out.push('[赤纬接触]');
	out.push('（平行≈合：两点赤纬同号、相差在容许度内；反平行≈冲：异号、绝对值相差在容许度内；行星与虚星入算，四轴不入算）');
	if(!par.length && !cp.length){
		out.push('容许度内暂无平行 / 反平行');
		return out;
	}
	out.push('| 接触 | 点对 | 赤纬 | 差 |');
	out.push('| --- | --- | --- | --- |');
	par.forEach((p)=>out.push(`| 平行 | ${msg(p.a)} ∥ ${msg(p.b)} | ${deg(p.decA)} / ${deg(p.decB)} | ${Number.isFinite(Number(p.delta)) ? Number(p.delta).toFixed(2) : '—'}° |`));
	cp.forEach((p)=>out.push(`| 反平行 | ${msg(p.a)} ⥮ ${msg(p.b)} | ${deg(p.decA)} / ${deg(p.decB)} | ${Number.isFinite(Number(p.delta)) ? Number(p.delta).toFixed(2) : '—'}° |`));
	return out;
}

// 供 AI 分析无头复算：取本命西洋盘 + 中点盘，生成量化盘快照（不依赖组件挂载）。
export async function buildGermanySnapshotForFields(fields, dispOverride){
	if(!fields){
		return '';
	}
	const params = fieldsToParams(fields);
	const chartData = await request(`${Constants.ServerRoot}/chart`, {
		body: JSON.stringify({ ...params, cid: null }),
		silent: true,
	});
	const chartObj = chartData && chartData[Constants.ResultKey] ? chartData[Constants.ResultKey] : null;
	// 流派/赤纬随「90°中点盘」存储派生(同盘口径);默认 classic → schoolParams=后端默认、declination 默认开,既有段字节零回归。
	// dispOverride:AI 挂载齿轮覆盖(school/orb/orbPersonal/strictFactors/showDeclination/frames);
	// 缺省 = 全局显示仓原值(现状零回归)。
	const dispReq = { ...getStoredUranianDisplay(), ...(dispOverride && typeof dispOverride === 'object' ? dispOverride : {}) };
	// 供给面与 90°盘页面同参面(第3组):strictFactors/frames(live+东点)/davison 条件下发——
	// 默认全关时逐字节同旧请求(零回归);开启后快照与页面判读永不分叉。
	const partnerParams = (dispReq.showComposite || dispReq.showDavison) ? firstSynastryPartnerParams(dispReq) : null;
	const schoolReq = germanyMidpointRequestParams(dispReq, dispReq.showDavison ? partnerParams : null);
	const mpData = await request(`${Constants.ServerRoot}/germany/midpoint`, {
		body: JSON.stringify({ ...params, ...schoolReq }),
		silent: true,
	});
	const result = mpData && mpData[Constants.ResultKey] ? mpData[Constants.ResultKey] : null;
	if(!result){
		return '';
	}
	// [组合盘] 段数据:开启且伙伴可解析(命盘库来源)时拉伙伴盘点,前端近中点合成。
	let extras = null;
	if(dispReq.showComposite && partnerParams){
		try{
			const [pcData, pmData] = await Promise.all([
				request(`${Constants.ServerRoot}/chart`, { body: JSON.stringify({ ...partnerParams, cid: null }), silent: true }),
				request(`${Constants.ServerRoot}/germany/midpoint`, { body: JSON.stringify({ ...partnerParams, ...schoolToBackendParams(dispReq.school) }), silent: true }),
			]);
			const pChart = pcData && pcData[Constants.ResultKey] ? pcData[Constants.ResultKey] : null;
			const pMp = pmData && pmData[Constants.ResultKey] ? pmData[Constants.ResultKey] : null;
			const pPts = chartToPoints(pChart);
			if(pMp && Array.isArray(pMp.tnp)) pMp.tnp.forEach((t)=>pPts.push({ id: t.id, lon: t.lon }));
			const natalPts = uranianNatalPoints(chartObj, result, dispReq);
			const cpts = compositeChart(natalPts, pPts);
			if(cpts.length) extras = { compositePts: cpts, partnerLabel: partnerParams.name || '叠盘对象' };
		}catch(e){ /* 伙伴盘拉取失败 → 跳过组合段(仅数据可得时附) */ }
	}
	// 合并后的显示口径一并传入正文:此前正文 [行星图][映点][中点列表][汉堡学派要素] 重新读全局显示仓,
	// 与后端段(随 dispReq)成「一份快照两套口径」;页面路径不传 = 读全局 = 现状字节不变。
	let text = buildGermanySnapshotText(params, chartObj, result, fields, extras, dispReq);
	// 时间层·行运接触:挂载给了目标时刻(transitAt)才出(缺省逐字节同旧)
	if(dispReq.transitAt && parseDateParts(`${dispReq.transitAt}`.trim())){
		try{
			const natalPts = uranianNatalPoints(chartObj, result, dispReq);
			const tSec = await uranianTransitSection(params, dispReq, natalPts);
			if(tSec){ text = `${text}\n\n${tSec}`; }
		}catch(e){ /* 行运盘取不到 → 不出时间层 */ }
	}
	// 叠盘接触:只认挂载齿轮这一次给的叠盘对象(命盘库档案)—— 对方因子落本命单点 / 中点轴(与页面「叠盘」同一 crossContacts)。
	// 不读 90° 盘页面存下的叠盘对象:页面快照本就没有这一段,读了就成了「在盘上叠过一次,此后每个人的无头快照都带上那个人」
	const gearSyn = dispOverride && Array.isArray(dispOverride.synastryPeople) && dispOverride.synastryPeople.length ? dispOverride.synastryPeople : null;
	const synPartner = gearSyn ? firstSynastryPartnerParams({ ...dispReq, synastryPeople: gearSyn }) : null;
	if(synPartner){
		try{
			const [pcData, pmData] = await Promise.all([
				request(`${Constants.ServerRoot}/chart`, { body: JSON.stringify({ ...synPartner, cid: null }), silent: true }),
				request(`${Constants.ServerRoot}/germany/midpoint`, { body: JSON.stringify({ ...synPartner, ...schoolToBackendParams(dispReq.school) }), silent: true }),
			]);
			const pChart = pcData && pcData[Constants.ResultKey] ? pcData[Constants.ResultKey] : null;
			if(pChart){
				const pMp = pmData && pmData[Constants.ResultKey] ? pmData[Constants.ResultKey] : null;
				const pPts = uranianPointsWithTnp(chartToPoints(pChart), pMp && pMp.tnp, dispReq);
				const natalPts = uranianNatalPoints(chartObj, result, dispReq);
				const base = Number(dispReq.dialBase) > 0 ? Number(dispReq.dialBase) : 90;
				const orb = Number(dispReq.orb) > 0 ? Number(dispReq.orb) : 1;
				text = `${text}\n\n${uranianCrossContactText(natalPts, pPts, { base, orb, title: '[叠盘接触]', note: `「${synPartner.name || '叠盘对象'}」的因子落本命单点 / 中点轴`, who: '对方', none: '容许度内无叠盘接触' })}`;
			}
		}catch(e){ /* 对方盘取不到 → 不出该段 */ }
	}
	// 时间层·次限推运接触:挂载给了推至时刻(progressedAt)才出(缺省逐字节同旧)
	if(dispReq.progressedAt && parseDateParts(`${dispReq.progressedAt}`.trim())){
		try{
			const natalPts = uranianNatalPoints(chartObj, result, dispReq);
			const pSec = await uranianProgressedSection(params, dispReq, natalPts);
			if(pSec){ text = `${text}\n\n${pSec}`; }
		}catch(e){ /* 推运取不到 → 不出该段 */ }
	}
	// 时间层·图形星历:挂载给了区间(ephemStart / ephemEnd)才出(缺省逐字节同旧)
	if(gephemRangeOf(dispReq)){
		try{
			const gSec = await uranianGraphicEphemerisSection(params, dispReq, chartObj);
			if(gSec){ text = `${text}\n\n${gSec}`; }
		}catch(e){ /* 星历取不到 → 不出该段 */ }
	}
	return text;
}

// 图形星历区间:起止都给且是合法日期才算;超过 366 天按页面同口径截到起点后 366 天(后端逐日星历上限)
export function gephemRangeOf(disp){
	const s = disp && `${disp.ephemStart || ''}`.trim();
	const e = disp && `${disp.ephemEnd || ''}`.trim();
	if(!s || !e || !parseDateParts(s) || !parseDateParts(e)){ return null; }
	const js = civilJdnOfDateStr(datePartOf(s));
	let je = civilJdnOfDateStr(datePartOf(e));
	if(!Number.isFinite(js) || !Number.isFinite(je) || je < js){ return null; }
	const truncated = je - js > 366;
	if(truncated){ je = js + 366; }
	return { start: civilDateStrOfJdn(js), end: civilDateStrOfJdn(je), truncated };
}

// 图形星历段:与页面「图形星历」同一取数(/astroextra/ephemeris 逐日黄经、同一组行运行星、页面保存的盘基 / 含月亮)
//   与同一组本命参考线(行星 / 交点 / 上升中天 / 白羊点),交点按日内插(graphicEphemerisCrossings,页面图上两线相交处)。
//   盘基:挂载给了 90 / 45 / 22.5 用它,否则随页面保存值。
export async function uranianGraphicEphemerisSection(params, disp, chartObj){
	const rg = gephemRangeOf(disp);
	if(!rg){ return ''; }
	const st = storedGephemDisp();
	const base = [90, 45, 22.5].indexOf(Number(disp.dialBase)) >= 0 ? Number(disp.dialBase) : st.base;
	const planets = st.includeMoon ? [AstroConst.MOON, ...GEPHEM_DEFAULT_PLANETS] : GEPHEM_DEFAULT_PLANETS;
	const body = {
		date: params.date, time: params.time, zone: params.zone, lat: params.lat, lon: params.lon, gpsLat: params.gpsLat, gpsLon: params.gpsLon,
		hsys: params.hsys, zodiacal: params.zodiacal, siderealAyanamsa: params.siderealAyanamsa,
		startDate: toSlashDate(rg.start), endDate: toSlashDate(rg.end), startTime: '00:00:00', endTime: '00:00:00', planets, includeTransits: false,
	};
	const data = await request(`${Constants.ServerRoot}/astroextra/ephemeris`, { body: JSON.stringify(body), silent: true });
	const res = data && data[Constants.ResultKey] ? data[Constants.ResultKey] : null;
	const rows = res && Array.isArray(res.dailyPositions) ? res.dailyPositions : [];
	if(!rows.length){ return ''; }
	return graphicEphemerisText(rows, planets, gephemNatalLines(chartObj), base, rg);
}
// 纯函数(jest 直测):回段文本;区间内无接触也出段并说明
export function graphicEphemerisText(rows, planets, natal, base, rg){
	const hits = graphicEphemerisCrossings(rows, planets, natal, base);
	const pl = planets.map((p)=>factorLabel(p)).join(' ');
	const out = ['[图形星历]', `(${rg.start} 至 ${rg.end}${rg.truncated ? '(超过 366 天,已截到起点后 366 天)' : ''};盘基 ${dialBaseDegText(base)};行运 ${pl} 对本命行星 / 交点 / 上升中天 / 白羊点;按日内插,误差约 1 日)`];
	if(!hits.length){ out.push('区间内行运折叠线与本命参考线无交点'); return out.join('\n'); }
	const MAX = 80;
	hits.slice(0, MAX).forEach((h)=>{
		const j = civilJdnOfDateStr(datePartOf(`${h.fromDate}`)) + Math.round(h.frac);
		const day = Number.isFinite(j) ? civilDateStrOfJdn(j) : `${h.fromDate}`;
		out.push(`  ${day} 行运 ${factorLabel(h.planet)} ${h.aspect}° 本命 ${factorLabel(h.natal)}${h.retro ? '(逆行)' : ''}`);
	});
	if(hits.length > MAX){ out.push(`  …另有 ${hits.length - MAX} 条(按日期截前 ${MAX};缩短区间可看全)`); }
	return out.join('\n');
}

// 行运接触段:与 90° 盘「行运」环同一取数(同地点在目标时刻起盘 + 中点服务带流派参数取 TNP),
// 行运因子落本命单点或中点轴容许度内即一条(crossContacts,与叠盘接触同一函数);盘基 / 容许度随显示口径(挂载可覆盖)。
export async function uranianTransitSection(params, disp, natalPts){
	const at = `${disp.transitAt}`.trim();
	const time = (at.split(/[ T]/)[1] || '12:00').slice(0, 8);
	const tParams = { ...params, date: toSlashDate(datePartOf(at)), time: time.length === 5 ? `${time}:00` : time };
	const [cData, mData] = await Promise.all([
		request(`${Constants.ServerRoot}/chart`, { body: JSON.stringify({ ...tParams, cid: null }), silent: true }),
		request(`${Constants.ServerRoot}/germany/midpoint`, { body: JSON.stringify({ ...tParams, ...schoolToBackendParams(disp.school) }), silent: true }),
	]);
	const tChart = cData && cData[Constants.ResultKey] ? cData[Constants.ResultKey] : null;
	if(!tChart){ return ''; }
	const tMp = mData && mData[Constants.ResultKey] ? mData[Constants.ResultKey] : null;
	const tPts = uranianPointsWithTnp(chartToPoints(tChart), tMp && tMp.tnp, disp);
	return uranianTransitContactText(natalPts, tPts, { base: Number(disp.dialBase) > 0 ? Number(disp.dialBase) : 90, orb: Number(disp.orb) > 0 ? Number(disp.orb) : 1, at });
}
// 纯函数(jest 直测):回段文本;无接触也出段并说明(AI 知道查过了)
export function uranianTransitContactText(natalPts, transitPts, { base, orb, at }){
	const hits = crossContacts(natalPts, transitPts, base, orb);
	const out = ['[行运接触]', `(${at} 的行运因子落本命单点 / 中点轴;盘基 ${dialBaseDegText(base)}·容许 ${orb}°)`];
	if(!hits.length){ out.push('容许度内无行运接触'); return out.join('\n'); }
	hits.slice(0, 30).forEach((h)=>{
		const target = h.a2 ? `本命 ${factorLabel(h.a1)}/${factorLabel(h.a2)} 中点` : `本命 ${factorLabel(h.a1)}`;
		out.push(`  行运 ${factorLabel(h.b)} → ${target}(差 ${Number(h.sep).toFixed(2)}°)`);
	});
	if(hits.length > 30){ out.push(`  …另有 ${hits.length - 30} 条(按差距由小到大截前 30)`); }
	return out.join('\n');
}

// 次限推运接触段:与 90° 盘「次限推运」环同一出口(/astroextra/progressions 的 secondary;一天 = 一年),
// 推运因子落本命单点或中点轴容许度内即一条(crossContacts,与行运 / 叠盘接触同一函数);盘基 / 容许度随显示口径(挂载可覆盖)。
export async function uranianProgressedSection(params, disp, natalPts){
	const at = `${disp.progressedAt}`.trim();
	const targetDate = datePartOf(at).replace(/\//g, '-');
	const tm = (at.split(/[ T]/)[1] || '12:00').slice(0, 8);
	const data = await request(`${Constants.ServerRoot}/astroextra/progressions`, {
		body: JSON.stringify({ ...params, targetDate, targetTime: tm.length === 5 ? `${tm}:00` : tm, orb: 1.5 }), silent: true, timeoutMs: 45000,
	});
	const res = data && data[Constants.ResultKey] ? data[Constants.ResultKey] : null;
	const sec = res && Array.isArray(res.methods) ? res.methods.find((m)=>m.method === 'secondary') : null;
	const pts = uranianPointsWithTnp(sec && Array.isArray(sec.positions) ? sec.positions.filter((x)=>x && Number.isFinite(Number(x.lon))).map((x)=>({ id: x.id, lon: Number(x.lon) })) : [], null, disp);
	if(!pts.length){ return ''; }
	return uranianProgressedContactText(natalPts, pts, { base: Number(disp.dialBase) > 0 ? Number(disp.dialBase) : 90, orb: Number(disp.orb) > 0 ? Number(disp.orb) : 1, at, progressedDate: sec.progressedDate && sec.progressedDate.date ? `${sec.progressedDate.date}` : '' });
}
// 纯函数(jest 直测):回段文本;无接触也出段并说明
export function uranianProgressedContactText(natalPts, progPts, { base, orb, at, progressedDate }){
	return uranianCrossContactText(natalPts, progPts, { base, orb, title: '[次限推运接触]', note: `推至 ${at}${progressedDate ? ` · 推运日 ${progressedDate}` : ''};一天 = 一年;推运因子落本命单点 / 中点轴`, who: '推运', none: '容许度内无推运接触' });
}
// 外来因子(推运 / 叠盘对方)落本命单点 / 中点轴的接触段(crossContacts 同一判据;按差距由小到大截前 30)
export function uranianCrossContactText(natalPts, otherPts, { base, orb, title, note, who, none }){
	const hits = crossContacts(natalPts, otherPts, base, orb);
	const out = [title, `(${note};盘基 ${dialBaseDegText(base)}·容许 ${orb}°)`];
	if(!hits.length){ out.push(none); return out.join('\n'); }
	hits.slice(0, 30).forEach((h)=>{
		const target = h.a2 ? `本命 ${factorLabel(h.a1)}/${factorLabel(h.a2)} 中点` : `本命 ${factorLabel(h.a1)}`;
		out.push(`  ${who} ${factorLabel(h.b)} → ${target}(差 ${Number(h.sep).toFixed(2)}°)`);
	});
	if(hits.length > 30){ out.push(`  …另有 ${hits.length - 30} 条(按差距由小到大截前 30)`); }
	return out.join('\n');
}

// 挂载齿轮 → 显示仓同名键(regenChart 量化盘分支用;留空 = 随全局显示口径)。校时事件写成「事件名@YYYY-MM-DD[@类别]」
// 齿轮开关只收快照里有载体的:TNP(剔不剔虚星)/ 宿命点(入不入点集)/ 组合盘 / 戴维森盘(给了叠盘对象才出段)。
// 映点 / 中点排序表 / 行星图三段正文恒出(AI 完整读盘;页面上这三个开关只管右栏卡片),和点 / 差距 / 十字指针是指针读数,
// 扩展映点轴只在 360° 盘有别(快照只有 ≤90° 折叠盘)—— 这七个在齿轮上拨了正文不变,已撤下;旧档里存着的也不再读。
const URANIAN_GEAR_SWITCH_KEYS = ['showTnp', 'showVertex', 'showComposite', 'showDavison'];
const RECTIFY_TYPE_OF = { 婚姻: 'marriage', 生育: 'children', 事业: 'career', 迁居: 'move', 丧亲: 'loss', 意外: 'accident', 其他: 'other' };
export function parseRectifyEventsText(s){
	return `${s || ''}`.split(/[;;\n]+/).map((x)=>x.trim()).filter(Boolean).map((seg)=>{
		const [label, date, kind] = seg.split('@').map((x)=>`${x || ''}`.trim());
		const d = date && /^-?\d{1,5}-\d{1,2}-\d{1,2}$/.test(date) && parseDateParts(date) ? date : '';   // 带符号 1–5 位年(公元前 / 五位年)
		const type = RECTIFY_TYPE_OF[kind] || (Object.values(RECTIFY_TYPE_OF).indexOf(kind) >= 0 ? kind : 'other');
		return d ? { label: label || '', date: d, type } : null;
	}).filter(Boolean).slice(0, 20);
}
export function uranianGearOverride(record){
	const r = record || {};
	const has = (v)=>v !== undefined && v !== null && `${v}` !== '';
	const out = {};
	URANIAN_GEAR_SWITCH_KEYS.forEach((k)=>{ if(has(r[k])){ out[k] = (r[k] === 1 || r[k] === '1' || r[k] === true); } });
	if(has(r.formula)){ out.formula = `${r.formula}`.trim().slice(0, 120); }
	if(has(r.focusFactor)){ out.focusFactor = `${r.focusFactor}`; }
	if(has(r.rectifyEvents)){ const ev = parseRectifyEventsText(r.rectifyEvents); if(ev.length){ out.rectifyEvents = ev; } }
	if(has(r.synastryPartnerId)){ out.synastryPeople = [`${LIB_PREFIX}${`${r.synastryPartnerId}`.trim()}`]; }
	if(has(r.progressedAt) && parseDateParts(`${r.progressedAt}`.trim())){ out.progressedAt = `${r.progressedAt}`.trim(); }
	return out;
}

// 六宫框全框×全点落宫表:页签「六宫框」开着(disp.showHouseFrames≠false)即进快照,不受汉堡门控;
// 此前只在汉堡段里报「太阳局四点」。落宫取后端 frames[key].placements[id],缺则按 cusps 前端定宫(与六宫框页 tableRows 同式)。
// 六框中性命名(定局法),与 UranianHouseFrames 同表。
const HF_FRAMES = [
	['meridian', '子午局'], ['ascendant', '上升局'], ['sun', '太阳局'], ['moon', '月亮局'], ['node', '交点局'], ['earth', '地球局'],
];
export function buildHouseFramesSection(disp, result, dialPoints){
	const out = [];
	if(!disp || disp.showHouseFrames === false){ return out; }
	const frames = result && result.houseFrames && result.houseFrames.frames ? result.houseFrames.frames : null;
	if(!frames){ return out; }
	const keys = HF_FRAMES.filter(([k])=>frames[k] && (frames[k].placements || Array.isArray(frames[k].cusps)));
	if(!keys.length){ return out; }
	const pts = Array.isArray(dialPoints) ? dialPoints : [];
	if(!pts.length){ return out; }
	const houseOf = (f, pt)=>{
		const pl = f.placements || null;
		if(pl && pl[pt.id]){ return `${pl[pt.id]}`; }
		if(Array.isArray(f.cusps) && f.cusps.length === 12){ return `${planetHouse(pt.lon, f.cusps)}`; }
		return '—';
	};
	out.push('[六宫框落宫]');
	out.push('（子午局=东点 1 宫头·天顶 10 宫头赤道分宫；上升/太阳/月亮/交点/地球局=等宫；太阳局太阳落 4 宫、月亮局太阴落 10 宫、地球局 1 宫头恒 180°）');
	out.push(`| 点 | ${keys.map(([, l])=>l).join(' | ')} |`);
	out.push(`| --- | ${keys.map(()=>'---').join(' | ')} |`);
	pts.forEach((pt)=>{
		out.push(`| ${msg(pt.id)} | ${keys.map(([k])=>houseOf(frames[k], pt)).join(' | ')} |`);
	});
	return out;
}

// 校时预览段:与「校时」页签同一纯函数 rectificationHits(事件日期→弧年×速率→推进 MC/Asc→命中本命因子);
// 有待校事件才产段。Asc 微调滑块是即时预览态(松手即弃),不进快照;命中表按 0 微调。
const RECTIFY_TYPE_CN = { marriage: '婚姻', children: '生育', career: '事业', move: '迁居', loss: '丧亲', accident: '意外', other: '其他' };
// 中点坐标:行星中点页选了赤经 / 赤纬时,后端 coordMidpoints 的接触全表进快照(与页面同一份数据;黄经缺省不成段)。
export function buildCoordMidpointSection(disp, result){
	const coord = disp && (disp.mpCoord === 'ra' || disp.mpCoord === 'decl') ? disp.mpCoord : null;
	const cm = result && result.coordMidpoints ? result.coordMidpoints : null;
	if(!coord || !cm || cm.coord !== coord){ return []; }
	const unit = coord === 'ra' ? '赤经' : '赤纬';
	const out = ['[中点坐标]', `坐标：${unit}(${coord === 'ra' ? '赤经近轴中点,合 / 刑 / 冲' : '两点赤纬平均,平行 / 反平行'})`];
	const asp = (a)=>(a === 'parallel' ? '平行' : (a === 'contraParallel' ? '反平行' : `${a}°`));
	const rows = Array.isArray(cm.contacts) ? cm.contacts : [];
	if(!rows.length){
		out.push(`容许度内没有星体落在${unit}中点上`);
		return out;
	}
	rows.slice(0, 80).forEach((c)=>out.push(`${msg(c.id)} ${asp(c.aspect)} ${msg(c.idA)}/${msg(c.idB)} · 差 ${Number(c.delta).toFixed(2)}°`));
	return out;
}

// 公式求解:90°中点盘右栏写了公式就进快照(不受汉堡门控;与盘面同一函数、同一盘基 / 容许度 / 聚焦因子)。
export function buildFormulaSection(disp, dialPoints){
	const formula = disp && typeof disp.formula === 'string' ? disp.formula.trim() : '';
	if(!formula){ return []; }
	const pts = Array.isArray(dialPoints) ? dialPoints : [];
	const base = Number(disp.dialBase) > 0 ? Number(disp.dialBase) : 90;
	const orb = Number.isFinite(Number(disp.orb)) && Number(disp.orb) > 0 ? Number(disp.orb) : 1;
	const focus = disp.focusFactor && pts.some((p)=>p.id === disp.focusFactor) ? disp.focusFactor : '';
	const r = solveFormula(formula, pts, base, orb, { focus });
	const out = ['[公式求解]'];
	if(!r.ok){
		out.push(`公式：${formula}(无法求值:${r.error})`);
		return out;
	}
	out.push(`公式：${formula} → 敏感点 ${r.lon.toFixed(2)}° · 盘基 ${dialBaseLabel(base)} · 容许 ${orb}°${focus ? ` · 聚焦 ${factorLabel(focus)}` : ''}`);
	out.push(r.hits.length ? `落点：${r.hits.map(formulaHitText).join('；')}` : '落点：容许度内没有因子或中点落在敏感点上');
	return out;
}

export function buildRectifySection(disp, params, dialPoints){
	const out = [];
	const events = disp && Array.isArray(disp.rectifyEvents) ? disp.rectifyEvents.filter((e)=>e && e.date) : [];
	if(!events.length){ return out; }
	// 出生时刻经民用历单源(公元前 / 1582 以前儒略历 / 公元 1–99 年都对;不用 moment(串, 格式))
	const birth = params && params.date ? momentOfCivilDateTimeStr(`${params.date} ${params.time || '00:00:00'}`) : null;
	if(!birth || !birth.isValid()){ return out; }
	const pts = Array.isArray(dialPoints) ? dialPoints : [];
	const lonOf = (id)=>{ const o = pts.find((p)=>p.id === id); return o && Number.isFinite(Number(o.lon)) ? Number(o.lon) : null; };
	const angles = {};
	const mc = lonOf(AstroConst.MC); const asc = lonOf(AstroConst.ASC);
	if(mc != null){ angles.mc = mc; }
	if(asc != null){ angles.asc = asc; }
	const base = Number(disp.dialBase) > 0 ? Number(disp.dialBase) : 90;
	const orb = Number.isFinite(Number(disp.orb)) && Number(disp.orb) > 0 ? Number(disp.orb) : 1;
	const saKey = SA_RATE[disp.saKey] ? disp.saKey : 'naibod';
	const evInput = events.map((ev, i)=>{
		const when = moment(ev.date);
		const years = when.isValid() ? (when.valueOf() - birth.valueOf()) / (86400000 * 365.2422) : NaN;
		return { label: (ev.label && `${ev.label}`.trim()) ? `${ev.label}` : `事件${i + 1}`, years, type: ev.type, dateText: when.isValid() ? when.format('YYYY-MM-DD') : '' };
	});
	const results = rectificationHits(evInput, angles, pts, base, orb, SA_RATE[saKey]);
	out.push('[校时预览]');
	out.push(`（已录事件推进 MC/Asc 看是否触动本命因子，只预览不改盘；盘基 ${dialBaseDegText(base)}·容许 ${orb}°·太阳弧 ${({ oneDeg: '1°/年', cardan: '59′12″', naibod: '均日弧' })[saKey] || '均日弧'}；1°MC≈4 分钟出生时间）`);
	out.push('| 事件 | 类型 | 日期 | 弧° | 命中(轴→本命因子·角距) |');
	out.push('| --- | --- | --- | --- | --- |');
	results.forEach((r, i)=>{
		const ev = evInput[i] || {};
		const hits = (r.hits || []).slice(0, 8).map((h)=>`${h.angle}→${msg(h.factor)}·${h.sep.toFixed(2)}°`).join('，') || '无命中';
		out.push(`| ${r.event} | ${RECTIFY_TYPE_CN[ev.type] || '其他'} | ${ev.dateText || '—'} | ${Number.isFinite(r.arc) ? r.arc.toFixed(2) : '—'} | ${hits} |`);
	});
	const total = results.reduce((n, r)=>n + (r.hits ? r.hits.length : 0), 0);
	out.push(`命中合计：${total}`);
	return out;
}

// TNP 判据与页面 filterByTnp 同:天王星派八虚星算 TNP,白羊点不算
function isTnpFactor(id){ return AstroText.isUranian(id) && id !== AstroConst.ARIES_POINT; }
function filterTnpAspects(aspects){
	const out = {};
	Object.keys(aspects || {}).forEach((k)=>{
		if(isTnpFactor(k)){ return; }
		out[k] = (aspects[k] || []).filter((asp)=>{
			const mid = (asp && asp.midpoint) || {};
			const a = mid.idA !== undefined ? mid.idA : (asp && asp.idA);
			const b = mid.idB !== undefined ? mid.idB : (asp && asp.idB);
			return !isTnpFactor(a) && !isTnpFactor(b);
		});
	});
	return out;
}
// 外来 / 本命点集按 TNP 开关取舍(行运 / 推运 / 叠盘接触段与正文同一口径)
export function uranianPointsWithTnp(points, tnps, disp){
	const out = (points || []).slice();
	if(disp && disp.showTnp === false){ return out.filter((p)=>!isTnpFactor(p.id)); }
	(Array.isArray(tnps) ? tnps : []).forEach((x)=>out.push({ id: x.id, lon: x.lon }));
	return out;
}
// 本命点集(与 90° 盘 natalPoints 同一口径):盘上各点 + 虚星(随 TNP 开关)+ 白羊点 + 开着的东点 / 宿命点。
// 行运 / 推运 / 叠盘接触段与组合盘都用这一份(此前这几段漏了白羊点与两个可选点,与正文、页面不是同一组点)
export function uranianNatalPoints(chartObj, result, disp){
	const out = uranianPointsWithTnp(chartToPoints(chartObj), result && result.tnp, disp);
	out.push({ id: AstroConst.ARIES_POINT, lon: 0 });
	uranianOptionalPoints(disp, result && result.houseFrames).forEach((p)=>out.push(p));
	return out;
}

export function buildGermanySnapshotText(params, chartObj, result, fields, extras, dispIn){
	const lines = [];
	// 流派/容许度随「90°中点盘」存储派生(与盘一致);缺省 classic → 个人点含白羊+南交、orb 1°,即现状口径。
	// 无头挂载路径传入合并口径 dispIn(全局仓 + 齿轮覆盖),正文与请求同源。
	const disp = (dispIn && typeof dispIn === 'object') ? dispIn : getStoredUranianDisplay();
	// TNP 关(与 90° 盘「全链路 TNP 过滤」同):虚星不进中点表 / 中点相位 / 折叠盘 / 读数(白羊点照留);缺省开 = 逐字节同旧
	const hideTnp = disp.showTnp === false;
	const midpoints = (result && result.midpoints ? result.midpoints : []).filter((m)=>!hideTnp || (!isTnpFactor(m.idA) && !isTnpFactor(m.idB)));
	const aspects = hideTnp ? filterTnpAspects(result && result.aspects ? result.aspects : {}) : (result && result.aspects ? result.aspects : {});

	lines.push('[起盘信息]');
	lines.push(`日期：${params.date} ${params.time}`);
	lines.push(`时区：${params.zone}`);
	lines.push(`经纬度：${params.lon} ${params.lat}`);
	if(params.zodiacal !== undefined){
		lines.push(`黄道：${msg(AstroConst.ZODIACAL[params.zodiacal])}`);
	}
	if(params.hsys !== undefined){
		lines.push(`宫制：${msg(AstroConst.HouseSys[params.hsys])}`);
	}

	const astroText = buildAstroSnapshotContent(chartObj, fields);
	const baseSections = pickAstroSections(astroText, ['宫位宫头', '行星']);
	if(baseSections){
		lines.push('');
		lines.push(baseSections);
	}

	lines.push('');
	lines.push('[中点]');
	if(midpoints.length === 0){
		lines.push('暂无中点数据');
	}else{
		// 中点逐行改 GFM 表(经 v1/v2 归一器直通、docx/PDF 渲染真表)。
		// 单元格值表达式逐字同源:msg(idA)/msg(idB)/formatSignDegree;
		// 因子对分隔「|」→「/」(GFM 单元格不容裸竖线,与本文[中点列表]既有对记号一致)。
		lines.push('| 中点 | 位置 |');
		lines.push('| --- | --- |');
		midpoints.forEach((item)=>{
			lines.push(`| ${msg(item.idA)} / ${msg(item.idB)} | ${formatSignDegree(item.sign, item.signlon)} |`);
		});
	}

	lines.push('');
	lines.push('[TNP星体]');
	const tnpList = hideTnp ? [] : (result && Array.isArray(result.tnp) ? result.tnp : []);
	if(hideTnp){
		lines.push('(TNP 显示已关:八颗超海王星不进盘面与读数,与 90° 盘同)');
	}else if(tnpList.length === 0){
		lines.push('暂无 TNP 数据');
	}else{
		lines.push('| 星体 | 位置 |');
		lines.push('| --- | --- |');
		tnpList.forEach((item)=>{
			lines.push(`| ${msg(item.id)} | ${formatSignDegree(item.sign, item.signlon)} |`);
		});
	}

	lines.push('');
	lines.push('[中点相位]');
	const aspectKeys = Object.keys(aspects || {});
	if(aspectKeys.length === 0){
		lines.push('暂无中点相位数据');
	}else{
		lines.push('| 主体 | 中点 | 相位 | 误差 |');
		lines.push('| --- | --- | --- | --- |');
		aspectKeys.forEach((key)=>{
			const arr = aspects[key] || [];
			if(arr.length === 0){
				lines.push(`| ${msg(key)} | 无 | — | — |`);
				return;
			}
			arr.forEach((asp, k)=>{
				const mid = asp.midpoint || {};
				const idA = mid.idA !== undefined ? mid.idA : asp.idA;
				const idB = mid.idB !== undefined ? mid.idB : asp.idB;
				lines.push(`| ${k === 0 ? msg(key) : '—'} | ${msg(idA)}·${msg(idB)} | ${aspectText(asp.aspect)} | ${round3(asp.delta)} |`);
			});
		});
	}

	// [90°中点盘]：把行星/三王/角点/TNP 折叠到 0–90°，度数相近者即互成硬相位(0/90/180/270)，供 AI 读盘。
	lines.push('');
	lines.push('[90°中点盘]');
	const DIAL_IDS = new Set([
		AstroConst.SUN, AstroConst.MOON, AstroConst.MERCURY, AstroConst.VENUS, AstroConst.MARS,
		AstroConst.JUPITER, AstroConst.SATURN, AstroConst.URANUS, AstroConst.NEPTUNE, AstroConst.PLUTO,
		AstroConst.NORTH_NODE, AstroConst.SOUTH_NODE, AstroConst.ASC, AstroConst.MC,
	]);
	const innerChart = (chartObj && chartObj.chart) ? chartObj.chart : (chartObj || {});
	const dialFactors = [];
	const pushFactor = (id, lon) => { const n = Number(lon); if (id && Number.isFinite(n)) dialFactors.push({ id, fold: ((n % 90) + 90) % 90 }); };
	(innerChart.objects || []).forEach((o)=>{ if(DIAL_IDS.has(o.id)) pushFactor(o.id, o.lon); });
	(innerChart.angles || []).forEach((o)=>{ if(DIAL_IDS.has(o.id)) pushFactor(o.id, o.lon); });
	tnpList.forEach((t)=>pushFactor(t.id, t.lon));
	if(dialFactors.length){ pushFactor(AstroConst.ARIES_POINT, 0); }   // 白羊点与下面的点集同一组(此前折叠表漏它,而行星图 / 映点 / 中点列表都算它);盘没取到时不单列它
	// 东点 / 宿命点:开着且六宫框回包带了黄经才入(与 90° 盘同一函数;缺省关 = 逐字节同旧)
	const optionalPts = uranianOptionalPoints(disp, result && result.houseFrames);
	optionalPts.forEach((p)=>pushFactor(p.id, p.lon));
	if(dialFactors.length === 0){
		lines.push('暂无可折叠因子');
	}else{
		lines.push('（盘基 90°；各因子折叠位相近者互成硬相位 0/90/180/270）');
		// 折叠位逐行改 GFM 表(单元格值表达式逐字同源:msg(f.id)/f.fold.toFixed(2))。
		lines.push('| 因子 | 折叠位 |');
		lines.push('| --- | --- |');
		tieSort(dialFactors, (f)=>f.fold).forEach((f)=>{   // 折叠位相等的(南北交点)保持收集时的先后
			lines.push(`| ${msg(f.id)} | ${f.fold.toFixed(2)}° |`);
		});
	}

	// 行星图 / 映点 / 中点列表(与 90° 盘右栏同口径:盘基 / 容许度 / 扩展映点轴都随显示口径,齿轮可覆盖),供 AI 完整读盘。
	const dialPoints = [];
	const pushPoint = (id, lon) => { const n = Number(lon); if (id && Number.isFinite(n)) dialPoints.push({ id, lon: n }); };
	(innerChart.objects || []).forEach((o)=>{ if(DIAL_IDS.has(o.id)) pushPoint(o.id, o.lon); });
	(innerChart.angles || []).forEach((o)=>{ if(DIAL_IDS.has(o.id)) pushPoint(o.id, o.lon); });
	tnpList.forEach((t)=>pushPoint(t.id, t.lon));
	pushPoint(AstroConst.ARIES_POINT, 0);
	optionalPts.forEach((p)=>pushPoint(p.id, p.lon));
	const snapPersonal = personalSetForSchool(disp.school);
	// 盘基随显示口径(页面右栏行星图 / 映点按当前盘基算;此前快照钉死 90°,而同一份快照里公式求解 / 接触段又按显示口径的盘基 —— 两种盘基混在一起)
	const SNAP_BASE = Number(disp.dialBase) > 0 ? Number(disp.dialBase) : 90;
	const baseText = dialBaseDegText(SNAP_BASE);
	const SNAP_ORB = Number.isFinite(Number(disp.orb)) && Number(disp.orb) > 0 ? Number(disp.orb) : 1;
	const scanOpts = { personal: snapPersonal, uranian: SNAP_URANIAN, orbPersonal: disp.orbPersonal };

	lines.push('');
	lines.push('[行星图]');
	// 聚焦因子(齿轮 / 页面同一取值):只留含它的图,与 90° 盘「行星图」卡同一函数;缺省不筛 = 逐字节同旧
	const picFocus = disp.focusFactor && dialPoints.some((p)=>p.id === disp.focusFactor) ? disp.focusFactor : '';
	const pics = focusedPlanetaryPictures(dialPoints, SNAP_BASE, SNAP_ORB, { ...scanOpts, limit: 40 }, picFocus);
	if(pics.length === 0){
		lines.push(picFocus ? `暂无含${factorLabel(picFocus)}的行星图` : '暂无行星图');
	}else{
		lines.push(`（敏感点和差式 A+B−C=D，含个人点/TNP 优先；盘基 ${baseText}${picFocus ? `；聚焦 ${factorLabel(picFocus)}：只列含它的图` : ''}）`);
		// 和差式逐行改 GFM 表(单元格值表达式逐字同源:msg(a/b/c/d)/p.sep.toFixed(2))。
		lines.push('| 和差式 A+B−C | 落点 D | 误差 |');
		lines.push('| --- | --- | --- |');
		pics.forEach((p)=>lines.push(`| ${msg(p.a)} + ${msg(p.b)} − ${msg(p.c)} | ${msg(p.d)} | ${p.sep.toFixed(2)}° |`));
	}

	lines.push('');
	lines.push('[映点]');
	const extAxes = !!disp.extendedAxes;
	const sp = spiegelContacts(dialPoints, SNAP_BASE, SNAP_ORB, { ...scanOpts, extendedAxes: extAxes });
	if(sp.length === 0){
		lines.push('暂无映点接触');
	}else{
		// 回照(180−λ)与对映(360−λ)相差 180°:盘基整除 180° 时两者折叠重合(90° / 45° 等),否则本表只列回照(与页面同一函数)
		const foldsTogether = Math.abs((180 / SNAP_BASE) - Math.round(180 / SNAP_BASE)) < 1e-9;
		lines.push(`（Spiegelpunkt 回照接触；盘基 ${baseText}${foldsTogether ? '，回照与对映折叠重合' : '，只列回照'}${extAxes ? (extendedAxesDistinct(SNAP_BASE) ? '；含 15° 固定星座镜轴（标「15°固定轴」）' : '；15° 固定星座镜轴在本盘基与基本轴重合，不另列') : ''}）`);
		// 映点接触逐行改 GFM 表(单元格值表达式逐字同源:msg(s.a)/msg(s.b)/s.sep.toFixed(2))。
		lines.push('| 映点对 | 误差 |');
		lines.push('| --- | --- |');
		sp.forEach((s)=>lines.push(`| ${msg(s.a)} ⟷ ${msg(s.b)}${s.axis === 'fixed15' ? '（15°固定轴）' : ''} | ${s.sep.toFixed(2)}° |`));
	}

	lines.push('');
	lines.push('[中点列表]');
	const mpl = midpointList(dialPoints, SNAP_BASE, scanOpts);
	if(mpl.length === 0){
		lines.push('暂无中点');
	}else{
		// 中点列表逐行改 GFM 表(单元格值表达式逐字同源:msg(m.a)/msg(m.b)/m.lon.toFixed(2))。
		// 值是近中点的黄经(0–360°,与 90° 盘「中点列表」卡同一个数),不是折叠位 —— 列名照实写(此前误标「折叠位」)
		lines.push('| 因子 | 中点黄经 |');
		lines.push('| --- | --- |');
		mpl.slice(0, 120).forEach((m)=>lines.push(`| ${msg(m.a)} / ${msg(m.b)} | ${m.lon.toFixed(2)}° |`));
	}

	// 六宫框全表 / 赤纬接触(开关开着即进,不受汉堡门控)与校时预览(有待校事件才进)。
	const framesSection = buildHouseFramesSection(disp, result, dialPoints);
	if(framesSection.length){
		lines.push('');
		lines.push(...framesSection);
	}
	const declSection = buildDeclinationSection(disp, result);
	if(declSection.length){
		lines.push('');
		lines.push(...declSection);
	}
	const rectifySection = buildRectifySection(disp, params, dialPoints);
	if(rectifySection.length){
		lines.push('');
		lines.push(...rectifySection);
	}
	const coordSection = buildCoordMidpointSection(disp, result);
	if(coordSection.length){
		lines.push('');
		lines.push(...coordSection);
	}
	const formulaSection = buildFormulaSection(disp, dialPoints);
	if(formulaSection.length){
		lines.push('');
		lines.push(...formulaSection);
	}

	// 汉堡学派要素(WP-8):流派/六宫框/差值/医学,仅用户介入汉堡功能时附加(默认 classic 零回归)。
	const hamburgLines = buildHamburgLines(disp, dialPoints, result, SNAP_ORB, extras);
	if(hamburgLines.length){
		lines.push('');
		lines.push(hamburgLines.join('\n'));
	}

	return lines.join('\n');
}

class AstroMidpoint extends Component{
	constructor(props) {
		super(props);
		this.state = {
			midpoints: null,
		};

		this.unmounted = false;
		this.lastSnapshotParams = null;

		this.requestChart = this.requestChart.bind(this);
		this.genParams = this.genParams.bind(this);
		this.onFieldsChange = this.onFieldsChange.bind(this);
		this.requestChartObj = this.requestChartObj.bind(this);
		this.saveGermanySnapshot = this.saveGermanySnapshot.bind(this);
		this.handleSnapshotRefreshRequest = this.handleSnapshotRefreshRequest.bind(this);

		if(this.props.hook){
			this.props.hook.fun = ()=>{
				if(this.unmounted){
					return;
				}
				this.requestChartObj(this.props.fields);
			};
		}

	}

	async requestChart(params){
		// 乱序/卸载防(同批 seq 范式;onFieldsChange 连改连发窗口小但存在)。
		const seq = ++this._mpSeq || (this._mpSeq = 1);
		// 流派出参随「90°中点盘」存储派生(同盘口径);默认 classic 即现状字节零回归,不扰后端缓存。
		// 第3组:strictFactors/frames(live+东点)/davison 与 90°盘、挂载链同参面(供给三链一致)。
		const schoolParams = this.midpointDisplayParams();
		this._lastDisplaySig = JSON.stringify(schoolParams);
		const data = await request(`${Constants.ServerRoot}/germany/midpoint`, {
			body: JSON.stringify({ ...params, ...schoolParams }),
		});
		const result = data && data[Constants.ResultKey] ? data[Constants.ResultKey] : null; // 后端无响应/异常时优雅降级(与本文件 229/237 同口径),不再 data undefined 时 data[ResultKey] 崩红屏

		if(this.unmounted || seq !== this._mpSeq){ return; }
		const st = {
			midpoints: result,
		};

		this.lastSnapshotParams = params;
		// horosa_panel_ready_v1:量化盘(辅盘默认子页)中栏盘 + 右栏中点/相位列表全部由
		// midpoints 派生,这一次 setState 即「面板数据落定」。
		this.setState(st, ()=>{
			markPanelReady('auxchart');
		});
		// AI 快照重建(planetaryPictures/midpointList/spiegelContacts 的 O(n²~n³) 扫描 + 全文拼装)
		// 移出交互路径 → 空闲时段。导出/分析侧永远走 horosa:refresh-module-snapshot 事件同步重建
		// (handleSnapshotRefreshRequest),故此处延后**不会**让 AI 拿到陈旧快照;卸载前同步兜底 flush。
		this.scheduleSnapshotSave(params, result);
	}

	// horosa_snapshot_idle_v1(PERF-R9 Ship 6):快照重建合并到空闲时段,同一批多次触发只跑最后一次。
	scheduleSnapshotSave(paramsOverride, resultOverride){
		this._pendingSnapshot = { params: paramsOverride, result: resultOverride };
		if(this._snapshotScheduled){
			return;
		}
		this._snapshotScheduled = true;
		const run = ()=>{
			this._snapshotScheduled = false;
			const pending = this._pendingSnapshot;
			this._pendingSnapshot = null;
			if(!pending || this.unmounted){
				return;
			}
			this.saveGermanySnapshot(pending.params, pending.result);
		};
		try{
			if(typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function'){
				window.requestIdleCallback(run, { timeout: 1200 });
			}else{
				setTimeout(run, 200);
			}
		}catch(e){
			run();
		}
	}

	// 卸载/离开前把尚未落盘的快照同步补写(绝不丢:AI 导出可能在组件不在时读缓存)。
	flushSnapshotSave(){
		const pending = this._pendingSnapshot;
		this._pendingSnapshot = null;
		if(!pending){
			return;
		}
		this.saveGermanySnapshot(pending.params, pending.result);
	}

	midpointDisplayParams(){
		const disp = getStoredUranianDisplay();
		return germanyMidpointRequestParams(disp, disp.showDavison ? firstSynastryPartnerParams(disp) : null);
	}

	saveGermanySnapshot(paramsOverride, resultOverride){
		try{
			const params = paramsOverride || this.lastSnapshotParams || this.genParams();
			if(!params){
				return '';
			}
			const result = resultOverride === undefined ? this.state.midpoints : resultOverride;
			const snapshotText = buildGermanySnapshotText(params, this.props.chart, result || {}, this.props.fields);
			if(!snapshotText){
				return '';
			}
			saveModuleAISnapshot('germany', snapshotText, {
				date: params.date,
				time: params.time,
				zone: params.zone,
				lon: params.lon,
				lat: params.lat,
			});
			return snapshotText;
		}catch(e){
			return '';
		}
	}

	handleSnapshotRefreshRequest(evt){
		if(!evt || !evt.detail || evt.detail.module !== 'germany'){
			return;
		}
		// 导出/分析路径:一律**同步**用当前 state 重建(不吃空闲队列),口径与延后前逐字一致。
		this._pendingSnapshot = null;
		const snapshotText = this.saveGermanySnapshot();
		if(snapshotText && evt.detail && typeof evt.detail === 'object'){
			evt.detail.snapshotText = snapshotText;
		}
	}

	requestChartObj(fields){
		let params = null;
		if(fields){
			params = fieldsToParams(fields);
		}else{
			params = this.genParams();
		}
		this.requestChart(params);
	}

	genParams(){
		let fields = this.props.fields;
		let params = fieldsToParams(fields);
		return params;
	}

	onFieldsChange(values){
		let flds = {
			...this.props.fields,
			...values
		};
		this.requestChartObj(flds);

		if(this.props.onChange){
			this.props.onChange(values);
		}		
	}

	componentDidMount(){
		this.unmounted = false;
		if(typeof window !== 'undefined' && window.addEventListener){
			window.addEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest);
			// 显示偏好(流派/六宫框页签/校时事件/口径开关…)改了 → 去抖重存页面快照:此前只在盘/中点数据变化时存,
			// 「校时」录事件、开关「六宫框」后快照仍是旧的(右栏已变)。会重取后端的开关走 requestChart 自存,去抖合并。
			// 改的若是要后端重算的项(流派 / 容许度 / 赤纬 / 六宫框 / 东点 / 严格因子集 / 戴维森),只重存会让正文按新口径、
			// 中点 / 相位 / 赤纬 / 宫框数据仍是旧请求的(一份快照两套口径;关过再开的赤纬 / 六宫框整段缺)→ 出参变了就重取。
			this._onUranianDisplay = ()=>{
				// horosa_snapshot_idle_v1:空闲队列里还没跑的那次快照作废 —— 它跑起来是改前的数据配改后的口径
				// (正是上面说的两套口径);下面的去抖回调要么重取(requestChart 自排新快照)、要么按当前 state 重存。
				this._pendingSnapshot = null;
				clearTimeout(this._dispSnapTimer);
				this._dispSnapTimer = setTimeout(()=>{
					if(this.unmounted){ return; }
					if(this._lastDisplaySig !== undefined && JSON.stringify(this.midpointDisplayParams()) !== this._lastDisplaySig){
						this.requestChartObj(this.props.fields);
						return;
					}
					this.saveGermanySnapshot();
				}, 250);
			};
			window.addEventListener(URANIAN_DISPLAY_EVENT, this._onUranianDisplay);
		}
		this.scheduleSnapshotSave(undefined, undefined);
	}

	componentDidUpdate(prevProps, prevState){
		if(
			prevState.midpoints !== this.state.midpoints
			|| prevProps.chart !== this.props.chart
			|| prevProps.fields !== this.props.fields
		){
			this.scheduleSnapshotSave(undefined, undefined);
		}
	}

	componentWillUnmount(){
		this.flushSnapshotSave();
		this.unmounted = true;
		clearTimeout(this._dispSnapTimer);
		if(typeof window !== 'undefined' && window.removeEventListener){
			window.removeEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest);
			if(this._onUranianDisplay){ window.removeEventListener(URANIAN_DISPLAY_EVENT, this._onUranianDisplay); }
		}
	}

	render(){
		let fields = this.props.fields;
		let height = this.props.height ? this.props.height : 760;
		let chartObj = {
			midpoints: this.state.midpoints,
			chartObj: this.props.chart,
		}

		return (
			<div className="horosa-midpoint-host">
					<MidpointMain
						value={chartObj}
						onChange={this.onFieldsChange}
						fields={fields}
						height={height}
						wheelArt={this.props.wheelArt}
						chartDisplay={this.props.chartDisplay}
						planetDisplay={this.props.planetDisplay}
						lotsDisplay={this.props.lotsDisplay}
						showAstroMeaning={this.props.showAstroMeaning}
					/>
			</div>
		);
	}
}

export default AstroMidpoint;
