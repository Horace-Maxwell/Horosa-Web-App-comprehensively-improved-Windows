// 验证页断语库的数据安全:回收站同一条两份并起来(不整份顶掉)、去掉人名的导出连排除记录里的名字一起去掉、
// 断语库那把键坏了时不清待定新版、导出时没带明细的运行按原因分开数、导入的运行带来源标记。
import { saveClaim, lockClaim, saveClaimRun, removeClaim, replaceClaim, listClaims, listTrash, putDraft, listDrafts, pruneDrafts, claimFingerprint, normalizeClaimEntry, normRun,
	stripPersonal, runsWithoutDetailsByReason, claimSourceMineBooks, madeIsUntouched, getDraft, VERIFY_CLAIMS_KEY, VERIFY_TRASH_KEY, TRASH_MAX } from '../verify/verifyStore';
import { draftFromQuote, withExcludedMany, excludedWhoText, excludeLine, stripExcludedNames, anonymizeText, UNPARSED_WHO, COND_NAME, RESULT_NAME } from '../verify/claimDraft';
import { mergeClaimEntries, mergeGain } from '../verify/claimMerge';

beforeEach(()=>window.localStorage.clear());
const filled = (word)=>{ const d = draftFromQuote({}); d.define = { [COND_NAME]: { technique: 'bazi', contains: word }, [RESULT_NAME]: { event: { type: '^Divorce$', flags: 'i' } } }; return d; };
let T = 1700000000000;
const run = (claim, verdict, extra)=>({ at: (T += 60000), mode: 'app', claimFp: claimFingerprint(claim), cases: 300, statements: [{ id: 's1', kind: 'association', verdict, params: { alpha: '0.01', alternative: 'greater' } }], cellStats: { bazi: { ok: 300, failed: 0 } }, ...(extra || {}) });
const get = (id)=>listClaims().find((x)=>x.id === id);
const lockedRun = (title, word, verdict)=>{ const e = saveClaim({ claim: filled(word), title }).entry; const lk = lockClaim(e.id).entry; saveClaimRun(e.id, run(lk.claim, verdict)); return get(e.id); };

describe('回收站同一条:两份并起来', ()=>{
	test('🔴 回收站里已有同一条(早先那份带着别的旧版与运行记录):再删一次,两份的留档与运行记录都在', ()=>{
		const e = lockedRun('甲', '伤官', 'holds');
		// 回收站里放一份早先的:同一个 id,当前版是另一版、跑过一次
		const older = { ...e, claim: filled('七杀'), locked: { fp: claimFingerprint(filled('七杀')), at: 1 }, versions: [], lastRun: run(filled('七杀'), 'refuted'), runLog: [] };
		older.runLog = [{ at: older.lastRun.at, mode: 'app', cases: 300, partial: false, verdicts: ['refuted'], settingsFp: '' }];
		window.localStorage.setItem(VERIFY_TRASH_KEY, JSON.stringify([{ id: e.id, deletedAt: 5, entry: older }]));
		expect(listTrash()[0].entry.claim.define[COND_NAME].contains).toBe('七杀');
		expect(removeClaim(e.id).ok).toBe(true);
		const t = listTrash();
		expect(t).toHaveLength(1);
		const kept = t[0].entry;
		expect(kept.claim.define[COND_NAME].contains).toBe('伤官');                     // 最近删的这份为底
		expect(kept.versions.some((v)=>v.claim.define[COND_NAME].contains === '七杀')).toBe(true);   // 早先那份收进留档,没被顶掉
		const v = kept.versions.find((x)=>x.claim.define[COND_NAME].contains === '七杀');
		expect(v.lastRun.statements[0].verdict).toBe('refuted');
		expect(v.runLog).toHaveLength(1);
		expect(kept.lastRun.statements[0].verdict).toBe('holds');
	});
	test('🔴 删除时断语库那一下写不进:回收站按删之前原样写回(早先那份同一条不丢),库里这条照旧在', ()=>{
		const e = lockedRun('甲', '伤官', 'holds');
		const older = { ...e, claim: filled('七杀'), locked: { fp: claimFingerprint(filled('七杀')), at: 1 }, versions: [], lastRun: run(filled('七杀'), 'refuted'), runLog: [] };
		const before = JSON.stringify([{ id: e.id, deletedAt: 5, entry: older }]);
		window.localStorage.setItem(VERIFY_TRASH_KEY, before);
		const orig = Storage.prototype.setItem;
		const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function(k, v){ if(k === VERIFY_CLAIMS_KEY){ throw new Error('写不进'); } return orig.call(this, k, v); });
		let r;
		try{ r = removeClaim(e.id); }finally{ spy.mockRestore(); }
		expect(r.ok).toBe(false);
		expect(get(e.id)).toBeTruthy();
		expect(window.localStorage.getItem(VERIFY_TRASH_KEY)).toBe(before);
		expect(listTrash()[0].entry.claim.define[COND_NAME].contains).toBe('七杀');
	});
});

