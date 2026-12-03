// 验证页数据层与内核:只增不删(撤销不真删、恢复不丢备份里的版本)、导入的文件按类型收、凭据按计数复算、
// 内核的反方向与零例边界、命令行与软件同一份命题检查、排盘设置不记地点、回收站满了先说
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { saveClaim, lockClaim, saveClaimRun, removeClaim, listClaims, listTrash, restoreFromTrash, trashIfUntouched, swapCurrentWithVersion, versionKey,
	putDraft, getDraft, listDrafts, pruneDrafts, trashEvictionFor, claimFingerprint, normalizeClaimEntry, validClaimId, getSettingsSnapshot, migrateSettingsSeen,
	stripPersonal, subscribeClaims, VERIFY_CLAIMS_KEY, VERIFY_TRASH_KEY, VERIFY_DRAFTS_KEY, VERIFY_SETTINGS_KEY, TRASH_MAX } from '../verify/verifyStore';
import { mergeClaimEntries, acceptRestoredDraft } from '../verify/claimMerge';
import { mergeListRaw } from '../unifiedBackup';
import { draftFromQuote, claimShapeError, claimVerdictText, COND_NAME, RESULT_NAME } from '../verify/claimDraft';
import { certificateIntegrity } from '../verify/certMatch';
import { libraryStats } from '../../components/verify/VerifyList';
import { useEscapeClose } from '../useEscapeClose';
import * as K from '../../../headless/verifyKernel';

jest.mock('../ziweiCustomTablesPersist', ()=>({ mirrorZiweiCustomTable: jest.fn(()=>Promise.resolve(null)), restoreZiweiCustomTablesOnce: jest.fn(()=>Promise.resolve([])) }));

beforeEach(()=>window.localStorage.clear());
const filled = (word)=>{ const d = draftFromQuote({}); d.define = { [COND_NAME]: { technique: 'bazi', contains: word }, [RESULT_NAME]: { event: { type: '^Divorce$', flags: 'i' } } }; return d; };
let T = 1700000000000;
const run = (claim, verdict, extra)=>({ at: (T += 60000), mode: 'app', claimFp: claimFingerprint(claim), cases: 300, statements: [{ id: 's1', kind: 'association', verdict, params: { alpha: '0.01', alternative: 'greater' } }], cellStats: { bazi: { ok: 300, failed: 0 } }, ...(extra || {}) });
const get = (id)=>listClaims().find((x)=>x.id === id);

describe('🔴 撤销只增不删', ()=>{
	test('「新建」的撤销:之后锁定、跑出结论、改出新版再跑过 → 不自动撤,一条记录都不少', ()=>{
		const made = saveClaim({ claim: filled('伤官'), title: '新的断语' }).entry;
		let lk = lockClaim(made.id).entry; saveClaimRun(made.id, run(lk.claim, 'holds'));
		saveClaim({ ...get(made.id), claim: filled('七杀') }, { reason: '段名写偏了' });
		lk = lockClaim(made.id).entry; saveClaimRun(made.id, run(lk.claim, 'not_supported'));
		const before = JSON.stringify(get(made.id));
		expect(trashIfUntouched(made)).toMatchObject({ ok: false, touched: true });
		expect(JSON.stringify(get(made.id))).toBe(before);
		expect(listTrash().length).toBe(0);
	});
	test('「新建」后没动过:撤销 = 进回收站(可放回),不是永久删除', ()=>{
		const made = saveClaim({ claim: filled('伤官'), title: '新的断语' }).entry;
		expect(trashIfUntouched(made).ok).toBe(true);
		expect(get(made.id)).toBe(undefined);
		expect(listTrash().map((x)=>x.id)).toEqual([made.id]);
		expect(restoreFromTrash(made.id).ok).toBe(true);
		expect(get(made.id).title).toBe('新的断语');
	});
	test('「保存新版」的撤销:新版连同锁定、结果、运行记录收进留档标「已撤回」,上一版回到当前;跑到一半的结果挂得上;重做对调回来', ()=>{
		const e0 = saveClaim({ claim: filled('伤官'), title: '乙' }).entry;
		const l0 = lockClaim(e0.id).entry; saveClaimRun(e0.id, run(l0.claim, 'holds'));
		const prevKey = versionKey({ fp: l0.locked.fp, lockedAt: l0.locked.at });
		saveClaim({ ...get(e0.id), claim: filled('七杀') }, { reason: '改段名' });
		const l1 = lockClaim(e0.id).entry; saveClaimRun(e0.id, run(l1.claim, 'not_supported'));
		const v2fp = l1.locked.fp;
		const u = swapCurrentWithVersion(e0.id, prevKey, { withdrawn: true, reason: '撤销了「保存新版」,回到上一版', priorReason: '改段名' });
		expect(u.ok).toBe(true);
		const a = get(e0.id);
		expect([a.locked.fp, a.lastRun.statements[0].verdict]).toEqual([l0.locked.fp, 'holds']);
		const w = a.versions.find((v)=>v.fp === v2fp);
		expect(w).toMatchObject({ withdrawn: true, priorReason: '改段名' });
		expect([w.lastRun.statements[0].verdict, w.runLog.length]).toEqual(['not_supported', 1]);
		// 撤回之后,新版那次跑到一半的结果回来了:挂到已撤回的那份留档上
		const late = saveClaimRun(e0.id, run(l1.claim, 'holds'));
		expect(late).toMatchObject({ ok: true, toVersion: true });
		expect(get(e0.id).versions.find((v)=>v.fp === v2fp).runLog.length).toBe(2);
		// 重做:撤回的那一版对调回来,上一版重新留档(理由照当初写的)
		const r = swapCurrentWithVersion(e0.id, u.archivedKey, { reason: '改段名' });
		expect(r.ok).toBe(true);
		const b = get(e0.id);
		expect(b.locked.fp).toBe(v2fp);
		expect(b.versions.find((v)=>v.fp === l0.locked.fp)).toMatchObject({ reason: '改段名', sawResult: true });
		expect(b.versions.some((v)=>v.withdrawn)).toBe(false);
	});
});

