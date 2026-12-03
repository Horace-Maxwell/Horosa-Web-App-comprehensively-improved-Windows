// AI 分析页资料库:去重优先留挂着典籍批注 / 摘句 / 断语出处 / 引文的那本(挂着这些的重复份不删);
// 替换文件 / 覆盖导入换了新正文后「正文没随备份」的标记撤掉。
jest.mock('../../components/aianalysis/main/chatHelpers', ()=>({ asyncConfirm: jest.fn(async ()=>true), asyncInput: jest.fn(async ()=>'overwrite') }));
jest.mock('../aiAnalysisMaterial', ()=>({
	parseMaterialFile: jest.fn(async ()=>({ name: '新文件', fileName: 'new.txt', fileExt: 'txt', kind: 'text', fileHash: 'fh-new', textHash: 'th-new', extractedText: '新的正文', originBlob: 'TkVX', extractMeta: {} })),
	isSupportedMaterialFile: ()=>true, MATERIAL_IMPORT_EXTENSIONS: [], MATERIAL_BACKEND_MAX_BYTES: 1, oversizeForBackend: ()=>false, describeExtractTruncation: ()=>'',
}));
jest.mock('../aiAnalysisStore', ()=>{
	const puts = [];
	const db = new Map();   // 资料库里现存的那几份(去重搬正文时读改写用)
	return {
		__puts: puts, __db: db,
		AI_ANALYSIS_SCHEMA_VERSION: 9, AI_ANALYSIS_STORES: { materials: 'materials', materialChunks: 'material_chunks', materialEmbeddings: 'material_embeddings' },
		buildMaterialSearchText: (r)=>`${(r && r.name) || ''}`,
		putStoreRecord: jest.fn(async (store, rec)=>{ puts.push(rec); if(rec && rec.id){ db.set(rec.id, { ...rec }); } return rec; }),
		deleteStoreRecord: jest.fn(async ()=>true), deleteWhere: jest.fn(async ()=>0),
		getStoreRecord: jest.fn(async (store, id)=>(db.has(id) ? { ...db.get(id) } : null)),
		mergeStoreRecord: jest.fn(async (store, id, merger)=>{ const cur = db.has(id) ? { ...db.get(id) } : null; const next = merger(cur); if(!next){ return cur; } db.set(id, next); return next; }),
	};
});
import { dedupeMaterials, planMaterialDedupe, handleReplaceMaterial, handleImportFileLike, saveMaterialForm } from '../../components/aianalysis/main/materialActions';
import { saveDianjiNote } from '../dianjiNotes';
import { setDianjiMark } from '../dianjiState';
import { saveClaim } from '../verify/verifyStore';
import { draftFromQuote } from '../verify/claimDraft';
import { __puts, __db, deleteWhere } from '../aiAnalysisStore';

beforeEach(()=>{ window.localStorage.clear(); __puts.length = 0; __db.clear(); deleteWhere.mockClear(); });
const mat = (id, updatedAt, extra)=>({ id, name: id, fileHash: 'fh-1', updatedAt, ...(extra || {}) });

