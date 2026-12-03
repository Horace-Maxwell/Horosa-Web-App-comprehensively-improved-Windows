import React, { Component } from 'react';
import { responseCacheable } from '../../utils/resultEnvelope';
import { leapPrefix } from '../../utils/lunarText';
import { splitBaziCalibrePatch, applyBaziCalibreOverride } from '../../utils/baziCalibreScope';
import { recordNewChartSeeds } from '../../utils/newChartSeeds';
import { sendScopedFields } from '../../utils/scopedFieldsSink';
import { buildTimeBasisLine } from '../../utils/timeBasisLine';
import { wrapperPropsEqual } from '../../utils/chartUpdateGuard';
import { markPanelReady } from '../../utils/perfMark';
import { MemoCnTraditionInput, MemoBaZiLuckFlowPanel, EMPTY_BAZI, EMPTY_PARAMS, memoBaziParams, memoChartBazi } from './baziPerfMemo';
import { safeLocalStorageSet } from '../../utils/safeStorage';
import { XQTabs as Tabs, XQState } from '../xq-ui';
import CnTraditionInput from './CnTraditionInput';
import * as Constants from '../../utils/constants';
import request from '../../utils/request';
import PaiBaZi, { BAZI_CHART_STYLE_KEY } from './PaiBaZi';
import Gods from './Gods';
import GanHeCong from './GanHeCong';
import ZiHeCong from './ZiHeCong';
import BaZiZhangSheng from './BaZiZhangSheng';
import FourZhuGuaDesc from './FourZhuGuaDesc';
import { Gua64 } from '../gua/GuaConst';
import BaZiLuckFlowPanel from './BaZiLuckFlowPanel';
import QuickDockBar from '../common/QuickDockBar';
import BaZiAppInfoPanel from './BaZiAppInfoPanel';
import { BaZiLegacyMain, BaZiLegacyInfoPanel } from './BaZiLegacyView';
import { baziAgeText, baziAgeValue } from './baziAgeText';
import { saveModuleAISnapshotLazy, saveModuleAISnapshot } from '../../utils/moduleAiSnapshot';
import { Solar } from 'lunar-javascript';
import { buildLocalBaziResult, buildFlowDays, buildFlowHours, buildFlowMonthsByYear, getSelfZuo, isSouthLatitude, BAZI_ADJUST_JIEQI_SENT } from '../../utils/baziLunarLocal';
import { filterShenShaByGroups, sanqiArrangement } from '../../utils/baziShenShaLocal';
import { parseDateParts, parseYearFromDateStr, addDisplayYears, displayYearDiff } from '../../utils/dateStrSafe';
import { isLunarJsYearReliable } from '../../utils/lunarDomainGuard';
// 最小尺寸是屏幕可读意图(物理 px),壳缩放 z 下按 1/z 折算成布局 px;z=1 恒等。
import { visualFloorPx } from '../../utils/zoomDomain';
import { chartDayBoundary } from '../../utils/dayBoundaryResolve';
import { BAZI_OPT_STORAGE_KEY } from '../../utils/baziStoredOpt';
import { registerProcessCache } from '../../utils/processCacheRegistry';

const TabPane = Tabs.TabPane;

const BaZiOptKey = BAZI_OPT_STORAGE_KEY;   // 键名单源(挂载重算回落页面保存值读同一把键)
// 本页「年龄」档(虚岁 nominal / 周岁 real),供其他模块换算岁数时同口径;读不到按虚岁(缺省)。
export function loadBaziAgeStyle(){
	try{
		const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(BaZiOptKey) : null;
		const opt = raw ? JSON.parse(raw) : null;
		return opt && opt.ageStyle === 'real' ? 'real' : 'nominal';
	}catch(e){
		return 'nominal';
	}
}
const BAZI_CORE_ENDPOINT = '/bazi/birth';
// 公元前与万年以后:本地历法引擎不适用、改由计算服务排盘时,哪些设置不生效(快照首段与左栏同一句话的两种写法)
export const BAZI_JAVA_DOMAIN_NOTE = '本域说明：公元前与万年以后的年份由计算服务排盘——五行力量、格局·用神、月令司令三段不出；天医口径、藏干版本、月律分野、主用流派、起运精度五项未应用';
// 出生年份是否在本地历法引擎可靠域外(公元前 / 万年以后):快照「本域说明」与左栏置灰同一依据
export function baziYearOutOfLocalDomain(params){
	const p = params || {};
	const y = parseYearFromDateStr(`${p.date || ''}`);
	if(!Number.isFinite(y)){ return false; }
	const year = Number(p.ad) < 0 && y > 0 ? -y : y;
	return !isLunarJsYearReliable(year);
}
const BAZI_DIRECT_ENDPOINT = '/bazi/direct';

function gzText(zhu){
	if(!zhu){
		return '';
	}
	const gan = zhu.stem && zhu.stem.cell ? zhu.stem.cell : '';
	const zhi = zhu.branch && zhu.branch.cell ? zhu.branch.cell : '';
	const relGan = zhu.stem && zhu.stem.relative ? `，干十神:${zhu.stem.relative}` : '';
	const relZhi = zhu.branch && zhu.branch.relative ? `，支十神:${zhu.branch.relative}` : '';
	return `${gan}${zhi}${relGan}${relZhi}`;
}

// 四柱与三元段·每柱补充明细（段内纯增）：藏干/纳音/星运/自坐/空亡，与中栏四柱板（BaZiFineChart）同源——
// 藏干=zhu.stemInBranch（hiddenStemText 同式「干+十神」）、纳音=zhu.naying、星运=getSelfZuo(日干,本柱支)、
// 自坐=getSelfZuo(本柱干,本柱支)（BaZiFineChart 星运/自坐行同式）、空亡=zhu.xunEmpty（Zhu 旬空同字段）。
// 子项缺数据即省略；全空返回 ''（不产占位）。仅四柱行调用（gzText 本体不动，流年/大运等其它调用处输出零变化）。
function gzDetailText(zhu, dayGan, phaseType){
	if(!zhu){
		return '';
	}
	const parts = [];
	const hidden = Array.isArray(zhu.stemInBranch)
		? zhu.stemInBranch.map((item)=>`${(item && item.cell) || ''}${(item && item.relative) || ''}`).filter(Boolean)
		: [];
	if(hidden.length){
		parts.push(`藏干：${hidden.join('、')}`);
	}
	if(zhu.naying){
		parts.push(`纳音：${zhu.naying}`);
	}
	const stemCell = zhu.stem && zhu.stem.cell ? zhu.stem.cell : '';
	const branchCell = zhu.branch && zhu.branch.cell ? zhu.branch.cell : '';
	const xingYun = getSelfZuo(dayGan, branchCell, phaseType);
	if(xingYun){
		parts.push(`星运：${xingYun}`);
	}
	const ziZuo = getSelfZuo(stemCell, branchCell, phaseType);
	if(ziZuo){
		parts.push(`自坐：${ziZuo}`);
	}
	if(zhu.xunEmpty){
		parts.push(`空亡：${zhu.xunEmpty}`);
	}
	return parts.length ? `（${parts.join('；')}）` : '';
}

// [四柱与三元]4 主柱 GFM 表化用:把 gzText/gzDetailText 的同源值逐字拆成单元格(干支/藏干/十神/纳音/星运/自坐/空亡)。
// 值表达式与 gzText/gzDetailText 逐字同源(stem.cell/branch.cell/relative、stemInBranch、naying、getSelfZuo、xunEmpty)。
function gzCells(zhu, dayGan, phaseType){
	const gan = zhu && zhu.stem && zhu.stem.cell ? zhu.stem.cell : '';
	const zhi = zhu && zhu.branch && zhu.branch.cell ? zhu.branch.cell : '';
	const stemRel = zhu && zhu.stem && zhu.stem.relative ? zhu.stem.relative : '';
	const branchRel = zhu && zhu.branch && zhu.branch.relative ? zhu.branch.relative : '';
	const hidden = zhu && Array.isArray(zhu.stemInBranch)
		? zhu.stemInBranch.map((item)=>`${(item && item.cell) || ''}${(item && item.relative) || ''}`).filter(Boolean)
		: [];
	return {
		ganzhi: `${gan}${zhi}` || '—',
		cang: hidden.length ? hidden.join('、') : '—',
		shishen: [stemRel, branchRel].filter(Boolean).join('·') || '—',
		naying: (zhu && zhu.naying) || '—',
		// 纳音长生(各柱纳音五行坐该支的十二长生位;古法盘「纳音长生」行 / 纳音古法信息卡同源字段 nayingPhase)
		nayingPhase: (zhu && zhu.nayingPhase) || '—',
		xingYun: getSelfZuo(dayGan, zhi, phaseType) || '—',
		ziZuo: getSelfZuo(gan, zhi, phaseType) || '—',
		kong: (zhu && zhu.xunEmpty) || '—',
	};
}

// 多运限段数封顶（批A）：流年/流月/流日/流时合计封顶，防快照爆；超限截断 + 提示行。
const BAZI_PERIOD_MAX_SEGMENTS = 50;
const SHICHEN_LABEL = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
// 节气月号 1–12 → 该月起始「节」名（立春=1…小寒=12；万年不变常量，镜像 BaZiLuckFlowPanel.FLOW_JIEQI_TERMS）。
// 用于按节气月号匹配 flowMonths（生年的 flowMonths 会过滤掉出生前的早月、数组<12 项，不能用数组下标 ord-1 索引）。
const FLOW_MONTH_TERMS = ['立春', '惊蛰', '清明', '立夏', '芒种', '小暑', '立秋', '白露', '寒露', '立冬', '大雪', '小寒'];
// 按节气月号 ord(1–12) 在某流年的 flowMonths 中找对应项（按 term 匹配，非数组下标）。找不到 → null（生年早月被过滤）。
function findFlowMonthByOrd(months, ord){
	const term = FLOW_MONTH_TERMS[ord - 1];
	if(!term || !Array.isArray(months)){
		return null;
	}
	return months.find((m)=>m && m.term === term) || null;
}

