// 事盘的「断语与结果」:问事类别 · 当时的断语 · 结果 · 应期 · 结果说明,存在事盘记录上(askCategory / judgment / outcome 三个键,
// 另有 castEditedAfterOutcome 标记)。
//   做法 = 预测打分的基本功:先把判断记下来,再对结果(预测校准研究的通行做法;Brier 1950 的评分以「先预测后对照」为前提)。
//   预先登记的要点是带时间戳、不悄悄改;改可以,但要公开注明(开放科学的预先登记规范)。所以:
//   · 断语带记下的时刻;结果第一次回填(不是「待回访」)就记下 outcome.firstAt,此后断语锁住 —— 改回待回访也不解锁;
//   · 真要改断语,走明说的「撤销锁定并改断语」:旧断语留在 judgment.history,记录上永久写 revisedAfterOutcome;
//   · 结果回填后又改了起课(时间 / 地点 / 卦盘…):记录上永久写 castEditedAfterOutcome(见 localcases.upsertLocalCase);
//   · 「先断后验」= 断语早于第一次回填结果,且以上两种改动都没有 —— 只有这样的才计入应验率(补录、改过的单列);
//   · 结果用固定几档,才能按技法 / 问事类别统计;都是记录上的普通键,随导出 / 备份 / 恢复全链走,改了不影响起盘。
import { getLocalCase, upsertLocalCase } from './localcases';
import { parseDateTimeParts, parseLocalDateTimeMs } from './dateTimeParse';
import { civilJdnOfDateStr, datePartOf } from './dateStrSafe';
import { nowStr } from './localRecordStore';
import { emitRecordsChanged } from './recordStoreNotice';
import { OUTCOME_STATUS, OUTCOME_LABEL, outcomeStatusOf } from './caseOutcomeStatus';

export { OUTCOME_STATUS, OUTCOME_LABEL, outcomeStatusOf };
export const ASK_CATEGORIES = Object.freeze(['婚恋', '求职', '求财', '学业', '疾病', '官讼', '寻物', '出行', '家宅', '其他']);
export const JUDGMENT_MAX = 600;
export const OUTCOME_NOTE_MAX = 600;
const HISTORY_MAX = 20;

const str = (v, n)=>`${v == null ? '' : v}`.trim().slice(0, n);

// 记录 → 规整后的断语与结果(没记过的给缺省:待回访)
export function caseVerdictOf(rec){
	const r = rec || {};
	const cat = ASK_CATEGORIES.indexOf(r.askCategory) >= 0 ? r.askCategory : '';
	const jr = r.judgment && typeof r.judgment === 'object' ? r.judgment : null;
	const j = jr && str(jr.text, JUDGMENT_MAX) ? {
		text: str(jr.text, JUDGMENT_MAX), at: str(jr.at, 40), revisedAfterOutcome: jr.revisedAfterOutcome === true,
		history: Array.isArray(jr.history) ? jr.history.filter((h)=>h && h.text).slice(-HISTORY_MAX).map((h)=>({ text: str(h.text, JUDGMENT_MAX), at: str(h.at, 40) })) : [],
	} : null;
	const o = r.outcome && typeof r.outcome === 'object' ? r.outcome : {};
	const status = outcomeStatusOf(r);
	return {
		askCategory: cat, judgment: j,
		outcome: { status, date: str(o.date, 20), note: str(o.note, OUTCOME_NOTE_MAX), at: str(o.at, 40), firstAt: str(o.firstAt, 40) || (status !== 'pending' ? str(o.at, 40) : '') },
		castEditedAfterOutcome: r.castEditedAfterOutcome === true,
		copyOf: typeof r.verdictCopyOf === 'string' ? r.verdictCopyOf : '',
	};
}

// 结果回填过(哪怕后来改回待回访)= 断语锁住
export function judgmentLocked(v){ return !!(v && v.outcome && (v.outcome.firstAt || v.outcome.status !== 'pending')); }

