// 验证页数据层:回收站、复制、写盘的待定新版、改动理由、运行时的排盘设置、恢复时断语的深度合并、本页撤销栈、样本量与区间、Esc 层栈只认看得见的层
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { saveClaim, lockClaim, saveClaimRun, removeClaim, listClaims, listTrash, restoreFromTrash, purgeTrash, emptyTrash, duplicateClaim, putDraft, getDraft, dropDraft, listDrafts, matchClaimFromSource, settingsDiff, claimFingerprint, verifyStorageBytes, VERIFY_CLAIMS_KEY, VERIFY_TRASH_KEY, TRASH_MAX } from '../verify/verifyStore';
import { mergeClaimEntries } from '../verify/claimMerge';
import { mergeListRaw } from '../unifiedBackup';
import { classifyStorageKey } from '../storageKeyRegistry';
import { emptyUndo, undoPush, undoTake, redoTake, undoTakeEntry, COALESCE_MS } from '../verify/draftHistory';
import { twoProportionSampleSize, rateInterval, normalQuantile } from '../verify/verifyStats';
import { claimChangesText } from '../verify/claimText';
import { draftFromQuote, COND_NAME, RESULT_NAME } from '../verify/claimDraft';
import { libraryStats } from '../../components/verify/VerifyList';
import { useEscapeClose } from '../useEscapeClose';

jest.mock('../ziweiCustomTablesPersist', ()=>({ mirrorZiweiCustomTable: jest.fn(()=>Promise.resolve(null)), restoreZiweiCustomTablesOnce: jest.fn(()=>Promise.resolve([])) }));

beforeEach(()=>window.localStorage.clear());
const filled = (word)=>{ const d = draftFromQuote({}); d.define = { [COND_NAME]: { technique: 'bazi', contains: word }, [RESULT_NAME]: { event: { type: '^Divorce$', flags: 'i' } } }; return d; };
const fullRun = (claim, verdict = 'holds')=>({ at: Date.now(), mode: 'app', claimFp: claimFingerprint(claim), cases: 300, statements: [{ id: 's1', kind: 'association', verdict, params: { alpha: '0.01' } }] });