// 在全部 direction 板块的 subDirect 中找某公历年的流年项（含其 ganzi/flowMonths）。
function findBaziLiunian(bazi, year){
	const blocks = (bazi && Array.isArray(bazi.direction)) ? bazi.direction : [];
	for(let i = 0; i < blocks.length; i++){
		const subs = (blocks[i] && Array.isArray(blocks[i].subDirect)) ? blocks[i].subDirect : [];
		const hit = subs.find((s)=>Number(s.year) === year);
		if(hit){
			return hit;
		}
	}
	return null;
}

// 多运限段（批A）：流年/流月读现成 subDirect[].flowMonths；流日/流时调 buildFlowDays/Hours（与四柱同口径）。
// period={liunian:[year...], liuyue:[月序1–12...], liuri:[公历日...], liushi:[时辰序0–11...]}。
// 语义：流年/流月对所选每项各一段（流年×流月笛卡尔）；流日/流时锚定到所选的第一个上层。总段数封顶。
function buildBaziPeriodLines(bazi, period, params){
	if(!bazi || !period){
		return [];
	}
	const arr = (v)=>(Array.isArray(v) ? v : []);
	const liunianSel = arr(period.liunian);
	const liuyueSel = arr(period.liuyue);
	const liuriSel = arr(period.liuri);
	const liushiSel = arr(period.liushi);

	const four = bazi.fourColumns || {};
	const dayGz = gzText(four.day);
	const dayGan = (four.day && (four.day.ganzi || four.day.ganZhi) ? `${four.day.ganzi || four.day.ganZhi}` : `${dayGz}`).charAt(0);
	// perf 惰性化：非「当前公历年所在大运」的流年 flowMonths=null（buildLocalBaziResult 只 eager 算当前大运）。
	// 多运限读到 null 时按公历年 on-demand 补算（buildFlowMonthsByYear，与 eager 逐字等价）。birthSolar 仅用于
	// 生年早月过滤（大运流年几乎非生年，不影响），由 params.date 重建。
	let birthSolar = null;
	try{
		if(params && params.date){
			const _bp = parseDateParts(`${params.date}`) || {};
			const by = _bp.year, bm = _bp.month, bd = _bp.day;
			if(Number.isFinite(by) && Number.isFinite(bm) && Number.isFinite(bd)){
				birthSolar = Solar.fromYmd(by, bm, bd);
			}
		}
	}catch(e){ birthSolar = null; }
	const flowMonthsOf = (ln)=>{
		if(ln && Array.isArray(ln.flowMonths)){
			return ln.flowMonths;
		}
		if(ln && ln.flowMonths === null && Number.isFinite(Number(ln.year))){
			return buildFlowMonthsByYear(Number(ln.year), birthSolar, dayGan);
		}
		return [];
	};

	const body = [];
	let truncated = false;
	const pushLine = (line)=>{
		if(truncated){ return; }
		if(body.length >= BAZI_PERIOD_MAX_SEGMENTS){ truncated = true; return; }
		body.push(line);
	};
	const flowText = (item)=>gzText(item) || `${(item && (item.ganzi || item.ganZhi)) || ''}`;

	// 1) 流年：每个所选公历年各一段。
	liunianSel.forEach((year)=>{
		const ln = findBaziLiunian(bazi, year);
		if(ln){
			pushLine(`流年：${year}年 ${flowText(ln)}`);
		}else{
			pushLine(`流年：${year}年（超出大运范围，未列流年）`);
		}
	});

	// 流月/流日/流时所需的基准年集合：所选流年；若未选流年，则用大运数据里最早的流年兜底（绝不抛）。
	const firstAvailYear = (()=>{
		const blocks = Array.isArray(bazi.direction) ? bazi.direction : [];
		for(let i = 0; i < blocks.length; i++){
			const subs = (blocks[i] && Array.isArray(blocks[i].subDirect)) ? blocks[i].subDirect : [];
			if(subs.length && Number.isFinite(Number(subs[0].year))){
				return Number(subs[0].year);
			}
		}
		return null;
	})();
	const baseYears = liunianSel.length ? liunianSel : (firstAvailYear !== null ? [firstAvailYear] : []);

	// 2) 流月：流年 × 流月（节气月序1–12）笛卡尔。
	// 坑修：按节气月号(term)匹配 flowMonths，而非数组下标 ord-1。生年的 flowMonths 从「出生月之节气」起过滤
	// （数组<12 项），用 months[ord-1] 会整体错位、且选「第1月」可能取到非立春月或落空被静默丢。改 term 匹配后
	// 非生年逐字不变（全 12 项时 term 顺序 === ord 顺序），生年缺的早月 → 打印提示行而非静默丢。
	if(liuyueSel.length){
		baseYears.forEach((year)=>{
			const ln = findBaziLiunian(bazi, year);
			const months = flowMonthsOf(ln);
			liuyueSel.forEach((ord)=>{
				const fm = findFlowMonthByOrd(months, ord);
				if(fm){
					// 第12月(小寒)是命理年最后一个节气月,其公历日期落在「次年」年初(spillover,见 baziLunarLocal buildFlowMonths
					// year+1 分支)。故 date 显次年-01-… 属正常,加「(跨次年初)」注明,免与行首 ${year}年 看似错位。
					const crossYearNote = ord === 12 ? '（跨次年初）' : '';
					pushLine(`流月：${year}年 第${ord}月（${fm.term || ''}，${fm.date || ''}${crossYearNote}）${flowText(fm)}`);
				}else{
					pushLine(`流月：${year}年 第${ord}月（${FLOW_MONTH_TERMS[ord - 1] || ''}）（生年此月在出生前/无）`);
				}
			});
		});
	}

	// 锚定上层：流日 → 第一个 (流年, 流月)；流时 → 第一个 (流年, 流月, 流日)。
	const anchorYear = baseYears.length ? baseYears[0] : null;
	const anchorLn = anchorYear !== null ? findBaziLiunian(bazi, anchorYear) : null;
	const anchorMonths = flowMonthsOf(anchorLn);
	// 锚定流月对象（取所选首月序，否则首个 flowMonth）→ 其公历 (year, month) 供枚举流日。
	// 按节气月号匹配（与流月段同口径）；生年所选首月若被过滤则回退首个可用 flowMonth，避免流日/流时锚定落空。
	const anchorFm = liuyueSel.length
		? (findFlowMonthByOrd(anchorMonths, liuyueSel[0]) || anchorMonths[0])
		: anchorMonths[0];

	// 3) 流日：在锚定流月那个**节气月**里(本节交节日起、到下一节交节日前,与页面流日轴同一窗口)取所选公历日；
	// 此前按公历整月取,所选「第 2 日」会落到上一个节气月里(如卯月锚定取到 3 月 2 日,仍属寅月)。
	let windowDays = [];
	if((liuriSel.length || liushiSel.length) && anchorFm && Number.isFinite(anchorFm.year) && Number.isFinite(anchorFm.month)){
		const idx = anchorMonths.indexOf(anchorFm);
		const nextFm = anchorMonths[idx + 1] || (buildFlowMonthsByYear(anchorFm.year, null, dayGan) || [])[0] || null;
		const ord = (y, m, d)=>y * 10000 + m * 100 + d;
		const startOrd = ord(anchorFm.year, anchorFm.month, anchorFm.day || 1);
		const endOrd = nextFm ? ord(nextFm.year, nextFm.month, nextFm.day || 1) : Infinity;
		const span = [[anchorFm.year, anchorFm.month]];
		if(nextFm && (nextFm.year !== anchorFm.year || nextFm.month !== anchorFm.month)){ span.push([nextFm.year, nextFm.month]); }
		windowDays = span.flatMap(([y, m])=>buildFlowDays(y, m, dayGan))
			.filter((x)=>{ const o = ord(x.year, x.month, x.day); return o >= startOrd && o < endOrd; });
	}
	if(liuriSel.length && !windowDays.length){
		pushLine('流日：取不到所选流月的逐日干支（公元前与万年以后的年份不提供逐日）');
	}
	if(liuriSel.length && windowDays.length){
		liuriSel.forEach((d)=>{
			// 节气月跨两个公历月:同一个日号可能出现两次(如寅月 2-03 至 3-04 里的 3 号、4 号),两天都列
			const hits = windowDays.filter((x)=>x.day === d);
			if(hits.length){
				hits.forEach((fd)=>pushLine(`流日：${fd.date || `${fd.year}-${fd.month}-${d}`} ${flowText(fd)}`));
			}else{
				pushLine(`流日：${d}日（不在${anchorFm.term || '该'}月内，未列）`);
			}
		});
	}

	// 4) 流时：锚定首个所选流日(同一节气月窗口里的那一天;未选流日 = 本节气月首日);对每个所选时辰各一段。
	if(liushiSel.length && windowDays.length){
		const anchorDayItem = (liuriSel.length ? windowDays.find((x)=>x.day === liuriSel[0]) : null) || windowDays[0];
		const hours = buildFlowHours(anchorDayItem.year, anchorDayItem.month, anchorDayItem.day, dayGan);
		liushiSel.forEach((h)=>{
			const fh = hours.find((x)=>x.hourIdx === h);
			if(fh){
				pushLine(`流时：${anchorDayItem.year}-${anchorDayItem.month}-${anchorDayItem.day} ${SHICHEN_LABEL[h] || h}时 ${flowText(fh)}`);
			}
		});
	}

	if(body.length === 0){
		return [];
	}
	const lines = ['', '[多运限·指定时段]'];
	body.forEach((l)=>lines.push(l));
	if(truncated){
		lines.push(`（多运限段已达上限 ${BAZI_PERIOD_MAX_SEGMENTS} 段，余下所选组合已省略）`);
	}
	return lines;
}

