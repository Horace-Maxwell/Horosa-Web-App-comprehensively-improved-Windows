// 全量备份「藏书带不带正文」:
//   · 不带 = 藏书条目只留书目 / 指纹 / 其余字段,去掉原文件与正文、记 bodyOmitted;别的资料原样;包上标 bookBodiesOmitted;
//   · 不传选项(自动备份走这条)= 照旧全带;
//   · 恢复:本机没有的书写进来(标「正文没随备份」),本机已有同一本(有正文)的不被覆盖;
//   · 重新添加同一文件:补回到原条目(同 id、标签与其余字段留原样),这回抽出的文字与备份时不同要如实提示。
jest.mock('../ziweiCustomTablesPersist', ()=>({
	mirrorZiweiCustomTable: jest.fn(()=>Promise.resolve(null)),
	restoreZiweiCustomTablesOnce: jest.fn(()=>Promise.resolve([])),
}));

if(typeof window.indexedDB !== 'undefined'){
	throw new Error('前提失效:jsdom 已定义 indexedDB,fake-indexeddb 的装载顺序需重审');
}
require('fake-indexeddb/auto');
const FIDB = require('fake-indexeddb');

// 每次拿一份新开的存储模块:主模块表里已载过的(本文件有用例在顶层 require 过界面模块,会连带载入)isolateModules 会沿用那份,
// 先清掉主表,下面拿到的才连着这次新换的 indexedDB
function load(){
	const out = {};
	jest.resetModules();
	jest.isolateModules(()=>{
		out.ub = require('../unifiedBackup');
		out.st = require('../aiAnalysisStore');
	});
	return out;
}

const BOOK = { id: 'material_book1', name: '滴天髓', tags: ['藏书'], fileHash: 'fh-1', textHash: 'th-1', kind: 'text', extractedText: '天道 欲识三元万法宗', originBlob: 'QUJD'.repeat(50), searchText: '天道 欲识三元万法宗', extractMeta: { chars: 9 } };
const OTHER = { id: 'material_other', name: '笔记', tags: ['资料'], extractedText: '这条不是藏书', originBlob: 'WFla' };

beforeEach(()=>{ window.localStorage.clear(); });

async function seeded(){
	window.indexedDB = new FIDB.IDBFactory();
	const m = load();
	await m.st.putStoreRecord('materials', BOOK, 'material');
	await m.st.putStoreRecord('materials', OTHER, 'material');
	return m;
}

