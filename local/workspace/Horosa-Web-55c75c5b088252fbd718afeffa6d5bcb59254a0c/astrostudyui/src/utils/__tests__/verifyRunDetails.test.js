// 「验证」断语的逐例明细搬进 IndexedDB(utils/verify/runDetails):两段式瘦身(确认落盘后才从 localStorage 拿掉)、读出并回、
// 旧数据迁移、这台电脑上没有明细时照实标出、彻底删除连带清明细、落盘失败不瘦身、体积降到原来的四分之一以下。
if(typeof window.indexedDB !== 'undefined'){
	throw new Error('前提失效:jsdom 已定义 indexedDB,fake-indexeddb 的装载顺序需重审');
}
require('fake-indexeddb/auto');
const FIDB = require('fake-indexeddb');

const KEY = 'horosa.verify.claims.v1';
const TRASH = 'horosa.verify.trash.v1';

// 每个用例一份全新的库与模块(镜像、缓存都是模块级状态)
// 本用例起的各份模块:用完收掉(清定时器、关连接、摘监听)—— 否则上一个用例留下的 reslim / 清孤儿定时器会落进下一个用例
const LIVE = [];
function fresh(){
	window.indexedDB = new FIDB.IDBFactory();
	let store = null; let rd = null;
	jest.resetModules();   // 每次都是真正的新一份(整文件跑时单用 isolateModules 曾拿回同一份实例,「重开软件」没有真重开)
	jest.isolateModules(()=>{ store = require('../verify/verifyStore'); rd = require('../verify/runDetails'); });
	LIVE.push({ store, rd });
	return { store, rd };
}
afterEach(async ()=>{
	LIVE.splice(0).forEach(({ store, rd })=>{ try{ store.__resetVerifyStoreCachesForTests(); rd.__resetRunDetailsForTests(); }catch(_e){ /* 已收 */ } });
	await new Promise((r)=>setTimeout(r, 10));
});
const tick = (ms = 0)=>new Promise((r)=>setTimeout(r, ms));
async function until(cond, label){
	for(let i = 0; i < 100; i += 1){ if(cond()){ return; } await tick(5); }
	throw new Error(`等不到:${label}`);
}
const claim = { title: '资料等级 AA 的人男性更多', cases: { celebrities: { rodden: ['AA'] }, limit: 60 }, define: { 前件: { field: 'rodden', eq: 'AA' }, 结果: { field: 'gender', eq: 'male' } }, statements: [{ id: 's1', kind: 'association', feature: '前件', label: '结果', alternative: 'greater', alpha: '0.05' }] };
const person = (i)=>({ key: `adb:${100000 + i}`, name: `某某某某${i} Long Celebrity Name ${i}` });
function heavyRun(at, fp){
	const names = {}; for(let i = 0; i < 60; i += 1){ names[`adb:${100000 + i}`] = { name: `某某某某${i} Long Celebrity Name ${i}`, birth: '1950-01-01 12:00', rodden: 'AA' }; }
	const defExamples = ['前件', '结果'].map((n)=>({ name: n, yes: [0, 1, 2, 3, 4].map(person), no: [5, 6, 7, 8, 9].map(person), unknown: [10, 11, 12, 13, 14].map(person) }));
	const forest = { s1: Array.from({ length: 8 }, (_, f)=>({ key: `k${f}`, family: `fam${f % 3}`, label: `对照组标签 ${f}`, estimable: true, rr: 1.2, lo: 0.8, hi: 1.9, corrected: false, n: 120 })) };
	return { at, mode: 'app', claimFp: fp, cases: 60, statements: [{ id: 's1', kind: 'association', verdict: 'holds', table: { featureAndLabel: 10, featureOnly: 20, labelOnly: 5, neither: 25 } }],
		definitions: [{ name: '前件', yes: 30, no: 30, unknown: 0 }], names, defExamples, cellStats: {}, extras: { forest } };
}
const stored = ()=>JSON.parse(window.localStorage.getItem(KEY) || '[]');

beforeEach(()=>{ window.localStorage.clear(); });

test('🔴 两段式:刚存时 localStorage 里仍是整份;明细确认落盘后才瘦身;读出来照旧带明细', async ()=>{
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	expect(rd.durable()).toBe(true);
	const r = store.saveClaim({ claim, title: '甲' });
	const fp = store.claimFingerprint(claim);
	const before = store.saveClaimRun(r.entry.id, heavyRun(1000, fp));
	expect(before.ok).toBe(true);
	// 同一拍里:还没落盘 → 明细照旧在 localStorage(此刻退出也不丢)
	expect(Object.keys(stored()[0].lastRun.names)).toHaveLength(60);
	await until(()=>!stored()[0].lastRun.names || Object.keys(stored()[0].lastRun.names).length === 0, '瘦身');
	const s0 = stored()[0].lastRun;
	expect(s0.detailsExternal).toBe(true);
	expect(s0.defExamples).toEqual([]);
	expect(s0.statements[0].verdict).toBe('holds');            // 裁决与计数留在 localStorage
	expect(s0.statements[0].table.featureAndLabel).toBe(10);
	const back = store.listClaims()[0].lastRun;
	expect(Object.keys(back.names)).toHaveLength(60);           // 读出并回
	expect(back.defExamples).toHaveLength(2);
	expect(back.extras.forest.s1).toHaveLength(8);
	expect(back.detailsExternal).toBeUndefined();
	expect(back.detailsMissing).toBeUndefined();
});

test('🔴 体积:典型断语写进 localStorage 的长度降到内联时的四分之一以下', async ()=>{
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const r = store.saveClaim({ claim, title: '甲' });
	store.saveClaimRun(r.entry.id, heavyRun(1000, store.claimFingerprint(claim)));
	const inlineLen = window.localStorage.getItem(KEY).length;
	await until(()=>stored()[0].lastRun.detailsExternal === true, '瘦身');
	expect(window.localStorage.getItem(KEY).length).toBeLessThan(inlineLen / 4);
});