function buildBaziSnapshotText(params, result){
	const bazi = result && result.bazi ? result.bazi : {};
	const four = bazi.fourColumns || {};
	const lines = [];
	const labelMap = {
		gender: {
			'-1': '未知',
			'0': '女',
			'1': '男',
		},
		timeAlg: {
			'0': '真太阳时',
			'1': '直接时间',
			'2': '春分定卯时',
			'3': '平太阳时(仅经度)',
		},
		adjustJieqi: {
			'0': '不调整节气',
			'1': '节气按纬度调整',
		},
	};
	const getGz = (item)=>{
		if(!item){
			return '';
		}
		return item.ganzhi || item.ganzi || item.ganZhi || '';
	};
	const formatLabel = (dictName, value)=>{
		const dict = labelMap[dictName] || {};
		const key = `${value}`;
		if(dict[key] !== undefined){
			return dict[key];
		}
		return value;
	};
	const getNongliLine = (nongli)=>{
		if(!nongli){
			return '';
		}
		const leap = leapPrefix(nongli);
		return `${nongli.year || ''}年${leap}${nongli.month || ''}${nongli.day || ''}`;
	};
	const appendIf = (label, value)=>{
		if(value === undefined || value === null || value === ''){
			return;
		}
		lines.push(`${label}：${value}`);
	};
	const collectGodNames = (node)=>{
		if(!node){
			return [];
		}
		const all = [];
		if(Array.isArray(node.goodGods)){
			all.push(...node.goodGods);
		}
		if(Array.isArray(node.neutralGods)){
			all.push(...node.neutralGods);
		}
		if(Array.isArray(node.badGods)){
			all.push(...node.badGods);
		}
		// 神煞分组过滤(所见即所得:快照与面板同一 groups;默认全开=原样零回归)。
		return filterShenShaByGroups(all.filter(Boolean), params && params.shenshaGroups);
	};
	const gzGodText = (zhu)=>{
		if(!zhu){
			return '无';
		}
		const whole = collectGodNames(zhu);
		const stem = collectGodNames(zhu.stem);
		const branch = collectGodNames(zhu.branch);
		const taiSui = zhu.branch && Array.isArray(zhu.branch.taisuiGods) ? zhu.branch.taisuiGods.filter(Boolean) : [];
		const wholeTxt = whole.length ? whole.join('、') : '无';
		const stemTxt = stem.length ? stem.join('、') : '无';
		const branchTxt = branch.length ? branch.join('、') : '无';
		const taiSuiTxt = taiSui.length ? taiSui.join('、') : '无';
		return `整柱=${wholeTxt}；天干=${stemTxt}；地支=${branchTxt}；太岁=${taiSuiTxt}`;
	};
	let baziGender = bazi && bazi.gender === 'Female' ? '坤造' : (bazi && bazi.gender === 'Male' ? '乾造' : '');
	if(!baziGender){
		if(Number(params.gender) === 0){
			baziGender = '坤造';
		}else if(Number(params.gender) === 1){
			baziGender = '乾造';
		}
	}

	lines.push('[起盘信息]');
	appendIf('日期', `${params.date} ${params.time}`);
	appendIf('时区', params.zone);
	appendIf('经纬度', `${params.lon} ${params.lat}`);
	appendIf('性别', formatLabel('gender', params.gender));
	appendIf('时间算法', formatLabel('timeAlg', params.timeAlg));
	lines.push(buildTimeBasisLine({ timeAlg: params.timeAlg, lateZiHourUseNextDay: params.lateZiHourUseNextDay, after23NewDay: params.after23NewDay }));
	// 如实写实际口径:只有回退 Java 且确实带 1 起盘时节气才真被平移;本地引擎不实现该项,一律写「不调整」
	// (参数里没有这一项的调用方照旧不写这一行)。
	const adjustJieqiRaw = params.adjustJieqi;
	const jieqiShifted = !!result && !result.local && Number(adjustJieqiRaw) === 1;
	appendIf('节气修正', (adjustJieqiRaw === undefined || adjustJieqiRaw === null || adjustJieqiRaw === '')
		? adjustJieqiRaw : formatLabel('adjustJieqi', jieqiShifted ? 1 : 0));
	appendIf('命造', baziGender);
	// 公元前与万年以后的年份由计算服务排盘:本地才有的派生层与几项口径在这一域没有应用 —— 如实写出,不让 AI 以为已按所选口径算
	// 按出生年份判(与左栏置灰同一依据);年代域内本地没算出、退到计算服务的,另写一句,不冒称「公元前 / 万年以后」
	const javaDomain = !!result && !result.local && baziYearOutOfLocalDomain(params);
	const javaFallback = !!result && !result.local && !javaDomain;
	if(javaDomain){
		lines.push(BAZI_JAVA_DOMAIN_NOTE);
	}else if(javaFallback){
		lines.push('本盘说明：本地排盘没算出，这一盘由计算服务排出——五行力量、格局·用神、月令司令三段不出；天医口径、藏干版本、月律分野、主用流派、起运精度未应用');
	}
	const nongli = bazi && bazi.nongli ? bazi.nongli : {};
	const nltxt = getNongliLine(nongli);
	const clockTm = nongli.clockTime || `${params.date} ${params.time}`;
	const solarTm = nongli.solarTime || nongli.birth || `${params.date} ${params.time}`;
	lines.push(`农历：${nltxt || '未知'}`);
	// 生肖归属(立春 / 正月初一)此前只在页面卡片上出现,快照没有 —— AI 只能自己猜岁首,
	// 而两档在正月初一与立春之间出生的人正好差一个生肖。缺档按页面缺省(立春)。
	const zodiacByLunar = `${params.zodiacBoundary || ''}` === 'lunar';
	const shengXiao = zodiacByLunar ? nongli.shengXiaoLunar : nongli.shengXiaoLichun;
	if(shengXiao){
		lines.push(`生肖：${shengXiao}（岁首=${zodiacByLunar ? '正月初一' : '立春'}）`);
	}
	lines.push(`钟表时间：${clockTm || '未知'}　真太阳时：${solarTm || '未知'}`);
	const jiedelta = nongli.jiedelta || '';
	const chef = nongli.chef || '';
	const tiaohou = Array.isArray(bazi.tiaohou) ? bazi.tiaohou.join('，') : '';
	const fixedLine = [jiedelta, chef].filter(Boolean).join('，');
	const fixedBase = (fixedLine || '立春后信息：无').replace(/[；，\s]+$/g, '');
	lines.push(`${fixedBase}； 调候：${tiaohou || '无'}`);

	lines.push('');
	lines.push('[四柱与三元]');
	// 每柱行尾补明细括注（藏干/纳音/星运/自坐/空亡，中栏四柱板同源）；行首「干支+干支十神」前缀逐字不动（段内纯增）。
	const dayGanCell = four.day && four.day.stem ? four.day.stem.cell : '';
	// 加「纳音长生」列:按纳音古法论命时缺「纳音坐支长生」判据(此前只写纳音名)。
	lines.push('| 柱 | 干支 | 藏干 | 十神 | 纳音 | 纳音长生 | 星运 | 自坐 | 空亡 |');
	lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
	[['年柱', four.year], ['月柱', four.month], ['日柱', four.day], ['时柱', four.time]].forEach(([label, zhu])=>{
		const c = gzCells(zhu, dayGanCell, params && params.phaseType);
		lines.push(`| ${label} | ${c.ganzhi} | ${c.cang} | ${c.shishen} | ${c.naying} | ${c.nayingPhase} | ${c.xingYun} | ${c.ziZuo} | ${c.kong} |`);
	});
	lines.push(`胎元：${gzText(four.tai)}`);
	// 南纬出生标明月令口径(北纬不输出)
	if(isSouthLatitude(params)){
		lines.push(`南半球月令：${params && params.southMonth === 'chong' ? '对冲(月支取对冲之支)' : '不对冲(月柱同北半球)'}`);
	}
	// 公元前等回退 Java 的域:请求体把「通行版」映射为 Java 的 xingming(同式),两个年代域同一口径
	const _mgLabel = (params && params.minggongMethod === 'shufa') ? '子平数法' : '通行版';
	lines.push(`命宫：${gzText(four.ming)}（起法：${_mgLabel}）`);
	lines.push(`身宫：${gzText(four.shen)}`);
	// 十二串宫(中栏四柱板「串宫」芯片,快照曾恒缺——同段胎元/命宫/身宫都有独漏此项):
	// 支为主,星/神煞/卦 best-effort 随源(仅后端盘带),字段与 ZhuMing12 组件同源;缺 zhi 不产行。
	const m12 = four.ming12 || {};
	if(m12.zhi){
		const m12Extra = [m12.star, (Array.isArray(m12.gods) && m12.gods.length) ? m12.gods.join('，') : '', m12.gua]
			.filter(Boolean).join('；');
		lines.push(`十二串宫：${m12.zhi}${m12Extra ? `（${m12Extra}）` : ''}`);
	}

	lines.push('');
	lines.push('[神煞（四柱与三元）]');
	lines.push(`天医口径：${(javaDomain || javaFallback) ? '未应用所选口径（按计算服务排出的神煞）' : (params && params.tianyiSchool === 'ziping' ? '子平（月支退一位，无地医）' : '协纪辨方书（正月起戌顺行，地医为其对冲）')}`);
	lines.push(`年柱：${gzGodText(four.year)}`);
	lines.push(`月柱：${gzGodText(four.month)}`);
	lines.push(`日柱：${gzGodText(four.day)}`);
	lines.push(`时柱：${gzGodText(four.time)}`);
	lines.push(`胎元：${gzGodText(four.tai)}`);
	lines.push(`命宫：${gzGodText(four.ming)}`);
	lines.push(`身宫：${gzGodText(four.shen)}`);
	// 三奇的排布顺逆(神煞名只记「三奇」):《三命通会》〈论三奇〉以年月日时顺布为吉
	const sanqi = sanqiArrangement(four);
	if(sanqi.length){
		lines.push(`三奇排布：${sanqi.map((x)=>`${x.pillars}${x.stems}（${x.set}）${x.order}${x.note ? `——${x.note}` : ''}`).join('；')}（《三命通会》〈论三奇〉）`);
	}

	if(bazi.wuxingStat && Array.isArray(bazi.wuxingStat.scores) && bazi.wuxingStat.scores.length){
		const st = bazi.wuxingStat;
		lines.push('');
		lines.push('[五行力量]');
		lines.push(st.cangVersion === 'fenye'
			? '（分野加权：天干100/本气100/中气60/余气30；月柱仅当令司令吃月令×1.5，余月支藏干不加月乘）'
			: '（通行示例权重：天干100/本气100/中气60/余气30/月令×1.5）');
		lines.push('| 五行 | 占比 |');
		lines.push('| --- | --- |');
		st.scores.forEach((s)=>{ lines.push(`| ${s.label} | ${s.percent}% |`); });
		lines.push(`最旺：${st.dominant}　最弱：${st.weakest}`);
		if(st.dayMaster){
			lines.push(`日主${st.dayMaster.element}：${st.dayMaster.verdict}（同党印比 ${st.dayMaster.samePercent}% · 异党 ${Math.round((100 - st.dayMaster.samePercent) * 10) / 10}%）`);
		}
		if(st.dimensions){
			const d = st.dimensions;
			lines.push(`三维分列：${d.summary}`);
			if(d.deLing){ lines.push(`· 得令：月令${d.deLing.state}（${d.deLing.score > 0 ? '+' : ''}${d.deLing.score}）`); }
			if(d.deDi && d.deDi.roots && d.deDi.roots.length){
				lines.push(`· 得地：${d.deDi.roots.map((r)=>`${r.pillar}${r.branch}(${r.type})`).join('、')}（+${d.deDi.score}）`);
			}else{
				lines.push('· 得地：四支无根（虚浮）');
			}
			if(d.deShi && d.deShi.count){
				lines.push(`· 得势：${d.deShi.stems.map((s)=>`${s.pillar}${s.gan}(${s.rel})`).join('、')}（+${d.deShi.score}）`);
			}else{
				lines.push('· 得势：印比不透干');
			}
		}
	}

	if(bazi.gejuYongShen && (bazi.gejuYongShen.geju || bazi.gejuYongShen.yongshen)){
		const gy = bazi.gejuYongShen;
		const SCHOOL_LABEL = { zonghe: '传统综合', fuyi: '扶抑派', geju: '格局派', tiaohou: '调候派', bingyao: '病药派', mangpai: '盲派', nayin: '纳音古法', tongguan: '通关派' };
		lines.push('');
		lines.push('[格局·用神]');
		lines.push(`当前主用流派：${SCHOOL_LABEL[(params && params.school)] || '传统综合'}（各派取用可异，下列多派对照）`);
		if(gy.geju){
			lines.push(`格局：${gy.geju.name}（月令${gy.geju.tenGod || '—'}·${gy.geju.via}）`);
		}
		if(gy.chengBai){
			lines.push(`成败：${gy.chengBai.verdict}——${gy.chengBai.reason}（${gy.chengBai.note}）`);
		}
		if(Array.isArray(gy.schools) && gy.schools.length){
			lines.push('多派用神对照：');
			lines.push('| 流派 | 喜用 | 忌 | 备注 |');
			lines.push('| --- | --- | --- | --- |');
			gy.schools.forEach((s)=>{
				lines.push(`| ${s.school}${s.verdict ? `·${s.verdict}` : ''} | ${(s.xi && s.xi.join('·')) || '—'} | ${(s.ji && s.ji.length ? s.ji.join('·') : '—')} | ${s.note} |`);
			});
		}else if(gy.yongshen){
			const yo = gy.yongshen;
			lines.push(`用神（${yo.school}·${yo.verdict}）：喜用 ${yo.xi.join('·') || '—'}　忌 ${yo.ji.join('·') || '—'}`);
			lines.push(`说明：${yo.note}`);
		}
		if(Array.isArray(gy.bianGe) && gy.bianGe.length){
			lines.push('疑似变格（需复核）：');
			gy.bianGe.forEach((b)=>{
				lines.push(`· ${b.type}·${b.name}（${b.cond}）→ 若成立用${b.yong}、忌${b.bei}；${b.note}`);
			});
		}
		if(Array.isArray(gy.zaGe) && gy.zaGe.length){
			lines.push('杂格（正格优先，需复核填实刑冲；虚邀暗冲类附真/假判定）：');
			gy.zaGe.forEach((b)=>{
				const tag = b.quality ? `【${b.quality}${b.broken && b.broken.length ? `·${b.broken.join('、')}` : ''}】` : '';
				lines.push(`· ${b.name}${tag}（${b.cond}）：${b.note}`);
			});
		}
	}

	if(bazi.mangpai && Array.isArray(bazi.mangpai.cells)){
		const mp = bazi.mangpai;
		lines.push('');
		lines.push('[盲派结构]');
		lines.push('（象法·参考，与扶抑/格局体系不同）');
		lines.push(`宾主：${mp.cells.map((c)=>`${c.label}${c.role}(${c.gan}${c.zhi})`).join(' ')}`);
		if(mp.zuogong && mp.zuogong.length){
			lines.push('做功路线：');
			mp.zuogong.forEach((z)=>lines.push(`· ${z.text}`));
		}else{
			lines.push('做功：主位之体未直接取宾位之用（多看刑冲合害引动）。');
		}
		if(mp.feishen && mp.feishen.length){ lines.push(`废神：${mp.feishen.join('、')}`); }
	}

	if(bazi.fenYe && bazi.fenYe.ruler){
		const fy = bazi.fenYe;
		lines.push('');
		lines.push('[月令司令（分野）]');
		lines.push(`版本：${fy.versionLabel}`);
		lines.push(`节后 ${fy.daysAfterJie} 日，当令：${fy.ruler.gan}（${fy.ruler.pos}）`);
		lines.push(`轮值：${fy.segments.map((s)=>`${s.gan}${s.pos}${s.days}日`).join(' → ')}`);
	}

	// [干支合冲] legacy 天干/地支两 tab 的刑冲合害全表,快照曾恒缺。字段与 GanHeCong/ZiHeCong
	// 组件同源(four.ganHe/ganCong + ziHe6合/ziHe3拱/ziHui会/ziXing刑/ziCong冲/ziCuan穿/ziPo破);全空不产段。
	const relLine = (label, rec)=>{
		const parts = [];
		Object.keys(rec || {}).forEach((key)=>{
			const ary = rec[key];
			if(Array.isArray(ary) && ary.length){
				parts.push(`${ary.map((item)=>`${(item && item.cell) || ''}（${(item && item.zhu) || ''}）`).join(' ')}→${key}`);
			}
		});
		return parts.length ? `${label}：${parts.join('；')}` : '';
	};
	const heCongLines = [
		relLine('干合', four.ganHe), relLine('干冲', four.ganCong),
		relLine('支合', four.ziHe6), relLine('支拱', four.ziHe3), relLine('支会', four.ziHui),
		relLine('支刑', four.ziXing), relLine('支冲', four.ziCong), relLine('支穿', four.ziCuan), relLine('支破', four.ziPo),
	].filter(Boolean);
	if(heCongLines.length){
		lines.push('');
		lines.push('[干支合冲]');
		lines.push(...heCongLines);
	}

	// [卦释]:legacy「卦释」页签逐柱卦象(干配上卦、支配下卦为本卦;互卦取爻 234 / 345;旁通取全爻反转),快照曾恒缺。
	// 卦名按六爻自下而上对 64 卦表取全名(取不到用上下卦名);各柱都没有卦数据不产段。
	const guaFull = (g)=>{
		if(!g){ return ''; }
		const yao = Array.isArray(g.yao) ? g.yao.join('') : '';
		const hit = yao ? Gua64.find((x)=>Array.isArray(x.value) && x.value.join('') === yao) : null;
		return (hit && hit.name) || `${g.name || ''}`;
	};
	const guaLines = [['胎元', four.tai], ['年柱', four.year], ['月柱', four.month], ['日柱', four.day], ['时柱', four.time]]
		.filter(([, zhu])=>zhu && zhu.gua64)
		.map(([label, zhu])=>`${label} ${zhu.ganzi || ''}:本卦 ${guaFull(zhu.gua64)} · 互卦 ${guaFull(zhu.huGua)} · 旁通 ${guaFull(zhu.tongGua)}`);
	if(guaLines.length){
		lines.push('');
		lines.push('[卦释]');
		lines.push(...guaLines);
	}

	// 小运(legacy 小运 tab,快照曾恒缺):逐年小运/流年并列,字段与 SmallDirection 同源(d.direct/d.yearGanzi)。
	const smallDirs = Array.isArray(bazi.smallDirection) ? bazi.smallDirection : [];
	if((bazi.mainDirection && bazi.mainDirection.length) || smallDirs.length){
		lines.push('');
		lines.push('[大运]');
		// 起运(页面信息面板恒显;精度随「起运精度」档):快照此前只有逐步起运年 → AI 不知几岁几月起运,且精度齿轮无处落地。
		if(bazi.directInfo){ lines.push(`起运：${bazi.directInfo}`); }
		if(bazi.mainDirection && bazi.mainDirection.length){
			// 同构逐条行改 GFM 表（紫微宫位总览范式）：段头/值表达式零变更
			// （第N步/item.year/getGz 逐字复用），仅排版骨架换表头+分隔行+数据行；归一器/docx/PDF 表块直通。
			lines.push('| 步序 | 起运年 | 干支 |');
			lines.push('| --- | --- | --- |');
			// 起运前那一格(本地引擎的第 0 项,干支为空)单列,真正的大运从第 1 步编起 —— 与「流年行运概略」板块序一致
			let step = 0;
			bazi.mainDirection.forEach((item)=>{
				const y = item.year !== undefined ? `${item.year}` : '';
				const gz = getGz(item);
				if(!gz){
					lines.push(`| 起运前 | ${y} | 未起运（行小运） |`);
					return;
				}
				step += 1;
				lines.push(`| 第${step}步 | ${y} | ${gz} |`);
			});
		}
		if(smallDirs.length){
			// 表头此前恒写「周岁」,而 d.age 是虚岁(出生=1 岁,与页面小运表同源)——
			// AI 按周岁读会整体差一岁。改为跟「年龄」档(虚岁默认 / 周岁 = 虚岁 −1),表头与数值同一口径。
			const realAge = `${params.ageStyle || ''}` === 'real';
			lines.push('小运（逐年，与流年并列）：');
			lines.push(`| 年份 | ${realAge ? '周岁' : '虚岁'} | 小运 | 流年 |`);
			lines.push('| --- | --- | --- | --- |');
			smallDirs.forEach((dir)=>{
				const d = dir || {};
				const sub = d.direct || {};
				const yr = d.yearGanzi || {};
				const ageVal = d.age === undefined || d.age === null || !Number.isFinite(Number(d.age))
					? '无'
					: baziAgeValue(d.age, realAge ? 'real' : 'nominal');
				lines.push(`| ${d.year !== undefined ? d.year : '无'} | ${ageVal} | ${sub.ganzi || '无'} | ${yr.ganzi || '无'} |`);
			});
		}
	}

	if(bazi.direction && bazi.direction.length){
		lines.push('');
		lines.push('[流年行运概略]');
		// 每板块「概略+流年」两行并为一表行：值表达式逐字复用
		// （startYear/startAge/dayunGz/yearGzs 组装式不动），旧行标签词（起始年/起始年龄/大运/流年）上移表头。
		lines.push('| 板块 | 起始年 | 起始年龄 | 大运 | 流年 |');
		lines.push('| --- | --- | --- | --- | --- |');
		// 起始年龄随「年龄」档(虚岁默认「N岁」逐字不变 / 周岁「N−1周岁」),与上面小运表同一口径 —— 此前恒写虚岁。
		const overviewAgeStyle = `${(params && params.ageStyle) || ''}` === 'real' ? 'real' : 'nominal';
		bazi.direction.forEach((block, idx)=>{
			const startYear = block && block.startYear !== undefined ? `${block.startYear}` : '';
			const startAge = block && block.age !== undefined ? baziAgeText(block.age, overviewAgeStyle) : '';
			const dayunGz = getGz(block ? block.mainDirect : null);
			const startYearNum = block && block.startYear !== undefined ? Number(block.startYear) : null;
			const yearGzs = (block && block.subDirect && block.subDirect.length ? block.subDirect : [])
				.map((sub, subIdx)=>{
					const gz = getGz(sub);
					if(!gz){
						return '';
					}
					const yearNum = Number.isFinite(startYearNum) ? addDisplayYears(startYearNum, subIdx) : null;   // 跨公元纪元不出 0 年
					if(Number.isFinite(yearNum)){
						return `${yearNum}-${gz}`;
					}
					return gz;
				})
				.filter(Boolean);
			lines.push(`| 板块${idx + 1} | ${startYear} | ${startAge} | ${dayunGz} | ${yearGzs.join(' ')} |`);
		});
	}

	// 多运限（批A）：仅挂载「每技法设置」显式选了流年/流月/流日/流时时追加；缺省不追加 → 快照与现状逐字一致。
	if(params && params.period){
		const periodLines = buildBaziPeriodLines(bazi, params.period, params);
		if(periodLines.length > 0){
			lines.push(...periodLines);
		}
	}
	return lines.join('\n');
}

