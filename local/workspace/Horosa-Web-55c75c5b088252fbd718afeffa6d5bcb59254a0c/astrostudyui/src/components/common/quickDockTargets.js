// 本盘动作栏的目标清单(单一出处):「同盘看」菜单、自定义里的「星运里的页签」、卜类页 → 事盘类型。
// QuickDockBar 与 QuickDockCustomize 都从这里取(两者互相不 import,免得成环)。
import { getCaseTypeMeta } from '../../utils/localcases';
import { moduleCastMeta } from '../../utils/moduleAiSnapshot';
import { parseDateTimeParts } from '../../utils/dateTimeParse';

// 「同盘看」:同一张命盘换技法打开(命类页共用一张当前命盘,切页即用它)。星运的几个常用推运直接落到对应页签
export const SAME_CHART_TARGETS = Object.freeze([
	{ key: 'astrochart', label: '占星' },
	{ key: 'bazi', label: '八字' },
	{ key: 'ziwei', label: '紫微' },
	{ key: 'guolao', label: '七政' },
	{ key: 'indiachart', label: '印占' },
	{ key: 'direction', label: '星运', children: [
		{ key: 'direction', sub: 'primarydirect', label: '主限法', icon: 'quickPrimary' },
		{ key: 'direction', sub: 'firdaria', label: '法达星限', icon: 'quickFirdaria' },
		{ key: 'direction', sub: 'profection', label: '小限法', icon: 'quickProfection' },
		{ key: 'direction', sub: 'solarreturn', label: '太阳返照', icon: 'quickReturn' },
		{ key: 'direction', sub: 'prenatalsyzygy', label: '产前朔望', icon: 'quickTransit' },
		{ key: 'direction', sub: null, label: '全部推运…' },
	] },
	{ key: 'relativechart', label: '合盘' },
	{ key: 'auxchart', label: '辅盘' },
	{ key: 'shusuan', label: '数算' },
	{ key: 'mingother', label: '其他' },
]);

// 星运里能直达的页签(取自上面「同盘看 → 星运」那一组,不另抄)
export const DIRECTION_SUBS = Object.freeze(SAME_CHART_TARGETS.find((t)=>t.key === 'direction').children
	.filter((c)=>c.sub).map((c)=>({ sub: c.sub, label: c.label, icon: c.icon })));

// 卜类页面键 → 它存出来的事盘类型(「当前这一课」与「断语与结果」只认当前页这一法的事盘,不拿别的技法上次载入的那一课)
const PAGE_TO_CASE_TYPE = { lrzhan: 'liureng', dunjia: 'qimen', taiyi: 'taiyi', sanshi: 'sanshiunited', guazhan: 'liuyao', tarot: 'tarot', suzhan: 'suzhan', jinkou: 'jinkou', huangji: 'huangji', wuzhao: 'wuzhao', taixuan: 'taixuan', jingjue: 'jingjue', shenyishu: 'shenyishu', geomancy: 'geomancy' };
export function caseTypeOfPage(page){
	const p = `${page || ''}`.replace(/^cnyibu-/, '');
	return PAGE_TO_CASE_TYPE[p] || p;
}
// 这条事盘是不是当前页这一法的(类型按事盘类型表归一后比:别名 / 旧写法存的也认)
export function isCaseOfPage(rec, page){
	if(!rec){ return false; }
	const want = caseTypeOfPage(page);
	if(!want || !rec.caseType){ return true; }
	return getCaseTypeMeta(rec.caseType).value === getCaseTypeMeta(want).value;
}

// 事盘类型 → 这一法当前盘面的快照槽名
const SNAPSHOT_MODULE_OF_CASE_TYPE = { liuyao: 'guazhan' };
const minuteOf = (text)=>{ const p = parseDateTimeParts(`${text || ''}`); return p ? `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}` : ''; };
// 底栏上点了起课动作(此刻起课 / 再摇一卦 …)之后,这一法的当前事盘就不再是页面上这一课:记下「哪条事盘 · 第几次载入」作废
const DETACHED = new Map();   // 事盘类型 → `${cid}|${载入键}`(键 = 事盘类型,有限)
const typeOf = (rec, page)=>(getCaseTypeMeta((rec && rec.caseType) || caseTypeOfPage(page)).value || caseTypeOfPage(page));
// loadKey = 读档去重键(kentangCaseSave.caseRestoreKey;同一条再载入一次就变)
export function markCaseDetached(page, cid, loadKey){
	if(!cid){ return; }
	DETACHED.set(typeOf(null, page), `${cid}|${loadKey || ''}`);
}
// 页面上现在这一课还是不是这条事盘(载入事盘之后又在本页重新起课,盘面就换了):不是 → 「当前这一课」显示「还没存」,
// 「断语与结果」不打开,免得把新一课的断语写进旧的那条。只认两种确凿的信号,不靠比对盘面文字(各技法的快照写法不一,比文字会误判):
//   ① 底栏的起课动作被点过(见 markCaseDetached;同一条事盘再载入一次即复原);
//   ② 盘面写下的起课时刻(到分钟)与事盘的起课时刻对不上(按时刻起课的技法换了时刻起课)。
//   其余情形(左栏的随机起卦等)判不出,按「是」—— 对话框标题写明是哪一条事盘(名字 + 起课时刻),作最后一道核对
export function pageShowsCase(rec, page, loadKey){
	if(!isCaseOfPage(rec, page)){ return false; }
	const type = typeOf(rec, page);
	if(DETACHED.get(type) === `${rec.cid}|${loadKey || ''}`){ return false; }
	const meta = moduleCastMeta(SNAPSHOT_MODULE_OF_CASE_TYPE[type] || type);
	if(meta && meta.date && meta.time){
		const shown = minuteOf(`${meta.date} ${meta.time}`);
		const saved = minuteOf(rec.divTime);
		return !shown || !saved || shown === saved;
	}
	return true;
}
