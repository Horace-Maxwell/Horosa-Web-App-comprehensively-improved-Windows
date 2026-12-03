// 事盘「断语与结果」:存取、断语在回填结果后锁住、应期校验、列表按结果筛、副本不带断语与结果、改了不算影响起盘、Markdown 存档写出来。
import { upsertLocalCase, getLocalCase, listLocalCases } from '../localcases';
import { caseVerdictOf, saveCaseVerdict, judgmentLocked, validOutcomeDate, caseMatchesOutcome, judgedBeforehand, statsExclusionReason, outcomeDateBeforeCast } from '../caseOutcome';
import { RECORDS_CHANGED_EVENT } from '../recordStoreNotice';
import { recordChangeAffectsCast, toRecordCopy, RECORD_VERDICT_KEYS } from '../localRecordStore/recordShape';
import { recordsToMarkdown } from '../interchangeFormats';

const kase = (extra)=>upsertLocalCase({ event: '能否拿到 offer', divTime: '2026-10-03 14:20:00', zone: '+08:00', lat: '26n04', lon: '119e19', caseType: 'liureng', ...(extra || {}) });

beforeEach(()=>{ window.localStorage.clear(); });

describe('事盘断语与结果', ()=>{
	test('没记过 = 待回访;存下问事类别 / 断语 / 结果 / 应期 / 说明', ()=>{
		const r = kase();
		expect(caseVerdictOf(r)).toEqual({ askCategory: '', judgment: null, outcome: { status: 'pending', date: '', note: '', at: '', firstAt: '' }, castEditedAfterOutcome: false, copyOf: '' });
		expect(saveCaseVerdict(r.cid, { askCategory: '求职', judgmentText: '可成,应在戌月', status: 'pending' }).ok).toBe(true);
		let v = caseVerdictOf(getLocalCase(r.cid));
		expect(v.askCategory).toBe('求职');
		expect(v.judgment.text).toBe('可成,应在戌月');
		expect(v.judgment.at).toBeTruthy();
		expect(judgmentLocked(v)).toBe(false);
		expect(saveCaseVerdict(r.cid, { askCategory: '求职', judgmentText: '可成,应在戌月', status: 'hit', date: '2026-10-28', note: '收到录用' }).ok).toBe(true);
		v = caseVerdictOf(getLocalCase(r.cid));
		expect(v.outcome).toMatchObject({ status: 'hit', date: '2026-10-28', note: '收到录用' });
		expect(v.outcome.at).toBeTruthy();
		expect(judgmentLocked(v)).toBe(true);
	});

	test('结果回填之后断语锁住:再存也改不了断语', ()=>{
		const r = kase();
		saveCaseVerdict(r.cid, { judgmentText: '可成', status: 'miss' });
		saveCaseVerdict(r.cid, { judgmentText: '不成(事后改的)', status: 'miss' });
		expect(caseVerdictOf(getLocalCase(r.cid)).judgment.text).toBe('可成');
	});

	test('应期只认 年-月-日(空着可以);写错不存', ()=>{
		expect(validOutcomeDate('')).toBe(true);
		expect(validOutcomeDate('2026-10-28')).toBe(true);
		expect(validOutcomeDate('-0100-03-01')).toBe(true);
		expect(validOutcomeDate('2026-13-01')).toBe(false);
		expect(validOutcomeDate('下个月')).toBe(false);
		expect(validOutcomeDate('2026-10-28 10:00')).toBe(false);
		const r = kase();
		expect(saveCaseVerdict(r.cid, { status: 'hit', date: '明天' })).toEqual({ ok: false, reason: 'date' });
	});

	test('列表按结果筛(待回访含没记过的);与类型叠加', ()=>{
		const a = kase(); const b = kase({ event: '寻物', caseType: 'guazhan' }); kase({ event: '出行' });
		saveCaseVerdict(a.cid, { status: 'hit' }); saveCaseVerdict(b.cid, { status: 'miss' });
		expect(listLocalCases({ outcome: 'hit' }).map((x)=>x.event)).toEqual(['能否拿到 offer']);
		expect(listLocalCases({ outcome: 'pending' }).map((x)=>x.event)).toEqual(['出行']);
		expect(listLocalCases({ outcome: 'miss', caseType: 'liureng' })).toHaveLength(0);
		expect(caseMatchesOutcome(getLocalCase(a.cid), 'hit')).toBe(true);
	});

	test('改断语与结果不算影响起盘;副本不带断语与结果、保留问事类别', ()=>{
		expect(recordChangeAffectsCast(RECORD_VERDICT_KEYS)).toBe(false);
		const r = kase();
		saveCaseVerdict(r.cid, { askCategory: '寻物', judgmentText: '西北', status: 'hit' });
		const dup = toRecordCopy(getLocalCase(r.cid), { titleKey: 'event' });
		expect(dup.askCategory).toBe('寻物');
		expect(dup.judgment).toBeUndefined();
		expect(dup.outcome).toBeUndefined();
	});

	test('Markdown 存档写出断语与结果;没记过的不写', ()=>{
		const r = kase(); const r2 = kase({ event: '空白' });
		saveCaseVerdict(r.cid, { askCategory: '求职', judgmentText: '可成', status: 'partial', date: '2026-10-28' });
		const md = recordsToMarkdown([getLocalCase(r.cid), getLocalCase(r2.cid)], 'case');
		expect(md).toContain('- 问事类别：求职');
		expect(md).toContain('- 当时的断语：可成');
		expect(md).toContain('- 结果：部分应验 · 应期 2026-10-28');
		expect(md.split('## 空白')[1]).not.toContain('结果：');
	});

	test('改回「待回访」不解锁;要改锁住的断语须明说,旧断语留档并永久注明', ()=>{
		const r = kase();
		saveCaseVerdict(r.cid, { judgmentText: '可成', status: 'hit' });
		const first = caseVerdictOf(getLocalCase(r.cid)).outcome.firstAt;
		expect(first).toBeTruthy();
		saveCaseVerdict(r.cid, { judgmentText: '可成', status: 'pending' });
		let v = caseVerdictOf(getLocalCase(r.cid));
		expect(v.outcome.firstAt).toBe(first);
		expect(judgmentLocked(v)).toBe(true);
		saveCaseVerdict(r.cid, { judgmentText: '不成(偷改)', status: 'miss' });
		expect(caseVerdictOf(getLocalCase(r.cid)).judgment.text).toBe('可成');
		saveCaseVerdict(r.cid, { judgmentText: '不成', status: 'miss', reviseJudgment: true });
		v = caseVerdictOf(getLocalCase(r.cid));
		expect(v.judgment).toMatchObject({ text: '不成', revisedAfterOutcome: true });
		expect(v.judgment.history.map((h)=>h.text)).toEqual(['可成']);
		expect(statsExclusionReason(v)).toBe('回填结果后改过断语');
	});

	test('先断后验才计入;同一次写断语与结果 = 补录;没写断语 = 不计', ()=>{
		const a = kase();
		window.localStorage.setItem('horosa.localCases.v1', JSON.stringify(JSON.parse(window.localStorage.getItem('horosa.localCases.v1')).map((x)=>(x.cid === a.cid ? { ...x, judgment: { text: '可成', at: '2026-10-03 14:31:00' } } : x))));
		saveCaseVerdict(a.cid, { judgmentText: '可成', status: 'hit' });
		const va = caseVerdictOf(getLocalCase(a.cid));
		expect(judgedBeforehand(va)).toBe(true);
		expect(statsExclusionReason(va)).toBe('');
		const b = kase({ event: '补录' });
		saveCaseVerdict(b.cid, { judgmentText: '可成', status: 'hit' });
		expect(statsExclusionReason(caseVerdictOf(getLocalCase(b.cid)))).toBe('断语与结果同时记下(补录)');
		const c = kase({ event: '没写' });
		saveCaseVerdict(c.cid, { status: 'miss' });
		expect(statsExclusionReason(caseVerdictOf(getLocalCase(c.cid)))).toBe('没写断语');
	});

	test('结果回填后改了起课时间:永久标记;改问事 / 标签 / 再存断语不算', ()=>{
		const r = kase();
		saveCaseVerdict(r.cid, { judgmentText: '可成', status: 'hit' });
		saveCaseVerdict(r.cid, { askCategory: '求职', judgmentText: '可成', status: 'hit', note: '补一句' });
		upsertLocalCase({ cid: r.cid, event: '改了名字', group: JSON.stringify(['客户']) });
		expect(caseVerdictOf(getLocalCase(r.cid)).castEditedAfterOutcome).toBe(false);
		// 同一刻换种写法(表单整表提交会重新格式化):不算改
		upsertLocalCase({ cid: r.cid, divTime: '2026-10-03 14:20', zone: '+0800' });
		expect(caseVerdictOf(getLocalCase(r.cid)).castEditedAfterOutcome).toBe(false);
		upsertLocalCase({ cid: r.cid, divTime: '2026-10-03 15:20:00', zone: '+08:00' });
		const v = caseVerdictOf(getLocalCase(r.cid));
		expect(v.castEditedAfterOutcome).toBe(true);
		expect(statsExclusionReason(v)).toBe('回填结果后改过起课');
	});

	test('应期早于起课那天不收;保存后广播 records-changed', ()=>{
		const r = kase();
		expect(outcomeDateBeforeCast(getLocalCase(r.cid), '2026-10-02')).toBe(true);
		expect(outcomeDateBeforeCast(getLocalCase(r.cid), '2026-10-03')).toBe(false);
		expect(saveCaseVerdict(r.cid, { status: 'hit', date: '2026-01-01' })).toEqual({ ok: false, reason: 'before' });
		const seen = [];
		const on = (e)=>seen.push(e.detail);
		window.addEventListener(RECORDS_CHANGED_EVENT, on);
		saveCaseVerdict(r.cid, { status: 'hit', date: '2026-10-28' });
		window.removeEventListener(RECORDS_CHANGED_EVENT, on);
		expect(seen[0]).toMatchObject({ store: 'case', cid: r.cid });
	});

	test('外部 AI 的档案检索(list_records)带断语与结果摘要,可按结果档位筛;断语正文不进列表', async ()=>{
		const listRecords = require('../aiTools/tools/listRecords').default;
		const a = kase({ event: '甲事' });
		kase({ event: '乙事' });
		saveCaseVerdict(a.cid, { askCategory: '求职', judgmentText: '能成,应在亥月', status: 'pending' });
		saveCaseVerdict(a.cid, { askCategory: '求职', judgmentText: '能成,应在亥月', status: 'hit', date: '2026-11-08' });
		const all = await listRecords.run({ kind: 'case' });
		const ja = all.data.items.find((x)=>x.title === '甲事');
		const yi = all.data.items.find((x)=>x.title === '乙事');
		expect(ja.askCategory).toBe('求职');
		expect(ja.outcome).toEqual({ status: 'hit', date: '2026-11-08' });
		expect(ja.hasJudgment).toBe(true);
		expect(typeof ja.countsInHitRate).toBe('boolean');
		expect(JSON.stringify(ja)).not.toContain('亥月');
		expect(yi.outcome).toEqual({ status: 'pending' });
		expect(yi.hasJudgment).toBe(false);
		expect(yi.countsInHitRate).toBeUndefined();
		const hits = await listRecords.run({ kind: 'all', outcome: 'hit' });
		expect(hits.data.items.map((x)=>x.title)).toEqual(['甲事']);
		const pend = await listRecords.run({ kind: 'case', outcome: 'pending' });
		expect(pend.data.items.map((x)=>x.title)).toEqual(['乙事']);
	});

	test('结果回填后只补一句结果说明:不算改过起课(记录上带着表单不认识的键也一样)', ()=>{
		const r = kase({ after23NewDay: 1, timeAlg: 0 });
		saveCaseVerdict(r.cid, { judgmentText: '能成', status: 'pending' });
		saveCaseVerdict(r.cid, { judgmentText: '能成', status: 'hit' });
		saveCaseVerdict(r.cid, { judgmentText: '能成', status: 'hit', note: '后来真的成了' });
		const v = caseVerdictOf(getLocalCase(r.cid));
		expect(v.castEditedAfterOutcome).toBe(false);
		expect(v.outcome.note).toBe('后来真的成了');
	});

	test('断语写在应期之后(事情发生了才写)不算先断后验;同一天的不排除', ()=>{
		const v = (jAt, date)=>({ judgment: { text: 'x', at: jAt, revisedAfterOutcome: false, history: [] }, outcome: { status: 'hit', date, note: '', at: '2026-11-05 10:00:00', firstAt: '2026-11-05 10:00:00' }, castEditedAfterOutcome: false });
		expect(judgedBeforehand(v('2026-11-01 09:00:00', '2026-10-28'))).toBe(false);
		expect(statsExclusionReason(v('2026-11-01 09:00:00', '2026-10-28'))).toBe('断语写在应期之后');
		expect(judgedBeforehand(v('2026-10-28 09:00:00', '2026-10-28'))).toBe(true);
		expect(judgedBeforehand(v('2026-10-20 09:00:00', '2026-10-28'))).toBe(true);
		// 导入的 ISO 写法也按时刻比,不按字串比
		expect(judgedBeforehand(v('2026-10-20T09:00:00', ''))).toBe(true);
	});

	test('找回为副本(原件还在):断语与结果照留,但副本标明是哪一条的副本、不重复计入应验率', ()=>{
		const { toRecordCopy } = require('../localRecordStore/recordShape');
		const r = kase();
		saveCaseVerdict(r.cid, { judgmentText: '能成', status: 'pending' });
		saveCaseVerdict(r.cid, { judgmentText: '能成', status: 'hit', date: '2026-10-28' });
		const orig = getLocalCase(r.cid);
		const dup = toRecordCopy(orig, { titleKey: 'event', suffix: '(恢复)', keepVerdict: true });
		expect(dup.judgment.text).toBe('能成');
		expect(dup.verdictCopyOf).toBe(r.cid);
		expect(statsExclusionReason(caseVerdictOf(dup))).toMatch(/副本/);
		// 普通另存副本不带断语与结果
		const plain = toRecordCopy(orig, { titleKey: 'event' });
		expect(plain.judgment).toBeUndefined();
		expect(plain.verdictCopyOf).toBeUndefined();
	});
});