// 供 AI 分析无头复算：按出生参数取数并生成八字快照文本（不依赖组件挂载）。
export async function buildBaziSnapshotForParams(params){
	if(!params){
		return '';
	}
	const rawResult = await fetchBaziDirectCached(params, { silent: true });
	const result = normalizeBaziResult(rawResult, params);
	if(!result){
		return '';
	}
	return buildBaziSnapshotText(params, result);
}

const BAZI_CACHE_MAX = 96;
const baziMem = new Map();
const baziInflight = new Map();
const baziDirectMem = new Map();
const baziDirectInflight = new Map();
registerProcessCache('bazi.chart', ()=>{ baziMem.clear(); baziInflight.clear(); baziDirectMem.clear(); baziDirectInflight.clear(); });   // 同参复用上次结果:登记清空函数(只供审计仪器取样前清空)

function clonePlain(obj){
	if(obj === undefined || obj === null){
		return obj;
	}
	try{
		return JSON.parse(JSON.stringify(obj));
	}catch(e){
		return obj;
	}
}

function pushCache(map, key, val, max = BAZI_CACHE_MAX){
	if(!map || !key || val === undefined || val === null){
		return;
	}
	if(map.has(key)){
		map.delete(key);
	}
	map.set(key, val);
	if(map.size > max){
		const first = map.keys().next().value;
		if(first){
			map.delete(first);
		}
	}
}