describe('去掉人名的导出:排除记录里的名字一起去掉', ()=>{
	test('写法单源:编号(名字),名字缺或与编号相同只写编号', ()=>{
		expect(excludedWhoText(['c1', 'c2', 'c3'], (k)=>({ c1: '张三', c3: 'c3' }[k] || ''))).toBe('c1(张三)、c2、c3');
		expect(excludeLine('c1', ' 资料有误 ')).toBe('排除 c1:资料有误');
	});
	test('🔴 新写法:括号里的名字整段去掉(名字里带「、」「:」括号也不漏半截);这一步理由不动(理由里的人名由 anonymizeText 另换)', ()=>{
		const keys = new Set(['c1', 'c2', 'c3', 'c9']);
		expect(stripExcludedNames('排除 c1(张三)、c2(Smith: J、K)、c3:时刻有两说(见某书)', new Map(), keys)).toBe('排除 c1、c2、c3:时刻有两说(见某书)');
		expect(stripExcludedNames('别的说明\n排除 c9(李四):出生地有误', new Map(), keys)).toBe('别的说明\n排除 c9:出生地有误');
		expect(stripExcludedNames('不是排除记录 排除 c1(张三):x', new Map(), keys)).toBe('不是排除记录 排除 c1(张三):x');
		// 名字里括号没配对:按记下的名字整段认,不吞掉后面的理由、也不原样漏出
		expect(stripExcludedNames('排除 c1(王(五):时间不准', new Map([['王(五', 'c1']]), keys)).toBe('排除 c1:时间不准');
	});
	test('🔴 早先只写名字的理由:按记下的人名换回编号,认不出的写「某例」;本来就是编号的不动', ()=>{
		expect(stripExcludedNames('排除 张三、c2、王五:资料有误', new Map([['张三', 'c1']]), new Set(['c2']))).toBe('排除 c1、c2、某例:资料有误');
	});
	test('🔴 早先只写名字、名字本身带括号或冒号:逐项判断,一个字都不漏', ()=>{
		const none = new Map();
		const keys = new Set(['c1', 'c2']);
		// 名字带括号:不当成「编号(名字)」
		expect(stripExcludedNames('排除 王五(客户):时间不准', none, keys)).toBe('排除 某例:时间不准');
		expect(stripExcludedNames('排除 王五(客户):时间不准', new Map([['王五(客户)', 'c5']]), keys)).toBe('排除 c5:时间不准');
		// 一行里新旧写法混着:每项各判各的
		expect(stripExcludedNames('排除 张三、李四(小名):资料有误', none, keys)).toBe('排除 某例、某例:资料有误');
		expect(stripExcludedNames('排除 张三、李四(小名)、c2(赵六):资料有误', new Map([['张三', 'c1']]), keys)).toBe('排除 c1、某例、c2:资料有误');
		// 名字里带冒号:按记下的名字整段认,不把后半截当理由
		expect(stripExcludedNames('排除 Smith: J:资料有误', new Map([['Smith: J', 'c7']]), keys)).toBe('排除 c7:资料有误');
		expect(stripExcludedNames('排除 c2、Smith: J、张三丰:资料有误', new Map([['Smith: J', 'c7'], ['张三', 'c1']]), keys)).toBe('排除 c2、c7、某例:资料有误');
		// 已经去过名的再去一遍:逐字不变
		const once = stripExcludedNames('排除 王五(客户)、c1(张三):x', none, keys);
		expect(stripExcludedNames(once, none, keys)).toBe(once);
	});
	test('🔴 整条去人名:当前命题与旧版留档的说明、理由、早先理由都只剩编号;没有名字的说明逐字不变(命题指纹不受影响)', ()=>{
		const e = lockedRun('甲', '伤官', 'refuted');
		const names = { c1: { name: '张三' }, c2: { name: '李四' } };
		const legacy = { ...filled('伤官'), description: '排除 c1(张三):出生时刻有两说' };
		const entry = normalizeClaimEntry({ ...e, claim: withExcludedMany(filled('伤官'), ['c2'], '资料有误'),
			lastRun: { ...e.lastRun, names },
			versions: [{ fp: 'f1', lockedAt: 1, claim: legacy, lastRun: { ...e.lastRun, names }, runLog: [], retiredAt: 2, reason: '排除 张三:出生时刻有两说', priorReason: '排除 c2(李四):x' }] });
		const out = stripPersonal(entry);
		const text = JSON.stringify(out);
		expect(text).not.toContain('张三');
		expect(text).not.toContain('李四');
		expect(out.versions[0].claim.description).toBe('排除 c1:出生时刻有两说');
		expect(out.versions[0].reason).toBe('排除 c1:出生时刻有两说');
		expect(out.versions[0].priorReason).toBe('排除 c2:x');
		expect(out.claim.description).toBe(entry.claim.description);   // 排除时只写了编号:原样
		expect(claimFingerprint(out.claim)).toBe(claimFingerprint(entry.claim));
		expect(out.locked).toEqual(entry.locked);                         // 去名没动命题:锁照原样(不标去掉了人名)
	});
	// 早先把名字写进了已锁定命题说明的一条:当前版与一份旧版留档都是这样,各跑过一次(运行与凭据摘要记的是去名前的指纹)
	const legacyEntry = ()=>{
		const e = lockedRun('甲', '伤官', 'refuted');
		const legacyClaim = { ...e.claim, description: '排除 c1(张三):出生时刻有两说' };
		const fp0 = claimFingerprint(legacyClaim);
		const oldClaim = { ...filled('七杀'), description: '排除 李四:资料有误' };
		const fpOld0 = claimFingerprint(oldClaim);
		const names = { c1: { name: '张三' }, c2: { name: '李四' } };
		const entry = normalizeClaimEntry({ ...e, claim: legacyClaim, locked: { fp: fp0, at: 123 },
			lastRun: { ...e.lastRun, claimFp: fp0, names, mode: 'certificate', certificate: { fingerprints: { claim: fp0, cases: 'k1', statements: 's1' } } },
			runLog: [{ at: e.lastRun.at, mode: 'certificate', cases: 300, partial: false, verdicts: ['refuted'], settingsFp: '' }],
			versions: [{ fp: fpOld0, lockedAt: 77, claim: oldClaim, lastRun: { ...run(oldClaim, 'holds'), names }, runLog: [], retiredAt: 100, reason: '换了条件' }] });
		return { entry, fp0, fpOld0 };
	};
	test('🔴 早先把名字写进了已锁定命题的说明:去名后锁的指纹、跑这一版的运行与凭据摘要里的命题指纹一并换成去名后的,只标 anonymized,文件里不留去名前的指纹', ()=>{
		const { entry, fp0, fpOld0 } = legacyEntry();
		const out = stripPersonal(entry);
		const text = JSON.stringify(out);
		expect(text).not.toContain('张三');
		expect(text).not.toContain('李四');
		expect(text).not.toContain(fp0);                                  // 带名字命题的 SHA-256 一处都不留
		expect(text).not.toContain(fpOld0);
		expect(text).not.toContain('anonymizedFrom');
		const fp1 = claimFingerprint(out.claim);
		expect(out.locked).toEqual({ fp: fp1, at: 123, anonymized: true });   // 锁定时刻不变
		expect(out.lastRun.claimFp).toBe(fp1);                              // 运行跟着换
		expect(out.lastRun.certificate.fingerprints).toEqual({ cases: 'k1', statements: 's1' });   // 凭据摘要里的命题指纹去掉,判定与命例指纹照留
		const v = out.versions[0];
		expect(v.claim.description).toBe('排除 c2:资料有误');
		expect(v.fp).toBe(claimFingerprint(v.claim));
		expect(v.anonymized).toBe(true);
		expect(v.lockedAt).toBe(77);
		expect(v.lastRun.claimFp).toBe(v.fp);
		// 规整后标记照留,旧文件里的 anonymizedFrom 不收
		const n = normalizeClaimEntry(out);
		expect(n.locked.anonymized).toBe(true);
		expect(n.versions[0].anonymized).toBe(true);
		expect(normalizeClaimEntry({ ...entry, locked: { ...entry.locked, anonymizedFrom: 'x' }, versions: [{ ...entry.versions[0], anonymizedFrom: 'y' }] })).not.toHaveProperty('locked.anonymizedFrom');
		expect(normalizeClaimEntry({ ...entry, versions: [{ ...entry.versions[0], anonymizedFrom: 'y' }] }).versions[0]).not.toHaveProperty('anonymizedFrom');
	});
	test('🔴 对方导入去名的那份:结果不算「命题改过了」;再锁定不算「锁定后被改过」;不完整的运行不盖完整的', ()=>{
		const { entry } = legacyEntry();
		const out = stripPersonal(entry);
		window.localStorage.clear();
		const imported = replaceClaim(out).entry;
		expect(imported.locked.anonymized).toBe(true);
		expect(imported.lastRun.claimFp).toBe(claimFingerprint(imported.claim));   // 验证页的「命题改过了」判据(运行记的指纹 ≠ 当前命题的)不成立
		const relocked = lockClaim(imported.id).entry;
		expect(relocked.locked.fp).toBe(out.locked.fp);
		expect((relocked.versions || []).some((v)=>v.tampered)).toBe(false);
		// 对方这边再试跑一次(不完整):不盖掉带过来的那次完整结果
		const partial = { ...run(imported.claim, 'holds'), trial: true };
		const r = saveClaimRun(imported.id, partial);
		expect(r.kept).toBe(true);
		expect(get(imported.id).lastRun.statements[0].verdict).toBe('refuted');
	});
	test('🔴 带回本机并入:本机按同一办法去一遍名再比,认同一版 —— 不收成「恢复时带回」的假旧版、版本数不变、结论计数不多算;带回的运行换回本机的指纹', ()=>{
		const { entry, fp0, fpOld0 } = legacyEntry();
		const out = stripPersonal(entry);
		// 那边又跑了一次当前版、一次旧版(都按去名后的指纹记)
		const there = { ...out, lastRun: { ...run(out.claim, 'holds'), at: 1800000000000 }, runLog: [{ at: 1800000000000, mode: 'app', cases: 300, partial: false, verdicts: ['holds'], settingsFp: '' }].concat(out.runLog),
			versions: [{ ...out.versions[0], lastRun: { ...run(out.versions[0].claim, 'refuted'), at: 1800000001000 }, runLog: [{ at: 1800000001000, mode: 'app', cases: 300, partial: false, verdicts: ['refuted'], settingsFp: '' }] }] };
		const merged = normalizeClaimEntry(mergeClaimEntries(entry, normalizeClaimEntry(there)));
		expect(merged.versions).toHaveLength(entry.versions.length);
		expect(merged.versions.some((v)=>v.fromRestore)).toBe(false);
		expect(merged.versions.filter((v)=>v.sawResult).length).toBe(entry.versions.filter((v)=>v.sawResult).length);
		expect(merged.locked).toEqual(entry.locked);                         // 本机这条为底:锁照本机(带名字的那份命题、它的指纹)
		expect(merged.claim).toEqual(entry.claim);
		expect(merged.runLog.map((x)=>x.at)).toContain(1800000000000);       // 两边的运行记录并起来
		expect(merged.lastRun.at).toBe(1800000000000);
		expect(merged.lastRun.claimFp).toBe(fp0);                            // 换回本机这一版的指纹(不灰显)
		const v = merged.versions[0];
		expect(v.fp).toBe(fpOld0);
		expect(v.runLog.map((x)=>x.at)).toContain(1800000001000);
		expect(v.lastRun.claimFp).toBe(fpOld0);
		// 并两次与并一次一样
		expect(normalizeClaimEntry(mergeClaimEntries(merged, normalizeClaimEntry(there)))).toEqual(merged);
	});
	test('🔴 没锁定的一条同样:运行跟着换指纹;带回本机按去名后的指纹认回当前这一版(没有锁定时刻可比,只能靠去名后再算)', ()=>{
		const base = filled('伤官');
		const claim = { ...base, description: '排除 张三:出生时刻有两说' };
		const fp0 = claimFingerprint(claim);
		const entry = normalizeClaimEntry({ id: 'vUnlocked1', title: '没锁的', claim, locked: null, versions: [], lastRun: { ...run(claim, 'holds'), names: { c1: { name: '张三' } } }, runLog: [] });
		const out = stripPersonal(entry);
		expect(out.claim.description).toBe('排除 c1:出生时刻有两说');
		expect(out.lastRun.claimFp).toBe(claimFingerprint(out.claim));
		expect(JSON.stringify(out)).not.toContain(fp0);
		const there = normalizeClaimEntry({ ...out, lastRun: { ...run(out.claim, 'refuted'), at: 1800000000000 } });
		const merged = mergeClaimEntries(entry, there);
		expect(merged.versions.some((v)=>v.fromRestore)).toBe(false);
		expect(merged.lastRun.at).toBe(1800000000000);
		expect(merged.lastRun.claimFp).toBe(fp0);
	});
	test('🔴 本机这份的人名表一时不在手边(逐例明细还没读出来):带回来的标着去掉了人名、锁定时刻相同、除说明外命题相同,照样认同一版', ()=>{
		const { entry } = legacyEntry();
		const out = stripPersonal(entry);
		const slim = normalizeClaimEntry({ ...entry, lastRun: { ...entry.lastRun, names: {} }, versions: [{ ...entry.versions[0], lastRun: { ...entry.versions[0].lastRun, names: {} } }] });
		const merged = mergeClaimEntries(slim, normalizeClaimEntry(out));
		expect(merged.versions).toHaveLength(1);
		expect(merged.versions.some((v)=>v.fromRestore)).toBe(false);
		// 没标「去掉了人名」的(别处另改了说明、另锁定的)不这样认:照旧整版收进留档
		const other = normalizeClaimEntry({ ...out, locked: { fp: out.locked.fp, at: 123 } });
		expect(mergeClaimEntries(slim, other).versions.some((v)=>v.fromRestore)).toBe(true);
	});
});