describe('🔴 恢复备份:备份里本机没有的那一版整版留下;恢复两次与一次逐字相同', ()=>{
	test('本机没锁定(改过命题)、备份锁定并跑出显著支持:那一版连同结果收进留档(标恢复时带回)', ()=>{
		saveClaim({ id: 'vSAME', claim: filled('伤官'), title: '甲' });
		const common = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		const lk = lockClaim('vSAME').entry; saveClaimRun('vSAME', run(lk.claim, 'holds'));
		const backupB = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, common); saveClaim({ ...get('vSAME'), claim: filled('七杀') });
		expect(mergeListRaw(VERIFY_CLAIMS_KEY, backupB).status).toBe('ok');
		const m = get('vSAME');
		expect(m.claim.define[COND_NAME].contains).toBe('七杀');   // 本机为底
		const back = m.versions.find((v)=>v.fp === lk.locked.fp);
		expect(back).toMatchObject({ fromRestore: true, sawResult: true });
		expect(back.lastRun.statements[0].verdict).toBe('holds');
	});
	test('两边各自锁定了不同版本:备份那一版的显著支持留得下', ()=>{
		saveClaim({ id: 'vS2', claim: filled('伤官'), title: '乙' });
		const base = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		let lk = lockClaim('vS2').entry; saveClaimRun('vS2', run(lk.claim, 'holds')); const bk = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, base); saveClaim({ ...get('vS2'), claim: filled('正官') }); lk = lockClaim('vS2').entry; saveClaimRun('vS2', run(lk.claim, 'not_supported'));
		mergeListRaw(VERIFY_CLAIMS_KEY, bk);
		const m = get('vS2');
		expect(m.lastRun.statements[0].verdict).toBe('not_supported');
		expect(m.versions.some((v)=>v.lastRun && v.lastRun.statements[0].verdict === 'holds')).toBe(true);
	});
	test('备份里同一版较新的那次没跑完:本机能下结论的那次不被盖掉', ()=>{
		saveClaim({ id: 'vS3', claim: filled('伤官'), title: '丙' });
		const lk = lockClaim('vS3').entry; saveClaimRun('vS3', run(lk.claim, 'holds'));
		const arr = JSON.parse(window.localStorage.getItem(VERIFY_CLAIMS_KEY));
		arr[0].lastRun = { ...run(lk.claim, 'not_supported'), aborted: true };
		mergeListRaw(VERIFY_CLAIMS_KEY, JSON.stringify(arr));
		expect([get('vS3').lastRun.aborted, get('vS3').lastRun.statements[0].verdict]).toEqual([false, 'holds']);
	});
	test('恢复两次 = 恢复一次(逐字相同)', ()=>{
		saveClaim({ id: 'vS4', claim: filled('伤官'), title: '丁' }); let lk = lockClaim('vS4').entry; saveClaimRun('vS4', run(lk.claim, 'holds'));
		saveClaim({ ...get('vS4'), claim: filled('七杀') }, { reason: 'r' }); lk = lockClaim('vS4').entry; saveClaimRun('vS4', run(lk.claim, 'holds'));
		const bk = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify([{ ...JSON.parse(bk)[0], claim: filled('正官'), locked: null, lastRun: null, runLog: [], versions: [] }]));
		mergeListRaw(VERIFY_CLAIMS_KEY, bk); const once = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		mergeListRaw(VERIFY_CLAIMS_KEY, bk); const twice = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		expect(twice).toBe(once);
		expect(get('vS4').versions.length).toBe(2);
	});
	test('坏形状的备份:不崩、坏的版本与运行记录收不进来', ()=>{
		saveClaim({ id: 'vS5', claim: filled('伤官'), title: '戊' }); const lk = lockClaim('vS5').entry; saveClaimRun('vS5', run(lk.claim, 'holds'));
		const bad = JSON.parse(window.localStorage.getItem(VERIFY_CLAIMS_KEY));
		bad[0].versions = 'oops'; bad[0].runLog = [null, { at: 'x' }, 5]; bad[0].lastRun = 'str';
		bad.push({ id: 7 }, null, 'x', { id: 'vNew', claim: { statements: 'zz' }, versions: [{ fp: 123, claim: {}, lastRun: { statements: [{ verdict: { evil: 1 }, kind: 'association' }] } }] });
		expect(mergeListRaw(VERIFY_CLAIMS_KEY, JSON.stringify(bad)).status).toBe('ok');
		const v = get('vNew');
		expect(v.versions).toEqual([]);
		expect(get('vS5').lastRun.statements[0].verdict).toBe('holds');
	});
	test('早先存在断语里的排盘设置:两边并起来', ()=>{
		const m = mergeClaimEntries({ id: 'a', claim: {}, settingsSeen: { f1: { x: 1 } } }, { id: 'a', claim: {}, settingsSeen: { f2: { x: 2 } } });
		expect(Object.keys(m.settingsSeen).sort()).toEqual(['f1', 'f2']);
	});
});