function normalizeBaziGender(gender){
	if(gender === 'Male' || gender === 'Female'){
		return gender;
	}
	if(gender === false || `${gender}` === '0'){
		return 'Female';
	}
	if(gender === true || `${gender}` === '1'){
		return 'Male';
	}
	return '';
}

function normalizeBaziResult(result, params){
	if(!result){
		return result;
	}
	const next = {
		...result,
	};
	const bazi = {
		...(next.bazi || {}),
	};
	if(!bazi.gender){
		bazi.gender = next.gender || normalizeBaziGender(params ? params.gender : null);
	}
	next.bazi = bazi;
	next.coreOnly = !Array.isArray(bazi.direction) || bazi.direction.length === 0;
	return next;
}

// 🔴 全年份域·细盘大运/流年列补源(真机症:极端年份「大运/流年」两列空)。
// 根因:BC/lunar-js 不可靠域,前端 buildLocalBaziResult 抛错回退 Java /bazi/birth,其 core 无 direction;
// 细盘 getCurrentDirection(rec.direction) 拿不到大运块 → 两列空。此时把独立 /bazi/direct(directBazi,
// 流年面板 componentDidMount 即自动拉取并成功消费)的 direction/directTime/smallDirection 合入喂细盘的 rec。
// 可靠年 core 自带 direction(buildLocalBaziResult) → coreHasDirection 真 → 返回原 core 引用,字节零回归。
export function resolveChartBazi(coreBazi, directBazi){
	const core = coreBazi || {};
	const coreHasDirection = Array.isArray(core.direction) && core.direction.length > 0;
	if(coreHasDirection || !directBazi || !Array.isArray(directBazi.direction) || !directBazi.direction.length){
		return core;
	}
	return {
		...core,
		direction: directBazi.direction,
		directTime: directBazi.directTime,
		smallDirection: directBazi.smallDirection,
	};
}

// [八字·年龄口径] 页面各处(行运面板 / 细盘 / 旧版界面 / AI 快照)把 direction[].age、smallDirection[].age 当虚岁读
// (出生即 1 岁,本地引擎原生口径)。Java /bazi/birth、/bazi/direct 的大运岁是「起运年 − 出生年」、小运岁从 0 起 ——
// 公元前 / 域外年份回退 Java 时,页面上的大运 / 流年 / 小运岁数整体小一岁。取数入口统一对齐为虚岁:
// 大运按天文年差算(公元前 1 年之后即公元 1 年,跨纪元不多算一年),小运逐年 +1。
export function alignJavaBaziAges(result){
	const bazi = result && result.bazi;
	if(!bazi || typeof bazi !== 'object'){
		return result;
	}
	const nongli = bazi.nongli || {};
	const birthYear = parseYearFromDateStr(nongli.clockTime || nongli.birth || '');
	(Array.isArray(bazi.direction) ? bazi.direction : []).forEach((d)=>{
		if(!d){
			return;
		}
		const startYear = Number(d.startYear);
		if(Number.isFinite(startYear) && Number.isFinite(birthYear) && d.startYear !== null && d.startYear !== ''){
			d.age = displayYearDiff(birthYear, startYear) + 1;
		}else if(d.age !== undefined && d.age !== null && Number.isFinite(Number(d.age))){
			d.age = Number(d.age) + 1;
		}
	});
	(Array.isArray(bazi.smallDirection) ? bazi.smallDirection : []).forEach((d)=>{
		if(d && d.age !== undefined && d.age !== null && Number.isFinite(Number(d.age))){
			d.age = Number(d.age) + 1;
		}
	});
	return result;
}

// 快照槽的出生签名(对话挂载按它认命主):惰性存与刷新应答同一份。
function baziSnapshotMeta(params){
	const p = params || {};
	return { date: p.date, time: p.time, zone: p.zone, lon: p.lon, lat: p.lat };
}

function buildBaziKey(params){
	try{
		return JSON.stringify(params || {});
	}catch(e){
		return '';
	}
}

// 回退 Java 时的请求体:Java 的命宫起法只认 xingming(星命式,与本地「通行版」同式:十四减月序时序、月序时序都从寅起)
// 与缺省的子平数法表 —— 不传 xingming,「通行版」到 Java 就被悄悄换成数法
function javaBaziBody(params){
	const p = params || {};
	return JSON.stringify(p.minggongMethod === 'shufa' ? p : { ...p, minggongMethod: 'xingming' });
}

async function fetchBaziCached(params, options){
	const opt = options || {};
	const disableCache = opt.cache === false;
	const key = disableCache ? '' : buildBaziKey(params);
	if(key && baziMem.has(key)){
		return clonePlain(baziMem.get(key));
	}
	if(key && baziInflight.has(key)){
		const inflight = await baziInflight.get(key);
		return clonePlain(inflight);
	}
	try{
		const localResult = buildLocalBaziResult(params);
		if(key && localResult){
			pushCache(baziMem, key, clonePlain(localResult));
		}
		return clonePlain(localResult);
	}catch(e){
		// Fall through to the legacy service when the local Lunar calculator cannot parse old edge cases.
	}
	const req = request(`${Constants.ServerRoot}${BAZI_CORE_ENDPOINT}`, {
		body: javaBaziBody(params),
		silent: opt.silent !== false,
	}).then((data)=>{
		const result = data && data[Constants.ResultKey] ? alignJavaBaziAges(data[Constants.ResultKey]) : null;
		if(key && result && responseCacheable(data)){   // 只缓存真成功的回包(业务错误 Result.err / 顶层 err 不进缓存,判据单一出处 resultEnvelope)
			pushCache(baziMem, key, clonePlain(result));
		}
		return result;
	}).finally(()=>{
		if(key){
			baziInflight.delete(key);
		}
	});
	if(key){
		baziInflight.set(key, req);
	}
	const result = await req;
	return clonePlain(result);
}