describe('全量备份 · 藏书正文', ()=>{
	it('估体积只算藏书', async ()=>{
		const { ub, st } = await seeded();
		const n = await ub.estimateBookBodyBytes();
		const b = await st.getStoreRecord('materials', BOOK.id);   // 存的时候 searchText 会重组,按库里那份算
		const expected = b.extractedText.length * 3 + b.searchText.length * 3 + b.originBlob.length;
		expect(n).toBe(expected);
		expect(ub.BOOK_BODY_ASK_BYTES).toBe(20 * 1024 * 1024);
	});

	it('🔴 不带正文:藏书去掉原文件与正文、记 bodyOmitted;别的资料原样;包上有标记', async ()=>{
		const { ub } = await seeded();
		const m = await ub.buildFullUnifiedManifest({ omitBookBodies: true });
		expect(m.bookBodiesOmitted).toBe(true);
		const mats = m.aiWorkspace.stores.materials;
		const book = mats.find((r)=>r.id === BOOK.id);
		expect(book.bodyOmitted).toBe(true);
		['extractedText', 'originBlob', 'searchText'].forEach((k)=>{ expect(book).not.toHaveProperty(k); });
		expect(book).toMatchObject({ name: '滴天髓', fileHash: 'fh-1', textHash: 'th-1', tags: ['藏书'], extractMeta: { chars: 9 } });
		const other = mats.find((r)=>r.id === OTHER.id);
		expect(other.extractedText).toBe(OTHER.extractedText);
		expect(other.originBlob).toBe(OTHER.originBlob);
		expect(other.bodyOmitted).toBeUndefined();
	});

	it('🔴 不传选项(自动备份走这条)照旧全带', async ()=>{
		const { ub } = await seeded();
		const m = await ub.buildFullUnifiedManifest();
		expect(m.bookBodiesOmitted).toBeUndefined();
		const book = m.aiWorkspace.stores.materials.find((r)=>r.id === BOOK.id);
		expect(book.extractedText).toBe(BOOK.extractedText);
		expect(book.originBlob).toBe(BOOK.originBlob);
		expect(book.bodyOmitted).toBeUndefined();
	});

	it('🔴 恢复:本机没有的书写进来(标正文没随备份);本机已有同一本(有正文)的不被覆盖', async ()=>{
		const { ub } = await seeded();
		const m = JSON.parse(JSON.stringify(await ub.buildFullUnifiedManifest({ omitBookBodies: true })));
		// 新机器:空库
		window.indexedDB = new FIDB.IDBFactory();
		const fresh = load();
		await fresh.ub.restoreUnifiedBackup(m);
		const got = await fresh.st.getStoreRecord('materials', BOOK.id);
		expect(got.bodyOmitted).toBe(true);
		expect(got.extractedText).toBeUndefined();
		// 本机已有正文:不动
		window.indexedDB = new FIDB.IDBFactory();
		const local = load();
		await local.st.putStoreRecord('materials', BOOK, 'material');
		await local.ub.restoreUnifiedBackup(m);
		const kept = await local.st.getStoreRecord('materials', BOOK.id);
		expect(kept.extractedText).toBe(BOOK.extractedText);
		expect(kept.bodyOmitted).toBeUndefined();
	});
});

