// 验证页「导入整条断语 → 并入现有这一条」:并入前等本机逐例明细读完;本机这几次的明细读不出 / 不在本机、文件里又带着同一次时不并、照实说;
// 本机已有的那几次运行以本机为准(去掉人名导出的文件不会顶掉本机的人名表);文件里没跑过的当前命题没收时照实说;回收站里有同号的另建换新编号。
// 逐例明细库(runDetails)换成可控的替身:读取中 / 读不出 / 不在本机三种状态由用例切换
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { listClaims, listTrash, saveClaim, removeClaim, claimFingerprint, VERIFY_CLAIMS_KEY } from '../../../utils/verify/verifyStore';
import { draftFromQuote, COND_NAME, RESULT_NAME } from '../../../utils/verify/claimDraft';
import VerifyMain from '../VerifyMain';

jest.mock('../../../utils/verify/appRunner', ()=>({ runClaimInApp: jest.fn(async ()=>{ throw new Error('not in test'); }), settingsSnapshot: jest.fn(async ()=>null) }));
jest.mock('../../../utils/aiAnalysisContext', ()=>({ listAnalysisTechniqueOptions: ()=>[{ value: 'bazi', label: '八字' }] }));
jest.mock('../../../utils/fileSave', ()=>({ downloadTextFile: jest.fn(async ()=>({ ok: true })), describeSaveResult: (r, text)=>({ type: 'success', text }) }));
const mockRD = { state: 'unavailable', details: new Map(), puts: [], listeners: new Set(), gen: 0, loading: null, finishLoading: null };
jest.mock('../../../utils/verify/runDetails', ()=>{
	const real = jest.requireActual('../../../utils/verify/runDetails');
	const loaded = ()=>mockRD.state === 'ok' || mockRD.state === 'unavailable' || mockRD.state === 'failed';
	return {
		...real,
		durable: ()=>mockRD.state === 'ok',
		isLoaded: loaded,
		getLoadState: ()=>mockRD.state,
		generation: ()=>mockRD.gen,
		ensureLoaded: ()=>(loaded() ? Promise.resolve(mockRD.state === 'ok') : mockRD.loading),
		retryLoad: ()=>Promise.resolve(mockRD.state === 'ok'),
		get: (id)=>mockRD.details.get(id) || null,
		isPersisted: (id, d)=>mockRD.details.has(id) && (d === undefined || real.detailsSignature(mockRD.details.get(id)) === real.detailsSignature(d)),
		put: (id, d)=>{ mockRD.puts.push({ id, d }); mockRD.details.set(id, d); return Promise.resolve(true); },
		lookup: ()=>Promise.resolve(false), lookupsSettled: ()=>Promise.resolve(true), isLookupFailed: ()=>false, isAbsent: ()=>true,
		forgetLookups: ()=>{}, forgetPersistedExcept: ()=>0, prune: ()=>Promise.resolve(0), dropClaim: ()=>Promise.resolve(true),
		onChange: (fn)=>{ mockRD.listeners.add(fn); return ()=>mockRD.listeners.delete(fn); },
	};
});