describe('🔴 导入的东西按类型收', ()=>{
	test('恶意的整条断语:坏裁决、坏指纹、坏参数都收不进;列表的说法照样是一句话', ()=>{
		const r = saveClaim({ id: 'vEvil', title: '恶意', claim: { statements: 'not-an-array' }, locked: { fp: 'abc', at: 1 },
			lastRun: { at: 1, mode: 'app', statements: [{ id: 's1', kind: 'association', verdict: { toString: 1 }, params: { alpha: { x: 1 } } }], cellStats: {} },
			versions: [{ fp: 42, claim: {}, lastRun: { statements: [{ verdict: ['x'] }] } }], __keepVersions: true });
		expect(r.ok).toBe(true);
		const e = get('vEvil');
		expect(typeof claimVerdictText(e)).toBe('string');
		expect(e.lastRun.statements).toEqual([]);
		expect(e.versions).toEqual([]);
		expect(claimShapeError(e.claim)).not.toBe('');
	});
	test('编号:太长的、不是字母数字的不收(不会截成别人的编号盖掉那一条)', ()=>{
		const victim = 'v' + 'a'.repeat(63);
		expect(validClaimId(victim)).toBe(true);
		expect(validClaimId(`${victim}XYZ`)).toBe(false);
		expect(validClaimId(123)).toBe(false);
		expect(normalizeClaimEntry({ id: `${victim}XYZ`, claim: filled('x') })).toBe(null);
		expect(saveClaim({ id: 123, claim: {}, __keepVersions: true })).toMatchObject({ ok: false, invalid: true });
	});
	test('凭据里有无穷大 / 嵌套过深:报一句,不抛错', ()=>{
		const c1 = JSON.parse('{"format":"horosa-verify-certificate/1","claim":{"x":1e999},"fingerprints":{"claim":"a"},"statements":[]}');
		expect(certificateIntegrity(c1)).toMatch(/算不了指纹/);
		let deep = '0'; for(let i = 0; i < 20000; i += 1){ deep = `[${deep}]`; }
		const c2 = JSON.parse(`{"format":"horosa-verify-certificate/1","claim":{"x":${deep}},"fingerprints":{"claim":"a"},"statements":[]}`);
		expect(()=>certificateIntegrity(c2)).not.toThrow();
		expect(certificateIntegrity(c2)).not.toBe('');
	});
	test('同一份凭据导入两次只记一次', ()=>{
		const e = saveClaim({ claim: filled('伤官'), title: '甲' }).entry;
		const lk = lockClaim(e.id).entry;
		const cert = { ...run(lk.claim, 'holds'), mode: 'certificate', certificate: { fingerprints: { statements: 'S', cases: 'C' } } };
		expect(saveClaimRun(e.id, cert).ok).toBe(true);
		expect(saveClaimRun(e.id, { ...cert, at: cert.at + 5 })).toMatchObject({ ok: true, duplicate: true });
		expect(get(e.id).runLog.length).toBe(1);
	});
	test('导入凭据时才锁:锁定记录写明', ()=>{
		const e = saveClaim({ claim: filled('伤官'), title: '甲' }).entry;
		expect(lockClaim(e.id, { viaCertificate: true }).entry.locked.viaCertificate).toBe(true);
	});
});