// 导出:其他模块取八字底稿时与本页、对话挂载走同一个取数入口(本地引擎优先;公元前 / 域外年份回退 Java,岁数在此对齐为虚岁)。
export async function fetchBaziDirectCached(params, options){
	const opt = options || {};
	const disableCache = opt.cache === false;
	const key = disableCache ? '' : buildBaziKey(params);
	if(key && baziDirectMem.has(key)){
		return clonePlain(baziDirectMem.get(key));
	}
	if(key && baziDirectInflight.has(key)){
		const inflight = await baziDirectInflight.get(key);
		return clonePlain(inflight);
	}
	try{
		const localResult = buildLocalBaziResult(params);
		if(key && localResult){
			pushCache(baziDirectMem, key, clonePlain(localResult));
		}
		return clonePlain(localResult);
	}catch(e){
		// Fall through to the legacy service when the local Lunar calculator cannot parse old edge cases.
	}
	const req = request(`${Constants.ServerRoot}${BAZI_DIRECT_ENDPOINT}`, {
		body: javaBaziBody(params),
		silent: opt.silent !== false,
	}).then((data)=>{
		const result = data && data[Constants.ResultKey] ? alignJavaBaziAges(data[Constants.ResultKey]) : null;
		if(key && result && responseCacheable(data)){   // 只缓存真成功的回包(业务错误 Result.err / 顶层 err 不进缓存,判据单一出处 resultEnvelope)
			pushCache(baziDirectMem, key, clonePlain(result));
		}
		return result;
	}).finally(()=>{
		if(key){
			baziDirectInflight.delete(key);
		}
	});
	if(key){
		baziDirectInflight.set(key, req);
	}
	const result = await req;
	return clonePlain(result);
}

class BaZi extends Component{
	constructor(props) {
		super(props);

		let bzopt = localStorage.getItem(BaZiOptKey);
		if(bzopt){
			// 本地值损坏不能让构造函数抛错白屏 → 回默认选项
			try{ bzopt = JSON.parse(bzopt); }catch(e){ bzopt = null; }
		}
		if(!bzopt){
			bzopt = {
				onlyZiGanShen: true,
			};
		}

		this.state = {
			result: null,
			baziOpt: bzopt,
			chartStyle: ['fine', 'ancient'].indexOf(localStorage.getItem(BAZI_CHART_STYLE_KEY)) >= 0 ? localStorage.getItem(BAZI_CHART_STYLE_KEY) : 'simple',
			currentBaziKey: '',
			directResult: null,
			directKey: '',
			directLoading: false,
			directError: null,
			flowSelection: null,
		};

		this.unmounted = false;
		this.baziReqSeq = 0;
		this.prefetchTimer = null;

		this.requestBazi = this.requestBazi.bind(this);
		this.requestBaziDirect = this.requestBaziDirect.bind(this);
		this.prefetchBazi = this.prefetchBazi.bind(this);
		this.genParams = this.genParams.bind(this);
		this.onFieldsChange = this.onFieldsChange.bind(this);
		this.onBaziOptChange = this.onBaziOptChange.bind(this);
		this.onInfoTabChange = this.onInfoTabChange.bind(this);
		this.changeBaziChartStyle = this.changeBaziChartStyle.bind(this);
		this.onFlowSelectionChange = this.onFlowSelectionChange.bind(this);
		this.flowRef = React.createRef();
		this.handleSnapshotRefreshRequest = this.handleSnapshotRefreshRequest.bind(this);
		this.retryBaziDirect = ()=>{ this.setState({ directError: null, directKey: '' }, ()=>this.requestBaziDirect()); };
		this.retryBazi = ()=>{ const f = this.state.baziErrorFields; this.setState({ baziError: null }, ()=>this.requestBazi(f || this.effFields())); };

		if(this.props.hook){
			this.props.hook.fun = (fields)=>{
				if(this.unmounted){
					return;
				}
				// 宿主(切页回来 / 三式等)给的是共享 fields;本页改过的口径(时间算法 / 晚子时)在覆盖层里 ——
				// 按「本页所见」重排,不然左栏与「计算基准」仍写本页口径、四柱却按共享口径排
				this.requestBazi(applyBaziCalibreOverride(fields, this.props.baziCalibreOverride));
			};
			// 所见那张盘实际所用的 fields(请求过了代次校验、确定上屏的那一次):择日宿主存案取它 —— 内嵌页自己重排、宿主改了工作台没重排、覆盖层里没确定的草稿,都不会让存案的时间地点与所见不一致
			this.props.hook.getPlottedFields = ()=>this._plottedFields || null;
			// 择日宿主:开始择时前取本页起盘口径(南半球月令 / 命宫起法等,zeriPageCalibre.BAZI_PAGE_SCAN_KEYS),
			// 点结果行时按扫描冻结值回写(只改本盘;择日内嵌实例不写保存值)
			this.props.hook.getBaziOptions = ()=>(this.unmounted ? null : { ...(this.state.baziOpt || {}) });
			this.props.hook.applyBaziOptions = (partial)=>new Promise((resolve)=>{
				if(this.unmounted || !partial || typeof partial !== 'object' || !Object.keys(partial).length){ resolve(); return; }
				const cur = this.state.baziOpt || {};
				if(Object.keys(partial).every((k)=>cur[k] === partial[k])){ resolve(); return; }
				this.onBaziOptChange({ ...cur, ...partial }, resolve);
			});
			// 🔴 chartFree 契约(极速化快车道):本页中右栏【零】消费共享 chartObj(全部由 fields
			// 驱动本组件自算/自取)。声明后 fetchByFields 对本页走快车道:fields 立即提交、
			// 不等 /chart 网络 —— 本页从「等一次网络(~230ms)」变「点击即出(<100ms)」。
			// 若日后本页开始读 props.value/chartObj,必须删掉此行(有静态哨兵机械核)。
			this.props.hook.chartFree = true;
		}

	}

	onFieldsChange(field){
		if(this.props.dispatch && this.props.fields){
			const patch = {
				...field,
			};
			const hasConfirmedFlag = Object.prototype.hasOwnProperty.call(patch, '__confirmed');
			const confirmed = hasConfirmedFlag ? !!patch.__confirmed : true;
			if(hasConfirmedFlag){
				delete patch.__confirmed;
			}
			// 主八字页:日界 / 晚子时 / 时间算法 三键改写本页覆盖层(astro.baziCalibreOverride),
			// 不再写共享 fields 也不再锁死全局同步 → 紫微 / 七政 / 六壬 / 金口诀 / 导出头不跟着八字左栏变;新命盘 / 载入命盘时复位。
			// 择日宿主内嵌:改动交给宿主的覆盖层(宿主用新 fields 调 hook 重排),不写主盘(见 utils/scopedFieldsSink)。
			let sharedPatch = patch;
			let calibreOverride = this.props.baziCalibreOverride;
			if(!this.props.techniqueScope){
				// 「新盘种子」:长生 / 神煞查法的亲手改动 = 新命盘缺省(时间算法是本页覆盖层,复位到全局缺省,不在此记)
				if(patch.phaseType !== undefined || patch.godKeyPos !== undefined){
					recordNewChartSeeds({ ...(patch.phaseType !== undefined ? { phaseType: patch.phaseType } : {}), ...(patch.godKeyPos !== undefined ? { godKeyPos: patch.godKeyPos } : {}) });
				}
				const split = splitBaziCalibrePatch(patch);
				if(Object.keys(split.calibre).length){
					this.props.dispatch({ type: 'astro/setBaziCalibreOverride', payload: { override: split.calibre } });
					sharedPatch = split.rest;
					calibreOverride = { ...(calibreOverride || {}), ...split.calibre };
				}
			}
			if(sendScopedFields(this.props, sharedPatch, { recompute: confirmed })){
				return;
			}
			let flds = {
				fields: {
					...this.props.fields,
					...sharedPatch,
				}
			};
			this.props.dispatch({
				type: 'astro/saveUserFields',
				payload: flds
			});
			// 重取用本页所见 fields(共享层 + 覆盖层):三键刚拆进覆盖层,只拿共享层重取 = 还按旧口径排盘,
			// 左栏下拉变了、四柱不动(晚子时 / 时间算法 死开关)。覆盖层 dispatch 后的 props 本轮还没到,这里直接合上。
			const reqFields = applyBaziCalibreOverride(flds.fields, calibreOverride);
			if(!confirmed){
				if(this.prefetchTimer){
					clearTimeout(this.prefetchTimer);
				}
				this.prefetchTimer = setTimeout(()=>{
					this.prefetchTimer = null;
					if(this.unmounted){
						return;
					}
					this.prefetchBazi(reqFields).catch(()=>{
						return null;
					});
				}, 240);
				return;
			}
			if(this.prefetchTimer){
				clearTimeout(this.prefetchTimer);
				this.prefetchTimer = null;
			}
			this.requestBazi(reqFields, {
				silent: true,
			});
		}
	}
	