let host;
beforeEach(()=>{
	window.localStorage.clear();
	Object.assign(mockRD, { state: 'unavailable', puts: [], gen: mockRD.gen + 1, loading: null, finishLoading: null });
	mockRD.details.clear(); mockRD.listeners.clear();
	require('../../../utils/verify/verifyStore').__resetVerifyStoreCachesForTests();
	host = document.createElement('div'); document.body.appendChild(host);
});
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = ''; });
const flush = (n = 1)=>act(async ()=>{ for(let i = 0; i < n; i += 1){ await new Promise((r)=>setTimeout(r, 0)); } });
const wait = (ms)=>act(async ()=>{ await new Promise((r)=>setTimeout(r, ms)); });
const click = (el)=>act(()=>{ el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
const btn = (root, re)=>Array.from(root.querySelectorAll('button')).find((b)=>re.test(b.textContent.replace(/\s+/g, '')));
const render = async ()=>{ act(()=>{ ReactDOM.render(<VerifyMain />, host); }); await flush(); };
const status = ()=>host.querySelector('[role="status"]').textContent;
// 并入是异步的(先等本机明细读完、再写库),读屏播报还要先清空、40ms 后再写:等到条件成立(满载并行时这几拍会拖长),
// 最多 3 秒,到时没成立就让后面的断言照实红
const until = async (pred, ms = 3000)=>{ const t0 = Date.now(); while(!pred() && Date.now() - t0 < ms){ await wait(20); } };
const announced = ()=>until(()=>!!status());
const openMore = async (re)=>{ click(host.querySelector('.verify-icon-btn.is-more')); await flush(2); const it = Array.from(document.querySelectorAll('.ant-dropdown-menu-item')).find((x)=>re.test(x.textContent)); expect(it).toBeTruthy(); click(it); await flush(2); };
const pickFile = (text)=>{
	const real = HTMLInputElement.prototype.click;
	HTMLInputElement.prototype.click = function(){
		if(this.type !== 'file'){ return real.call(this); }
		Object.defineProperty(this, 'files', { value: [new File([text], 'x.json', { type: 'application/json', lastModified: 1 })] });
		this.onchange({ target: this });
		HTMLInputElement.prototype.click = real;
		return undefined;
	};
};
const importFile = async (entry)=>{ pickFile(JSON.stringify({ format: 'horosa-verify-claim', version: 1, entry })); await openMore(/导入凭据/); await wait(30); };
const mergeBtn = ()=>btn(Array.from(document.querySelectorAll('.ant-modal')).find((m)=>/库里已有这一条断语/.test(m.textContent)), /^并入现有这一条$/);
const filled = (word)=>{ const d = draftFromQuote({}); d.define = { [COND_NAME]: { technique: 'bazi', contains: word }, [RESULT_NAME]: { event: { type: '^Divorce$', flags: 'i' } } }; return d; };

// 本机这一条:锁定、跑过一次,逐例明细已搬进明细库(断语库里只剩壳);文件里那份是去掉人名导出、带回来的:同一次运行,名字是空的,
// 另带一份本机没有的旧版留档(那边跑过一次,带着明细)
const AT = 1700000000000;
const claim = filled('伤官');
const fp = claimFingerprint(claim);
const RID = `vA|${fp}@${AT}`;
const REAL = { names: { c1: { name: '张三' } }, defExamples: [{ name: COND_NAME, yes: [{ key: 'c1', name: '张三' }], no: [], unknown: [] }], forest: {} };
const runOf = (at, cfp)=>({ at, mode: 'app', claimFp: cfp, cases: 300, statements: [{ id: 's1', kind: 'association', verdict: 'holds', params: { alpha: '0.01', alternative: 'greater' } }], cellStats: { bazi: { ok: 300, failed: 0 } } });
const logOf = (at)=>({ at, mode: 'app', cases: 300, partial: false, verdicts: ['holds'], settingsFp: '' });
function seedLocal(){
	const shell = { ...runOf(AT, fp), names: {}, defExamples: [], extras: { forest: {} }, detailsExternal: true };
	window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify([{ id: 'vA', title: '甲', claim, locked: { fp, at: AT - 1 }, versions: [], lastRun: shell, runLog: [logOf(AT)], createdAt: 1, updatedAt: 2 }]));
}
const oldClaim = filled('七杀');
const fpOld = claimFingerprint(oldClaim);
const STRIPPED_EX = [{ name: COND_NAME, yes: [{ key: 'c1', name: '' }], no: [], unknown: [] }];
const fileEntry = ()=>({ id: 'vA', title: '甲', claim, locked: { fp, at: AT - 1 },
	lastRun: { ...runOf(AT, fp), names: {}, defExamples: STRIPPED_EX }, runLog: [logOf(AT)],
	versions: [{ fp: fpOld, lockedAt: 5, claim: oldClaim, lastRun: { ...runOf(AT - 3600000, fpOld), names: {}, defExamples: STRIPPED_EX }, runLog: [logOf(AT - 3600000)], retiredAt: 6, reason: '换了条件' }],
	createdAt: 1, updatedAt: 3 });
const putsFor = (id)=>mockRD.puts.filter((p)=>p.id === id);

describe('并入前等本机逐例明细读完', ()=>{
	test('🔴 明细还在读时点「并入」:先等,读完再并 —— 本机那一次以本机为准(库里的人名表不被去名的那份写掉),带回本机没有的留档与那一次', async ()=>{
		seedLocal();
		mockRD.state = 'loading';
		mockRD.loading = new Promise((r)=>{ mockRD.finishLoading = r; });
		await render();
		expect(listClaims()[0].lastRun.detailsLoading).toBe(true);
		const raw0 = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		await importFile(fileEntry());
		click(mergeBtn()); await wait(60);
		expect(window.localStorage.getItem(VERIFY_CLAIMS_KEY)).toBe(raw0);   // 还在等:什么都没写
		expect(status()).not.toMatch(/并入/);
		// 读完了:明细镜像里有本机那份
		mockRD.details.set(RID, REAL);
		mockRD.state = 'ok'; mockRD.gen += 1;
		await act(async ()=>{ mockRD.listeners.forEach((fn)=>fn()); mockRD.finishLoading(true); await new Promise((r)=>setTimeout(r, 0)); });
		await until(()=>/并入/.test(status()));
		expect(status()).toMatch(/已并入「甲」：带来了 1 份旧版留档、1 次运行\(其中 1 次带着逐例明细\)/);
		expect(putsFor(RID)).toEqual([]);                                   // 本机那一次的明细编号没被写
		expect(mockRD.details.get(RID)).toBe(REAL);
		const saved = JSON.parse(window.localStorage.getItem(VERIFY_CLAIMS_KEY))[0];
		expect(saved.lastRun.detailsExternal).toBe(true);                    // 本机那一次仍是壳(明细在库里)
		expect(saved.versions.map((v)=>v.fp)).toEqual([fpOld]);
		expect(listClaims()[0].lastRun.names).toEqual(REAL.names);
	});
	test('🔴 明细库读不出来:不并入,照实说哪几次读不出、指「另建一份副本」;什么都不写', async ()=>{
		seedLocal();
		mockRD.state = 'failed';
		await render();
		expect(listClaims()[0].lastRun.detailsUnreadable).toBe(true);
		const raw0 = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		await importFile(fileEntry());
		click(mergeBtn()); await announced();
		expect(status()).toMatch(/没有并入：本机「甲」有 1 次运行的逐例明细\(1 次暂时读不出来\),文件里也带着这几次/);
		expect(status()).toMatch(/等明细读出来再并入,或重新导入时选「另建一份副本」/);
		expect(window.localStorage.getItem(VERIFY_CLAIMS_KEY)).toBe(raw0);
		expect(mockRD.puts).toEqual([]);
	});
	test('🔴 本机这一次的明细不在这台电脑上:同样不并入、照实说', async ()=>{
		seedLocal();
		mockRD.state = 'ok';
		await render();
		expect(listClaims()[0].lastRun.detailsMissing).toBe(true);
		const raw0 = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		await importFile(fileEntry());
		click(mergeBtn()); await announced();
		expect(status()).toMatch(/没有并入：本机「甲」有 1 次运行的逐例明细\(1 次不在这台电脑上\)/);
		expect(status()).toMatch(/可以重新导入时选「另建一份副本」/);
		expect(window.localStorage.getItem(VERIFY_CLAIMS_KEY)).toBe(raw0);
	});
	test('文件里没带着本机读不出的那几次(只带来别的运行):照常并入', async ()=>{
		seedLocal();
		mockRD.state = 'failed';
		await render();
		const f = fileEntry();
		await importFile({ ...f, lastRun: null, runLog: [] });
		click(mergeBtn()); await announced();
		expect(status()).toMatch(/已并入「甲」：带来了 1 份旧版留档、1 次运行/);
		expect(JSON.parse(window.localStorage.getItem(VERIFY_CLAIMS_KEY))[0].lastRun.detailsExternal).toBe(true);
	});
});

describe('并入的提示照实', ()=>{
	test('🔴 文件里的当前命题与本机不同、但在那边没锁没跑过:不说「相同」,照实说没收、指另建副本', async ()=>{
		const a = saveClaim({ title: '本机这条', claim: filled('伤官') }).entry;
		await render();
		const raw0 = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		await importFile({ ...a, claim: filled('正官') });
		click(mergeBtn()); await announced();
		expect(status()).not.toMatch(/相同/);
		expect(status()).toMatch(/文件里的当前命题与本机不同,但在那边没锁定、也没跑过：并入只收运行记录与旧版留档,这一版命题没有收/);
		expect(status()).toMatch(/重新导入时选「另建一份副本」/);
		expect(window.localStorage.getItem(VERIFY_CLAIMS_KEY)).toBe(raw0);
	});
	test('回收站里有同号的一条:导入的另建一条换新编号(名字加「(导入)」),不与回收站那条共用明细编号', async ()=>{
		const a = saveClaim({ title: '删掉的', claim: filled('伤官') }).entry;
		removeClaim(a.id);
		const other = saveClaim({ title: '库里另一条', claim: filled('正官') }).entry;
		await render();
		await importFile({ ...a, title: '文件里的' });
		await wait(60);
		const made = listClaims().filter((x)=>x.id !== other.id);
		expect(made).toHaveLength(1);
		expect(made[0].id).not.toBe(a.id);
		expect(made[0].title).toMatch(/文件里的\(导入\)/);
		expect(listTrash().map((x)=>x.id)).toEqual([a.id]);
	});
});