test('🔴 落盘失败:不瘦身(明细照旧整份留在 localStorage),读出不受影响', async ()=>{
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const put = jest.spyOn(rd, 'put').mockImplementation(()=>Promise.resolve(false));
	const r = store.saveClaim({ claim, title: '甲' });
	store.saveClaimRun(r.entry.id, heavyRun(1000, store.claimFingerprint(claim)));
	await tick(30);
	expect(put).toHaveBeenCalled();
	expect(Object.keys(stored()[0].lastRun.names)).toHaveLength(60);
	expect(stored()[0].lastRun.detailsExternal).toBeUndefined();
	expect(Object.keys(store.listClaims()[0].lastRun.names)).toHaveLength(60);
	put.mockRestore();
});

test('🔴 旧数据迁移:启动预载完后,内联明细搬进 IndexedDB、localStorage 瘦身;旧版留档里的那次运行一样搬', async ()=>{
	const fp = 'oldfp';
	window.localStorage.setItem(KEY, JSON.stringify([{ id: 'v1', title: '旧', claim, createdAt: 1, updatedAt: 1, lastRun: heavyRun(500, fp), versions: [{ fp: 'older', lockedAt: 1, claim, lastRun: heavyRun(400, 'older'), runLog: [] }] }]));
	const { store, rd } = fresh();
	expect(Object.keys(store.listClaims()[0].lastRun.names)).toHaveLength(60);   // 预载前:照旧内联读得到
	await until(()=>stored()[0].lastRun.detailsExternal === true && stored()[0].versions[0].lastRun.detailsExternal === true, '迁移');
	expect(rd.isPersisted(rd.runDetailId('v1', { at: 500, claimFp: fp }))).toBe(true);
	const e = store.listClaims()[0];
	expect(Object.keys(e.lastRun.names)).toHaveLength(60);
	expect(e.versions[0].lastRun.defExamples).toHaveLength(2);
});

test('🔴 这台电脑上没有明细(在别处恢复的备份):读出标 detailsMissing,裁决照旧', async ()=>{
	const slimRun = { ...heavyRun(700, 'fpx'), names: {}, defExamples: [], extras: { forest: {} }, detailsExternal: true };
	window.localStorage.setItem(KEY, JSON.stringify([{ id: 'v9', title: '恢复来的', claim, createdAt: 1, updatedAt: 1, lastRun: slimRun }]));
	const { store, rd } = fresh();
	const loading = store.listClaims()[0].lastRun;
	expect(loading.detailsLoading || loading.detailsMissing).toBe(true);
	// 预载完之后镜像里没有的还会去库里补读一次(另一个窗口刚写进来的那种),补读期间照实显示「读取中」——
	// 要等补读也落定再看结论(并行跑满载时这一拍会拖长)
	await until(()=>rd.isLoaded() && !store.listClaims()[0].lastRun.detailsLoading, '预载与补读完');
	const run = store.listClaims()[0].lastRun;
	expect(run.detailsMissing).toBe(true);
	expect(run.statements[0].verdict).toBe('holds');
	// 再存一次(改标题)不会把标记弄丢、也不会凭空造出明细
	store.saveClaim({ ...store.listClaims()[0], title: '改个名' });
	expect(stored()[0].lastRun.detailsExternal).toBe(true);
	expect(stored()[0].lastRun.detailsMissing).toBeUndefined();
});

test('🔴 彻底删除:库里、回收站里都没有了才连同明细一起删;只进回收站时明细留着(放回还在)', async ()=>{
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const r = store.saveClaim({ claim, title: '甲' });
	const fp = store.claimFingerprint(claim);
	store.saveClaimRun(r.entry.id, heavyRun(1000, fp));
	const rid = rd.runDetailId(r.entry.id, { at: 1000, claimFp: fp });
	await until(()=>rd.isPersisted(rid), '落盘');
	expect(store.removeClaim(r.entry.id).ok).toBe(true);           // 进回收站
	await tick(20);
	expect(rd.get(rid)).not.toBe(null);
	const trashed = JSON.parse(window.localStorage.getItem(TRASH))[0].entry.lastRun;
	expect(trashed.detailsExternal).toBe(true);                     // 回收站里那份也瘦身
	expect(Object.keys(store.listTrash()[0].entry.lastRun.names)).toHaveLength(60);
	expect(store.purgeTrash(r.entry.id).ok).toBe(true);             // 永久删除
	await until(()=>rd.get(rid) === null && !rd.isPersisted(rid), '明细删掉');
});

test('🔴 IndexedDB 不可用:照旧整份内联(行为与改动前一字不差)', async ()=>{
	delete window.indexedDB;
	let store = null; let rd = null;
	jest.isolateModules(()=>{ store = require('../verify/verifyStore'); rd = require('../verify/runDetails'); });
	store.listClaims();
	await tick(20);
	expect(rd.durable()).toBe(false);
	const r = store.saveClaim({ claim, title: '甲' });
	store.saveClaimRun(r.entry.id, heavyRun(1000, store.claimFingerprint(claim)));
	await tick(20);
	expect(Object.keys(stored()[0].lastRun.names)).toHaveLength(60);
	expect(stored()[0].lastRun.detailsExternal).toBeUndefined();
	window.indexedDB = new FIDB.IDBFactory();
});

// ── 失败路径与边界 ──
afterEach(()=>{ jest.restoreAllMocks(); });
// 同一个库、新的一份模块(模拟重开软件:镜像清空,IndexedDB 里的还在)
function reopen(){
	let store = null; let rd = null;
	jest.resetModules();
	jest.isolateModules(()=>{ store = require('../verify/verifyStore'); rd = require('../verify/runDetails'); });
	if(LIVE.some((x)=>x.rd === rd)){ throw new Error('前提失效:reopen 拿回了同一份模块(「重开软件」没有真重开)'); }
	LIVE.push({ store, rd });
	return { store, rd };
}
const quotaError = ()=>{ const e = new Error('quota'); e.name = 'QuotaExceededError'; e.code = 22; return e; };
function idbRecords(){
	return new Promise((resolve)=>{
		const req = window.indexedDB.open('horosa.verify.rundetails.v1', 1);
		req.onsuccess = ()=>{ const db = req.result; const g = db.transaction('runDetails', 'readonly').objectStore('runDetails').getAll(); g.onsuccess = ()=>{ db.close(); resolve(g.result || []); }; };
	});
}