describe('资料库去重', ()=>{
	test('🔴 挂着典籍划线批注的那本较旧:留它、删较新的那份没挂东西的', async ()=>{
		const older = mat('material_old', '2026-01-01T00:00:00.000Z');
		const newer = mat('material_new', '2026-06-01T00:00:00.000Z');
		saveDianjiNote({ book: older.id, mine: true, chapter: 0, title: '书', anchor: { para: 0, start: 0, end: 2, exact: '天道' }, note: '批注' });
		const deleted = [];
		await dedupeMaterials({ materials: [newer, older], deleteMaterial: async (id)=>{ deleted.push(id); } });
		expect(deleted).toEqual([newer.id]);
	});
	test('🔴 摘句、断语出处、引文同样算挂着;两份都挂着就都不删', ()=>{
		const a = mat('material_a', '2026-01-01T00:00:00.000Z');
		const b = mat('material_b', '2026-02-01T00:00:00.000Z');
		const c = mat('material_c', '2026-03-01T00:00:00.000Z');
		setDianjiMark({ book: a.id, mine: true, chapter: 0, paragraph: 1, title: '书', text: '一句' }, true);
		saveClaim({ title: '断语', claim: draftFromQuote({}), source: { book: b.id, mine: true, title: '书' } });
		expect(planMaterialDedupe([c, b, a])).toEqual({ duplicates: [c], keptReferenced: 1, bodyMoves: [] });
		const cite = { id: 'material_cite', name: '《书》一段', tags: ['典籍引用'], citeKey: `mine:${c.id}:0:1-1` };
		const r = planMaterialDedupe([c, b, a, cite]);
		expect(r.duplicates).toEqual([]);
		expect(r.keptReferenced).toBe(2);
	});
	test('都没挂东西:照旧留最新保存的那份', ()=>{
		const a = mat('material_a', '2026-01-01T00:00:00.000Z');
		const b = mat('material_b', '2026-06-01T00:00:00.000Z');
		expect(planMaterialDedupe([a, b]).duplicates).toEqual([a]);
	});
	test('确认框写明优先留挂着批注 / 摘句 / 断语出处的那本', async ()=>{
		const { asyncConfirm } = require('../../components/aianalysis/main/chatHelpers');
		asyncConfirm.mockClear();
		await dedupeMaterials({ materials: [mat('material_a', '1'), mat('material_b', '2')], deleteMaterial: async ()=>{} });
		expect(asyncConfirm.mock.calls[0][0].content).toMatch(/优先留挂着典籍划线批注、摘句或断语出处的那本/);
	});
});

describe('去重不删掉唯一带正文的那份', ()=>{
	// 两台机器各加过同一文件(id 不同):不带正文的全量备份恢复回来,挂着批注的那本(A)没有正文,本机原有的那本(B)有
	const omitted = ()=>mat('material_A', '2026-01-01T00:00:00.000Z', { tags: ['藏书'], bodyOmitted: true, textHash: 'th-1' });
	const bodied = ()=>mat('material_B', '2026-06-01T00:00:00.000Z', { tags: ['资料'], textHash: 'th-1', extractedText: '天道 欲识三元万法宗', originBlob: 'QUJD', searchText: 'B' });
	const annotate = (id)=>saveDianjiNote({ book: id, mine: true, chapter: 0, title: '书', anchor: { para: 0, start: 0, end: 2, exact: '天道' }, note: '批注' });
	test('🔴 计划:留挂着批注的 A、记一笔「B 的正文搬到 A」', ()=>{
		const a = omitted(); const b = bodied();
		annotate(a.id);
		const plan = planMaterialDedupe([a, b]);
		expect(plan.duplicates).toEqual([b]);
		expect(plan.bodyMoves).toEqual([{ keeper: a, donor: b }]);
		// 留下的那本本来就有正文:不搬
		expect(planMaterialDedupe([mat('x1', '1', { extractedText: '有' }), mat('x2', '2', { extractedText: '有' })]).bodyMoves).toEqual([]);
	});
	test('🔴 先把 B 的正文搬到 A(名字、标签、id 留 A 的,撤掉「正文没随备份」),界面上那本跟着换,再删 B', async ()=>{
		const a = omitted(); const b = bodied();
		annotate(a.id);
		__db.set(a.id, a); __db.set(b.id, b);
		let state = [a, b];
		const deleted = [];
		await dedupeMaterials({ materials: state, deleteMaterial: async (id)=>{ deleted.push(id); }, setMaterials: (fn)=>{ state = fn(state); } });
		expect(deleted).toEqual([b.id]);
		const got = __db.get(a.id);
		expect(got).toMatchObject({ id: a.id, name: a.name, tags: ['藏书'], extractedText: b.extractedText, originBlob: b.originBlob, textHash: 'th-1' });
		expect(got).not.toHaveProperty('bodyOmitted');
		expect(state.find((m)=>m.id === a.id).extractedText).toBe(b.extractedText);
	});
	test('🔴 搬不成(库里 A 不在 / B 读不出正文):B 不删', async ()=>{
		const a = omitted(); const b = bodied();
		annotate(a.id);
		__db.set(b.id, b);   // A 不在库里
		const deleted = [];
		await dedupeMaterials({ materials: [a, b], deleteMaterial: async (id)=>{ deleted.push(id); }, setMaterials: ()=>{} });
		expect(deleted).toEqual([]);
		expect(__db.get(b.id).extractedText).toBe(b.extractedText);
	});
	test('🔴 没法让界面上那本跟着换(没交 setMaterials):不搬,带着正文的那份留着不删,提示写明', async ()=>{
		const { message } = require('antd');
		const spy = jest.spyOn(message, 'success').mockImplementation(()=>{});
		const a = omitted(); const b = bodied();
		annotate(a.id);
		__db.set(a.id, a); __db.set(b.id, b);
		const deleted = [];
		let said = '';
		try{ await dedupeMaterials({ materials: [a, b], deleteMaterial: async (id)=>{ deleted.push(id); } }); said = `${spy.mock.calls[0] && spy.mock.calls[0][0]}`; }finally{ spy.mockRestore(); }
		expect(deleted).toEqual([]);
		expect(__db.get(a.id).bodyOmitted).toBe(true);
		expect(said).toMatch(/带着留下的那本没有的正文/);
	});
});