describe('命令行与软件:同一份命题检查', ()=>{
	const V = require('../../../headless/verify.js');
	const base = ()=>{ const d = filled('伤官'); delete d.title; return d; };
	const variants = {
		'clock 多一个键': (d)=>{ d.clock.foo = 1; },
		'clock.tz 写错': (d)=>{ d.clock.tz = 'Mars/Olympus'; },
		'options 给了没用到的技法': (d)=>{ d.options = { ziwei: { a: 1 } }; },
		'options 值不是对象': (d)=>{ d.options = { bazi: 'x' }; },
		'sections 形状不对': (d)=>{ d.sections = { bazi: [] }; },
		'techniques 不是数组': (d)=>{ d.techniques = 'bazi'; },
		'cases.celebrities 与 file 都写': (d)=>{ d.cases.file = 'a.csv'; },
		'clock.now 写不成时刻': (d)=>{ d.clock.now = '明天中午'; },
	};
	test.each(Object.keys(variants))('%s:软件与命令行都不收,说同一句', (name)=>{
		const d = base(); variants[name](d);
		const app = claimShapeError(d);
		let cli = ''; try{ V.loadClaim(JSON.parse(JSON.stringify(d)), '/tmp'); }catch(e){ cli = e.message; }
		expect(app).not.toBe('');
		expect(cli).toBe(app);
	});
	test('写对的:两边都收', ()=>{
		const d = base();
		expect(claimShapeError(d)).toBe('');
		expect(()=>V.loadClaim(JSON.parse(JSON.stringify(d)), '/tmp')).not.toThrow();
	});
	test('整份裁决的说法与软件一致(「是否全都」的支持只说未见反例)', ()=>{
		expect(V.totalVerdictZh([{ kind: 'implication', verdict: 'holds' }], 'holds')).toBe('全部命题未见反例');
		expect(V.totalVerdictZh([{ kind: 'association', verdict: 'holds' }], 'holds')).toBe('全部命题显著支持');
		expect(V.totalVerdictZh([{ kind: 'implication', verdict: 'holds' }, { kind: 'rate', verdict: 'holds' }], 'holds')).toMatch(/^全部命题通过/);
		expect(V.totalVerdictZh([{ kind: 'implication', verdict: 'refuted' }, { kind: 'rate', verdict: 'holds' }], 'refuted')).toBe('有命题没通过(有反例 1 条)');
	});
});