test('🔴 写不进(存储满)时先强制瘦身存下;那份明细最终没落成 → 放回内联(不丢),本次会话不再拿它去落盘', async ()=>{
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const r = store.saveClaim({ claim, title: '甲' });
	const fp = store.claimFingerprint(claim);
	const inlineLen = JSON.stringify([{ ...stored()[0], lastRun: heavyRun(1000, fp) }]).length;
	// 本机存储「满了」:整份写不进、瘦身后的写得进
	const real = Storage.prototype.setItem;
	let full = true;
	const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function(k, v){ if(full && k === KEY && `${v}`.length > inlineLen / 2){ throw quotaError(); } return real.call(this, k, v); });
	// 明细库的写事务一律失败(连断开重连再试的那一次也失败)
	const orig = FIDB.IDBDatabase.prototype.transaction;
	jest.spyOn(FIDB.IDBDatabase.prototype, 'transaction').mockImplementation(function(...args){ if(args[1] === 'readwrite'){ const e = new Error('broken'); e.name = 'UnknownError'; throw e; } return orig.apply(this, args); });
	const put = jest.spyOn(rd, 'put');
	expect(store.saveClaimRun(r.entry.id, heavyRun(1000, fp)).ok).toBe(true);
	expect(stored()[0].lastRun.detailsExternal).toBe(true);            // 先存下了瘦身的那份
	expect(Object.keys(store.listClaims()[0].lastRun.names)).toHaveLength(60);   // 本次会话里镜像有
	full = false;
	await until(()=>stored()[0].lastRun.detailsExternal === undefined && Object.keys(stored()[0].lastRun.names || {}).length === 60, '放回内联');
	const calls = put.mock.calls.length;
	store.saveClaim({ ...store.listClaims()[0], title: '改个名' });  // 再写一次:不再拿这份去落盘、照旧内联
	await tick(20);
	expect(put.mock.calls.length).toBe(calls);
	expect(Object.keys(stored()[0].lastRun.names)).toHaveLength(60);
});

test('🔴 旧数据迁移:几条断语的明细并成一个事务写(不是一条一个事务、一条一次整库重写)', async ()=>{
	const list = [1, 2, 3, 4, 5].map((i)=>({ id: `v${i}`, title: `旧${i}`, claim, createdAt: i, updatedAt: i, lastRun: heavyRun(100 * i, `fp${i}`) }));
	window.localStorage.setItem(KEY, JSON.stringify(list));
	window.indexedDB = new FIDB.IDBFactory();
	const origPut = FIDB.IDBObjectStore.prototype.put;
	const txOfPut = [];
	jest.spyOn(FIDB.IDBObjectStore.prototype, 'put').mockImplementation(function(...args){ txOfPut.push(this.transaction); return origPut.apply(this, args); });
	const setSpy = jest.spyOn(Storage.prototype, 'setItem');
	const { store, rd } = reopen();
	store.listClaims();
	await until(()=>stored().every((e)=>e.lastRun.detailsExternal === true), '迁移');
	expect(txOfPut.length).toBe(5);
	expect(new Set(txOfPut).size).toBe(1);                              // 五条明细同一个事务
	expect(setSpy.mock.calls.filter((c)=>c[0] === KEY).length).toBeLessThanOrEqual(2);
	[1, 2, 3, 4, 5].forEach((i)=>expect(rd.isPersisted(rd.runDetailId(`v${i}`, { at: 100 * i, claimFp: `fp${i}` }))).toBe(true));
});

test('🔴 连接失效(浏览器关了连接):下一次落盘断开重连再试,照样落成', async ()=>{
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const orig = FIDB.IDBDatabase.prototype.transaction;
	let failOnce = true;
	const tx = jest.spyOn(FIDB.IDBDatabase.prototype, 'transaction').mockImplementation(function(...args){
		if(failOnce && args[1] === 'readwrite'){ failOnce = false; const e = new Error('closed'); e.name = 'InvalidStateError'; throw e; }
		return orig.apply(this, args);
	});
	const ok = await rd.put('x|fp@1', { names: { a: { name: '甲' } }, defExamples: [], forest: {} });
	expect(ok).toBe(true);
	expect(rd.isPersisted('x|fp@1')).toBe(true);
	tx.mockRestore();
});

test('🔴 同一个运行 id 但内容不同:不算「已落盘」,不拿掉内联那份,重写后才瘦身', async ()=>{
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const r = store.saveClaim({ claim, title: '甲' });
	const fp = store.claimFingerprint(claim);
	const id = rd.runDetailId(r.entry.id, { at: 1000, claimFp: fp });
	await rd.put(id, { names: { old: { name: '旧的' } }, defExamples: [], forest: {} });   // 库里同 id 一份旧内容
	const run = heavyRun(1000, fp);
	expect(rd.isPersisted(id, rd.splitRunDetails(run).details)).toBe(false);
	store.saveClaimRun(r.entry.id, run);
	expect(Object.keys(stored()[0].lastRun.names)).toHaveLength(60);   // 这一拍:照旧内联
	await until(()=>stored()[0].lastRun.detailsExternal === true, '重写后瘦身');
	const rec = (await idbRecords()).find((x)=>x.id === id);
	expect(Object.keys(rec.details.names)).toHaveLength(60);
});

test('🔴 孤儿明细:重跑盖掉的上一次运行的明细,过了宽限期就从库里清掉;仍被引用的(当前与旧版留档)不动', async ()=>{
	const realNow = Date.now; let off = 0;
	const now = jest.spyOn(Date, 'now').mockImplementation(()=>realNow() + off);
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const r = store.saveClaim({ claim, title: '甲' });
	const fp = store.claimFingerprint(claim);
	const idA = rd.runDetailId(r.entry.id, { at: 1000, claimFp: fp });
	const idB = rd.runDetailId(r.entry.id, { at: 2000, claimFp: fp });
	store.saveClaimRun(r.entry.id, heavyRun(1000, fp));
	await until(()=>rd.isPersisted(idA), 'A 落盘');
	store.saveClaimRun(r.entry.id, heavyRun(2000, fp));                 // 重跑:A 不再被引用
	await until(()=>rd.isPersisted(idB), 'B 落盘');
	await tick(20);
	expect((await idbRecords()).map((x)=>x.id).sort()).toEqual([idA, idB].sort());   // 宽限期内不清
	off = 10 * 60 * 1000;                                                // 十分钟后:再有一次落盘触发清理
	store.saveClaimRun(r.entry.id, heavyRun(3000, fp));
	const idC = rd.runDetailId(r.entry.id, { at: 3000, claimFp: fp });
	await until(()=>rd.isPersisted(idC), 'C 落盘');
	await until(()=>rd.get(idA) === null, 'A 清掉');
	const ids = (await idbRecords()).map((x)=>x.id);
	expect(ids).not.toContain(idA);
	expect(ids).toContain(idC);
	expect(Object.keys(store.listClaims()[0].lastRun.names)).toHaveLength(60);
	now.mockRestore();
});