describe('断语库那把键坏了:不清待定新版', ()=>{
	test('🔴 键读不出来 / 不在 / 回收站读不出来:一条都不清;正常时照旧清掉没锁定的', ()=>{
		const e = lockedRun('甲', '伤官', 'holds');
		const free = saveClaim({ claim: filled('七杀'), title: '没锁定的' }).entry;
		putDraft(e.id, filled('正官'), e.locked.fp);
		putDraft(free.id, filled('偏官'), '');
		const good = window.localStorage.getItem(VERIFY_CLAIMS_KEY);
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, '{坏了');
		expect(pruneDrafts()).toMatchObject({ dropped: 0, skipped: true });
		window.localStorage.removeItem(VERIFY_CLAIMS_KEY);
		expect(pruneDrafts()).toMatchObject({ dropped: 0, skipped: true });
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, good);
		window.localStorage.setItem(VERIFY_TRASH_KEY, '"不是列表"');
		expect(pruneDrafts()).toMatchObject({ dropped: 0, skipped: true });
		expect(listDrafts()).toHaveLength(2);
		window.localStorage.removeItem(VERIFY_TRASH_KEY);
		expect(pruneDrafts()).toMatchObject({ dropped: 1 });
		expect(listDrafts().map((d)=>d.id)).toEqual([e.id]);
	});
});