// 断语记下的那天晚于应期(事情已经发生了才写的断语):后见之明,不算先断。同一天的不排除(说不准先后)
export function judgedAfterEvent(v){
	if(!v || !v.judgment || !v.judgment.at || !v.outcome || !v.outcome.date || !validOutcomeDate(v.outcome.date)){ return false; }
	const j = civilJdnOfDateStr(datePartOf(`${v.judgment.at}`)); const e = civilJdnOfDateStr(v.outcome.date);
	return Number.isFinite(j) && Number.isFinite(e) && j > e;
}
// 先断后验:断语早于第一次回填结果、不晚于应期,且回填后没改过断语、没改过起课 —— 只有这样的计入应验率。
//   预先登记的要点是「在看到结果之前」写下(开放科学的预先登记规范):回填时刻与事情发生的日子(应期)都要在断语之后
export function judgedBeforehand(v){
	if(!v || !v.judgment || !v.judgment.at || !v.outcome || !v.outcome.firstAt){ return false; }
	if(v.judgment.revisedAfterOutcome || v.castEditedAfterOutcome || judgedAfterEvent(v)){ return false; }
	// 两个时刻按日期解析单源比(导入的记录可能是 ISO 写法,不能按字串比)
	const a = parseLocalDateTimeMs(`${v.judgment.at}`); const b = parseLocalDateTimeMs(`${v.outcome.firstAt}`);
	return Number.isFinite(a) && Number.isFinite(b) && a < b;
}
// 这一条为什么不计入应验率(计入 = '')
export function statsExclusionReason(v){
	if(!v || v.outcome.status === 'pending' || v.outcome.status === 'undecidable'){ return ''; }
	if(v.copyOf){ return '是另一条事盘的副本(同一次问事只算一次)'; }
	if(!v.judgment){ return '没写断语'; }
	if(v.judgment.revisedAfterOutcome){ return '回填结果后改过断语'; }
	if(v.castEditedAfterOutcome){ return '回填结果后改过起课'; }
	if(judgedAfterEvent(v)){ return '断语写在应期之后'; }
	if(!judgedBeforehand(v)){ return '断语与结果同时记下(补录)'; }
	return '';
}

// 应期:写成 年-月-日(带符号的年也认);空着可以
export function validOutcomeDate(text){
	const t = `${text || ''}`.trim();
	if(!t){ return true; }
	const p = parseDateTimeParts(t);
	return !!(p && !p.hasTime && /-\d{1,2}-\d{1,2}$/.test(t));
}
// 应期早于起课那天:不合理(事情应在问事之后)
export function outcomeDateBeforeCast(rec, text){
	const t = `${text || ''}`.trim();
	if(!t || !rec || !rec.divTime || !validOutcomeDate(t)){ return false; }
	const a = civilJdnOfDateStr(t); const b = civilJdnOfDateStr(datePartOf(`${rec.divTime}`));
	return Number.isFinite(a) && Number.isFinite(b) && a < b;
}

// 存:{ askCategory, judgmentText, status, date, note, reviseJudgment }。
//   断语锁住时只有 reviseJudgment === true 才改(旧的进 history,永久标 revisedAfterOutcome);没锁时内容变了才重记时刻;
//   结果第一次回填记 firstAt,之后不清;结果档变了才重记 at
export function saveCaseVerdict(cid, input){
	const rec = cid ? getLocalCase(cid) : null;
	if(!rec){ return { ok: false, reason: 'missing' }; }
	const cur = caseVerdictOf(rec);
	const x = input || {};
	if(!validOutcomeDate(x.date)){ return { ok: false, reason: 'date' }; }
	if(outcomeDateBeforeCast(rec, x.date)){ return { ok: false, reason: 'before' }; }
	const now = nowStr();
	const patch = { cid };
	patch.askCategory = ASK_CATEGORIES.indexOf(x.askCategory) >= 0 ? x.askCategory : '';
	const t = str(x.judgmentText, JUDGMENT_MAX);
	if(!judgmentLocked(cur)){
		patch.judgment = t ? { text: t, at: cur.judgment && cur.judgment.text === t ? cur.judgment.at : now, ...(cur.judgment && cur.judgment.history.length ? { history: cur.judgment.history } : {}) } : null;
	}else if(x.reviseJudgment === true && t && (!cur.judgment || cur.judgment.text !== t)){
		const history = (cur.judgment ? cur.judgment.history.concat([{ text: cur.judgment.text, at: cur.judgment.at }]) : []).slice(-HISTORY_MAX);
		patch.judgment = { text: t, at: now, revisedAfterOutcome: true, history };
	}
	const status = OUTCOME_LABEL[x.status] ? x.status : 'pending';
	patch.outcome = {
		status, date: str(x.date, 20), note: str(x.note, OUTCOME_NOTE_MAX),
		at: status === cur.outcome.status && cur.outcome.at ? cur.outcome.at : (status === 'pending' ? '' : now),
		firstAt: cur.outcome.firstAt || (status !== 'pending' ? now : ''),
	};
	const saved = upsertLocalCase(patch);
	if(!saved){ return { ok: false, reason: 'storage' }; }
	// 列表刷新、当前载入的这条按库里的版本重设(断语与结果不影响起盘,技法页不重排)
	emitRecordsChanged({ store: 'case', cid, fields: ['askCategory', 'judgment', 'outcome'] });
	return { ok: true, record: saved };
}

// 列表筛选:「待回访」= 没记过结果或档位是待回访
export function caseMatchesOutcome(rec, want){
	if(!want){ return true; }
	return outcomeStatusOf(rec) === want;
}