test('🔴 预载完之前彻底删除:库里的明细照样删干净(按断语 id 的键区间删,不靠镜像)', async ()=>{
	const first = fresh();
	first.store.listClaims();
	await until(()=>first.rd.isLoaded(), '预载完');
	const r = first.store.saveClaim({ claim, title: '甲' });
	const fp = first.store.claimFingerprint(claim);
	first.store.saveClaimRun(r.entry.id, heavyRun(1000, fp));
	const rid = first.rd.runDetailId(r.entry.id, { at: 1000, claimFp: fp });
	await until(()=>first.rd.isPersisted(rid), '落盘');
	await first.rd.put('other|fp@5', { names: { z: { name: '别的断语' } }, defExamples: [], forest: {} });
	const { store, rd } = reopen();                                      // 重开:镜像是空的
	expect(store.removeClaim(r.entry.id, { permanent: true }).ok).toBe(true);
	await until(()=>rd.isLoaded(), '预载完');
	await tick(20);
	const ids = (await idbRecords()).map((x)=>x.id);
	expect(ids).not.toContain(rid);
	expect(ids).toContain('other|fp@5');                                 // 别的断语的不动
});

test('🔴 明细库打不开:读出标 detailsUnreadable(不是「不在本机」),不瘦身;重试读到后照常并回', async ()=>{
	const first = fresh();
	first.store.listClaims();
	await until(()=>first.rd.isLoaded(), '预载完');
	const r = first.store.saveClaim({ claim, title: '甲' });
	first.store.saveClaimRun(r.entry.id, heavyRun(1000, first.store.claimFingerprint(claim)));
	await until(()=>stored()[0].lastRun.detailsExternal === true, '瘦身');
	const factory = window.indexedDB;
	const open = jest.spyOn(factory, 'open').mockImplementation(()=>{ const req = {}; setTimeout(()=>{ if(req.onerror){ req.onerror(); } }, 0); return req; });
	const { store, rd } = reopen();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载结束');
	expect(rd.getLoadState()).toBe('failed');
	expect(rd.durable()).toBe(false);
	const run = store.listClaims()[0].lastRun;
	expect([run.detailsUnreadable, run.detailsMissing]).toEqual([true, undefined]);
	open.mockRestore();
	await store.retryRunDetails();
	expect(rd.getLoadState()).toBe('ok');
	expect(Object.keys(store.listClaims()[0].lastRun.names)).toHaveLength(60);
	expect(store.listClaims()[0].lastRun.detailsUnreadable).toBeUndefined();
});

test('读出时加的标记(明细不在本机 / 读不出 / 读取中)一律不写回存储', async ()=>{
	const slimRun = { ...heavyRun(700, 'fpx'), names: {}, defExamples: [], extras: { forest: {} }, detailsExternal: true, detailsMissing: true, detailsLoading: true, detailsUnreadable: true };
	window.localStorage.setItem(KEY, JSON.stringify([{ id: 'v9', title: '恢复来的', claim, createdAt: 1, updatedAt: 1, lastRun: slimRun }]));
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	store.saveClaim({ ...store.listClaims()[0], title: '改个名' });
	const s = stored()[0].lastRun;
	expect([s.detailsExternal, s.detailsMissing, s.detailsLoading, s.detailsUnreadable]).toEqual([true, undefined, undefined, undefined]);
});

test('🔴 整条导出:等明细预载完再取(不导出空壳);命中句里提到地点 / 经纬度的不带;读出标记不进文件', async ()=>{
	const first = fresh();
	first.store.listClaims();
	await until(()=>first.rd.isLoaded(), '预载完');
	const r = first.store.saveClaim({ claim, title: '甲' });
	const run = heavyRun(1000, first.store.claimFingerprint(claim));
	run.defExamples[0].yes[0].hit = '出生地 北京 39N54 116E28';
	run.defExamples[0].yes[1].hit = '日主 甲木 生于酉月';
	run.defExamples[0].yes[2].hit = '北纬 39°54′ 东经 116°28′';
	first.store.saveClaimRun(r.entry.id, run);
	await until(()=>stored()[0].lastRun.detailsExternal === true, '瘦身');
	const { store } = reopen();
	await store.whenRunDetailsReady();
	const e = store.listClaims().find((x)=>x.id === r.entry.id);
	const out = store.exportableEntry(e, false);
	const yes = out.lastRun.defExamples[0].yes;
	expect(yes.map((p)=>p.hit)).toEqual([undefined, '日主 甲木 生于酉月', undefined, undefined, undefined]);
	expect(yes.map((p)=>p.name)).toEqual(run.defExamples[0].yes.map((p)=>p.name));   // 不去人名时人名照留
	expect(Object.keys(out.lastRun.names)).toHaveLength(60);
	const text = JSON.stringify(out);
	expect(text).not.toMatch(/detailsMissing|detailsLoading|detailsUnreadable|39N54|116E28/);
	const stripped = store.exportableEntry(e, true);
	expect(stripped.lastRun.defExamples[0].yes.every((p)=>p.name === '' && p.hit === undefined)).toBe(true);
	expect(store.hitMentionsPlace('伤官见官,为祸百端')).toBe(false);
});