describe('导出提示按原因分开数;导入的运行带来源;出处挂着的藏书', ()=>{
	test('🔴 没带明细的运行:不在本机 / 读不出来 / 还在读 分开数', ()=>{
		const shell = { detailsExternal: true, names: {}, defExamples: [], at: 1 };
		const r = runsWithoutDetailsByReason({ lastRun: { ...shell, detailsUnreadable: true }, versions: [{ lastRun: { ...shell, detailsMissing: true } }, { lastRun: { ...shell, detailsLoading: true } }, { lastRun: { ...shell, detailsMissing: true } }, { lastRun: { at: 2, names: { a: { name: 'x' } } } }] });
		expect(r).toEqual({ total: 4, unreadable: 1, loading: 1, missing: 2 });
	});
	test('导入标记:运行上的 imported、断语上的 importedAt 存得住;本机跑的没有', ()=>{
		const e = lockedRun('甲', '伤官', 'holds');
		expect(get(e.id).lastRun.imported).toBeUndefined();
		expect(get(e.id).importedAt).toBeUndefined();
		const n = normalizeClaimEntry({ ...e, importedAt: 123, lastRun: { ...e.lastRun, imported: true } });
		expect(n.importedAt).toBe(123);
		expect(n.lastRun.imported).toBe(true);
		expect(normRun({ at: 1, imported: 'yes' }).imported).toBeUndefined();
	});
	test('断语出处挂着的「我的藏书」:库里与回收站里的都算', ()=>{
		const a = saveClaim({ claim: filled('伤官'), title: '甲', source: { book: 'material_a', mine: true, title: '我的书' } }).entry;
		saveClaim({ claim: filled('七杀'), title: '乙', source: { book: 'ditiansui', mine: false, title: '滴天髓' } });
		const c = saveClaim({ claim: filled('正官'), title: '丙', source: { book: 'material_c', mine: true, title: '另一本' } }).entry;
		removeClaim(c.id);
		expect([...claimSourceMineBooks()].sort()).toEqual(['material_a', 'material_c']);
		expect(madeIsUntouched(a)).toBe(true);
		saveClaim({ ...get(a.id), title: '甲改' });
		expect(madeIsUntouched(a)).toBe(false);
	});
});

