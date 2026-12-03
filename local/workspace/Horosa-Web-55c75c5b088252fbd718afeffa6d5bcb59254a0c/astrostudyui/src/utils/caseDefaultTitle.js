// 事盘的缺省标题:与各技法页「存为事盘」的缺省标题同式(AI 建档、开机补整形改起课时间时随之换标题,都用这一份):
//   卜卦 / 择日 / 天星择日 / 世俗盘页(盘壳 DivinationChartShell → divinationCaseSave):「<名称> <起课时间>」;
//   六壬择日页:「六壬择日 <起课时间>」;其余各页(kentangCaseSave / 六壬页):「<名称>占断 <起课时间>」。
// 起课时间到秒(YYYY-MM-DD HH:mm:ss;页面存的就是这样)。名称取事盘类型表(CASE_TYPE_OPTIONS)的 label —— 与各页传的同名。
import { CASE_TYPE_OPTIONS } from './localcases';

export const SHELL_CASE_TYPES = ['horary', 'election', 'tianxing', 'mundane'];
const NO_ZHANDUAN_TYPES = ['liurengzeri'];

function labelOf(caseType){
	const o = CASE_TYPE_OPTIONS.find((x)=>x.value === caseType);
	return o && o.label ? o.label : '';
}
function timeOf(divTime){
	const s = `${divTime === undefined || divTime === null ? '' : divTime}`.replace(/\//g, '-').trim();
	return /^\S+ \d{1,2}:\d{2}$/.test(s) ? `${s}:00` : s;   // 只到分的补 :00
}

export function caseDefaultEvent(caseType, divTime){
	const label = labelOf(caseType);
	if(!label){ return ''; }
	const t = timeOf(divTime);
	const head = SHELL_CASE_TYPES.indexOf(caseType) >= 0 || NO_ZHANDUAN_TYPES.indexOf(caseType) >= 0 ? label : `${label}占断`;
	return t ? `${head} ${t}` : head;
}

// 早先 AI 建档那一版缺省标题(「<名称>占断 <起课时间到分>」);现行写法恒到秒,两者不会重合
export function isLegacyCaseDefaultEvent(event, caseType, divTime){
	const e = `${event || ''}`.trim();
	const label = labelOf(caseType);
	return !!e && !!label && e === `${label}占断 ${timeOf(divTime).slice(0, 16)}`;
}

// 是不是这一刻的缺省标题(用户 / AI 自己起的标题不动):认现行写法,也认早先 AI 建档那一版(「<名称>占断 <起课时间到分>」)
export function isCaseDefaultEvent(event, caseType, divTime){
	const e = `${event || ''}`.trim();
	if(!e){ return false; }
	if(e === caseDefaultEvent(caseType, divTime)){ return true; }
	const label = labelOf(caseType);
	return !!label && e === `${label}占断 ${timeOf(divTime).slice(0, 16)}`;
}