test('恢复合并:同一次运行两份,一份带明细一份只剩壳 → 留带明细的那份', ()=>{
	const { mergeClaimEntries } = require('../verify/claimMerge');
	const fp = require('../../../headless/verifyKernel').fingerprint(claim);
	const full = heavyRun(1000, fp);
	const shell = { ...full, names: {}, defExamples: [], extras: { forest: {} }, detailsExternal: true };
	const base = { id: 'v1', title: '甲', claim, createdAt: 1, updatedAt: 1, versions: [], runLog: [] };
	const a = mergeClaimEntries({ ...base, lastRun: shell }, { ...base, lastRun: full });
	expect(Object.keys(a.lastRun.names)).toHaveLength(60);
	const b = mergeClaimEntries({ ...base, lastRun: full }, { ...base, lastRun: shell });
	expect(Object.keys(b.lastRun.names)).toHaveLength(60);
});

// ── 清孤儿的安全边界、瞬时失败不钉死、存储一直满、重试反馈、另一窗口写的明细 ──
const shell = (at, fp)=>({ ...heavyRun(at, fp), names: {}, defExamples: [], extras: { forest: {} }, detailsExternal: true });
const DET = (tag)=>({ names: { [tag]: { name: tag } }, defExamples: [], forest: {} });

test('🔴 清孤儿只清「断语还在、这次运行已不被引用」的;旧版留档与回收站引用的不动;断语本身不在的不动', async ()=>{
	const realNow = Date.now; let off = 0;
	jest.spyOn(Date, 'now').mockImplementation(()=>realNow() + off);
	const first = fresh();
	first.store.listClaims();
	await until(()=>first.rd.isLoaded(), '预载完');
	const ids = { cur: 'v1|fp@700', ver: 'v1|older@400', binned: 'v2|fpz@300', stale: 'v1|fp@100', gone: 'gone|x@5' };
	for(const [k, id] of Object.entries(ids)){ await first.rd.put(id, DET(k)); }
	window.localStorage.setItem(KEY, JSON.stringify([{ id: 'v1', title: '甲', claim, createdAt: 1, updatedAt: 1, lastRun: shell(700, 'fp'), versions: [{ fp: 'older', lockedAt: 1, claim, lastRun: shell(400, 'older'), runLog: [] }] }]));
	window.localStorage.setItem(TRASH, JSON.stringify([{ id: 'v2', deletedAt: 1, entry: { id: 'v2', title: '乙', claim, createdAt: 1, updatedAt: 1, lastRun: shell(300, 'fpz') } }]));
	off = 10 * 60 * 1000;
	const { store, rd } = reopen();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	await until(()=>rd.get(ids.stale) === null, '盖掉的旧运行清掉');
	await tick(30);
	expect((await idbRecords()).map((x)=>x.id).sort()).toEqual([ids.cur, ids.ver, ids.binned, ids.gone].sort());
});

test('🔴 断语库那把键坏了被自愈清掉:启动清孤儿不把整库明细删光(回收站里有断语也一样)', async ()=>{
	const realNow = Date.now; let off = 0;
	jest.spyOn(Date, 'now').mockImplementation(()=>realNow() + off);
	const first = fresh();
	first.store.listClaims();
	await until(()=>first.rd.isLoaded(), '预载完');
	await first.rd.put('vA|fp@1', DET('A'));
	await first.rd.put('vB|fp@2', DET('B'));
	window.localStorage.setItem(KEY, '[{"id":"vA",坏了');
	window.localStorage.setItem(TRASH, JSON.stringify([{ id: 'vB', deletedAt: 1, entry: { id: 'vB', title: '乙', claim, createdAt: 1, updatedAt: 1, lastRun: shell(2, 'fp') } }]));
	off = 10 * 60 * 1000;
	jest.spyOn(console, 'error').mockImplementation(()=>{}); jest.spyOn(console, 'warn').mockImplementation(()=>{});
	const { store, rd } = reopen();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	await tick(40);
	expect((await idbRecords()).map((x)=>x.id).sort()).toEqual(['vA|fp@1', 'vB|fp@2']);   // vA 的断语不在(键坏了):明细留着,等找回
});

test('🔴 一次打开失败不把会话钉成不可用:已落盘的照样瘦身(不整份写回 localStorage);退避过后照常落盘', async ()=>{
	const realNow = Date.now; let off = 0;
	jest.spyOn(Date, 'now').mockImplementation(()=>realNow() + off);
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const r = store.saveClaim({ claim, title: '甲' });
	const fp = store.claimFingerprint(claim);
	store.saveClaimRun(r.entry.id, heavyRun(1000, fp));
	await until(()=>stored()[0].lastRun.detailsExternal === true, '瘦身');
	const slimLen = window.localStorage.getItem(KEY).length;
	// 连接失效 + 重开也失败一次
	const orig = FIDB.IDBDatabase.prototype.transaction;
	let breakTx = true;
	jest.spyOn(FIDB.IDBDatabase.prototype, 'transaction').mockImplementation(function(...args){ if(breakTx && args[1] === 'readwrite'){ const e = new Error('closed'); e.name = 'InvalidStateError'; throw e; } return orig.apply(this, args); });
	const factory = window.indexedDB; const realOpen = factory.open.bind(factory);
	let failOpen = 1;
	jest.spyOn(factory, 'open').mockImplementation((...a)=>{ if(failOpen > 0){ failOpen -= 1; const req = {}; setTimeout(()=>{ if(req.onerror){ req.onerror(); } }, 0); return req; } return realOpen(...a); });
	expect(await rd.put('x|y@1', DET('x'))).toBe(false);          // 这一次落空
	expect(rd.durable()).toBe(true);                               // 会话没被钉死
	store.saveClaim({ ...store.listClaims()[0], title: '改个名' });
	expect(stored()[0].lastRun.detailsExternal).toBe(true);        // 已落盘的照样瘦身
	expect(window.localStorage.getItem(KEY).length).toBeLessThan(slimLen + 50);
	breakTx = false; off += 2000;                                  // 退避过后
	expect(await rd.put('x|y@2', DET('y'))).toBe(true);
});

