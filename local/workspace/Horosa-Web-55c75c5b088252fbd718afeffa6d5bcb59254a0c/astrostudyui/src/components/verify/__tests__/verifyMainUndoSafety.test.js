// 验证页整页:撤销只增不删(新建 / 保存新版)、坏数据与恶意文件不让本页崩、待定新版只认已锁定的、删除时回收站满了 / 写不进先说、整条导出先问人名
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { saveClaim, lockClaim, saveClaimRun, putDraft, getDraft, listClaims, listTrash, listDrafts, removeClaim, claimFingerprint, VERIFY_CLAIMS_KEY, VERIFY_TRASH_KEY, TRASH_MAX } from '../../../utils/verify/verifyStore';
import { draftFromQuote, COND_NAME, RESULT_NAME } from '../../../utils/verify/claimDraft';
import VerifyMain from '../VerifyMain';

jest.mock('../../../utils/verify/appRunner', ()=>({ runClaimInApp: jest.fn(async ()=>{ throw new Error('not in test'); }), settingsSnapshot: jest.fn(async ()=>null) }));
jest.mock('../../../utils/aiAnalysisContext', ()=>({ listAnalysisTechniqueOptions: ()=>[{ value: 'bazi', label: '八字' }] }));
const saved = [];
jest.mock('../../../utils/fileSave', ()=>({ downloadTextFile: jest.fn(async (name, text)=>{ saved.push({ name, text }); return { ok: true }; }), describeSaveResult: (r, text)=>({ type: 'success', text }) }));

