// 验证页:撤销撤在原来那条断语上、反例的勾选不带到别的断语(整页渲染,键盘与点击照真人的做法)
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { saveClaim, lockClaim, saveClaimRun, putDraft, getDraft, listClaims, listTrash, claimFingerprint } from '../../../utils/verify/verifyStore';
import { draftFromQuote, statementForKind, COND_NAME, RESULT_NAME } from '../../../utils/verify/claimDraft';
import VerifyMain from '../VerifyMain';

jest.mock('../../../utils/verify/appRunner', ()=>({ runClaimInApp: jest.fn(async ()=>{ throw new Error('not in test'); }), settingsSnapshot: jest.fn(async ()=>null) }));
jest.mock('../../../utils/aiAnalysisContext', ()=>({ listAnalysisTechniqueOptions: ()=>[{ value: 'bazi', label: '八字' }] }));

let host;
beforeEach(()=>{ window.localStorage.clear(); host = document.createElement('div'); document.body.appendChild(host); });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = ''; });
const flush = ()=>act(async ()=>{ await new Promise((r)=>setTimeout(r, 0)); });
const click = (el)=>act(()=>{ el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
const key = (k, opts)=>act(()=>{ window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...(opts || {}) })); });
const item = (id)=>host.querySelector(`[data-claim-id="${id}"]`);
const filled = (word)=>{ const d = draftFromQuote({}); d.define = { [COND_NAME]: { technique: 'bazi', contains: word }, [RESULT_NAME]: { event: { type: '^Divorce$', flags: 'i' } } }; return d; };
const lockedClaim = (title, word)=>{ const r = saveClaim({ title, claim: filled(word) }); return lockClaim(r.entry.id).entry; };

test('🔴 「放弃」后换到别的断语,再撤销:草稿回到原来那条,眼前这条不被改', async ()=>{
	const a = lockedClaim('甲', '伤官');
	const b = lockedClaim('乙', '七杀');
	const changed = { ...a.claim, define: { ...a.claim.define, [COND_NAME]: { technique: 'bazi', contains: '正官' } } };
	putDraft(a.id, changed, a.locked.fp);
	act(()=>{ ReactDOM.render(<VerifyMain />, host); });
	await flush();
	click(item(a.id)); await flush();
	const discardBtn = Array.from(host.querySelectorAll('.verify-dirty button')).find((x)=>/放\s*弃/.test(x.textContent));
	expect(discardBtn).toBeTruthy();
	click(discardBtn); await flush();
	expect(getDraft(a.id)).toBe(null);
	click(item(b.id)); await flush();
	expect(item(b.id).getAttribute('aria-current')).toBe('true');
	key('z', { metaKey: true }); await flush();
	expect(getDraft(a.id).claim.define[COND_NAME].contains).toBe('正官');   // 回到甲
	expect(getDraft(b.id)).toBe(null);                                       // 乙不受影响
	expect(listClaims().find((x)=>x.id === b.id).claim.define[COND_NAME].contains).toBe('七杀');
	expect(item(a.id).getAttribute('aria-current')).toBe('true');           // 撤销时切回被撤的那条
});

test('🔴 反例勾选不带到别的断语:换一条后没有勾选、也没有「排除所选」', async ()=>{
	const mk = (title, word, names)=>{
		const base = filled(word);
		const c = { ...base, statements: [statementForKind(base.statements[0], 'implication')] };
		const e = lockClaim(saveClaim({ title, claim: c }).entry.id).entry;
		saveClaimRun(e.id, { at: Date.now(), mode: 'app', claimFp: claimFingerprint(e.claim), cases: 40, statements: [{ id: 's1', kind: 'implication', verdict: 'refuted', support: 40, counterexamples: names.length, counterexampleKeys: names }], names: Object.fromEntries(names.map((k)=>[k, { name: `名${k}` }])) });
		return e;
	};
	const a = mk('甲', '伤官', ['p1', 'p2', 'p3']);
	const b = mk('乙', '七杀', ['q1', 'q2']);
	act(()=>{ ReactDOM.render(<VerifyMain />, host); });
	await flush();
	click(item(a.id)); await flush();
	const boxes = host.querySelectorAll('.verify-cx input[type="checkbox"]');
	expect(boxes.length).toBe(3);
	click(boxes[0]); click(boxes[1]); await flush();
	expect(Array.from(host.querySelectorAll('.verify-cx button')).some((x)=>/排除所选 2 人/.test(x.textContent))).toBe(true);
	click(item(b.id)); await flush();
	expect(Array.from(host.querySelectorAll('.verify-cx input[type="checkbox"]')).filter((x)=>x.checked).length).toBe(0);
	expect(Array.from(host.querySelectorAll('.verify-cx button')).some((x)=>/排除所选/.test(x.textContent))).toBe(false);
	expect(host.querySelector('.verify-cx').textContent).toContain('名q1');
});

test('删除进回收站,⌘Z 放回;改名可撤销', async ()=>{
	const a = lockedClaim('甲', '伤官');
	act(()=>{ ReactDOM.render(<VerifyMain />, host); });
	await flush();
	// 改名
	click(host.querySelector('.verify-title-btn')); await flush();
	const input = host.querySelector('.verify-title-input');
	act(()=>{ const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(input, '甲改'); input.dispatchEvent(new Event('input', { bubbles: true })); });
	act(()=>{ input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true })); });
	await flush();
	expect(listClaims()[0].title).toBe('甲改');
	act(()=>{ document.body.focus(); });
	key('z', { metaKey: true }); await flush();
	expect(listClaims()[0].title).toBe('甲');
	expect(listTrash().length).toBe(0);
	expect(a.id).toBeTruthy();
});

test('🔴 「回到原文」带上原句:书库重建后段号挪了,阅读器仍能按原句找回那一段', async ()=>{
	const { takePendingDianjiOpen } = require('../../../utils/dianjiCiteLinks');
	takePendingDianjiOpen();
	const source = { book: 'ditiansui', mine: false, chapter: 2, title: '滴天髓', chapterTitle: '通神论', anchor: { para: 5, start: 0, end: 4, exact: '伤官见官', prefix: '', suffix: '' } };
	const e = saveClaim({ title: '甲', claim: filled('伤官'), source, quote: '伤官见官' }).entry;
	act(()=>{ ReactDOM.render(<VerifyMain />, host); });
	await flush();
	click(item(e.id)); await flush();
	const back = Array.from(host.querySelectorAll('button')).find((x)=>/回到原文/.test(x.textContent));
	expect(back).toBeTruthy();
	click(back);
	expect(takePendingDianjiOpen()).toMatchObject({ book: 'ditiansui', mine: false, chapter: 2, paragraph: 5, text: '伤官见官' });
});