test('🔴 存储一直满、明细库也写不进:强制瘦身后放回内联也写不进 → 标「只在本次打开期间有」(不静默丢)', async ()=>{
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const r = store.saveClaim({ claim, title: '甲' });
	const fp = store.claimFingerprint(claim);
	const inlineLen = JSON.stringify([{ ...stored()[0], lastRun: heavyRun(1000, fp) }]).length;
	const real = Storage.prototype.setItem;
	jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function(k, v){ if(k === KEY && `${v}`.length > inlineLen / 2){ throw quotaError(); } return real.call(this, k, v); });
	const orig = FIDB.IDBDatabase.prototype.transaction;
	jest.spyOn(FIDB.IDBDatabase.prototype, 'transaction').mockImplementation(function(...args){ if(args[1] === 'readwrite'){ const e = new Error('broken'); e.name = 'UnknownError'; throw e; } return orig.apply(this, args); });
	expect(store.saveClaimRun(r.entry.id, heavyRun(1000, fp)).ok).toBe(true);
	await until(()=>store.listClaims()[0].lastRun.detailsVolatile === true, '标「只在本次打开期间有」');
	const run = store.listClaims()[0].lastRun;
	expect(Object.keys(run.names)).toHaveLength(60);              // 本次会话里照样看得到
	expect(stored()[0].lastRun.detailsExternal).toBe(true);        // 存着的是壳
	expect(stored()[0].lastRun.detailsVolatile).toBeUndefined();   // 标记不写回
});

test('点「重试」立刻有反馈:进入读取时界面换成「正在读取…」', async ()=>{
	const first = fresh();
	first.store.listClaims();
	await until(()=>first.rd.isLoaded(), '预载完');
	const r = first.store.saveClaim({ claim, title: '甲' });
	first.store.saveClaimRun(r.entry.id, heavyRun(1000, first.store.claimFingerprint(claim)));
	await until(()=>stored()[0].lastRun.detailsExternal === true, '瘦身');
	const factory = window.indexedDB;
	const open = jest.spyOn(factory, 'open').mockImplementation(()=>{ const req = {}; setTimeout(()=>{ if(req.onerror){ req.onerror(); } }, 0); return req; });
	const { store, rd } = reopen();
	store.listClaims();
	await until(()=>rd.getLoadState() === 'failed', '预载失败');
	expect(store.listClaims()[0].lastRun.detailsUnreadable).toBe(true);
	open.mockRestore();
	let events = 0; const onEv = ()=>{ events += 1; }; window.addEventListener('horosa:verify-claims-changed', onEv);
	const p = store.retryRunDetails();
	expect(store.listClaims()[0].lastRun.detailsLoading).toBe(true);   // 同一拍:已换成「正在读取」
	await p;
	expect(Object.keys(store.listClaims()[0].lastRun.names)).toHaveLength(60);
	window.removeEventListener('horosa:verify-claims-changed', onEv);
});

test('另一个窗口刚写进来的明细:镜像里没有时先去库里补读,读到了并回(不误报「不在本机」)', async ()=>{
	const a = fresh();
	a.store.listClaims();
	await until(()=>a.rd.isLoaded(), 'A 预载完');
	const b = reopen();                                             // 同一个库的另一份模块 = 另一个窗口
	b.store.listClaims();
	await until(()=>b.rd.isLoaded(), 'B 预载完');
	const r = b.store.saveClaim({ claim, title: '乙窗口' });
	b.store.saveClaimRun(r.entry.id, heavyRun(1000, b.store.claimFingerprint(claim)));
	await until(()=>stored()[0].lastRun.detailsExternal === true, 'B 落盘并瘦身');
	const seen = a.store.listClaims().find((e)=>e.id === r.entry.id).lastRun;
	expect(seen.detailsMissing).toBeUndefined();
	await until(()=>Object.keys(a.store.listClaims().find((e)=>e.id === r.entry.id).lastRun.names || {}).length === 60, 'A 补读到');
});

test('导出时没带上明细的运行照实计数;单次结果导出同样去掉提到地点的命中句', async ()=>{
	const slimRun = shell(700, 'fpx');
	window.localStorage.setItem(KEY, JSON.stringify([{ id: 'v9', title: '恢复来的', claim, createdAt: 1, updatedAt: 1, lastRun: slimRun, versions: [{ fp: 'older', lockedAt: 1, claim, lastRun: shell(400, 'older'), runLog: [] }] }]));
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	await until(()=>store.listClaims()[0].lastRun.detailsMissing === true, '补读过');
	expect(store.runsWithoutDetails(store.listClaims()[0])).toBe(2);
	const run = heavyRun(1, 'f');
	run.defExamples[0].yes[0].hit = '出生于北京市'; run.defExamples[0].yes[1] = { ...run.defExamples[0].yes[1], hit: '日主 甲木', hitPlace: true }; run.defExamples[0].yes[2].hit = '日主 乙木';
	run.detailsMissing = true;
	const out = store.exportableRun(run);
	expect(out.defExamples[0].yes.slice(0, 3).map((p)=>p.hit)).toEqual([undefined, undefined, '日主 乙木']);
	expect(out.detailsMissing).toBeUndefined();
});

test('地点兜底正则:地理写法认得出;星座度数 / 交点 / 黄道坐标 / 两位小数不误伤', ()=>{
	const { store } = fresh();
	['出生地 北京 39N54 116E28', '北纬 39°54′ 东经 116°28′', '出生于北京市', '| 城市 | Paris, France |', '39.9042 116.4074', 'N39°54′', '所在地 上海', '39°54′N 116°28′E']
		.forEach((x)=>expect([x, store.hitMentionsPlace(x)]).toEqual([x, true]));
	['月亮 12°34′ 北交点', '火星 3度 南', '15°23′ Sco / Sag', '黄道坐标 0°', '0.85，1.20', '伤官见官,为祸百端']
		.forEach((x)=>expect([x, store.hitMentionsPlace(x)]).toEqual([x, false]));
});