let host;
beforeEach(()=>{ window.localStorage.clear(); saved.length = 0; host = document.createElement('div'); document.body.appendChild(host); });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = ''; });
const flush = (n = 1)=>act(async ()=>{ for(let i = 0; i < n; i += 1){ await new Promise((r)=>setTimeout(r, 0)); } });
const wait = (ms)=>act(async ()=>{ await new Promise((r)=>setTimeout(r, ms)); });
const click = (el)=>act(()=>{ el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
const key = (k, opts)=>act(()=>{ window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...(opts || {}) })); });
const btn = (root, re)=>Array.from(root.querySelectorAll('button')).find((b)=>re.test(b.textContent.replace(/\s+/g, '')));
const setText = (el, v)=>act(()=>{ const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
const render = async ()=>{ act(()=>{ ReactDOM.render(<VerifyMain />, host); }); await flush(); };
const filled = (word)=>{ const d = draftFromQuote({}); d.define = { [COND_NAME]: { technique: 'bazi', contains: word }, [RESULT_NAME]: { event: { type: '^Divorce$', flags: 'i' } } }; return d; };
const fullRun = (claim, verdict)=>({ at: Date.now(), mode: 'app', claimFp: claimFingerprint(claim), cases: 300, statements: [{ id: 's1', kind: 'association', verdict, params: { alpha: '0.01', alternative: 'greater' } }], cellStats: { bazi: { ok: 300, failed: 0 } } });
const openMore = async (re)=>{ click(host.querySelector('.verify-icon-btn.is-more')); await flush(2); const it = Array.from(document.querySelectorAll('.ant-dropdown-menu-item')).find((x)=>re.test(x.textContent)); expect(it).toBeTruthy(); click(it); await flush(2); };

describe('🔴 撤销只增不删', ()=>{
	test('「新建」之后锁定并跑出结论:⌘Z 不撤(说清楚为什么),这条连同结果都在', async ()=>{
		await render();
		click(btn(host, /^新建一条断语$/)); await flush();
		const made = listClaims()[0];
		const lk = lockClaim(made.id).entry; saveClaimRun(made.id, fullRun(lk.claim, 'holds')); await flush();
		act(()=>{ document.body.focus(); });
		key('z', { metaKey: true }); await wait(80);
		const still = listClaims().find((x)=>x.id === made.id);
		expect(still && still.lastRun.statements[0].verdict).toBe('holds');
		expect(listTrash().length).toBe(0);
		expect(host.querySelector('[role="status"]').textContent).toMatch(/不自动撤销/);
	});
	test('「新建」后没动过:⌘Z = 进回收站(提示看得见),⇧⌘Z 放回', async ()=>{
		await render();
		click(btn(host, /^新建一条断语$/)); await flush();
		const made = listClaims()[0];
		act(()=>{ document.body.focus(); });
		key('z', { metaKey: true }); await flush(2);
		expect(listClaims().length).toBe(0);
		expect(listTrash().map((x)=>x.id)).toEqual([made.id]);
		await wait(80);
		expect(host.querySelector('[role="status"]').textContent).toMatch(/进了回收站/);   // 读屏播报(提示条同句)
		key('z', { metaKey: true, shiftKey: true }); await flush(2);
		expect(listClaims().map((x)=>x.id)).toEqual([made.id]);
	});
	test('「保存新版」后新版又锁定、跑出结论:⌘Z 把新版连同结果收进留档(已撤回),上一版回到当前,改动回到待定新版', async ()=>{
		const a = lockClaim(saveClaim({ title: '甲', claim: filled('伤官') }).entry.id).entry;
		saveClaimRun(a.id, fullRun(a.claim, 'holds'));
		putDraft(a.id, filled('七杀'), a.locked.fp);
		await render();
		click(btn(host.querySelector('.verify-dirty'), /^保存$/)); await flush(2);
		setText(document.getElementById('verify-reason'), '段名写偏了'); await flush();
		click(btn(document.body, /保存成新版/)); await flush(2);
		expect(listClaims()[0].versions.length).toBe(1);
		const l2 = lockClaim(a.id).entry; saveClaimRun(a.id, fullRun(l2.claim, 'not_supported')); await flush();
		act(()=>{ document.body.focus(); });
		key('z', { metaKey: true }); await flush(2);
		const e = listClaims()[0];
		expect(e.locked.fp).toBe(a.locked.fp);
		expect(e.lastRun.statements[0].verdict).toBe('holds');
		const w = e.versions.find((v)=>v.fp === l2.locked.fp);
		expect(w).toMatchObject({ withdrawn: true, priorReason: '段名写偏了' });
		expect(w.lastRun.statements[0].verdict).toBe('not_supported');
		expect(getDraft(a.id).claim.define[COND_NAME].contains).toBe('七杀');
	});
});

describe('自动存与自动起名', ()=>{
	test('没锁定的断语改了停手才写盘;写全判据时自动起的名字,⌘Z 一起撤回「新的断语」', async ()=>{
		await render();
		click(btn(host, /^新建一条断语$/)); await flush();
		const made = listClaims()[0];
		expect(made.title).toBe('新的断语');
		await openMore(/以命题文件编辑/);
		const ta = document.querySelector('.verify-json-area');
		const body = { ...JSON.parse(ta.value), define: filled('伤官').define };
		setText(ta, JSON.stringify(body)); await flush();
		click(btn(document.querySelector('.verify-json-drawer'), /按这份更新/)); await flush();
		expect(listClaims()[0].title).toBe('新的断语');          // 还没写盘(停手 300 毫秒才写)
		await wait(350);
		const named = listClaims()[0];
		expect(named.title).not.toBe('新的断语');                // 写全判据后按句子起了名
		expect(named.claim.define[COND_NAME].contains).toBe('伤官');
		act(()=>{ document.body.focus(); });
		key('z', { metaKey: true }); await wait(350);
		const back = listClaims()[0];
		expect(back.title).toBe('新的断语');
		expect(back.claim.define[COND_NAME].contains).toBe('');
	});
});

describe('坏数据、恶意文件', ()=>{
	test('🔴 存储里有一条形状很坏的断语:本页照常出来,点开也不崩', async ()=>{
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify([{ id: 'vEvil', title: '恶意', claim: { statements: 'not-an-array', define: 'x' }, lastRun: { at: 1, statements: [{ id: 's1', kind: 'association', verdict: { toString: 1 } }] }, versions: [{ fp: 42, claim: {} }], updatedAt: 1, createdAt: 1 }]));
		await render();
		const it = host.querySelector('[data-claim-id="vEvil"]');
		expect(it).toBeTruthy();
		click(it); await flush();
		expect(host.textContent).toMatch(/命题文件里没有命题/);
	});
	const pick = (text, lastModified)=>{
		const real = HTMLInputElement.prototype.click;
		HTMLInputElement.prototype.click = function(){
			if(this.type !== 'file'){ return real.call(this); }
			Object.defineProperty(this, 'files', { value: [new File([text], 'x.json', { type: 'application/json', lastModified })] });
			this.onchange({ target: this });
			HTMLInputElement.prototype.click = real;
			return undefined;
		};
	};
	test('🔴 导入命题写坏了的整条断语:报一句,不导入、不崩', async ()=>{
		await render();
		pick(JSON.stringify({ format: 'horosa-verify-claim', version: 1, entry: { id: 'vEvil', title: '恶意', claim: { statements: 'not-an-array' } } }), 1);
		click(btn(host, /^导入…$/));
		// 读文件 + 播报区「先清后写」:等到播报出来(最多 2 秒),不靠固定时长(并行跑时慢一拍就假红)
		const said = ()=>(host.querySelector('[role="status"]') || {}).textContent || '';
		for(let k = 0; k < 40 && !/命题写法不对/.test(said()); k += 1){ await wait(50); }
		expect(listClaims().length).toBe(0);
		expect(said()).toMatch(/命题写法不对/);
	});
	test('🔴 导入的编号超长:换新编号另建,同前缀的那条不被盖掉;导入的可 ⌘Z 撤回回收站', async ()=>{
		const victimId = `v${'a'.repeat(63)}`;
		saveClaim({ id: victimId, claim: filled('伤官'), title: '本机那条' });
		await render();
		pick(JSON.stringify({ format: 'horosa-verify-claim', version: 1, entry: { id: `${victimId}XYZ`, title: '导入的', claim: filled('七杀'), versions: [] } }), 1);
		await openMore(/导入凭据/); await wait(30);
		const all = listClaims();
		expect(all.length).toBe(2);
		expect(all.find((x)=>x.id === victimId).title).toBe('本机那条');
		const imported = all.find((x)=>x.id !== victimId);
		expect(imported.title).toMatch(/导入的/);
		act(()=>{ document.body.focus(); });
		key('z', { metaKey: true }); await flush(2);
		expect(listTrash().map((x)=>x.id)).toEqual([imported.id]);
	});
});

describe('待定新版、删除、导出', ()=>{
	test('🔴 没锁定的断语带着的草稿不认:显示的是它自己的命题,打开本页时清掉', async ()=>{
		const e = saveClaim({ title: '甲', claim: filled('伤官') }).entry;
		window.localStorage.setItem('horosa.verify.drafts.v1', JSON.stringify([{ id: e.id, claim: filled('劫财'), baseFp: 'x', at: 1 }]));
		await render();
		expect(listDrafts().length).toBe(0);
		expect(host.querySelector('.verify-sent').textContent).toMatch(/伤官/);
		expect(host.querySelector('.verify-sent').textContent).not.toMatch(/劫财/);
		expect(host.querySelector('.verify-dirty')).toBe(null);
	});
	test('回收站满了,删除确认里写明会挤掉哪一条,不说「随时可以放回」', async ()=>{
		for(let i = 0; i < TRASH_MAX; i += 1){ saveClaim({ id: `vX${i}`, claim: filled(`${i}`), title: `旧的${i}` }); removeClaim(`vX${i}`); }
		saveClaim({ title: '这条', claim: filled('伤官') });
		await render();
		await openMore(/删除这条断语/);
		const box = document.querySelector('.ant-modal-confirm');
		expect(box.textContent).toMatch(/回收站已满/);
		expect(box.textContent).toMatch(/旧的0/);
		expect(box.textContent).not.toMatch(/随时可以放回/);
	});
	test('回收站写不进时,再问要不要直接永久删除', async ()=>{
		const e = saveClaim({ title: '这条', claim: filled('伤官') }).entry;
		await render();
		const real = Storage.prototype.setItem;
		const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function(k, v){ if(k === VERIFY_TRASH_KEY){ throw new Error('quota'); } return real.call(this, k, v); });
		await openMore(/删除这条断语/);
		click(btn(document.querySelector('.ant-modal-confirm'), /^删除$/)); await flush(3);
		expect(document.body.textContent).toMatch(/回收站写不进/);
		const boxes = document.querySelectorAll('.ant-modal-confirm');
		click(btn(boxes[boxes.length - 1], /^永久删除$/)); await flush(3);
		spy.mockRestore();
		expect(listClaims().some((x)=>x.id === e.id)).toBe(false);
		expect(listTrash().length).toBe(0);
	});
	test('🔴 S14:整条导出先问带不带人名;样本是「我的命盘」时默认去掉', async ()=>{
		const c = { ...filled('伤官'), cases: { mine: { tags: [] } } };
		const e = lockClaim(saveClaim({ title: '甲', claim: c }).entry.id).entry;
		saveClaimRun(e.id, { ...fullRun(e.claim, 'holds'), names: { p1: { name: '张三', birth: '1990-01-01' } } });
		await render();
		await openMore(/导出整条/);
		const cb = document.querySelector('.ant-modal input[type="checkbox"]');
		expect(cb.checked).toBe(true);
		click(btn(document.querySelector('.ant-modal'), /^导出$/)); await flush(3);
		expect(saved.length).toBe(1);
		expect(saved[0].text).not.toMatch(/张三|1990-01-01/);
		expect(JSON.parse(saved[0].text).entry.id).toBe(e.id);
	});
});