describe('回收站与复制', ()=>{
	test('🔴 删除进回收站、可放回;永久删除 / 清空;回收站最多 TRASH_MAX 条', ()=>{
		const a = saveClaim({ title: '甲', claim: filled('伤官') }).entry;
		expect(removeClaim(a.id).ok).toBe(true);
		expect(listClaims().length).toBe(0);
		expect(listTrash().map((x)=>x.entry.title)).toEqual(['甲']);
		expect(restoreFromTrash(a.id).ok).toBe(true);
		expect(listClaims().map((x)=>x.title)).toEqual(['甲']);
		expect(listTrash().length).toBe(0);
		removeClaim(a.id); expect(purgeTrash(a.id).ok).toBe(true); expect(listTrash().length).toBe(0);
		for(let i = 0; i < TRASH_MAX + 3; i += 1){ const e = saveClaim({ title: `${i}`, claim: filled('x') }).entry; removeClaim(e.id); }
		expect(listTrash().length).toBe(TRASH_MAX);
		expect(emptyTrash().ok).toBe(true); expect(listTrash().length).toBe(0);
	});
	test('永久删除连那条没存的改动一起清;回收站里同一条断语只留一份(最近删的)', ()=>{
		const a = lockClaim(saveClaim({ title: '甲', claim: filled('伤官') }).entry.id).entry;
		putDraft(a.id, filled('七杀'), a.locked.fp);
		removeClaim(a.id);
		expect(getDraft(a.id)).not.toBe(null);   // 进回收站时留着:放回后接着改
		purgeTrash(a.id);
		expect(getDraft(a.id)).toBe(null);
		const e = saveClaim({ title: '乙', claim: filled('x') }).entry;
		window.localStorage.setItem(VERIFY_TRASH_KEY, JSON.stringify([{ id: e.id, deletedAt: 1, entry: { ...e, title: '旧' } }, { id: e.id, deletedAt: 2, entry: { ...e, title: '新' } }]));
		expect(listTrash().map((x)=>x.entry.title)).toEqual(['新']);
	});
	test('回收站写不进 = 不删(不让人以为找得回)', ()=>{
		const a = saveClaim({ title: '甲', claim: filled('伤官') }).entry;
		const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation((k)=>{ if(k === VERIFY_TRASH_KEY){ throw new Error('quota'); } });
		const r = removeClaim(a.id);
		spy.mockRestore();
		expect(r.ok).toBe(false);
		expect(listClaims().length).toBe(1);
	});
	test('复制一份:命题照抄、没有锁定 / 旧版 / 结果', ()=>{
		const a = lockClaim(saveClaim({ title: '甲', claim: filled('伤官'), quote: '伤官见官' }).entry.id).entry;
		saveClaimRun(a.id, fullRun(a.claim));
		const d = duplicateClaim(a.id).entry;
		expect(d.id).not.toBe(a.id);
		expect(d.title).toBe('甲(副本)');
		expect([d.locked, d.lastRun, d.versions.length, d.quote]).toEqual([null, null, 0, '伤官见官']);
		expect(claimFingerprint(d.claim)).toBe(claimFingerprint(a.claim));
	});
	test('同一处原文已有断语:找得到(「验证这句」先打开已有的)', ()=>{
		const source = { book: 'dts', mine: false, chapter: 2, anchor: { para: 5, start: 0, end: 4, exact: '伤官见官', prefix: '', suffix: '' } };
		const a = saveClaim({ title: '甲', claim: filled('伤官'), source, quote: '伤官见官' }).entry;
		expect(matchClaimFromSource(listClaims(), source, '伤官见官').id).toBe(a.id);
		expect(matchClaimFromSource(listClaims(), { ...source, chapter: 3 }, '伤官见官')).toBe(null);
		expect(matchClaimFromSource(listClaims(), { ...source, anchor: null }, '伤官见官').id).toBe(a.id);
	});
});

describe('待定新版与改动理由', ()=>{
	test('🔴 已锁定断语的改动写盘(重开还在);基于哪一版记下;清掉', ()=>{
		const a = lockClaim(saveClaim({ title: '甲', claim: filled('伤官') }).entry.id).entry;
		putDraft(a.id, filled('七杀'), a.locked.fp);
		const d = getDraft(a.id);
		expect([d.baseFp, d.claim.define[COND_NAME].contains]).toEqual([a.locked.fp, '七杀']);
		expect(listDrafts().length).toBe(1);
		dropDraft(a.id); expect(getDraft(a.id)).toBe(null);
		expect(classifyStorageKey('horosa.verify.drafts.v1').backup).toBe(true);
		expect(classifyStorageKey('horosa.verify.trash.v1').backup).toBe(true);
	});
	test('🔴 看过完整结论再改已锁定的命题:留档的那一版记下理由与「看过结论」', ()=>{
		const a = lockClaim(saveClaim({ title: '甲', claim: filled('伤官') }).entry.id).entry;
		saveClaimRun(a.id, fullRun(a.claim));
		const r = saveClaim({ ...listClaims()[0], claim: filled('七杀') }, { reason: '条件写偏了' });
		expect(r.entry.versions[0]).toMatchObject({ reason: '条件写偏了', sawResult: true });
		const b = lockClaim(saveClaim({ title: '乙', claim: filled('伤官') }).entry.id).entry;
		const r2 = saveClaim({ ...b, claim: filled('七杀') });
		expect(r2.entry.versions[0].sawResult).toBe(false);   // 没跑过就改:不算「看过结论」
	});
	test('运行记下排盘设置;两次差在哪几项', ()=>{
		const a = lockClaim(saveClaim({ title: '甲', claim: filled('伤官') }).entry.id).entry;
		saveClaimRun(a.id, { ...fullRun(a.claim), settingsFp: 'A', settings: { 'chart.hsys': 0, 'chart.zodiac': 'tropical' } });
		saveClaimRun(a.id, { ...fullRun(a.claim, 'not_supported'), at: Date.now() + 1, settingsFp: 'B', settings: { 'chart.hsys': 3, 'chart.zodiac': 'tropical' } });
		const e = listClaims()[0];
		expect(e.runLog.map((x)=>x.settingsFp)).toEqual(['B', 'A']);
		expect(settingsDiff(e, 'B', 'A')).toEqual([{ key: 'chart.hsys', before: 0, after: 3 }]);
		expect(settingsDiff(e, 'B', 'nope')).toBe(null);
		expect(verifyStorageBytes()).toBeGreaterThan(0);
	});
});