describe('内核:反方向的强证据、零例的边界(结果会变)', ()=>{
	const judge = (cells, alt, extra)=>{
		const c = K.compileClaim({ define: { F: { field: 'f', eq: '1' }, L: { field: 'l', eq: '1' } }, statements: [{ id: 's1', kind: 'association', feature: 'F', label: 'L', alternative: alt || 'greater', alpha: '0.01', ...(extra || {}) }] });
		const cs = []; cells.forEach(([f, l, n])=>{ for(let i = 0; i < n; i += 1){ cs.push({ key: `k${cs.length}`, fields: { f: `${f}`, l: `${l}` } }); } });
		cs.forEach((x)=>K.prepareCase(c, x));
		return K.evaluateClaim(c, cs)[0];
	};
	test('🔴 「更常见」而有条件的 0/100、4/100 对没条件的 50/200:看不出关系(不是「还判不了」)', ()=>{
		expect(judge([[1, 0, 100], [0, 1, 50], [0, 0, 150]]).verdict).toBe('not_supported');
		expect(judge([[1, 1, 4], [1, 0, 96], [0, 1, 50], [0, 0, 150]]).verdict).toBe('not_supported');
		// 方向对、只是有条件且是的太少:照旧还判不了
		expect(judge([[1, 1, 3], [1, 0, 7], [0, 1, 5], [0, 0, 285]]).verdict).toBe('insufficient');
	});
	test('🔴 一个满足前件的人都没有 / 一个判得出的人都没有:还判不了(哪怕写了 minSupport 0 / minCases 0)', ()=>{
		const c = K.compileClaim({ define: { A: { field: 'x', eq: 'never' }, B: { field: 'y', eq: '1' } }, statements: [{ id: 's1', kind: 'implication', if: 'A', then: 'B', minSupport: 0 }, { id: 's2', kind: 'rate', where: 'A', feature: 'A', p0: '1/2', minCases: 0 }] });
		const cs = [{ key: 'a', fields: { x: '1', y: '0' } }, { key: 'b', fields: { x: '2', y: '0' } }]; cs.forEach((x)=>K.prepareCase(c, x));
		expect(K.evaluateClaim(c, cs).map((x)=>x.verdict)).toEqual(['insufficient', 'insufficient']);
	});
	test('凭据复算与内核同一段代码:内核算出的判定层复算一致', ()=>{
		const st = judge([[1, 1, 30], [1, 0, 10], [0, 1, 5], [0, 0, 35]]);
		expect(K.recheckStatements([st], 'bonferroni')).toEqual([]);
	});
});