describe('去重时 AI 页列表过时 / 清切块出错 / 提示的数', ()=>{
	const omitted = ()=>mat('material_A', '2026-01-01T00:00:00.000Z', { tags: ['藏书'], bodyOmitted: true, textHash: 'th-1' });
	const bodied = ()=>mat('material_B', '2026-06-01T00:00:00.000Z', { tags: ['资料'], textHash: 'th-1', extractedText: '天道 欲识三元万法宗', originBlob: 'QUJD', searchText: 'B' });
	const annotate = (id)=>saveDianjiNote({ book: id, mine: true, chapter: 0, title: '书', anchor: { para: 0, start: 0, end: 2, exact: '天道' }, note: `批注${Math.random()}` });
	const inDb = (m, extra)=>{ const { bodyOmitted, ...rest } = m; __db.set(m.id, { ...rest, ...(extra || {}) }); };
	test('🔴 留下的那本在库里早有同一文件的正文(别处已补回):不必搬、不清它的切块,来源照删,界面换成库里那份', async ()=>{
		const a = omitted(); const b = bodied();
		annotate(a.id);
		inDb(a, { extractedText: '已补回的正文', originBlob: 'WFla' }); __db.set(b.id, b);
		let state = [a, b];
		const deleted = [];
		await dedupeMaterials({ materials: state, deleteMaterial: async (id)=>{ deleted.push(id); }, setMaterials: (fn)=>{ state = fn(state); } });
		expect(deleted).toEqual([b.id]);
		expect(deleteWhere).not.toHaveBeenCalled();
		expect(__db.get(a.id).extractedText).toBe('已补回的正文');
		expect(state.find((m)=>m.id === a.id).extractedText).toBe('已补回的正文');
	});
	test('🔴 留下的那本已在别处换成了别的文件:不搬、来源不删、不清它的切块,提示写明', async ()=>{
		const { message } = require('antd');
		const spy = jest.spyOn(message, 'warning').mockImplementation(()=>{});
		const a = omitted(); const b = bodied();
		annotate(a.id);
		inDb(a, { fileHash: 'fh-other', textHash: 'th-other', extractedText: '另一个文件的正文' }); __db.set(b.id, b);
		const deleted = [];
		let said = '';
		try{ await dedupeMaterials({ materials: [a, b], deleteMaterial: async (id)=>{ deleted.push(id); }, setMaterials: ()=>{} }); said = `${spy.mock.calls[0] && spy.mock.calls[0][0]}`; }finally{ spy.mockRestore(); }
		expect(deleted).toEqual([]);
		expect(deleteWhere).not.toHaveBeenCalled();
		expect(__db.get(a.id).extractedText).toBe('另一个文件的正文');
		expect(said).toMatch(/1 本留下的那本已在别处换成了别的文件，没搬正文，带着正文的那份留着没删/);
	});
	test('🔴 搬成了、清旧切块那一下出错:仍按已搬处理(界面换成新那本、来源照删),切块没清成单独提示', async ()=>{
		const { message } = require('antd');
		const spy = jest.spyOn(message, 'success').mockImplementation(()=>{});
		const a = omitted(); const b = bodied();
		annotate(a.id);
		__db.set(a.id, a); __db.set(b.id, b);
		deleteWhere.mockImplementationOnce(async ()=>{ throw new Error('清不掉'); });
		let state = [a, b];
		const deleted = [];
		let said = '';
		try{ await dedupeMaterials({ materials: state, deleteMaterial: async (id)=>{ deleted.push(id); }, setMaterials: (fn)=>{ state = fn(state); } }); said = `${spy.mock.calls[0] && spy.mock.calls[0][0]}`; }finally{ spy.mockRestore(); }
		expect(deleted).toEqual([b.id]);
		expect(state.find((m)=>m.id === a.id).extractedText).toBe(b.extractedText);
		expect(said).toMatch(/其中 1 份先把正文搬到了留下的那本上/);
		expect(said).toMatch(/1 本搬完正文后旧的检索切块没清成/);
	});
	test('🔴 来源那份挂着批注(搬完不删):确认框不写「搬过去再删」;删除提示的「其中 N 份」只数删掉的', async ()=>{
		const { asyncConfirm } = require('../../components/aianalysis/main/chatHelpers');
		const { message } = require('antd');
		asyncConfirm.mockClear();
		const spy = jest.spyOn(message, 'success').mockImplementation(()=>{});
		const a = omitted(); const b = bodied();
		annotate(a.id); annotate(a.id); annotate(b.id);   // 两本都挂着:A 挂得多,留 A;B 搬完正文也不删
		const x1 = mat('material_x1', '2026-01-01T00:00:00.000Z', { fileHash: 'fh-2' });
		const x2 = mat('material_x2', '2026-02-01T00:00:00.000Z', { fileHash: 'fh-2' });
		__db.set(a.id, a); __db.set(b.id, b);
		let state = [a, b, x1, x2];
		const deleted = [];
		let said = '';
		try{ await dedupeMaterials({ materials: state, deleteMaterial: async (id)=>{ deleted.push(id); }, setMaterials: (fn)=>{ state = fn(state); } }); said = `${spy.mock.calls[0] && spy.mock.calls[0][0]}`; }finally{ spy.mockRestore(); }
		const content = asyncConfirm.mock.calls[0][0].content;
		expect(content).not.toMatch(/搬过去再删/);
		expect(content).toMatch(/那几份重复挂着批注等，搬完留着不删/);
		expect(deleted).toEqual([x1.id]);
		expect(__db.get(a.id).extractedText).toBe(b.extractedText);       // 正文照样搬过去了
		expect(said).toMatch(/^已删除 1 份重复资料/);
		expect(said).not.toMatch(/其中/);
	});
});