describe('删除时库写不进、回收站原串也写不回', ()=>{
	const fail = (rawTrash)=>{
		const orig = Storage.prototype.setItem;
		return jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function(k, v){
			if(k === VERIFY_CLAIMS_KEY){ throw new Error('写不进'); }
			if(k === VERIFY_TRASH_KEY && v === rawTrash){ throw new Error('原串写不回'); }
			return orig.call(this, k, v);
		});
	};
	test('🔴 同一条早先那份放回原样(不连带删掉,也不是并过的那份);库里这条照旧在,照实回 trashRestored: false', ()=>{
		const e = lockedRun('甲', '伤官', 'holds');
		const older = { ...e, claim: filled('七杀'), locked: { fp: claimFingerprint(filled('七杀')), at: 1 }, versions: [], lastRun: run(filled('七杀'), 'refuted'), runLog: [] };
		const before = JSON.stringify([{ id: e.id, deletedAt: 5, entry: older }]);
		window.localStorage.setItem(VERIFY_TRASH_KEY, before);
		const spy = fail(before);
		let r;
		try{ r = removeClaim(e.id); }finally{ spy.mockRestore(); }
		expect(r).toMatchObject({ ok: false, trashRestored: false, trashFallback: true, evictedLost: null });
		expect(get(e.id)).toBeTruthy();
		const t = listTrash();
		expect(t).toHaveLength(1);
		expect(t[0].deletedAt).toBe(5);
		expect(t[0].entry.claim.define[COND_NAME].contains).toBe('七杀');
		expect(t[0].entry.versions).toHaveLength(0);   // 不是并过的那份(并过的会把库里这条收进来)
	});
	test('🔴 回收站满了、挤掉了最早那条:照实回被挤掉的那条(删除前确认过会永久清掉它),它的待定新版跟着清', ()=>{
		for(let i = 0; i < TRASH_MAX; i += 1){ const x = saveClaim({ id: `vX${i}`, claim: filled(`${i}`), title: `旧的${i}` }).entry; lockClaim(x.id); removeClaim(x.id); }
		const oldest = listTrash()[TRASH_MAX - 1];
		putDraft(oldest.id, filled('草稿'), oldest.entry.locked.fp);
		const e = lockedRun('甲', '伤官', 'holds');
		const before = window.localStorage.getItem(VERIFY_TRASH_KEY);
		const spy = fail(before);
		let r;
		try{ r = removeClaim(e.id); }finally{ spy.mockRestore(); }
		expect(r.ok).toBe(false);
		expect(r.trashRestored).toBe(false);
		expect(r.evictedLost && r.evictedLost.id).toBe(oldest.id);
		expect(get(e.id)).toBeTruthy();
		expect(listTrash().some((x)=>x.id === e.id)).toBe(false);   // 库里还在的这条不在回收站里多一份
		expect(listTrash()).toHaveLength(TRASH_MAX - 1);
		expect(getDraft(oldest.id)).toBe(null);
	});
});