// ── 标记撤回、补读合批、补读失败、跨窗口结论作废、删除墓碑 ──
test('「只在本次打开期间有」在明细库恢复、那份落成后自动撤掉(不一直挂着警告)', async ()=>{
	const realNow = Date.now; let off = 0;
	jest.spyOn(Date, 'now').mockImplementation(()=>realNow() + off);
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const r = store.saveClaim({ claim, title: '甲' });
	const fp = store.claimFingerprint(claim);
	const inlineLen = JSON.stringify([{ ...stored()[0], lastRun: heavyRun(1000, fp) }]).length;
	const real = Storage.prototype.setItem; let full = true;
	jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function(k, v){ if(full && k === KEY && `${v}`.length > inlineLen / 2){ throw quotaError(); } return real.call(this, k, v); });
	const orig = FIDB.IDBDatabase.prototype.transaction; let broken = true;
	jest.spyOn(FIDB.IDBDatabase.prototype, 'transaction').mockImplementation(function(...args){ if(broken && args[1] === 'readwrite'){ const e = new Error('broken'); e.name = 'UnknownError'; throw e; } return orig.apply(this, args); });
	store.saveClaimRun(r.entry.id, heavyRun(1000, fp));
	await until(()=>store.listClaims()[0].lastRun.detailsVolatile === true, '先标上');
	broken = false; full = false; off = 2 * 60 * 1000;               // 明细库好了,冷却也过了
	store.saveClaim({ ...store.listClaims()[0], title: '改个名' });  // 下一次保存把这份送去落盘
	await until(()=>rd.isPersisted(rd.runDetailId(r.entry.id, { at: 1000, claimFp: fp })), '落成');
	await until(()=>store.listClaims()[0].lastRun.detailsVolatile === undefined, '标记撤掉');
	expect(Object.keys(store.listClaims()[0].lastRun.names)).toHaveLength(60);
});

test('缺明细的几百条:补读并成一个只读事务、只通知一次(换机恢复后首开不卡)', async ()=>{
	const list = Array.from({ length: 120 }, (_, i)=>({ id: `w${i}`, title: `条${i}`, claim, createdAt: i, updatedAt: i, lastRun: shell(100 + i, `fp${i}`) }));
	window.localStorage.setItem(KEY, JSON.stringify(list));
	const gets = jest.spyOn(FIDB.IDBObjectStore.prototype, 'get');
	const txs = jest.spyOn(FIDB.IDBDatabase.prototype, 'transaction');
	let events = 0; const onEv = ()=>{ events += 1; }; window.addEventListener('horosa:verify-claims-changed', onEv);
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	await until(()=>store.listClaims().every((e)=>e.lastRun.detailsMissing === true), '补读完');
	window.removeEventListener('horosa:verify-claims-changed', onEv);
	expect(gets.mock.calls.length).toBe(120);                                        // 每条只补读一次
	expect(txs.mock.calls.filter((c)=>c[1] === 'readonly').length).toBe(2);          // 预载一次 + 补读一次(不是 120 次)
	expect(events).toBeLessThanOrEqual(4);                                           // 预载完 / 补读完各一次通知(不是一条一次)
});

test('补读失败:标「暂时读不出来」(不永远停在「正在读取」),过一会儿自动再试,读到了并回', async ()=>{
	const a = fresh();
	a.store.listClaims();
	await until(()=>a.rd.isLoaded(), 'A 预载完');
	const b = reopen();
	b.store.listClaims();
	await until(()=>b.rd.isLoaded(), 'B 预载完');
	const r = b.store.saveClaim({ claim, title: '乙窗口' });
	b.store.saveClaimRun(r.entry.id, heavyRun(1000, b.store.claimFingerprint(claim)));
	await until(()=>stored()[0].lastRun.detailsExternal === true, 'B 落盘并瘦身');
	const orig = FIDB.IDBDatabase.prototype.transaction; let broken = true;
	jest.spyOn(FIDB.IDBDatabase.prototype, 'transaction').mockImplementation(function(...args){ if(broken && args[1] === 'readonly'){ const e = new Error('closed'); e.name = 'InvalidStateError'; throw e; } return orig.apply(this, args); });
	const runOf = ()=>a.store.listClaims().find((e)=>e.id === r.entry.id).lastRun;
	runOf();
	await until(()=>runOf().detailsUnreadable === true, '标读不出');
	broken = false;
	await until(()=>Object.keys(runOf().names || {}).length === 60, '自动再试后读到');
});

test('另一个窗口改了断语库(storage 事件):之前「库里没有」的结论作废,再补读到就并回', async ()=>{
	const a = fresh();
	a.store.listClaims();
	await until(()=>a.rd.isLoaded(), '预载完');
	window.localStorage.setItem(KEY, JSON.stringify([{ id: 'x1', title: '甲', claim, createdAt: 1, updatedAt: 1, lastRun: shell(500, 'fpq') }]));
	await until(()=>a.store.listClaims()[0].lastRun.detailsMissing === true, '先判不在本机');
	await a.rd.put('x1|fpq@500', DET('后来写的'));                // 另一个窗口(同一个库)后来才落成的那份
	a.rd.__dropFromMirrorForTests('x1|fpq@500');                   // 本窗口镜像里没有(只在库里)
	window.dispatchEvent(new window.StorageEvent('storage', { key: KEY }));
	await until(()=>a.store.listClaims()[0].lastRun.names && Object.keys(a.store.listClaims()[0].lastRun.names).length === 1, '再补读到');
});

test('🔴 彻底删除时明细库那一下没删成:记墓碑,下次清孤儿时补删,删成即撤墓碑(不让人名留在库里)', async ()=>{
	const realNow = Date.now; let off = 0;
	jest.spyOn(Date, 'now').mockImplementation(()=>realNow() + off);
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const r = store.saveClaim({ claim, title: '甲' });
	const fp = store.claimFingerprint(claim);
	store.saveClaimRun(r.entry.id, heavyRun(1000, fp));
	const rid = rd.runDetailId(r.entry.id, { at: 1000, claimFp: fp });
	await until(()=>rd.isPersisted(rid), '落盘');
	const keep = store.saveClaim({ claim, title: '乙(留着,让清孤儿有活儿可看)' });
	store.saveClaimRun(keep.entry.id, heavyRun(2000, fp));
	await until(()=>rd.isPersisted(rd.runDetailId(keep.entry.id, { at: 2000, claimFp: fp })), '乙落盘');
	const orig = FIDB.IDBDatabase.prototype.transaction; let broken = true;
	jest.spyOn(FIDB.IDBDatabase.prototype, 'transaction').mockImplementation(function(...args){ if(broken && args[1] === 'readwrite'){ const e = new Error('closed'); e.name = 'InvalidStateError'; throw e; } return orig.apply(this, args); });
	expect(store.removeClaim(r.entry.id, { permanent: true }).ok).toBe(true);
	await until(()=>JSON.parse(window.localStorage.getItem('horosa.verify.rundetails.drops.v1') || '[]').indexOf(r.entry.id) >= 0, '记墓碑');
	expect((await idbRecords()).map((x)=>x.id)).toContain(rid);      // 库里那一份还在
	broken = false; off = 10 * 60 * 1000;
	store.saveClaimRun(keep.entry.id, heavyRun(3000, fp));            // 再有一次落盘 → 清孤儿 → 补删
	await until(()=>JSON.parse(window.localStorage.getItem('horosa.verify.rundetails.drops.v1') || '[]').length === 0, '墓碑撤掉');
	expect((await idbRecords()).map((x)=>x.id)).not.toContain(rid);
});