describe('回收站与待定新版', ()=>{
	test('🔴 放回时库里已有同一条(恢复备份带回来的较早那份):两份并起来,回收站里那份的新版与结论不丢', ()=>{
		saveClaim({ id: 'vT', claim: filled('伤官'), title: '甲' }); let lk = lockClaim('vT').entry; saveClaimRun('vT', run(lk.claim, 'holds'));
		const backup = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		saveClaim({ ...get('vT'), claim: filled('七杀') }, { reason: '改' }); lk = lockClaim('vT').entry; saveClaimRun('vT', run(lk.claim, 'not_supported'));
		removeClaim('vT');
		mergeListRaw(VERIFY_CLAIMS_KEY, backup);
		const r = restoreFromTrash('vT');
		expect(r).toMatchObject({ ok: true, merged: true });
		const e = get('vT');
		const all = [e.lastRun].concat(e.versions.map((v)=>v.lastRun)).filter(Boolean).map((x)=>x.statements[0].verdict);
		expect(all).toEqual(expect.arrayContaining(['holds', 'not_supported']));
		expect(listTrash().length).toBe(0);
	});
	test('🔴 删除不清待定新版(放回后接着改);永久删除才清', ()=>{
		saveClaim({ id: 'vD', claim: filled('伤官'), title: '乙' }); const lk = lockClaim('vD').entry;
		putDraft('vD', filled('正官'), lk.locked.fp);
		removeClaim('vD');
		expect(getDraft('vD')).not.toBe(null);
		restoreFromTrash('vD');
		expect(getDraft('vD').claim.define[COND_NAME].contains).toBe('正官');
		expect(removeClaim('vD', { permanent: true }).ok).toBe(true);
		expect(getDraft('vD')).toBe(null);
		expect(listTrash().length).toBe(0);
	});
	test('🔴 恢复备份带回的待定新版:断语已不锁定、或基于的不是本机现在锁定的那一版 → 不收;没锁定的断语的草稿清掉', ()=>{
		saveClaim({ id: 'vU', claim: filled('伤官'), title: '丙' }); const lk = lockClaim('vU').entry; putDraft('vU', filled('劫财'), lk.locked.fp);
		const bkDrafts = window.localStorage.getItem(VERIFY_DRAFTS_KEY);
		saveClaim({ ...get('vU'), claim: filled('食神') }); putDraft('vU', null);
		mergeListRaw(VERIFY_DRAFTS_KEY, bkDrafts);
		expect(getDraft('vU')).toBe(null);
		expect(acceptRestoredDraft({ id: 'vNone', claim: {}, baseFp: 'x' })).toBe(true);   // 本机没有这条:随同一个备份回来
		// 别处留下的、没锁定那条的草稿:pruneDrafts 清掉
		window.localStorage.setItem(VERIFY_DRAFTS_KEY, JSON.stringify([{ id: 'vU', claim: filled('x'), baseFp: 'b', at: 1 }]));
		expect(pruneDrafts().dropped).toBe(1);
	});
	test('🔴 回收站满了:先说会挤掉哪一条;挤掉的那条的待定新版一起清', ()=>{
		for(let i = 0; i < TRASH_MAX; i += 1){ saveClaim({ id: `vX${i}`, claim: filled(`${i}`), title: `t${i}` }); removeClaim(`vX${i}`); }
		window.localStorage.setItem(VERIFY_DRAFTS_KEY, JSON.stringify([{ id: 'vX0', claim: filled('x'), baseFp: 'b', at: 1 }]));
		saveClaim({ id: 'vLast', claim: filled('last'), title: '最后' });
		expect(trashEvictionFor('vLast').id).toBe('vX0');
		const r = removeClaim('vLast');
		expect(r.evicted.id).toBe('vX0');
		expect(listTrash().some((x)=>x.id === 'vX0')).toBe(false);
		expect(listDrafts().length).toBe(0);
	});
	test('回收站写不进:不删(回 trash: false),可以改成永久删除', ()=>{
		saveClaim({ id: 'vQ', claim: filled('伤官'), title: '甲' });
		const real = Storage.prototype.setItem;
		const spy2 = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function(k, v){ if(k === VERIFY_TRASH_KEY){ throw new Error('quota'); } return real.call(this, k, v); });
		const r = removeClaim('vQ');
		expect(r).toMatchObject({ ok: false, trash: false });
		expect(get('vQ')).toBeTruthy();
		expect(removeClaim('vQ', { permanent: true }).ok).toBe(true);
		spy2.mockRestore();
		expect(get('vQ')).toBe(undefined);
	});
	test('「不完整的不盖完整的」那条路写不进时照实回 ok: false', ()=>{
		const e = saveClaim({ claim: filled('伤官'), title: '甲' }).entry; const lk = lockClaim(e.id).entry;
		saveClaimRun(e.id, run(lk.claim, 'holds'));
		const real = Storage.prototype.setItem;
		const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function(k, v){ if(k === VERIFY_CLAIMS_KEY){ throw new Error('quota'); } return real.call(this, k, v); });
		const r = saveClaimRun(e.id, { ...run(lk.claim, 'not_supported'), aborted: true });
		spy.mockRestore();
		expect(r).toMatchObject({ ok: false, kept: true });
	});
	test('锁着却被别处改过的命题,留档那一版带走它的结果与运行记录,新版从零记', ()=>{
		const e = saveClaim({ claim: filled('伤官'), title: '甲' }).entry; const lk = lockClaim(e.id).entry;
		saveClaimRun(e.id, run(lk.claim, 'holds'));
		const arr = JSON.parse(window.localStorage.getItem(VERIFY_CLAIMS_KEY)); arr[0].claim = filled('被改了'); window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify(arr));
		const r = lockClaim(e.id).entry;
		expect(r.runLog).toEqual([]);
		expect(r.versions[0]).toMatchObject({ tampered: true, sawResult: true });
		expect(r.versions[0].runLog.length).toBe(1);
	});
	test('待定新版、回收站在别的窗口改了也通知;写待定新版发事件', ()=>{
		const fn = jest.fn();
		const off = subscribeClaims(fn);
		window.dispatchEvent(new window.StorageEvent('storage', { key: VERIFY_DRAFTS_KEY }));
		window.dispatchEvent(new window.StorageEvent('storage', { key: VERIFY_TRASH_KEY }));
		putDraft('vA', filled('x'), 'b');
		off();
		expect(fn).toHaveBeenCalledTimes(3);
	});
});