describe('重新添加同一文件补回正文', ()=>{
	const { pickSameFileBook, bookRecordFromParsed, DIANJI_BOOK_TAG } = require('../dianjiBookTag');
	const omitted = { id: 'material_book1', name: '我改过的书名', tags: ['藏书', '子平'], folderId: 'f1', fileHash: 'fh-1', textHash: 'th-1', bodyOmitted: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', pinned: true };
	const parsed = { fileName: 'dts.txt', fileExt: 'txt', kind: 'text', size: 12, fileHash: 'fh-1', textHash: 'th-1', originBlob: 'QUJD', extractedText: '天道', extractMeta: { chars: 2 } };

	it('同指纹先认没带正文的那本', ()=>{
		const withBody = { id: 'material_x', fileHash: 'fh-1', extractedText: '有' };
		expect(pickSameFileBook([withBody, omitted], 'fh-1').id).toBe('material_book1');
		expect(pickSameFileBook([withBody], 'fh-1').id).toBe('material_x');
		expect(pickSameFileBook([withBody], 'fh-2')).toBe(null);
		expect(pickSameFileBook([withBody], '')).toBe(null);
	});

	it('🔴 补回:同 id、标签 / 文件夹 / 其余字段留原样,去掉 bodyOmitted,正文写上,更新时间记这一回', ()=>{
		const { rec, textDrift } = bookRecordFromParsed(parsed, '我改过的书名', { refill: omitted, schemaVersion: 9, now: '2026-11-26T00:00:00.000Z' });
		expect(textDrift).toBe(false);
		expect(rec).toMatchObject({ id: 'material_book1', name: '我改过的书名', tags: ['藏书', '子平'], folderId: 'f1', createdAt: '2026-01-01T00:00:00.000Z', pinned: true, extractedText: '天道', originBlob: 'QUJD', schemaVersion: 9, updatedAt: '2026-11-26T00:00:00.000Z' });
		expect(rec).not.toHaveProperty('bodyOmitted');
	});

	it('🔴 这回抽出的文字与备份时不同 → textDrift(要提示划线可能对不准)', ()=>{
		const { textDrift } = bookRecordFromParsed({ ...parsed, textHash: 'th-NEW' }, 'x', { refill: omitted });
		expect(textDrift).toBe(true);
	});

	it('不是补回:新条目只带藏书标签、无 id', ()=>{
		const { rec } = bookRecordFromParsed(parsed, '新书', { refill: { ...omitted, bodyOmitted: false } });
		expect(rec.id).toBeUndefined();
		expect(rec.tags).toEqual([DIANJI_BOOK_TAG]);
		expect(rec.folderId).toBe(null);
	});
});

describe('恢复预览的说明', ()=>{
	it('不带正文的包写明;普通包不写', ()=>{
		const { bookBodiesOmittedNote } = require('../../components/user/unifiedRestoreFlow');
		expect(bookBodiesOmittedNote({ bookBodiesOmitted: true })).toContain('重新添加同一文件即补回正文');
		expect(bookBodiesOmittedNote({})).toBe('');
		expect(bookBodiesOmittedNote(null)).toBe('');
	});
});

describe('「藏书」判据与「我的藏书」列表一致', ()=>{
	const { isBookBodyMaterial } = require('../dianjiBookTag');
	test('🔴 文件读进来的资料都算(在 AI 分析资料库上传的也算);引文段 / 存回的 AI 解释不算;手记(没有文件)不算', ()=>{
		expect(isBookBodyMaterial({ tags: ['资料'], fileHash: 'fh' })).toBe(true);
		expect(isBookBodyMaterial({ tags: ['藏书'] })).toBe(true);
		expect(isBookBodyMaterial({ tags: ['典籍引用'], fileHash: 'fh' })).toBe(false);
		expect(isBookBodyMaterial({ tags: ['典籍笔记'] })).toBe(false);
		expect(isBookBodyMaterial({ tags: ['资料'] })).toBe(false);
		expect(isBookBodyMaterial(null)).toBe(false);
	});
	test('🔴 AI 分析资料库上传的大文件也随「不带正文」剥掉', async ()=>{
		window.indexedDB = new FIDB.IDBFactory();
		const { ub, st } = load();
		await st.putStoreRecord('materials', { id: 'material_pdf', name: '上传的书', tags: ['资料'], fileHash: 'fh-pdf', extractedText: '正文'.repeat(10), originBlob: 'QUJD' }, 'material');
		const m = await ub.buildFullUnifiedManifest({ omitBookBodies: true });
		const rec = m.aiWorkspace.stores.materials.find((r)=>r.id === 'material_pdf');
		expect(rec.bodyOmitted).toBe(true);
		expect(rec.extractedText).toBeUndefined();
		expect(await ub.estimateBookBodyBytes()).toBeGreaterThan(0);
	});
});

describe('全量恢复补回正文', ()=>{
	const OMITTED = { id: 'material_book1', name: '我改过的书名', tags: ['藏书', '子平'], fileHash: 'fh-1', textHash: 'th-1', kind: 'text', bodyOmitted: true };
	const pkgOf = (rec)=>({ format: 'horosa-unified-backup', version: 2, raw: {}, aiWorkspace: { stores: { materials: [rec] } } });

	it('🔴 本机那本没带正文、包里同一个文件带着正文:补回到本机那条(同 id、书名标签留本机的、去掉 bodyOmitted),结果另计一项', async ()=>{
		window.indexedDB = new FIDB.IDBFactory();
		const { ub, st } = load();
		await st.putStoreRecord('materials', OMITTED, 'material');
		const rows = await ub.restoreUnifiedBackup(pkgOf({ ...BOOK, name: '包里的书名', tags: ['藏书'] }));
		const got = await st.getStoreRecord('materials', BOOK.id);
		expect(got).toMatchObject({ name: '我改过的书名', tags: ['藏书', '子平'], extractedText: BOOK.extractedText, originBlob: BOOK.originBlob });
		expect(got.bodyOmitted).toBeUndefined();
		const row = rows.find((r)=>r.key === 'aiWorkspace');
		expect(row.ok).toBe(true);
		expect(row.detail).toContain('补回正文 1 本');
		expect(row.refilledBooks).toBe(1);
	});

	it('🔴 指纹不同(本机那本换过文件)不补;本机没有指纹时按 id 补;包里那份也没正文不补', async ()=>{
		window.indexedDB = new FIDB.IDBFactory();
		const a = load();
		await a.st.putStoreRecord('materials', OMITTED, 'material');
		const r1 = await a.ub.restoreUnifiedBackup(pkgOf({ ...BOOK, fileHash: 'fh-other' }));
		expect((await a.st.getStoreRecord('materials', BOOK.id)).bodyOmitted).toBe(true);
		expect(r1.find((r)=>r.key === 'aiWorkspace').detail).not.toContain('补回正文');
		const r2 = await a.ub.restoreUnifiedBackup(pkgOf({ ...OMITTED, name: '包里也没正文' }));
		expect((await a.st.getStoreRecord('materials', BOOK.id)).bodyOmitted).toBe(true);
		expect(r2.find((r)=>r.key === 'aiWorkspace').detail).not.toContain('补回正文');
		window.indexedDB = new FIDB.IDBFactory();
		const b = load();
		await b.st.putStoreRecord('materials', { ...OMITTED, fileHash: '' }, 'material');
		await b.ub.restoreUnifiedBackup(pkgOf(BOOK));
		const got = await b.st.getStoreRecord('materials', BOOK.id);
		expect(got.extractedText).toBe(BOOK.extractedText);
		expect(got.bodyOmitted).toBeUndefined();
	});

	it('🔴 按指纹跨编号补回:本机那本(A)正文没随备份,包里同一文件那份编号是 C、带着正文 → 补到 A 上;C 照常作为另一条写入', async ()=>{
		window.indexedDB = new FIDB.IDBFactory();
		const { ub, st } = load();
		await st.putStoreRecord('materials', OMITTED, 'material');
		const rows = await ub.restoreUnifiedBackup(pkgOf({ ...BOOK, id: 'material_C', name: '包里的书名' }));
		const a = await st.getStoreRecord('materials', OMITTED.id);
		expect(a).toMatchObject({ name: '我改过的书名', tags: ['藏书', '子平'], extractedText: BOOK.extractedText, originBlob: BOOK.originBlob });
		expect(a.bodyOmitted).toBeUndefined();
		expect((await st.getStoreRecord('materials', 'material_C')).extractedText).toBe(BOOK.extractedText);
		const row = rows.find((r)=>r.key === 'aiWorkspace');
		expect(row.detail).toContain('补回正文 1 本');
		expect(row.refilledBooks).toBe(1);
	});
	it('🔴 两台机器各加过同一文件(编号不同):不带正文的包恢复到另一台,包里那本(挂着批注的 A)写入时就用本机那本(B)的正文补上', async ()=>{
		window.indexedDB = new FIDB.IDBFactory();
		const { ub, st } = load();
		await st.putStoreRecord('materials', { ...BOOK, id: 'material_B', name: '本机那本' }, 'material');
		const rows = await ub.restoreUnifiedBackup(pkgOf({ ...OMITTED, id: 'material_A', name: '挂着批注的那本' }));
		const a = await st.getStoreRecord('materials', 'material_A');
		expect(a).toMatchObject({ name: '挂着批注的那本', tags: ['藏书', '子平'], extractedText: BOOK.extractedText, originBlob: BOOK.originBlob });
		expect(a.bodyOmitted).toBeUndefined();
		expect((await st.getStoreRecord('materials', 'material_B')).extractedText).toBe(BOOK.extractedText);   // 本机那本不动
		const row = rows.find((r)=>r.key === 'aiWorkspace');
		expect(row.detail).toMatch(/备份里没带正文的 1 本用同一文件的正文补上/);
		expect(row.filledOnWriteBooks).toBe(1);
		// 文件不同的不补:照旧标正文没随备份
		window.indexedDB = new FIDB.IDBFactory();
		const other = load();
		await other.st.putStoreRecord('materials', { ...BOOK, id: 'material_B', fileHash: 'fh-other' }, 'material');
		await other.ub.restoreUnifiedBackup(pkgOf({ ...OMITTED, id: 'material_A' }));
		expect((await other.st.getStoreRecord('materials', 'material_A')).bodyOmitted).toBe(true);
	});
	it('预览:包里带着藏书正文时写明会补回', ()=>{
		const { ub } = load();
		const rows = ub.previewUnifiedRestore(pkgOf(BOOK));
		expect(rows.find((r)=>r.key === 'aiWorkspace').detail).toContain('会补回');
		expect(ub.previewUnifiedRestore(pkgOf(OTHER)).find((r)=>r.key === 'aiWorkspace').detail).not.toContain('会补回');
	});
});

describe('典籍页重新添加同一文件补回正文:补在库里现存那份上', ()=>{
	const parsed = { fileName: 'dts.txt', fileExt: 'txt', kind: 'text', size: 12, fileHash: 'fh-1', textHash: 'th-1', originBlob: 'QUJD', extractedText: '天道', extractMeta: { chars: 2 } };
	it('🔴 打开列表之后在别处改过标签 / 文件夹 / 备注:补回正文后这些改动都还在(不按旧快照整份盖)', async ()=>{
		window.indexedDB = new FIDB.IDBFactory();
		jest.resetModules();   // 同 load():先清掉主模块表里那份存储模块
		let st = null; let mine = null;
		jest.isolateModules(()=>{ st = require('../aiAnalysisStore'); mine = require('../../components/dianji/DianJiMine'); });
		const snapshot = { id: 'material_book1', name: '我的书', tags: ['藏书'], fileHash: 'fh-1', textHash: 'th-1', bodyOmitted: true };
		await st.putStoreRecord('materials', snapshot, 'material');
		await st.putStoreRecord('materials', { ...snapshot, tags: ['藏书', '子平'], folderId: 'f9', note: '别处加的备注' }, 'material');
		const r = await mine.refillBookBody(snapshot.id, parsed, '我的书', { now: '2026-11-28T00:00:00.000Z' });
		expect(r.textDrift).toBe(false);
		const got = await st.getStoreRecord('materials', snapshot.id);
		expect(got).toMatchObject({ tags: ['藏书', '子平'], folderId: 'f9', note: '别处加的备注', extractedText: '天道', originBlob: 'QUJD', updatedAt: '2026-11-28T00:00:00.000Z' });
		expect(got.bodyOmitted).toBeUndefined();
		expect((await mine.refillBookBody('material_gone', parsed, 'x')).rec).toBe(null);
		expect(await st.getStoreRecord('materials', 'material_gone')).toBeFalsy();
	});
	it('🔴 库暂时打不开(内存回退期):回「打不开」,不当成那本刚被删了 —— 不补、也不另建一本', async ()=>{
		const failing = { open(){ const req = {}; setTimeout(()=>{ const e = new Error('UnknownError (simulated)'); e.name = 'UnknownError'; req.error = e; if(typeof req.onerror === 'function'){ req.onerror(); } }, 0); return req; }, deleteDatabase(){ return {}; } };
		window.indexedDB = failing;
		jest.resetModules();   // 同 load():先清掉主模块表里那份存储模块
		let st = null; let mine = null;
		jest.isolateModules(()=>{ st = require('../aiAnalysisStore'); mine = require('../../components/dianji/DianJiMine'); });
		const r = await mine.refillBookBody('material_book1', parsed, '我的书');
		expect(r).toMatchObject({ rec: null, unavailable: true });
		expect(st.getAiStoreHealth().degraded).toBe(true);
		expect(await st.listStoreRecords('materials')).toEqual([]);
		expect(mine.BOOK_STORE_UNAVAILABLE_TEXT).toMatch(/暂时打不开/);
	});
});