describe('🔴 恢复时同一条断语:旧版留档与运行记录两边并起来', ()=>{
	test('合并函数:本机为底;旧版按指纹 + 锁定时刻并;当前版同指纹的运行记录并、结果取新的', ()=>{
		const local = { id: 'v1', title: '本机名', claim: {}, locked: { fp: 'F2', at: 20 }, versions: [{ fp: 'F1', lockedAt: 10, claim: {}, lastRun: { at: 11 } }], runLog: [{ at: 30, mode: 'app' }], lastRun: { at: 30, claimFp: 'F2' }, updatedAt: 30 };
		const inc = { id: 'v1', title: '备份名', claim: {}, locked: { fp: 'F2', at: 20 }, versions: [{ fp: 'F1', lockedAt: 10, claim: {}, lastRun: { at: 12 } }, { fp: 'F0', lockedAt: 5, claim: {} }], runLog: [{ at: 25, mode: 'app' }, { at: 30, mode: 'app' }], lastRun: { at: 25, claimFp: 'F2' }, updatedAt: 25 };
		const m = mergeClaimEntries(local, inc);
		expect(m.title).toBe('本机名');
		expect(m.versions.map((v)=>v.fp).sort()).toEqual(['F0', 'F1']);
		expect(m.versions.find((v)=>v.fp === 'F1').lastRun.at).toBe(12);
		expect(m.runLog.map((x)=>x.at)).toEqual([30, 25]);
		expect(m.lastRun.at).toBe(30);
	});
	test('走全量恢复的通用合并(combine 规格):备份里多出来的旧版不丢', ()=>{
		const a = lockClaim(saveClaim({ title: '甲', claim: filled('伤官') }).entry.id).entry;
		saveClaimRun(a.id, fullRun(a.claim));
		const changed = saveClaim({ ...listClaims()[0], claim: filled('七杀') }, { reason: '改' }).entry;   // 备份那一刻有一份旧版
		const backup = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		// 本机之后:同一条又被改回 / 旧版不在了(模拟本机丢了那份留档)
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify([{ ...changed, versions: [], title: '甲改名' }]));
		expect(mergeListRaw(VERIFY_CLAIMS_KEY, backup).status).toBe('ok');
		const e = listClaims()[0];
		expect(e.title).toBe('甲改名');
		expect(e.versions.length).toBe(1);
		expect(e.versions[0].reason).toBe('改');
	});
});

