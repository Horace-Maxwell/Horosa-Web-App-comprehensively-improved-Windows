// list_zeri_schemes 读各择日页「保存方案 / 最近择时」同一份存储;只读,方案条件树原样回(可复用作 conditions)。
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { setAgentEnabled } from '../aiAgent/prefs';
import { liurengZeriSchemeStore, qizhengZeriSchemeStore, saveScheme as saveTianxingScheme, pushHistory as pushTianxingHistory } from '../../divination/zeri/schemeStore';
import { withFullDefaults } from '../../components/zeri/zeriOptionDefaults';
import { qizhengZeriFullDefaultOptions } from '../../components/zeri/QizhengZeriMain';

const ctx = { origin: 'mcp', requestId: 'zs' };
beforeEach(()=>{ window.localStorage.clear(); __resetToolsForTests(); setAgentEnabled(true); registerBuiltinTools(); });
afterEach(()=>setAgentEnabled(false));

test('各流派方案:名字 / 条件树 / 口径摘要原样回;最近择时同列', async ()=>{
	const tree = { op: 'all', conditions: [{ type: 'day_ganzhi', params: { gan: '甲' } }] };
	liurengZeriSchemeStore.saveScheme('嫁娶吉日', { cfg: { start: '2026-12-01', end: '2026-12-31', place: '北京' } }, tree);
	liurengZeriSchemeStore.pushHistory({ cfg: { start: '2026-11-01', end: '2026-11-30' } }, tree);
	const r = await runTool('list_zeri_schemes', { school: 'liureng' }, ctx);
	expect(r.ok).toBe(true);
	expect(r.data.schemes.map((s)=>s.name)).toEqual(['嫁娶吉日']);
	expect(r.data.schemes[0].conditions).toEqual(tree);
	expect(r.data.schemes[0].calibre).toEqual(expect.objectContaining({ start: '2026-12-01', place: '北京' }));
	expect(r.data.history.length).toBe(1);
	const noHist = await runTool('list_zeri_schemes', { school: 'liureng', history: false }, ctx);
	expect(noHist.data.history).toBeUndefined();
});

test('天星择日走既有存储;空存储回空数组;不认的流派 schema 拒', async ()=>{
	expect((await runTool('list_zeri_schemes', { school: 'tianxing' }, ctx)).data.schemes).toEqual([]);
	saveTianxingScheme('出行', { start: '2026-12-01' }, { type: 'aspect' });
	pushTianxingHistory({ start: '2026-11-01' }, { type: 'aspect' });
	const r = await runTool('list_zeri_schemes', { school: 'tianxing' }, ctx);
	expect(r.data.schemes[0].name).toBe('出行');
	expect(r.data.history.length).toBe(1);
	expect((await runTool('list_zeri_schemes', { school: 'nope' }, ctx)).ok).toBe(false);
});

test('方案 / 最近择时带工作台参数与本命摘要(内部态与空本命表单不回),参数可原样交给 search_zeri', async ()=>{
	const tree = { type: 'ke_name', params: {} };
	liurengZeriSchemeStore.saveScheme('带口径', { cfg: { start: '2026-12-01' }, options: { yueMode: 'jieqi', guirengType: 0, _natal: { big: 1 } }, natal: { label: '甲子年生' }, natalInput: { date: '1990-05-18', time: '10:00', zone: '+08:00', gender: 0 } }, tree);
	liurengZeriSchemeStore.pushHistory({ cfg: { start: '2026-11-01' }, options: { yueMode: 'zhongqi' }, natalInput: { date: '', time: '12:00', zone: '+08:00', gender: 1 } }, tree);
	const r = await runTool('list_zeri_schemes', { school: 'liureng' }, ctx);
	expect(r.data.schemes[0].options).toEqual({ yueMode: 'jieqi', guirengType: 0 });
	expect(r.data.schemes[0].natal).toEqual({ date: '1990-05-18', time: '10:00', zone: '+08:00', gender: 0, label: '甲子年生' });
	expect(r.data.history[0].options).toEqual({ yueMode: 'zhongqi' });
	expect(r.data.history[0].natal).toBeUndefined();
});

// 罗计南北改向之前存的七政方案(参数里没有 nodeMode):页面载入按当时实际的北罗南计补,交回 search_zeri 的参数也补同一档
test('七政旧方案缺罗计南北:交回的参数与页面载入同一档(北罗南计);存了的照存的', async ()=>{
	const tree = { type: 'aspect', params: {} };
	qizhengZeriSchemeStore.saveScheme('旧方案', { cfg: { start: '2026-12-01' }, options: { orbMode: 'standard' } }, tree);
	qizhengZeriSchemeStore.saveScheme('新方案', { cfg: { start: '2026-12-01' }, options: { orbMode: 'standard', nodeMode: 'northKetuSouthRahu' } }, tree);
	const r = await runTool('list_zeri_schemes', { school: 'qizheng' }, ctx);
	const byName = {}; r.data.schemes.forEach((s)=>{ byName[s.name] = s; });
	const pageOld = withFullDefaults(qizhengZeriFullDefaultOptions, { orbMode: 'standard' });
	expect(byName['旧方案'].options.nodeMode).toBe(pageOld.nodeMode);
	expect(byName['旧方案'].options.nodeMode).toBe('northRahuSouthKetu');
	expect(byName['新方案'].options.nodeMode).toBe('northKetuSouthRahu');
	// 别的流派不补
	liurengZeriSchemeStore.saveScheme('六壬', { cfg: { start: '2026-12-01' }, options: { yueMode: 'jieqi' } }, tree);
	expect((await runTool('list_zeri_schemes', { school: 'liureng' }, ctx)).data.schemes[0].options).toEqual({ yueMode: 'jieqi' });
});