describe('从文件并入:同一次运行以本机为准', ()=>{
	const names = { c1: { name: '张三' } };
	const ex = [{ name: COND_NAME, yes: [{ key: 'c1', name: '张三' }], no: [], unknown: [] }];
	const shellOf = (r)=>({ ...r, names: {}, defExamples: [], extras: { forest: {} }, detailsExternal: true, detailsLoading: true });
	test('🔴 本机那次只剩壳(明细还在读 / 读不出)、文件里同一次带着去掉人名的明细:取本机那份(当前版与旧版留档都一样)', ()=>{
		const e = lockedRun('甲', '伤官', 'holds');
		const local = normalizeClaimEntry({ ...e, lastRun: { ...e.lastRun, names, defExamples: ex },
			versions: [{ fp: 'fpOld', lockedAt: 7, claim: filled('七杀'), lastRun: { ...run(filled('七杀'), 'refuted'), claimFp: 'fpOld', names, defExamples: ex }, runLog: [], retiredAt: 8 }] });
		const file = normalizeClaimEntry(stripPersonal(local));
		expect(file.lastRun.at).toBe(local.lastRun.at);
		expect(file.lastRun.defExamples[0].yes[0].name).toBe('');            // 文件里那份:同一次运行,名字是空的
		const shell = { ...local, lastRun: shellOf(local.lastRun), versions: [{ ...local.versions[0], lastRun: shellOf(local.versions[0].lastRun) }] };
		const m = mergeClaimEntries(shell, file, { localRunsWin: true });
		expect(m.lastRun).toBe(shell.lastRun);
		expect(m.versions[0].lastRun).toBe(shell.versions[0].lastRun);
		// 全量恢复(早先的备份里内联着明细、本机只剩壳):照旧取带着明细的那份;带来的那份是从别处导入的不取
		expect(mergeClaimEntries(shell, local).lastRun.names).toEqual(names);
		expect(mergeClaimEntries(shell, { ...local, lastRun: { ...local.lastRun, imported: true } }).lastRun).toBe(shell.lastRun);
	});
	test('🔴 去名改了命题(运行的指纹是换回来的):即使是全量恢复的合并,同一次运行也不拿带来的那份补明细', ()=>{
		const e = lockedRun('甲', '伤官', 'refuted');
		const legacyClaim = { ...e.claim, description: '排除 c1(张三):出生时刻有两说' };
		const fp0 = claimFingerprint(legacyClaim);
		const local = normalizeClaimEntry({ ...e, claim: legacyClaim, locked: { fp: fp0, at: 123 }, lastRun: { ...e.lastRun, claimFp: fp0, names, defExamples: ex } });
		const file = normalizeClaimEntry(stripPersonal(local));
		expect(file.lastRun.claimFp).not.toBe(fp0);
		const shell = { ...local, lastRun: shellOf(local.lastRun) };
		expect(mergeClaimEntries(shell, file).lastRun).toBe(shell.lastRun);
	});
	test('🔴 mergeGain:文件里的当前命题与本机不同、没锁没跑过 → skippedCurrent(并入没收它),不当「相同」;带回来的新运行带着明细的单独数', ()=>{
		const e = lockedRun('甲', '伤官', 'holds');
		const there = normalizeClaimEntry({ ...e, claim: filled('七杀'), locked: null, lastRun: null, runLog: [] });
		const g = mergeGain(e, mergeClaimEntries(e, there, { localRunsWin: true }), there);
		expect(g).toMatchObject({ any: false, skippedCurrent: true });
		expect(mergeGain(e, mergeClaimEntries(e, e, { localRunsWin: true }), e)).toMatchObject({ any: false, skippedCurrent: false });
		// 文件里的当前命题是本机留档里的一版:本机有,不算没收
		const moved = saveClaim({ ...e, claim: filled('正官') }).entry;
		const back = normalizeClaimEntry({ ...moved, claim: filled('伤官'), locked: null, lastRun: null, runLog: [] });
		expect(mergeGain(moved, mergeClaimEntries(moved, back, { localRunsWin: true }), back).skippedCurrent).toBe(false);
		// 新的一次运行带着明细回来:runsWithDetails 数它,details(本机原有运行补回明细)不数
		const later = { ...run(e.claim, 'holds'), names, defExamples: ex };
		const withRun = normalizeClaimEntry({ ...e, lastRun: later, runLog: [{ at: later.at, mode: 'app', cases: 300, partial: false, verdicts: ['holds'], settingsFp: '' }].concat(e.runLog) });
		const g2 = mergeGain(e, mergeClaimEntries(e, withRun, { localRunsWin: true }), withRun);
		expect(g2).toMatchObject({ runs: 1, runsWithDetails: 1, details: 0, skippedCurrent: false, any: true });
	});
});

