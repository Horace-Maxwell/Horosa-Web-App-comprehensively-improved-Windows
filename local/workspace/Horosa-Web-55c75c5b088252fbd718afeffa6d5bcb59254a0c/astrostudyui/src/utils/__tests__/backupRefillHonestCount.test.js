// 全量恢复补藏书正文的结果照实数:「补回正文」只数合并函数真补了的(库里那本早已有正文、没补的不算);
// 「写入时用同一文件的正文补上」写进去了才算;补正文时正文、文字指纹、抽取信息(截断与否)成套搬。
jest.mock('../ziweiCustomTablesPersist', ()=>({
	mirrorZiweiCustomTable: jest.fn(()=>Promise.resolve(null)),
	restoreZiweiCustomTablesOnce: jest.fn(()=>Promise.resolve([])),
}));
// 存储层原样透传;用例可临时改 getStoreRecord(模拟「读的那一刻还没正文、写的那一刻别处已补上」)与 putStoreRecord(模拟写入失败)
const mockHooks = { get: null, put: null };
jest.mock('../aiAnalysisStore', ()=>{
	const real = jest.requireActual('../aiAnalysisStore');
	return {
		...real,
		getStoreRecord: (...a)=>(mockHooks.get ? mockHooks.get(real, ...a) : real.getStoreRecord(...a)),
		putStoreRecord: (...a)=>(mockHooks.put ? mockHooks.put(real, ...a) : real.putStoreRecord(...a)),
	};
});

if(typeof window.indexedDB !== 'undefined'){
	throw new Error('前提失效:jsdom 已定义 indexedDB,fake-indexeddb 的装载顺序需重审');
}
require('fake-indexeddb/auto');
const FIDB = require('fake-indexeddb');
const { withBookBodyFrom } = require('../dianjiBookTag');

function load(){
	const out = {};
	jest.resetModules();
	jest.isolateModules(()=>{
		out.ub = require('../unifiedBackup');
		out.st = require('../aiAnalysisStore');
	});
	return out;
}
beforeEach(()=>{ window.localStorage.clear(); mockHooks.get = null; mockHooks.put = null; window.indexedDB = new FIDB.IDBFactory(); });

const BOOK = { id: 'material_book1', name: '滴天髓', tags: ['藏书'], fileHash: 'fh-1', textHash: 'th-1', kind: 'text', extractedText: '天道 欲识三元万法宗', originBlob: 'QUJD', searchText: '天道', extractMeta: { chars: 9 } };
const OMITTED = { id: 'material_book1', name: '我改过的书名', tags: ['藏书'], fileHash: 'fh-1', textHash: 'th-old', kind: 'text', bodyOmitted: true, extractMeta: { truncated: true, chars: 3 } };
const pkgOf = (recs)=>({ format: 'horosa-unified-backup', version: 2, raw: {}, aiWorkspace: { stores: { materials: recs } } });
const rowOf = (rows)=>rows.find((r)=>r.key === 'aiWorkspace');

describe('补正文时正文、文字指纹、抽取信息成套搬', ()=>{
	test('🔴 来源有抽取信息就一起带上(不留目标原来那份「截断了」);来源没有就把目标的删掉;文字指纹同样跟着来源', ()=>{
		const a = withBookBodyFrom(OMITTED, BOOK);
		expect(a).toMatchObject({ name: '我改过的书名', extractedText: BOOK.extractedText, originBlob: BOOK.originBlob, textHash: 'th-1', extractMeta: { chars: 9 } });
		expect(a).not.toHaveProperty('bodyOmitted');
		const { extractMeta, textHash, ...bare } = BOOK;
		const b = withBookBodyFrom(OMITTED, bare);
		expect(b.extractedText).toBe(BOOK.extractedText);
		expect(b).not.toHaveProperty('extractMeta');
		expect(b).not.toHaveProperty('textHash');
	});
});

describe('全量恢复补正文的计数照实', ()=>{
	test('🔴 读的那一刻本机那本还是「正文没随备份」、补的那一刻别处已经补上了:合并函数没补 —— 不算「补回正文」,算本机已有保留', async ()=>{
		const { ub, st } = load();
		await st.putStoreRecord('materials', { ...BOOK, name: '别处已补上' }, 'material');
		mockHooks.get = async (real, store, id)=>{ const r = await real.getStoreRecord(store, id); return store === 'materials' && r ? { ...OMITTED, id: r.id } : r; };
		const rows = await ub.restoreUnifiedBackup(pkgOf([{ ...BOOK, id: OMITTED.id, name: '包里的书名' }]));
		mockHooks.get = null;
		const row = rowOf(rows);
		expect(row.ok).toBe(true);
		expect(row.detail).not.toContain('补回正文');
		expect(row.refilledBooks).toBeUndefined();
		expect(row.detail).toMatch(/本机已有保留 1 条/);
		expect((await st.getStoreRecord('materials', OMITTED.id)).name).toBe('别处已补上');
	});
	test('🔴 包里这本没带正文、写入时用本机同一文件的正文补上:写进去了才算;写入失败记失败、不算补上', async ()=>{
		const { ub, st } = load();
		await st.putStoreRecord('materials', { ...BOOK, id: 'material_B', name: '本机那本' }, 'material');
		mockHooks.put = (real, store, rec, prefix)=>(store === 'materials' && rec && rec.id === 'material_A' ? Promise.reject(new Error('写不进')) : real.putStoreRecord(store, rec, prefix));
		const rows = await ub.restoreUnifiedBackup(pkgOf([{ ...OMITTED, id: 'material_A' }]));
		mockHooks.put = null;
		const row = rowOf(rows);
		expect(row.detail).not.toMatch(/用同一文件的正文补上/);
		expect(row.filledOnWriteBooks).toBeUndefined();
		expect(row.detail).toMatch(/失败 1 条/);
		expect(await st.getStoreRecord('materials', 'material_A')).toBe(null);
	});
});
