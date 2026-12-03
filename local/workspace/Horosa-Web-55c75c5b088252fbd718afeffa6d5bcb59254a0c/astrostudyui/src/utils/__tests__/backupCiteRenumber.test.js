// 全量备份恢复 · 典籍引文〔典N〕一台机器上一号一条:另一台机器的备份并进来,撞号的换新号、对话里引它的〔典N〕跟着改;
// 同一处同原文的不重复并;引文计数取较大者(删掉的号不再发出去)
jest.mock('../ziweiCustomTablesPersist', ()=>({
	mirrorZiweiCustomTable: jest.fn(()=>Promise.resolve(null)),
	restoreZiweiCustomTablesOnce: jest.fn(()=>Promise.resolve([])),
}));
if(typeof window.indexedDB !== 'undefined'){
	throw new Error('前提失效:jsdom 已定义 indexedDB,fake-indexeddb 的装载顺序需重审');
}
require('fake-indexeddb/auto');
const FIDB = require('fake-indexeddb');

function load(){
	const out = {};
	jest.isolateModules(()=>{
		out.ub = require('../unifiedBackup');
		out.st = require('../aiAnalysisStore');
	});
	return out;
}
const cite = (id, key, no, text)=>({ id, name: `引文${no}`, kind: 'note', tags: ['典籍引用'], citeKey: key, citeNo: no, extractedText: `【出处】《书》\n\n${text}` });

beforeEach(()=>{ window.localStorage.clear(); });

test('🔴 甲机的备份并进乙机:撞号的换新号、并进来的对话里〔典N〕跟着改;同一处同原文的不重复;计数取较大者', async ()=>{
	// 甲机:两条引文 + 一条引了它们的回答
	window.indexedDB = new FIDB.IDBFactory();
	const a = load();
	await a.st.putStoreRecord('materials', cite('A1', 'dianji:dts:0:1-1', 1, '甲木参天脱胎要火春不容金'), 'material');
	await a.st.putStoreRecord('materials', cite('A2', 'dianji:dts:0:2-2', 2, '乙木虽柔刲羊解牛怀丁抱丙'), 'material');
	await a.st.putStoreRecord('messages', { id: 'msgA', conversationId: 'cA', role: 'assistant', content: '书上说「甲木参天」〔典1〕,又「乙木虽柔」〔典2〕。' }, 'messages');
	window.localStorage.setItem('horosa.dianji.citeSeq.v1', JSON.stringify({ hwm: 2 }));
	const m = JSON.parse(JSON.stringify(await a.ub.buildFullUnifiedManifest()));
	// 乙机:自己的〔典1〕是别的书;另有与甲机 A2 同一处同原文的一条(号 5);计数用到过 8
	window.localStorage.clear();
	window.indexedDB = new FIDB.IDBFactory();
	const b = load();
	await b.st.putStoreRecord('materials', cite('B1', 'dianji:other:3:0-0', 1, '别的书里的一段完全不同的话'), 'material');
	await b.st.putStoreRecord('materials', cite('B5', 'dianji:dts:0:2-2', 5, '乙木虽柔刲羊解牛怀丁抱丙'), 'material');
	window.localStorage.setItem('horosa.dianji.citeSeq.v1', JSON.stringify({ hwm: 8 }));
	await b.ub.restoreUnifiedBackup(m);
	const mats = await b.st.listStoreRecords('materials');
	const byId = Object.fromEntries(mats.map((x)=>[x.id, x]));
	expect(byId.B1.citeNo).toBe(1);                 // 本机的号不动
	expect(byId.A1.citeNo).toBe(9);                 // 撞了 → 新号(大于本机用到过的 8)
	expect(byId.A2).toBeUndefined();                // 同一处同原文:不重复并
	const nos = mats.filter((x)=>Number.isInteger(x.citeNo)).map((x)=>x.citeNo);
	expect(new Set(nos).size).toBe(nos.length);     // 一号一条
	const msg = (await b.st.listStoreRecords('messages')).find((x)=>x.id === 'msgA');
	expect(msg.content).toBe('书上说「甲木参天」〔典9〕,又「乙木虽柔」〔典5〕。');
	expect(JSON.parse(window.localStorage.getItem('horosa.dianji.citeSeq.v1')).hwm).toBeGreaterThanOrEqual(9);
});

test('🔴 同一台机器的备份连恢复两次:第一次换过号的那条(同 id)第二次也认得出,新回答里的〔典N〕照样改号', async ()=>{
	window.indexedDB = new FIDB.IDBFactory();
	const a = load();
	await a.st.putStoreRecord('materials', cite('A1', 'dianji:dts:0:1-1', 1, '甲木参天脱胎要火春不容金'), 'material');
	await a.st.putStoreRecord('messages', { id: 'm1', conversationId: 'cA', role: 'assistant', content: '第一次:「甲木参天」〔典1〕' }, 'messages');
	const pack1 = JSON.parse(JSON.stringify(await a.ub.buildFullUnifiedManifest()));
	await a.st.putStoreRecord('messages', { id: 'm2', conversationId: 'cA', role: 'assistant', content: '第二次:「甲木参天」〔典1〕' }, 'messages');
	const pack2 = JSON.parse(JSON.stringify(await a.ub.buildFullUnifiedManifest()));
	window.localStorage.clear();
	window.indexedDB = new FIDB.IDBFactory();
	const b = load();
	await b.st.putStoreRecord('materials', cite('B1', 'dianji:other:3:0-0', 1, '别的书里的一段完全不同的话'), 'material');
	await b.ub.restoreUnifiedBackup(pack1);
	await b.ub.restoreUnifiedBackup(pack2);
	const mats = Object.fromEntries((await b.st.listStoreRecords('materials')).map((x)=>[x.id, x]));
	expect([mats.B1.citeNo, mats.A1.citeNo]).toEqual([1, 2]);
	const msgs = Object.fromEntries((await b.st.listStoreRecords('messages')).map((x)=>[x.id, x.content]));
	expect(msgs.m1).toBe('第一次:「甲木参天」〔典2〕');
	expect(msgs.m2).toBe('第二次:「甲木参天」〔典2〕');
});