describe('去名:理由里的人名、切不开的排除行、锁定后改过的那一版', ()=>{
	test('🔴 理由与说明其余文字里的人名按同一份人名表换成编号;两个字以上才换、拉丁字母名只认整词;去两遍与一遍相同', ()=>{
		const ix = { nameToKey: new Map([['张三', 'c1'], ['Li', 'c2'], ['王', 'c3']]), known: new Set(['c1', 'c2', 'c3']) };
		expect(anonymizeText('排除 c1(张三):张三本人说出生时刻记错了', ix)).toBe('排除 c1:c1本人说出生时刻记错了');
		expect(anonymizeText('取自 Li 的口述;Lightning 与王道不动', ix)).toBe('取自 c2 的口述;Lightning 与王道不动');
		const once = anonymizeText('排除 张三:张三资料有误', ix);
		expect(once).toBe('排除 c1:c1资料有误');
		expect(anonymizeText(once, ix)).toBe(once);
	});
	test('🔴 「排除 」之后切不开(名字被截在括号中间、没有分隔的冒号):整段换成占位,原文一个字不漏;再去一遍不变', ()=>{
		const keys = new Set(['c1']);
		expect(stripExcludedNames('排除 c1(某个特别长的名字被截在了这', new Map(), keys)).toBe(`排除 ${UNPARSED_WHO}`);
		expect(anonymizeText('前言\n排除 赵六没有冒号的一行', { nameToKey: new Map(), known: keys })).toBe(`前言\n排除 ${UNPARSED_WHO}`);
		expect(stripExcludedNames(`排除 ${UNPARSED_WHO}`, new Map(), keys)).toBe(`排除 ${UNPARSED_WHO}`);
	});
	test('🔴 整条去名:断语名与命题标题里的人名同样换成编号;命题标题改了,指纹随之换成去名后的', ()=>{
		const base = filled('伤官');
		const claim = { ...base, title: '张三这类伤官见官的人' };
		const fp0 = claimFingerprint(claim);
		const entry = normalizeClaimEntry({ id: 'vTitle1', title: '看看张三那一类', claim, locked: { fp: fp0, at: 1700000000000 }, versions: [], lastRun: { ...run(claim, 'holds'), names: { c1: { name: '张三' } } }, runLog: [] });
		const out = stripPersonal(entry);
		expect(out.title).toBe('看看c1那一类');
		expect(out.claim.title).toBe('c1这类伤官见官的人');
		expect(out.locked.fp).toBe(claimFingerprint(out.claim));
		expect(out.lastRun.claimFp).toBe(claimFingerprint(out.claim));
		expect(JSON.stringify(out)).not.toContain('张三');
		expect(JSON.stringify(out)).not.toContain(fp0);
	});
	test('🔴 整条去名:留档理由里的人名同样换成编号(勾选框写的是「去掉人名与出生时间」)', ()=>{
		const e = lockedRun('甲', '伤官', 'refuted');
		const entry = normalizeClaimEntry({ ...e, lastRun: { ...e.lastRun, names: { c1: { name: '张三' } } },
			versions: [{ fp: 'f1', lockedAt: 1, claim: filled('七杀'), lastRun: null, runLog: [], retiredAt: 2, reason: '排除 c1(张三):张三本人说出生时刻记错了', priorReason: '张三的资料另有一说' }] });
		const out = stripPersonal(entry);
		expect(JSON.stringify(out)).not.toContain('张三');
		expect(out.versions[0].reason).toBe('排除 c1:c1本人说出生时刻记错了');
		expect(out.versions[0].priorReason).toBe('c1的资料另有一说');
	});
	test('🔴 锁定后被改过的留档:命题去了名、锁定指纹换不了 —— 不标 anonymized,照实标 anonymizedClaimOnly(规整后照留)', ()=>{
		const e = lockedRun('甲', '伤官', 'holds');
		const changed = { ...filled('七杀'), description: '排除 c1(张三):时刻有两说' };
		const entry = normalizeClaimEntry({ ...e, lastRun: { ...e.lastRun, names: { c1: { name: '张三' } } },
			versions: [{ fp: 'fpLockedOriginal', lockedAt: 9, claim: changed, claimFpActual: claimFingerprint(changed), tampered: true, lastRun: null, runLog: [], retiredAt: 10 }] });
		const v = stripPersonal(entry).versions[0];
		expect(v.claim.description).toBe('排除 c1:时刻有两说');
		expect(v.fp).toBe('fpLockedOriginal');                     // 锁定时那份命题不在手边:指纹照留
		expect(v.claimFpActual).toBe(claimFingerprint(v.claim));   // 改过的内容的指纹换成去名后的
		expect(v.anonymized).toBeUndefined();
		expect(v.anonymizedClaimOnly).toBe(true);
		const n = normalizeClaimEntry({ ...entry, versions: [v] }).versions[0];
		expect(n.anonymizedClaimOnly).toBe(true);
		expect(n.anonymized).toBeUndefined();
	});
});