describe('本页撤销栈', ()=>{
	test('🔴 同一处连着改合成一步(留最早的撤回、换最新的重做);隔太久、换一处都另起一步;撤指定的那一件', ()=>{
		let s = emptyUndo();
		const log = [];
		const mk = (n, k)=>({ id: 'a', label: n, key: k, undo: ()=>log.push(`u${n}`), redo: ()=>log.push(`r${n}`) });
		s = undoPush(s, mk(1, 'p'), 1000);
		s = undoPush(s, mk(2, 'p'), 1000 + COALESCE_MS - 1);
		expect(s.past.length).toBe(1);
		s = undoPush(s, mk(3, 'p'), 1000 + COALESCE_MS * 3);
		s = undoPush(s, mk(4, 'q'), 1000 + COALESCE_MS * 3 + 1);
		expect(s.past.length).toBe(3);
		let r = undoTake(s); r.entry.undo(); s = r.stack;
		r = redoTake(s); r.entry.redo(); s = r.stack;
		const first = s.past[0];
		r = undoTakeEntry(s, first); r.entry.undo(); r.entry.redo();
		expect(log).toEqual(['u4', 'r4', 'u1', 'r2']);
		expect(undoTakeEntry(r.stack, first)).toBe(null);   // 撤过的再撤一次:没有了
	});
});

describe('统计说法', ()=>{
	test('样本量(两比例,80% 把握)与比例区间的量级', ()=>{
		expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 5);
		const n = twoProportionSampleSize(0.3, 0.2, 0.05, 'two-sided');
		expect(n).toBeGreaterThan(280); expect(n).toBeLessThan(310);   // 教科书值约 293 / 组
		expect(twoProportionSampleSize(0.3, 0.3, 0.05, 'two-sided')).toBe(null);
		// 0/10、单侧(更低)α = 0.05:Clopper–Pearson 上界 = 1 − 0.05^(1/10) ≈ 0.2589(与「三定律」的零反例上界同一个式子)
		const w = rateInterval(0, 10, 'less', '0.05');
		expect(w.lo).toBe(0); expect(w.hi).toBeCloseTo(1 - Math.pow(0.05, 0.1), 6); expect(w.level).toBeCloseTo(0.9, 9);
	});
	test('两版命题差在哪(写给人看)', ()=>{
		const a = filled('伤官'); const b = filled('七杀');
		b.statements = [{ ...b.statements[0], alpha: '0.05' }];
		b.define['排除的例'] = { field: 'id', in: ['p1', 'p2'] };
		const t = claimChangesText(a, b, [{ value: 'bazi', label: '八字' }]);
		expect(t.some((x)=>/^条件/.test(x))).toBe(true);
		expect(t).toContain('严格程度 标准 → 宽');
		expect(t).toContain('排除了 2 例');
		expect(claimChangesText(a, a)).toEqual([]);
	});
	test('🔴 库级统计把旧版跑出过的结论也算进检验次数', ()=>{
		const run = (v)=>({ at: 1, mode: 'app', cases: 300, statements: [{ kind: 'association', verdict: v, params: { alpha: '0.05' } }] });
		const s = libraryStats([{ lastRun: run('holds'), versions: [{ lastRun: run('not_supported') }, { lastRun: { ...run('holds'), trial: true } }] }]);
		expect(s).toEqual({ tested: 2, holds: 1, expected: 0.1, fromVersions: 1, fromTrash: 0 });
	});
});

describe('Esc 层栈', ()=>{
	test('🔴 看不见的层(页签切走、根节点藏起)不吞 Esc', ()=>{
		const closed = [];
		function Layer({ name, hidden }){ const ref = React.useRef(null); useEscapeClose(()=>closed.push(name), true, ref); return <div ref={ref} style={hidden ? { display: 'none' } : undefined} hidden={hidden}>{name}</div>; }
		const host = document.createElement('div'); document.body.appendChild(host);
		act(()=>{ ReactDOM.render(<div><Layer name="底" /><Layer name="藏起" hidden /></div>, host); });
		// jsdom 没有排版:藏起的那层给根节点一个空的盒子列表,看得见的给一个
		const byText = (t)=>Array.from(host.querySelectorAll('div')).find((d)=>d.textContent === t);
		const a = byText('底'); const b = byText('藏起');
		a.getClientRects = ()=>[{ width: 1 }]; b.getClientRects = ()=>[];
		act(()=>{ window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
		expect(closed).toEqual(['底']);
		act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove();
	});
});