	onBaziOptChange(opt, done){
		const prev = this.state.baziOpt || {};
		// 命宫起法影响后端命宫/身宫 → 改后需带参重取;藏干版本(分野加权)影响五行力量打分 → 也需重取;
		// 其余(界面样式/刑冲破害/流派等纯显示)不重取——school 切换=纯重绘瞬时,绝不进 needRefetch。
		const needRefetch = (prev.minggongMethod || 'tongxing') !== (opt.minggongMethod || 'tongxing')
				|| (prev.fenyeVersion || 'common') !== (opt.fenyeVersion || 'common')
				|| (prev.southMonth || 'none') !== (opt.southMonth || 'none')
				|| (prev.cangVersion || 'common') !== (opt.cangVersion || 'common')
				|| (prev.dayunPrecision || 'precise') !== (opt.dayunPrecision || 'precise')
				|| (prev.tianyiSchool || 'xieji') !== (opt.tianyiSchool || 'xieji');   // 天医口径:换天医 / 地医落支(起盘时算进四柱神煞)
		const patch = { baziOpt: opt };
		// 纳音古法派 → 自动配古法盘(临时视图,不落 localStorage);离开纳音恢复原样式。
		// 用户本会话手动点过样式按钮(userStyleTouched)即视为覆盖,不再自动切。
		const prevSchool = prev.school || 'zonghe';
		const nextSchool = opt.school || 'zonghe';
		if(prevSchool !== nextSchool && !this.userStyleTouched){
			if(nextSchool === 'nayin' && this.state.chartStyle !== 'ancient'){
				this.autoStyleFrom = this.state.chartStyle;
				patch.chartStyle = 'ancient';
			}else if(prevSchool === 'nayin' && this.autoStyleFrom){
				patch.chartStyle = this.autoStyleFrom;
				this.autoStyleFrom = null;
			}
		}
		this.setState(patch, ()=>{
			// 择日内嵌实例:选项只改本盘,不写八字页的保存值(与印度 / 六壬 / 太乙 / 三式择日同律)
			if(!this.props.techniqueScope){
				safeLocalStorageSet(BaZiOptKey, JSON.stringify(opt));
			}
			if(needRefetch){
				this.requestBazi(this.effFields());
			}
			// 起盘口径变了 → 告知择日宿主(扫描口径指纹含页面键,「结果已过期」随之亮)
			const calibreChanged = (prev.southMonth || 'none') !== (opt.southMonth || 'none')
				|| (prev.minggongMethod || 'tongxing') !== (opt.minggongMethod || 'tongxing')
				|| (prev.tianyiSchool || 'xieji') !== (opt.tianyiSchool || 'xieji');
			if(calibreChanged && typeof this.props.onPageCalibreChange === 'function'){ this.props.onPageCalibreChange(); }
			if(typeof done === 'function'){ done(); }
		});
	}

	changeBaziChartStyle(chartStyle){
		this.userStyleTouched = true;
		this.setState({
			chartStyle,
		}, ()=>{
			safeLocalStorageSet(BAZI_CHART_STYLE_KEY, chartStyle);
		});
	}

	// horosa_panel_ready_v1:行运条点格的终点(起点在 BaZiLuckFlowPanel.renderAxis 的 pick);数据到位后自发的那次 emit(userInitiated 假)不打点。
	onFlowSelectionChange(flowSelection, userInitiated){
		this.setState({
			flowSelection,
		}, ()=>{ if(userInitiated){ markPanelReady('bazi'); } });
	}

	genParams(fields){
		let flds = fields ? fields : this.effFields();
		const params = {
			date: flds.date.value.format('YYYY-MM-DD'),
			time: flds.time.value.format('HH:mm:ss'),
			// 公元前显式传 ad(date 串负号之外的双保险;后端各历法端点吃 ad 键)
			ad: (flds.ad && flds.ad.value !== undefined) ? flds.ad.value : (flds.date.value.ad || 1),
			zone: flds.zone.value,
			lon: flds.lon.value,
			lat: flds.lat.value,
			gpsLat: flds.gpsLat.value,
			gpsLon: flds.gpsLon.value,
			gender: flds.gender.value,
			timeAlg: flds.timeAlg.value,
			phaseType: flds.phaseType.value,
			godKeyPos: flds.godKeyPos.value,
			...chartDayBoundary(flds),   // 日界 / 晚子时单源(本盘优先、缺读全局;命类各页与无头同一函数)
			// 节气按纬度调整:本地引擎不实现、控件已隐藏 → 恒发 0(不按 fields 里旧记录带来的 1 发)。
			// 否则回退 Java 的域(公元前等)会真把节气平移 (|lat|−35)×2 天,同一条记录在两个年代域口径不一。
			adjustJieqi: BAZI_ADJUST_JIEQI_SENT,
			minggongMethod: (this.state.baziOpt && this.state.baziOpt.minggongMethod) || 'tongxing',
			fenyeVersion: (this.state.baziOpt && this.state.baziOpt.fenyeVersion) || 'common',
			// 南半球月令(不对冲 none 缺省 / 对冲 chong):只对南纬生效,改变月柱 → 进 params 让缓存键随之失效并重算。
			southMonth: (this.state.baziOpt && this.state.baziOpt.southMonth) || 'none',
			// 藏干版本（分野加权 fenye / 通行版 common）：影响五行力量打分（月柱当令司令加权）→ 进 params 让缓存键随之失效并重算。
			cangVersion: (this.state.baziOpt && this.state.baziOpt.cangVersion) || 'common',
			dayunPrecision: (this.state.baziOpt && this.state.baziOpt.dayunPrecision) || 'precise',
			// 天医口径(协纪 xieji 缺省 / 子平 ziping):进 params,缓存键随之失效
			tianyiSchool: (this.state.baziOpt && this.state.baziOpt.tianyiSchool) || 'xieji',
		}
		return params;
	}

	async prefetchBazi(fields){
		if(fields === undefined || fields === null){
			return;
		}
		const params = this.genParams(fields);
		await fetchBaziCached(params, {
			silent: true,
		});
	}

	async requestBazi(fields, options){
		if(fields === undefined || fields === null){
			return;
		}
		const params = this.genParams(fields);
		const currentBaziKey = buildBaziKey(params);
		const opt = options || {};
		const seq = ++this.baziReqSeq;
		const rawResult = await fetchBaziCached(params, {
			silent: opt.silent !== false,
		});
		const result = normalizeBaziResult(rawResult, params);
		if(this.unmounted || seq !== this.baziReqSeq){
			return;
		}
		if(!result){
			// 本地计算与后端都没给出结果(取数走静默请求,不会自己报错):说清楚,别让左栏已是新日期、盘还是上一张而不提示
			this.setState({ baziError: '这次没算出来（本地计算与计算服务都没有给出结果）', baziErrorFields: fields });
			return;
		}
		this._plottedFields = fields;

		const st = {
			result: result,
			baziError: null,
			baziErrorFields: null,
			currentBaziKey,
			directResult: result && result.local ? result : (this.state.currentBaziKey === currentBaziKey ? this.state.directResult : null),
			directKey: result && result.local ? currentBaziKey : (this.state.currentBaziKey === currentBaziKey ? this.state.directKey : ''),
			directLoading: this.state.currentBaziKey === currentBaziKey ? this.state.directLoading : false,
			directError: this.state.currentBaziKey === currentBaziKey ? this.state.directError : null,
			flowSelection: this.state.currentBaziKey === currentBaziKey ? this.state.flowSelection : null,
		};

		// horosa_panel_ready_v1:「改时间 / 改选项 → 出盘」的终点(中栏 + 右栏同一帧拿到新数据;行运条点格的终点在 onFlowSelectionChange)。
		this.setState(st, ()=>{ markPanelReady('bazi'); });
		this.saveBaziSnapshot(params, result);
	}

	// 快照参数 = 起盘参数 + 只作用于显示的四项(断命流派 / 神煞分组 / 年龄口径 / 生肖归属)。
	// 取数完成时的惰性存、显示项改动后的重存、刷新应答三处同一份参数(缺 school 曾致快照恒标「传统综合」)。
	snapshotParamsOf(params){
		const o = this.state.baziOpt || {};
		return { ...params, school: o.school, shenshaGroups: o.shenshaGroups, ageStyle: o.ageStyle, zodiacBoundary: o.zodiacBoundary };
	}

	composeSnapshotText(base){
		if(typeof this.props.composeAiSnapshot === 'function'){
			try{ return `${this.props.composeAiSnapshot(base) || base}`; }catch(e){ return base; }
		}
		return base;
	}

	// 惰性构建:快照文本拼装挪出排盘关键路径(参数在登记时刻取定,闭包安全)。
	// 加性 scope 化:择日页内嵌实例传 techniqueScope='bazizeri' 走独立快照槽
	// (keep-alive 与主八字页并存互不竞写);composeAiSnapshot 由择日宿主拼「择时三段」。缺省=原槽零回归。
	saveBaziSnapshot(params, result){
		const snapshotParams = this.snapshotParamsOf(params);
		saveModuleAISnapshotLazy(this.props.techniqueScope || 'bazi', ()=>this.composeSnapshotText(buildBaziSnapshotText(snapshotParams, result)), baziSnapshotMeta(params));
	}

	async requestBaziDirect(){
		if(!this.props.fields){
			return;
		}
		const params = this.genParams(this.effFields());
		const key = buildBaziKey(params);
		if(this.state.directResult && this.state.directKey === key){
			return;
		}
		if(this.state.directLoading && this.state.directKey === key){
			return;
		}
		this.setState({
			directLoading: true,
			directError: null,
			directKey: key,
		});
		try{
			const rawResult = await fetchBaziDirectCached(params, {
				silent: true,
			});
			const result = normalizeBaziResult(rawResult, params);
			if(this.unmounted || buildBaziKey(this.genParams(this.effFields())) !== key){
				return;
			}
			if(!result){
				// 取数失败不抛错(静默请求回空):当成出错,停在出错态等用户点重试 —— 不然面板看到「载入结束、仍无数据」会再要一次,无限重取
				this.setState({ directLoading: false, directError: '本地计算与计算服务都没有给出行运结果' });
				return;
			}
			this.setState({
				directResult: result,
				directKey: key,
				directLoading: false,
				directError: null,
			});
		}catch(e){
			if(this.unmounted){
				return;
			}
			this.setState({
				directLoading: false,
				directError: '行运数据加载失败,请确认本机计算服务在运行',
			});
		}
	}

	onInfoTabChange(key){
		if(`${key}` === '0'){
			this.requestBaziDirect();
		}
	}


