// AI 早先建的事盘(create_case_record / cast_divination_case 在「按页面存档形状落档」之前建的):冻结的选项按挂载齿轮落在
// payload 顶层(或 options 的扁平键),技法页载入时读不到 —— 开机空闲时按建档时同一个整形函数(aiTools/casePageShape)补整形一次。
//   · 只动「建档之后没再改过」的那几条(更新时刻与建档时刻相差不到一分钟):页面再存过的已是页面形状,拿建档口径再整形会盖掉
//     页面存的值;编辑过的(改了问事 / 标签 / 结果…)、从回收站恢复过的(恢复时更新时刻刷新)也不动 —— 分不清顶层那几个键
//     是建档时的还是之后改的;这些照旧按原样载回(页面按自己的缺省开),内容一字不丢;
//   · 判「早先的档」= 整形真会改东西(整形是幂等的:已是页面形状、只缺记号的再整形一字不改 → 只补记号,不留历史、不算迁移);
//   · 改之前先强制留一版历史(记录版本历史,标「自动整理前」;与「改错」同一条找回路);不改更新时刻(列表次序与「先断后验」不受影响);
//     写库只写改了的那几项,写前紧挨着再读一次:途中(留历史那几拍里)被改过就这条跳过,不盖掉刚存的改动;
//   · 维护性写入:不当成「存了事盘」广播给自动化规则;写完广播一次档案变动(列表刷新、当前载入的这条按库里新版重设);
//   · 整形要本机计算服务的那一步(世俗盘事件时刻、择日危象日参照…)没取到 = 这条跳过,下次开机再试(不可重试的失败照样跳过,
//     判定在任何请求之前,重试只花一次查表);
//   · 整形完打上记号(CASE_PAGE_SHAPE_MARK),之后不再碰。页面载回改为与挂载同一口径;卜卦 / 择日等盘面字段随所选流派,
//     挂载重算的结果也会随之变(此前挂载用建档时冻结的出厂盘面、页面又据此反推流派,两边都不对)。
import { caseDefaultEvent, isCaseDefaultEvent } from './caseDefaultTitle';
import { listLocalCases, getLocalCase, upsertLocalCase } from './localcases';
import { shapeCasePayloadLikePage, CASE_PAGE_SHAPED_TECHNIQUES, CASE_PAGE_SHAPE_MARK } from './aiTools/casePageShape';
import { normalizeTechniqueKey } from './aiAnalysisContext/techniqueKey';
import { pushRecordRevision } from './recordRevisions';
import { parseDateTimeMs, parseLocalDateTimeMs } from './dateTimeParse';
import { emitRecordsChanged } from './recordStoreNotice';
import { AI_CASE_SHAPE_NOTICE_EVENT } from './aiCaseShapeNoticeEvent';

export const AI_CASE_SHAPE_TOOLS = Object.freeze(['create_case_record', 'cast_divination_case']);
// 用户可见的说法统一叫「自动整理」(提示与「历史版本」列表同一个词;不说「存档格式」这类开发者说法)
export const AI_CASE_SHAPE_REVISION_REASON = '自动整理前';
const PRISTINE_MS = 60 * 1000;

// 这一条在不在补整形的范围里:回 { technique, payload } 或 null。便宜的判定(来源 / 技法 / 没改过)在解析 payload 之前
export function legacyAiCaseOf(rec){
	if(!rec || !rec.cid || !rec.aiOrigin || AI_CASE_SHAPE_TOOLS.indexOf(rec.aiOrigin.tool) < 0){ return null; }
	const technique = normalizeTechniqueKey(`${rec.sourceModule || rec.caseType || ''}`);
	if(CASE_PAGE_SHAPED_TECHNIQUES.indexOf(technique) < 0){ return null; }
	const created = parseDateTimeMs(rec.aiOrigin.at);
	const updated = parseLocalDateTimeMs(rec.updateTime);
	if(!(created > 0) || !(updated > 0) || Math.abs(updated - created) > PRISTINE_MS){ return null; }
	let payload = null;
	try{ payload = typeof rec.payload === 'string' ? JSON.parse(rec.payload) : rec.payload; }catch(e){ payload = null; }
	if(!payload || typeof payload !== 'object' || Array.isArray(payload) || payload[CASE_PAGE_SHAPE_MARK]){ return null; }
	return { technique, payload };
}