test('🔴 另一个窗口彻底删掉的断语:本窗口记的「已落盘」作废(这条再回来时不按过期记号把内联明细瘦掉);还在的不动、库读不出来不动', async ()=>{
	const { store, rd } = fresh();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载完');
	const fp = store.claimFingerprint(claim);
	const a = store.saveClaim({ claim, title: '甲' }).entry;
	const b = store.saveClaim({ claim, title: '乙' }).entry;
	store.saveClaimRun(a.id, heavyRun(1000, fp));
	store.saveClaimRun(b.id, heavyRun(2000, fp));
	await until(()=>stored().every((e)=>e.lastRun && e.lastRun.detailsExternal === true), '两条都落盘并瘦身');
	const idA = rd.runDetailId(a.id, { at: 1000, claimFp: fp });
	const idB = rd.runDetailId(b.id, { at: 2000, claimFp: fp });
	expect([rd.isPersisted(idA), rd.isPersisted(idB)]).toEqual([true, true]);
	const good = stored();
	// 断语库那把键在别的窗口被写坏:看不出谁还在,一个记号都不撤
	window.localStorage.setItem(KEY, '{坏了');
	window.dispatchEvent(new window.StorageEvent('storage', { key: KEY }));
	expect([rd.isPersisted(idA), rd.isPersisted(idB)]).toEqual([true, true]);
	// 另一个窗口彻底删掉甲(库里没有、回收站里也没有)
	window.localStorage.setItem(KEY, JSON.stringify(good.filter((e)=>e.id !== a.id)));
	window.dispatchEvent(new window.StorageEvent('storage', { key: KEY }));
	expect(rd.isPersisted(idA)).toBe(false);
	expect(rd.isPersisted(idB)).toBe(true);
});

// ── 从文件并入去名导出的那份:本机那几次运行以本机为准,明细库里的人名表不被盖掉 ──
// 去名导出的文件里,同一次运行(同一时刻、同一指纹)人名表是空的、「看几例」的名字是空串;落到本机同一个明细编号上就会顶掉真人名表
async function exportedStripped(){
	const first = fresh();
	first.store.listClaims();
	await until(()=>first.rd.isLoaded(), '预载完');
	const made = first.store.saveClaim({ claim, title: '甲' }).entry;
	first.store.lockClaim(made.id);
	const fp = first.store.claimFingerprint(claim);
	first.store.saveClaimRun(made.id, heavyRun(1000, fp));
	await until(()=>stored()[0].lastRun.detailsExternal === true, '瘦身');
	const file = first.store.normalizeClaimEntry(first.store.stripPersonal(first.store.listClaims()[0]));
	expect(file.lastRun.at).toBe(1000);
	expect(file.lastRun.claimFp).toBe(fp);
	expect(file.lastRun.defExamples[0].yes[0].name).toBe('');
	return { file, rid: first.rd.runDetailId(made.id, { at: 1000, claimFp: fp }) };
}
const realNamesIn = async (rid)=>{ const rec = (await idbRecords()).find((x)=>x.id === rid); return rec ? Object.keys(rec.details.names).length : -1; };

test('🔴 重开软件、明细还没读出来时从文件并入去名导出的那份:同一次运行取本机那份 —— 读完后库里的人名表照旧', async ()=>{
	const { file, rid } = await exportedStripped();
	const { store, rd } = reopen();
	const before = store.listClaims()[0];
	expect(before.lastRun.detailsLoading).toBe(true);   // 手里只有瘦身后的壳
	const { mergeClaimEntries } = require('../verify/claimMerge');
	expect(store.replaceClaim(mergeClaimEntries(before, file, { localRunsWin: true })).ok).toBe(true);
	await until(()=>rd.isLoaded(), '预载完');
	await tick(40);
	expect(await realNamesIn(rid)).toBe(60);
	expect(Object.keys(store.listClaims()[0].lastRun.names)).toHaveLength(60);
	expect(store.listClaims()[0].lastRun.defExamples[0].yes[0].name).toMatch(/^某某某某0/);
});

test('🔴 明细库读不出来时从文件并入去名导出的那份:不盖;库恢复(重试读到)之后也不盖', async ()=>{
	const { file, rid } = await exportedStripped();
	const open = jest.spyOn(window.indexedDB, 'open').mockImplementation(()=>{ const req = {}; setTimeout(()=>{ if(req.onerror){ req.onerror(); } }, 0); return req; });
	const { store, rd } = reopen();
	store.listClaims();
	await until(()=>rd.isLoaded(), '预载结束');
	expect(rd.getLoadState()).toBe('failed');
	const before = store.listClaims()[0];
	expect(before.lastRun.detailsUnreadable).toBe(true);
	const { mergeClaimEntries } = require('../verify/claimMerge');
	expect(store.replaceClaim(mergeClaimEntries(before, file, { localRunsWin: true })).ok).toBe(true);
	expect(stored()[0].lastRun.detailsExternal).toBe(true);   // 存储里仍是壳(没把文件里那份内联进来)
	open.mockRestore();
	await store.retryRunDetails();
	await tick(40);
	expect(await realNamesIn(rid)).toBe(60);
	expect(Object.keys(store.listClaims()[0].lastRun.names)).toHaveLength(60);
});