describe('排盘设置与库的读写', ()=>{
	test('🔴 设置按指纹只存一份、不带地点与经纬度;断语里不再记设置', ()=>{
		const e = saveClaim({ claim: filled('伤官'), title: '甲' }).entry; const lk = lockClaim(e.id).entry;
		const settings = { 'chart.hsys': 3, 'chart.place': '上海市', 'chart.gpsLat': 31.2, 'chart.gpsLon': 121.4, 'mount.bazi.x': true };
		for(let i = 0; i < 5; i += 1){ saveClaimRun(e.id, { ...run(lk.claim, 'holds'), settingsFp: 'FP1', settings }); }
		expect(get(e.id).settingsSeen).toBe(undefined);
		expect(Object.keys(JSON.parse(window.localStorage.getItem(VERIFY_SETTINGS_KEY)))).toEqual(['FP1']);
		expect(getSettingsSnapshot('FP1')).toEqual({ 'chart.hsys': 3, 'mount.bazi.x': true });
	});
	test('早先记在断语里的设置:搬到统一的那一把(去掉地点),断语里删掉', ()=>{
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify([{ id: 'vM', claim: filled('x'), title: '甲', settingsSeen: { OLD: { 'chart.hsys': 0, 'chart.place': '北京' } }, updatedAt: 1 }]));
		expect(migrateSettingsSeen().moved).toBe(1);
		expect(getSettingsSnapshot('OLD')).toEqual({ 'chart.hsys': 0 });
		expect(JSON.parse(window.localStorage.getItem(VERIFY_CLAIMS_KEY))[0].settingsSeen).toBe(undefined);
	});
	test('读库按原串缓存:原串没变就不再解析(读到的是冻结的同一份)', ()=>{
		saveClaim({ claim: filled('x'), title: '甲' });
		const a = listClaims()[0]; const b = listClaims()[0];
		expect(a).toBe(b);
		expect(Object.isFrozen(a)).toBe(true);
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify([{ ...a, title: '别处改了' }]));
		expect(listClaims()[0].title).toBe('别处改了');
	});
	test('🔴 没跑全的一次(命题要的人超过一次能跑的)存下来仍是「未跑完」,不当结论', ()=>{
		const e = saveClaim({ claim: filled('x'), title: '甲' }).entry; const lk = lockClaim(e.id).entry;
		saveClaimRun(e.id, { ...run(lk.claim, 'holds'), capped: { want: 'all', ran: 2000 } });
		expect(claimVerdictText(get(e.id))).toBe('未跑完 · 不作结论');
	});
	test('整条导出去掉人名:反例与「看几例」的名字去掉,编号留着', ()=>{
		const e = saveClaim({ claim: filled('x'), title: '甲' }).entry; const lk = lockClaim(e.id).entry;
		saveClaimRun(e.id, { ...run(lk.claim, 'holds'), names: { p1: { name: '张三', birth: '1990-01-01' } }, defExamples: [{ name: '条件', yes: [{ key: 'p1', name: '张三' }], no: [], unknown: [] }] });
		const out = stripPersonal(get(e.id));
		expect(out.lastRun.names).toEqual({});
		expect(out.lastRun.defExamples[0].yes).toEqual([{ key: 'p1', name: '' }]);
		expect(JSON.stringify(out)).not.toMatch(/张三|1990-01-01/);
	});
});

describe('库级多重比较', ()=>{
	test('🔴 每条带检验的命题都算;回收站里的也算(标出几次);门槛用校正后的', ()=>{
		const r = (sts)=>({ at: 1, mode: 'app', cases: 300, statements: sts });
		const st = (v, th)=>({ kind: 'association', verdict: v, threshold: th, params: { alpha: '0.01' } });
		const s = libraryStats([{ lastRun: r([st('holds', '5.0e-3'), st('not_supported', '5.0e-3'), { kind: 'implication', verdict: 'holds' }]), versions: [] }],
			[{ entry: { lastRun: r([st('not_supported', '1.0e-2')]), versions: [] } }]);
		expect(s).toEqual({ tested: 3, holds: 1, expected: 0.02, fromVersions: 0, fromTrash: 1 });
	});
});

describe('Esc:渲染在页面之外的浮层', ()=>{
	test('根节点用取值函数给 —— 所在页面藏起时取不到,Esc 不交给它', ()=>{
		const closed = [];
		function Layer({ hidden }){ const box = React.useRef(null); const ref = React.useMemo(()=>({ get current(){ return hidden.v ? null : box.current; } }), []); useEscapeClose(()=>closed.push(1), true, ref); return <div ref={box}>浮层</div>; }
		const hidden = { v: true };
		const host = document.createElement('div'); document.body.appendChild(host);
		act(()=>{ ReactDOM.render(<Layer hidden={hidden} />, host); });
		host.firstChild.getClientRects = ()=>[{ width: 1 }];
		act(()=>{ window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
		expect(closed).toEqual([]);
		hidden.v = false;
		act(()=>{ window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
		expect(closed).toEqual([1]);
		act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove();
	});
});
