// 档案与数据:删除日志只读可见;存成择日方案只新增(同名不覆盖、满了不挤旧的);玄学史收藏可读。
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { __resetLedgerForTests } from '../aiTools/ledger';
import { setAgentEnabled } from '../aiAgent/prefs';
import { DELETED_LOG_KEY } from '../localRecordStore';
import { listSchemes, saveScheme } from '../../divination/zeri/schemeStore';
import { SCHEME_MAX } from '../../divination/zeri/schemeIdentity';
import { toggleBookmark } from '../../components/xuanshi/xuanshiBookmarks';

const ctx = ()=>({ origin: 'in-app', requestId: 'rd', dispatch: jest.fn() });
beforeEach(()=>{
	window.localStorage.clear(); __resetToolsForTests(); __resetLedgerForTests(); __resetWorkspaceBridgeForTests();
	registerWorkspaceBridge({ dispatch: jest.fn(), changeCond: jest.fn() });
	setAgentEnabled(true);
	registerBuiltinTools();
});

describe('删除日志', ()=>{
	test('只读列出(命盘 / 事盘分开筛、按名字搜、新删的在前),并写明只能由用户找回', async ()=>{
		window.localStorage.setItem(DELETED_LOG_KEY, JSON.stringify([
			{ store: 'chart', record: { cid: 'local-1', name: '旧档甲', birth: '1990-01-01 08:00:00' }, purgedAt: '2026-11-01 10:00:00' },
			{ store: 'case', record: { cid: 'local-2', event: '旧事', divTime: '2026-01-01 10:00:00' }, purgedAt: '2026-11-02 10:00:00' },
			{ store: 'chart', record: { cid: 'local-3', name: '旧档乙', birth: '1991-01-01 08:00:00' }, purgedAt: '2026-11-03 10:00:00' },
			{ store: 'chart' },
		]));
		const all = await runTool('list_records', { inDeletedLog: true }, ctx());
		expect(all.data.items.map((x)=>[x.cid, x.kind, x.title])).toEqual([['local-3', 'chart', '旧档乙'], ['local-2', 'case', '旧事'], ['local-1', 'chart', '旧档甲']]);
		expect(all.data.items.every((x)=>x.inDeletedLog === true)).toBe(true);
		expect(JSON.stringify(all.assumptions)).toContain('删除日志');
		expect((await runTool('list_records', { inDeletedLog: true, kind: 'case' }, ctx())).data.items.map((x)=>x.cid)).toEqual(['local-2']);
		expect((await runTool('list_records', { inDeletedLog: true, query: '甲' }, ctx())).data.items.map((x)=>x.cid)).toEqual(['local-1']);
		window.localStorage.setItem(DELETED_LOG_KEY, '不是 JSON');
		expect((await runTool('list_records', { inDeletedLog: true }, ctx())).data.total).toBe(0);
	});
});

describe('存成择日方案', ()=>{
	const tree = { op: 'and', children: [{ type: 'moonPhase', value: 'waxing' }] };
	test('新增一个方案:择日页同一份存储里能读到,口径进 cfg', async ()=>{
		const r = await runTool('save_zeri_scheme', { school: 'tianxing', name: ' 开业吉时 ', conditions: tree, calibre: { start: '2026-12-01', end: '2026-12-31', place: '北京', 不认识的键: 1 } }, ctx());
		expect([r.ok, r.data.name, r.data.total]).toEqual([true, '开业吉时', 1]);
		const saved = listSchemes()[0];
		expect([saved.name, saved.tree, saved.config]).toEqual(['开业吉时', tree, { cfg: { start: '2026-12-01', end: '2026-12-31', place: '北京' } }]);
		const listed = await runTool('list_zeri_schemes', { school: 'tianxing' }, ctx());
		expect(listed.data.schemes[0]).toEqual(expect.objectContaining({ name: '开业吉时', conditions: tree }));
	});
	test('🔴 只新增:同名不覆盖;已满不挤掉旧的;条件树不是对象 / 太大 → 拒', async ()=>{
		saveScheme('已有的', {}, { op: 'and', children: [] });
		const dup = await runTool('save_zeri_scheme', { school: 'tianxing', name: '已有的', conditions: tree }, ctx());
		expect([dup.ok, dup.code]).toEqual([false, 'E_ARGS_INVALID']);
		expect(listSchemes()[0].tree).toEqual({ op: 'and', children: [] });   // 原方案没被换掉
		for(let i = listSchemes().length; i < SCHEME_MAX; i++){ saveScheme(`填充${i}`, {}, {}); }
		const oldest = listSchemes()[listSchemes().length - 1].name;
		const full = await runTool('save_zeri_scheme', { school: 'tianxing', name: '第六十一个', conditions: tree }, ctx());
		expect([full.ok, full.code]).toEqual([false, 'E_LIMIT']);
		expect(listSchemes().some((x)=>x.name === oldest)).toBe(true);
		window.localStorage.clear();
		const big = await runTool('save_zeri_scheme', { school: 'tianxing', name: '太大', conditions: { x: 'y'.repeat(40000) } }, ctx());
		expect([big.ok, big.code]).toEqual([false, 'E_ARGS_INVALID']);
	});
	test('各流派各存各的', async ()=>{
		await runTool('save_zeri_scheme', { school: 'qimen', name: '奇门方案', conditions: tree }, ctx());
		expect((await runTool('list_zeri_schemes', { school: 'qimen' }, ctx())).data.schemes.map((x)=>x.name)).toEqual(['奇门方案']);
		expect((await runTool('list_zeri_schemes', { school: 'tianxing' }, ctx())).data.schemes).toEqual([]);
	});
});

describe('玄学史收藏', ()=>{
	test('读用户点过收藏的条目;种类换成读全文工具认的写法', async ()=>{
		toggleBookmark({ kind: 'figure', ref: 'yuan-tiangang', title: '袁天纲', subtitle: '唐' });
		toggleBookmark({ kind: 'celestial', ref: 'CE-1', title: '日食', subtitle: '日食 · 唐' });
		const r = await runTool('browse_xuanshi', { view: 'bookmarks' }, ctx());
		expect(r.ok).toBe(true);
		const got = JSON.parse(r.data.content);
		expect(got.total).toBe(2);
		expect(got.items.map((x)=>[x.kind, x.id, x.title])).toEqual([['celestial_event', 'CE-1', '日食'], ['figure', 'yuan-tiangang', '袁天纲']]);
	});
});
