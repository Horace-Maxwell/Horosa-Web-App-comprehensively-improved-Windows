// 事盘结果的档位(单一出处,无依赖):caseOutcome.js(存取)、localRecordStore(按结果筛)、interchangeFormats(Markdown 存档)都从这里取。
// 加档位只改这里。
export const OUTCOME_STATUS = Object.freeze([
	{ value: 'pending', label: '待回访', tone: 'warn' },
	{ value: 'hit', label: '应验', tone: 'ok' },
	{ value: 'partial', label: '部分应验', tone: 'ok' },
	{ value: 'miss', label: '不应验', tone: 'bad' },
	{ value: 'undecidable', label: '无法判定', tone: 'muted' },
]);
export const OUTCOME_LABEL = Object.freeze(OUTCOME_STATUS.reduce((m, o)=>({ ...m, [o.value]: o.label }), {}));
// 记录上的结果档位(没记过 / 认不出 = 待回访)
export function outcomeStatusOf(rec){
	const s = rec && rec.outcome && typeof rec.outcome === 'object' ? rec.outcome.status : '';
	return OUTCOME_LABEL[s] ? s : 'pending';
}