describe('去重只认最新那一轮', ()=>{
	test('确认框开着时又开了一轮去重:旧的那轮确认后不再搬、不再删(不与新的那一轮删同几份)', async ()=>{
		const { asyncConfirm } = require('../../components/aianalysis/main/chatHelpers');
		let release = null;
		asyncConfirm.mockImplementationOnce(()=>new Promise((r)=>{ release = r; }));
		const a = mat('material_a', '2026-01-01T00:00:00.000Z');
		const b = mat('material_b', '2026-06-01T00:00:00.000Z');
		const deleted = [];
		const del = async (id)=>{ deleted.push(id); };
		const first = dedupeMaterials({ materials: [a, b], deleteMaterial: del, setMaterials: ()=>{} });
		await dedupeMaterials({ materials: [a, b], deleteMaterial: del, setMaterials: ()=>{} });
		release(true);
		await first;
		expect(deleted).toEqual([a.id]);
	});
});

describe('多窗口下编辑保存不抹掉搬来的正文', ()=>{
	const form = (values)=>({ validateFields: async ()=>({ name: '新名', tags: '藏书, 子平', folderId: null, schools: [], extractedText: '', ...(values || {}) }) });
	const noop = ()=>{};
	test('🔴 别的窗口去重时把正文搬到了这本上、这个窗口的列表还是没正文的旧样子:在这里改名字 / 标签,库里那份正文照留、不清切块', async ()=>{
		const stale = { id: 'material_K', name: '旧名', tags: ['藏书'], fileHash: 'fh-1', bodyOmitted: true, extractedText: '' };
		__db.set(stale.id, { id: 'material_K', name: '旧名', tags: ['藏书'], fileHash: 'fh-1', textHash: 'th-1', extractedText: '搬来的正文', originBlob: 'QUJD' });
		let state = [stale];
		await saveMaterialForm({ materialForm: form(), editingMaterial: stale, setMaterials: (fn)=>{ state = fn(state); }, setMaterialModalOpen: noop, setEditingMaterial: noop });
		const got = __db.get('material_K');
		expect(got).toMatchObject({ name: '新名', tags: ['藏书', '子平'], extractedText: '搬来的正文', originBlob: 'QUJD', textHash: 'th-1' });
		expect(got).not.toHaveProperty('bodyOmitted');
		expect(state[0].extractedText).toBe('搬来的正文');
		expect(deleteWhere).not.toHaveBeenCalled();
	});
	test('表单里真改了正文:照表单写,旧切块与向量清掉;新建的一份照旧新建', async ()=>{
		const cur = { id: 'material_K', name: '旧名', tags: ['藏书'], fileHash: 'fh-1', extractedText: '原来的正文' };
		__db.set(cur.id, { ...cur });
		let state = [cur];
		await saveMaterialForm({ materialForm: form({ extractedText: '手改的正文' }), editingMaterial: cur, setMaterials: (fn)=>{ state = fn(state); }, setMaterialModalOpen: noop, setEditingMaterial: noop });
		expect(__db.get(cur.id).extractedText).toBe('手改的正文');
		expect(deleteWhere.mock.calls.map((c)=>c[2] && c[2].value)).toEqual([cur.id, cur.id]);
		state = [];
		await saveMaterialForm({ materialForm: form({ name: '新的一份', extractedText: '笔记' }), editingMaterial: null, setMaterials: (fn)=>{ state = fn(state); }, setMaterialModalOpen: noop, setEditingMaterial: noop });
		expect(state[0]).toMatchObject({ name: '新的一份', extractedText: '笔记', kind: 'note' });
	});
});