	// 实时刷新:AI 导出/分析前广播 horosa:refresh-module-snapshot 时,用「当前显示盘」同步重建快照,
	// 修复 reload/rehydrate 后惰性缓存为空、导出报「当前页面没有可导出文本」。入参与 requestBazi 落快照处(同口径):
	// params=this.genParams(this.props.fields)(当前左栏参数)、result=this.state.result(当前渲染的盘)。只补监听,不动显示/计算。
	handleSnapshotRefreshRequest(evt){
		const moduleName = evt && evt.detail ? evt.detail.module : '';
		if(moduleName !== (this.props.techniqueScope || 'bazi')){
			return;
		}
		let text = '';
		let params = null;
		try{
			if(this.props.fields && this.state.result){
				params = this.genParams(this.effFields());
				text = `${buildBaziSnapshotText(this.snapshotParamsOf(params), this.state.result) || ''}`.trim();
			}
		}catch(e){
			text = '';
		}
		if(text){
			text = this.composeSnapshotText(text);
			// 带本盘出生签名写槽(与惰性存同一份 meta):不带则刷新一次后槽失去签名,对话挂载认不出是这位命主、改走无头重算
			saveModuleAISnapshot(this.props.techniqueScope || 'bazi', text, baziSnapshotMeta(params));
			if(evt && evt.detail && typeof evt.detail === 'object'){
				evt.detail.snapshotText = text;
			}
		}
	}


	// WP-H-2 极速化:重 wrapper sCU —— 全 props 机械浅比(函数型跳过,详 wrapperPropsEqual);
	// state 任一引用变照常重渲(setState 恒换引用,此比既完整又廉价)。
	// 收益:宿主因无关状态重渲时,本重组件整树不再白跑。关 chartSCU 开关 = 恒重渲旧行为。
	// 本页所见 fields = 共享 fields + 本页口径覆盖层(记忆化:同 fields+同覆盖层 → 同一对象,不破 SCU / 子组件 prevProps 比对)。
	effFields(){
		const f = this.props.fields; const ov = this.props.baziCalibreOverride;
		const m = this._effMemo;
		if(m && m.f === f && m.ov === ov){ return m.out; }
		const out = applyBaziCalibreOverride(f, ov);
		this._effMemo = { f, ov, out };
		return out;
	}

	shouldComponentUpdate(nextProps, nextState){
		if(nextState !== this.state){
			return true;
		}
		return !wrapperPropsEqual(this.props, nextProps);
	}

	componentDidMount(){
		this.unmounted = false;
		window.addEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest);
		if(this.props.fields){
			this.requestBazi(this.effFields(), {
				silent: true,
			});
		}
	}

	componentDidUpdate(prevProps, prevState){
		// 只重绘、不重取的选项(断命流派 / 神煞分组 / 年龄口径 / 生肖归属…)改了 → 按当前盘重存快照:
		// 此前快照只在取数完成时存一次,改这几项后 AI 对话挂载读到的仍是旧口径(导出会刷新,两边不一)。
		// 要重取的选项(命宫起法等)由取数完成时自存;此处只认「当前盘就是当前参数的盘」,取数在途时不拿旧盘拼新参数。
		if(prevState && prevState.baziOpt !== this.state.baziOpt && this.state.result && this.props.fields){
			const params = this.genParams(this.effFields());
			if(buildBaziKey(params) === this.state.currentBaziKey){
				this.saveBaziSnapshot(params, this.state.result);
			}
		}
	}

	componentWillUnmount(){
		this.unmounted = true;
		window.removeEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest);
		if(this.prefetchTimer){
			clearTimeout(this.prefetchTimer);
			this.prefetchTimer = null;
		}
	}

	render(){
		let height = this.props.height ? this.props.height : 760;
		if(height === '100%'){
			height = '100%'
		}else{
			height = Math.max(320, height - 8);
		}
		let tabHeight = height - 20;

		let bazi = this.state.result ? this.state.result.bazi : EMPTY_BAZI;
		const directBazi = this.state.directResult && this.state.directResult.bazi ? this.state.directResult.bazi : null;
		// 细盘大运/流年列补源(BC/域外年 core 无 direction 时合入 /bazi/direct 结果);可靠年零回归。详见 resolveChartBazi。
		const chartBazi = memoChartBazi(this, bazi, directBazi, resolveChartBazi);
		const baziParams = this.props.fields ? memoBaziParams(this, this.effFields()) : EMPTY_PARAMS;
		const isFineChart = this.state.chartStyle === 'fine' || this.state.chartStyle === 'ancient';
		const isLegacyUi = this.state.baziOpt && this.state.baziOpt.uiMode === 'legacy';
		// 盘槽高度只由主栈的网格行决定(样式单源),盘的滚动盒一律 100% 贴槽 —— 此前 JS 另按「工作区高 × 0.62」给滚动盒 px 高,
		// 与网格行(按主栈真实高配比)是两套算法:宿主不同(主八字页 / 择日八字)时 px 高比槽高,滚动盒底部那截被槽裁掉且滚不到。
		// 流年面板的 px 只用于「载入中」占位的最小高;220 是屏幕上的可读底线,按视觉折算(z=1 恒等)。
		const flowHeight = typeof height === 'number' ? Math.max(visualFloorPx(220), Math.round(height * 0.38) - 18) : 240;

		return (
			<div className={`horosa-bazi-page horosa-astro-redesign horosa-bazi-redesign ${isLegacyUi ? 'horosa-bazi-legacy-ui' : ''}${this.props.quickDock ? ' horosa-bazi-with-dock' : ''}`}>
				<div className="horosa-astro-layout horosa-astro-redesign-layout horosa-bazi-redesign-layout">
					<div className="horosa-astro-redesign-grid horosa-bazi-redesign-grid">
						<div className="horosa-astro-context-panel horosa-astro-input-panel horosa-bazi-input-panel">
							{/* [择日宿主] 左栏插槽:择日入口板块(主八字页不传=零渲染) */}
							{typeof this.props.renderLeftExtra === 'function' ? this.props.renderLeftExtra() : null}
							<MemoCnTraditionInput
								fields={this.effFields()}
								baziOpt={this.state.baziOpt}
								chartStyle={this.state.chartStyle}   /* 左栏据此判「古法盘下这项不画」 */
								onFieldsChange={this.onFieldsChange}
								onBaziOptChange={this.onBaziOptChange}
							/>
						</div>
						<div className="horosa-chart-stage horosa-chart-stage-redesign horosa-bazi-chart-panel xq-chart-renderer xq-chart-renderer-bazi">
							{isLegacyUi ? (
								<BaZiLegacyMain value={bazi} fields={this.effFields()} baziOpt={this.state.baziOpt} />
							) : (
								<div className={`horosa-bazi-main-stack ${isFineChart ? 'horosa-bazi-main-stack-fine' : ''}`}>
									<div className="horosa-bazi-main-chart-slot" data-capture-chart-only>
										{this.state.baziError ? (
											<XQState status="error" layout="inline" title={this.state.result ? '没算出新盘' : '没算出来'}
												error={this.state.result ? `${this.state.baziError}，下面仍是上一次的盘` : this.state.baziError} onRetry={this.retryBazi} />
										) : null}
										<PaiBaZi
											value={chartBazi}
											height={isFineChart ? 'auto' : '100%'}
											fields={this.effFields()}
											baziOpt={this.state.baziOpt}
											chartStyle={this.state.chartStyle}
											onChartStyleChange={this.changeBaziChartStyle}
											showStyleSwitch={false}
											flowSelection={this.state.flowSelection}
										/>
									</div>
									<div className="horosa-bazi-main-flow-slot">
										<MemoBaZiLuckFlowPanel
											ref={this.flowRef}
											coreValue={bazi}
											fullValue={directBazi}
											height={flowHeight}
											loading={this.state.directLoading}
											error={this.state.directError}
											jieqiParams={baziParams}
											onLoad={this.requestBaziDirect}
											onRetry={this.retryBaziDirect}
											onSelectionChange={this.onFlowSelectionChange}
											showXiaoyun={!(this.state.baziOpt && this.state.baziOpt.showXiaoyun === false)}
											ageStyle={(this.state.baziOpt && this.state.baziOpt.ageStyle) || 'nominal'}
											compact
										/>
									</div>
								</div>
							)}
						</div>
						<div className="horosa-inspector-panel horosa-astro-content-panel horosa-bazi-info-panel">
							{isLegacyUi ? (
								<BaZiLegacyInfoPanel value={bazi} fields={this.effFields()} height={tabHeight} ageStyle={(this.state.baziOpt && this.state.baziOpt.ageStyle) || 'nominal'} />
							) : (
								<BaZiAppInfoPanel value={bazi} fields={this.effFields()} height={tabHeight} showShenSha={!(this.state.baziOpt && this.state.baziOpt.showShenSha === false)} shenshaGroups={this.state.baziOpt && this.state.baziOpt.shenshaGroups} zodiacBoundary={(this.state.baziOpt && this.state.baziOpt.zodiacBoundary) || 'lichun'} tianyiSchool={(this.state.baziOpt && this.state.baziOpt.tianyiSchool) || 'xieji'} school={(this.state.baziOpt && this.state.baziOpt.school) || 'zonghe'} flowSelection={this.state.flowSelection} />
							)}
						</div>
					</div>
					{this.props.quickDock ? this.renderBottomQuickDock(directBazi) : null}
				</div>
			</div>
		);
	}

	// 本盘动作栏(只在主八字页挂:择日宿主 / 离屏截图复用本组件,不带 quickDock 就不出)。
	//   本法:大运流年对齐今天(与右下流运条挂载时的定位同一个函数);笔记。
	renderBottomQuickDock(directBazi){
		const hasChart = !!(this.state.result && this.state.result.bazi);
		return (
			<QuickDockBar
				page="bazi"
				kind="ming"
				className="horosa-bazi-quick-dock"
				hasResult={hasChart}
				extras={[
					// 旧版界面没有流运条(flowRef 为空):禁用,不放一个点了没反应的按钮
					{ key: 'flowToday', label: '流运对齐今天', icon: 'quickTransit', disabled: !hasChart || !directBazi || !!(this.state.baziOpt && this.state.baziOpt.uiMode === 'legacy'), onClick: ()=>{
						const panel = this.flowRef.current;
						if(panel && panel.props.fullValue){ panel.resetSelection(panel.props.fullValue); }
					} },
				]}
				note={()=>{ if(this.props.dispatch){ this.props.dispatch({ type: 'astro/openDrawer', payload: { key: 'memo' } }); } }}
				dispatch={this.props.dispatch}
			/>
		);
	}

}

export default BaZi;