// 键序无关的比较(整形会重排键;只看内容)
function canonical(v){
	if(Array.isArray(v)){ return `[${v.map(canonical).join(',')}]`; }
	if(v && typeof v === 'object'){ return `{${Object.keys(v).filter((k)=>v[k] !== undefined).sort().map((k)=>`${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`; }
	return JSON.stringify(v === undefined ? null : v);
}
function withoutMark(p){ const o = { ...(p || {}) }; delete o[CASE_PAGE_SHAPE_MARK]; return o; }
export function pageShapeChanges(before, shaped){
	const patch = shaped && shaped.record && typeof shaped.record === 'object' ? shaped.record : {};
	return Object.keys(patch).length > 0 || canonical(withoutMark(before)) !== canonical(withoutMark(shaped && shaped.payload));
}

// 缺省标题:起课时间换了,缺省标题跟着换(写法与该技法页「存为事盘」同式,见 utils/caseDefaultTitle;认早先 AI 建档的到分写法);
// 用户 / AI 起的标题不动

// 回 { migrated, marked, failed, skipped }(marked = 已是页面形状、只补了记号;failed = 整形没成(多为计算服务没取到),下次再试;
// skipped = 途中被改了)
export async function migrateLegacyAiCases(deps){
	const out = { migrated: 0, marked: 0, failed: 0, skipped: 0, names: [] };
	let list = [];
	try{ list = listLocalCases({ includeArchived: true }) || []; }catch(e){ return out; }
	const touched = [];
	const changedFields = {};
	for(let i = 0; i < list.length; i += 1){
		const rec = list[i];
		const hit = legacyAiCaseOf(rec);
		if(!hit){ continue; }
		let shaped = null;
		// eslint-disable-next-line no-await-in-loop
		try{ shaped = await shapeCasePayloadLikePage(hit.technique, hit.payload, rec, deps || {}); }catch(e){ shaped = null; }
		if(!shaped || !shaped.ok){ out.failed += 1; continue; }
		// 整条比(不只比更新时刻与 payload:更新时刻只到秒,同一秒里改了问事 / 标题也得认出来)
		const unchangedSince = (cur)=>!!cur && JSON.stringify(cur) === JSON.stringify(rec);
		const changes = pageShapeChanges(hit.payload, shaped);
		if(changes){
			if(!unchangedSince(getLocalCase(rec.cid))){ out.skipped += 1; continue; }
			// eslint-disable-next-line no-await-in-loop
			try{ await pushRecordRevision('case', getLocalCase(rec.cid), { force: true, reason: AI_CASE_SHAPE_REVISION_REASON }); }catch(e){ /* 留不成历史也照改:改法可由同一函数重放 */ }
		}
		// 写前紧挨着再读一次(留历史要过 IndexedDB 好几拍,这期间同窗口 / 别的窗口可能存过这一条):变了就不写
		const cur = getLocalCase(rec.cid);
		if(!unchangedSince(cur)){ out.skipped += 1; continue; }
		const patch = { cid: rec.cid, payload: JSON.stringify(shaped.payload), preserveUpdateTime: true, updateTime: cur.updateTime, maintenanceWrite: true };
		if(changes && shaped.record){
			Object.assign(patch, shaped.record);
			if(shaped.record.divTime){
				if(isCaseDefaultEvent(cur.event, cur.caseType, cur.divTime)){ patch.event = caseDefaultEvent(cur.caseType, shaped.record.divTime) || cur.event; }
			}
		}
		try{
			upsertLocalCase(patch);
			if(changes){ out.migrated += 1; out.names.push(`${patch.event || cur.event || ''}`.trim() || '（无标题）'); }else{ out.marked += 1; }
			touched.push(rec.cid);
			changedFields[rec.cid] = Object.keys(patch).filter((k)=>['cid', 'preserveUpdateTime', 'updateTime', 'maintenanceWrite'].indexOf(k) < 0);
		}catch(e){ out.failed += 1; }
	}
	if(touched.length){ emitRecordsChanged({ store: 'case', cids: touched, fieldsByCid: changedFields }); }
	return out;
}

// 迁完给一条提示(不打断、不自动消失,用户自己关;见 models/app):只有真改了内容的才提,只补记号的不提。
// 回 { message, description } 或 null;列出前三条事盘名,其余说条数
export function legacyAiCaseMigrationNotice(out){
	const n = out && out.migrated > 0 ? out.migrated : 0;
	if(!n){ return null; }
	const names = (out.names || []).slice(0, 3).map((x)=>`「${x}」`).join('');
	const more = n > 3 ? '等，' : '，';   // 条数前一句已说(「已自动整理 N 条…：」),这里不再重复;用逗号,不连出两个冒号
	return {
		message: `已自动整理 ${n} 条早先由 AI 建的事盘`,
		// 历史版本每条只留最近 10 版(utils/recordRevisions 的 REVISION_CAP):照实说,不说「可随时找回」
		description: `${names}${more}现在在技法页打开，与 AI 分析读到的是同一张盘。整理前的样子留在各条的「历史版本」里（标「自动整理前」；历史版本每条只留最近 10 版）。`,
	};
}

// 开机触发入口(models/app 开机约 20 秒后懒加载本模块再调它):整理一遍,真改了内容的给一条提示 ——
// 列出是哪几条、到哪里找回;提示条在页头下方的系统提示条宿主里(components/common/AiCaseShapeNotice:不限时、键盘可关、
// 带「打开事盘列表」;此前用右上角通知卡,压住页头、关闭钮键盘关不掉);只补了记号的不提
export async function runLegacyAiCaseMigration(deps){
	const out = await migrateLegacyAiCases(deps);
	const n = legacyAiCaseMigrationNotice(out);
	if(n && typeof window !== 'undefined'){
		try{ window.dispatchEvent(new CustomEvent(AI_CASE_SHAPE_NOTICE_EVENT, { detail: n })); }catch(e){ /* 无事件环境:不提示 */ }
	}
	return out;
}