describe('门面接上「先搬正文再删」', ()=>{
	test('AI 页门面调去重时把 setMaterials 一并交进去(没交 = 只走「带正文的不删」兜底)', ()=>{
		const { readSource } = require('./helpers/sourceSet');   // 门面 + 子模块全集
		const src = readSource(require('path').join(__dirname, '../../components/aianalysis/AIAnalysisMain.js'));
		expect(src.includes('dedupeMaterialsImpl({ materials, deleteMaterial, setMaterials }')).toBe(true);
	});
});

describe('换了新正文撤掉「正文没随备份」', ()=>{
	test('🔴 替换文件:id、书名、标签照旧,正文换新,不再标没带正文', async ()=>{
		const m = { id: 'material_x', name: '我的书', tags: ['藏书'], folderId: 'f1', fileHash: 'fh-1', bodyOmitted: true };
		await handleReplaceMaterial({ setMaterials: ()=>{} }, m, {});
		const saved = __puts[__puts.length - 1];
		expect(saved).toMatchObject({ id: 'material_x', name: '我的书', tags: ['藏书'], extractedText: '新的正文' });
		expect(saved).not.toHaveProperty('bodyOmitted');
	});
	test('🔴 导入同一文件选「覆盖」:同样撤掉标记', async ()=>{
		const dup = { id: 'material_x', name: '我的书', tags: ['藏书'], fileHash: 'fh-new', bodyOmitted: true };
		const r = await handleImportFileLike({ materials: [dup], loadWorkspace: async ()=>{}, saveImportedMaterial: async ()=>null }, {});
		expect(r).toBe('overwritten');
		const saved = __puts[__puts.length - 1];
		expect(saved.extractedText).toBe('新的正文');
		expect(saved).not.toHaveProperty('bodyOmitted');
	});
});
