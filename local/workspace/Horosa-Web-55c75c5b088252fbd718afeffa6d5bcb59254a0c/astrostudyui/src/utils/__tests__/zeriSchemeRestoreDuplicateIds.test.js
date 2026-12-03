// 择日方案全量恢复:旧版导入曾照抄 id,备份里可能有两条同 id、不同名的方案。
// 身份口径「id 相同(改过名)或名字相同(同名再存)算同一条」照旧(本机与备份之间认得出改名);
// 只是合并前先给备份里后出现、名字不同的那条换个本包内不重复的 id,不被当成前一条吞掉。
import { mergeListRaw, reidDuplicateIds } from '../unifiedBackup';

const K = 'horosa.zeri.schemes.v1';
const scheme = (id, name, savedAt) => ({ id, name, savedAt, config: { tree: [] } });

beforeEach(() => { window.localStorage.clear(); });

describe('择日方案恢复:备份内同 id 不同名', () => {
	test('两条都回来,各自 id 不同;同 id 同名的仍按同一条', () => {
		window.localStorage.setItem(K, JSON.stringify({ schemes: [], history: [] }));
		const incoming = { schemes: [scheme('s_x', '婚期', '2026-01-02T00:00:00Z'), scheme('s_x', '婚期-改', '2026-01-03T00:00:00Z'), scheme('s_x', '婚期', '2026-01-01T00:00:00Z')], history: [] };
		const r = mergeListRaw(K, JSON.stringify(incoming));
		expect(r.status).toBe('ok');
		const v = JSON.parse(window.localStorage.getItem(K)).schemes;
		expect(v.map((x) => x.name).sort()).toEqual(['婚期', '婚期-改']);
		expect(new Set(v.map((x) => x.id)).size).toBe(2);
	});
	test('本机改过名的那条照旧认得出(本机先占、不重复)', () => {
		window.localStorage.setItem(K, JSON.stringify({ schemes: [scheme('s_a', '新名字', '2026-02-01T00:00:00Z')], history: [] }));
		mergeListRaw(K, JSON.stringify({ schemes: [scheme('s_a', '旧名字', '2026-01-01T00:00:00Z')], history: [] }));
		const v = JSON.parse(window.localStorage.getItem(K)).schemes;
		expect(v.map((x) => x.name)).toEqual(['新名字']);
	});
	test('整理函数:不改原数组、同名同 id 不动、新 id 在本包内不撞', () => {
		const list = [{ id: 'a', name: '甲' }, { id: 'a', name: '乙' }, { id: 'a_d2', name: '丙' }, { id: 'a', name: '甲' }];
		const out = reidDuplicateIds(list);
		expect(list[1].id).toBe('a');
		expect(out.map((x) => x.id)).toEqual(['a', 'a_d3', 'a_d2', 'a']);
	});
});