describe('回收站满了的撤销 / 重做、导入同一条并入、排除只写编号、导出提示按原因', ()=>{
	const fillTrash = (n)=>{ for(let i = 0; i < n; i += 1){ saveClaim({ id: `vX${i}`, claim: filled(`${i}`), title: `旧的${i}` }); removeClaim(`vX${i}`); } };
	const lastConfirm = ()=>{ const all = document.querySelectorAll('.ant-modal-confirm'); return all[all.length - 1] || null; };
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
	test('🔴 撤销「新建」要进回收站、回收站满了:先问(同删除的说法);取消什么都不动、这一步还能再撤;确认才挤掉最早的那条', async ()=>{
		fillTrash(TRASH_MAX);
		await render();
		click(btn(host, /^新建一条断语$/)); await flush();
		const made = listClaims().find((x)=>!/^vX/.test(x.id));
		act(()=>{ document.body.focus(); });
		key('z', { metaKey: true }); await flush(2);
		let box = lastConfirm();
		expect(box && box.textContent).toMatch(/回收站已满/);
		expect(box.textContent).toMatch(/旧的0/);
		// 标题里嵌着的名字自带直角引号:里面那层用『』,问号用全角
		expect(box.querySelector('.ant-modal-confirm-title').textContent).toMatch(/^撤销「新建『[^「」]+』」？$/);
		click(btn(box, /^取消$/)); await wait(30);
		expect(listClaims().some((x)=>x.id === made.id)).toBe(true);
		expect(listTrash().some((x)=>x.id === 'vX0')).toBe(true);
		act(()=>{ document.body.focus(); });
		key('z', { metaKey: true }); await flush(2);
		box = lastConfirm();
		expect(box && box.textContent).toMatch(/回收站已满/);   // 取消后这一步还在撤销栈里
		click(btn(box, /^仍然放进回收站$/)); await wait(30);
		expect(listClaims().some((x)=>x.id === made.id)).toBe(false);
		expect(listTrash().some((x)=>x.id === made.id)).toBe(true);
		expect(listTrash().some((x)=>x.id === 'vX0')).toBe(false);
	});
	test('🔴 重做「删除」时回收站又满了:先问,取消就不删', async ()=>{
		fillTrash(TRASH_MAX - 1);
		const a = saveClaim({ title: '甲', claim: filled('伤官') }).entry;
		await render();
		click(host.querySelector(`[data-claim-id="${a.id}"]`)); await flush();
		await openMore(/删除这条断语/);
		click(btn(lastConfirm(), /^删除$/)); await flush(3);
		expect(listTrash().length).toBe(TRASH_MAX);
		act(()=>{ document.body.focus(); });
		key('z', { metaKey: true }); await flush(2);
		expect(listClaims().some((x)=>x.id === a.id)).toBe(true);
		saveClaim({ id: 'vY', claim: filled('又一条'), title: '又一条' }); removeClaim('vY');   // 别处又删了一条:回收站再满
		await flush();
		key('z', { metaKey: true, shiftKey: true }); await flush(2);
		const box = lastConfirm();
		expect(box && box.textContent).toMatch(/重做删除会把「甲」放进回收站/);
		click(btn(box, /^取消$/)); await wait(30);
		expect(listClaims().some((x)=>x.id === a.id)).toBe(true);
	});
	test('🔴 导入的整条断语库里已有同一条:可选「并入现有这一条」—— 仍是一条,两边的留档与运行记录合在一起,导入的运行标「导入」', async ()=>{
		const a = lockClaim(saveClaim({ title: '本机这条', claim: filled('伤官') }).entry.id).entry;
		saveClaimRun(a.id, fullRun(a.claim, 'holds'));
		// 文件里那份的当前结果就是本机跑的那次(同一时刻;文件里带着逐例明细也照样取本机那份):不标「导入」
		const local0 = listClaims()[0];
		const there = { ...local0, title: '别处改过名', lastRun: { ...local0.lastRun, names: { p9: { name: '李四' } } }, versions: [{ fp: 'fpOld', lockedAt: 5, claim: filled('七杀'), lastRun: { ...fullRun(filled('七杀'), 'refuted'), at: local0.lastRun.at - 3600000, names: { p1: { name: '张三' } } }, runLog: [], retiredAt: 6, reason: '换了条件' }] };
		await render();
		pickFile(JSON.stringify({ format: 'horosa-verify-claim', version: 1, entry: there }));
		await openMore(/导入凭据/); await wait(30);
		const modal = Array.from(document.querySelectorAll('.ant-modal')).find((m)=>/库里已有这一条断语/.test(m.textContent));
		expect(modal).toBeTruthy();
		click(btn(modal, /^并入现有这一条$/)); await wait(30);
		const all = listClaims();
		expect(all).toHaveLength(1);
		expect(all[0].title).toBe('本机这条');
		expect(all[0].versions.map((v)=>v.fp)).toContain('fpOld');
		expect(all[0].versions.find((v)=>v.fp === 'fpOld').lastRun.imported).toBe(true);
		expect(all[0].lastRun.imported).toBeUndefined();                        // 本机跑的那次不标
		expect(all[0].lastRun.names).toEqual({});                               // 同一次运行取本机那份(文件里那份的人名表不收)
		expect(all[0].importedAt).toBeGreaterThan(0);
		expect(host.querySelector('.verify-imported')).toBeTruthy();
		expect(host.querySelector(`[data-claim-id="${a.id}"]`).textContent).toMatch(/导入/);
	});
	test('🔴 并入的文件与本机这一条完全相同(没带来新的运行或留档):不改、不标「导入」,照实说没有变化', async ()=>{
		const a = lockClaim(saveClaim({ title: '本机这条', claim: filled('伤官') }).entry.id).entry;
		saveClaimRun(a.id, fullRun(a.claim, 'holds'));
		const same = listClaims()[0];
		const raw0 = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		await render();
		pickFile(JSON.stringify({ format: 'horosa-verify-claim', version: 1, entry: same }));
		await openMore(/导入凭据/); await wait(30);
		const modal = Array.from(document.querySelectorAll('.ant-modal')).find((m)=>/库里已有这一条断语/.test(m.textContent));
		click(btn(modal, /^并入现有这一条$/)); await wait(80);   // 读屏播报先清空、40ms 后再写(同句也能重播),要等过这一拍
		expect(window.localStorage.getItem(VERIFY_CLAIMS_KEY)).toBe(raw0);
		expect(listClaims()[0].importedAt).toBeUndefined();
		expect(host.querySelector('.verify-imported')).toBe(null);
		expect(host.querySelector('[role="status"]').textContent).toMatch(/没有带来新的运行或旧版留档,没有变化/);
	});
	test('🔴 并入提示按实际带来的写;「导入」徽标是按钮,说明经 aria-describedby 给读屏、点开可见', async ()=>{
		const a = lockClaim(saveClaim({ title: '本机这条', claim: filled('伤官') }).entry.id).entry;
		saveClaimRun(a.id, fullRun(a.claim, 'holds'));
		const local0 = listClaims()[0];
		const there = { ...local0, versions: [{ fp: 'fpOld', lockedAt: 5, claim: filled('七杀'), lastRun: { ...fullRun(filled('七杀'), 'refuted'), at: local0.lastRun.at - 3600000 }, runLog: [{ at: local0.lastRun.at - 3600000, mode: 'app', cases: 300, partial: false, verdicts: ['refuted'], settingsFp: '' }], retiredAt: 6, reason: '换了条件' }] };
		await render();
		pickFile(JSON.stringify({ format: 'horosa-verify-claim', version: 1, entry: there }));
		await openMore(/导入凭据/);
		// 读文件、弹窗、并入都是异步的:轮询到位再断言(固定等几十毫秒在整套并行跑时会抢在前头)
		const mergeModal = ()=>Array.from(document.querySelectorAll('.ant-modal')).find((m)=>/库里已有这一条断语/.test(m.textContent));
		for(let k = 0; k < 60 && !mergeModal(); k += 1){ await wait(25); }
		click(btn(mergeModal(), /^并入现有这一条$/));
		const statusText = ()=>{ const s = host.querySelector('[role="status"]'); return s ? s.textContent : ''; };
		for(let k = 0; k < 60 && !/带来了/.test(statusText()); k += 1){ await wait(25); }
		const status = statusText();
		expect(status).toMatch(/带来了 1 份旧版留档、1 次运行/);
		expect(status).not.toMatch(/逐例明细/);   // 文件里没带明细:不说「明细也回来了」
		const badge = host.querySelector('.verify-imported');
		expect(badge.tagName).toBe('BUTTON');
		const note = document.getElementById(badge.getAttribute('aria-describedby'));
		expect(note && note.textContent).toMatch(/在别的电脑上跑的/);
		expect(note.className).toBe('verify-sr-only');
		click(badge);
		expect(badge.getAttribute('aria-expanded')).toBe('true');
		expect(document.getElementById('verify-imported-note').className).toBe('verify-hint');
	});
	test('导出提示:留档与运行记录各数各的,是 0 的不写;指路与菜单项同名', async ()=>{
		const e = lockClaim(saveClaim({ title: '甲', claim: filled('伤官') }).entry.id).entry;
		saveClaimRun(e.id, fullRun(e.claim, 'holds'));
		const said = jest.spyOn(require('antd').message, 'success');
		await render();
		await openMore(/导出整条/);
		click(btn(document.querySelector('.ant-modal'), /^导出$/));
		const text = ()=>said.mock.calls.map((c)=>`${c[0]}`).join('\n');
		for(let k = 0; k < 40 && !/已导出整条断语/.test(text()); k += 1){ await wait(50); }
		const got = text();
		said.mockRestore();
		expect(got).toMatch(/含 1 次运行记录/);
		expect(got).not.toMatch(/0 份/);
		expect(got).not.toMatch(/旧版留档/);
		expect(got).toMatch(/「⋯ → 导入凭据 \/ 命题文件 \/ 整条断语…」可放回/);
	});
	test('导入同一条选「另建一份副本」:多一条「(导入)」,本机那条不动', async ()=>{
		const a = saveClaim({ title: '本机这条', claim: filled('伤官') }).entry;
		await render();
		pickFile(JSON.stringify({ format: 'horosa-verify-claim', version: 1, entry: { ...a, title: '文件里的' } }));
		await openMore(/导入凭据/); await wait(30);
		const modal = Array.from(document.querySelectorAll('.ant-modal')).find((m)=>/库里已有这一条断语/.test(m.textContent));
		click(btn(modal, /^另建一份副本$/)); await wait(30);
		expect(listClaims()).toHaveLength(2);
		expect(listClaims().find((x)=>x.id === a.id).title).toBe('本机这条');
		expect(listClaims().find((x)=>x.id !== a.id).title).toMatch(/文件里的\(导入\)/);
	});
	test('🔴 排除资料有误的例:命题说明只写编号(进命题指纹、随文件带走),留档理由写「编号(名字)」', async ()=>{
		const base = filled('伤官');
		const c = { ...base, statements: [{ ...base.statements[0], kind: 'implication' }] };
		const e = lockClaim(saveClaim({ title: '甲', claim: c }).entry.id).entry;
		saveClaimRun(e.id, { ...fullRun(e.claim, 'refuted'), statements: [{ id: 's1', kind: 'implication', verdict: 'refuted', support: 40, counterexamples: 1, counterexampleKeys: ['p1'] }], names: { p1: { name: '张三' } } });
		await render();
		const box = host.querySelector('.verify-cx input[type="checkbox"]');
		expect(box).toBeTruthy();
		click(box); await flush();
		click(btn(host.querySelector('.verify-cx'), /^排除所选1人…$/)); await flush(2);
		setText(document.getElementById('verify-ex-reason'), '出生时刻有两说'); await flush();
		click(btn(Array.from(document.querySelectorAll('.ant-modal')).find((m)=>/资料有误/.test(m.textContent)), /^排除$/)); await flush(2);
		const now = listClaims()[0];
		expect(now.claim.description).toBe('排除 p1:出生时刻有两说');
		expect(now.versions[0].reason).toBe('排除 p1(张三):出生时刻有两说');
	});
	test('导出提示按每次运行的标记分开写原因(不在这台电脑上的就写不在,不一概写读不出来)', async ()=>{
		const e = lockClaim(saveClaim({ title: '甲', claim: filled('伤官') }).entry.id).entry;
		const arr = JSON.parse(window.localStorage.getItem(VERIFY_CLAIMS_KEY));
		arr[0].lastRun = { ...fullRun(e.claim, 'holds'), names: {}, defExamples: [], detailsExternal: true };
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify(arr));
		const said = jest.spyOn(require('antd').message, 'success');
		await render();
		await openMore(/导出整条/);
		click(btn(document.querySelector('.ant-modal'), /^导出$/));
		const text = ()=>said.mock.calls.map((c)=>`${c[0]}`).join('\n');
		for(let k = 0; k < 40 && !/已导出整条断语/.test(text()); k += 1){ await wait(50); }
		const got = text();
		said.mockRestore();
		expect(saved.length).toBe(1);
		expect(got).toMatch(/1 次运行没带上逐例明细\(1 次不在这台电脑上\)/);
		expect(got).not.toMatch(/读不出来/);
	});
});
