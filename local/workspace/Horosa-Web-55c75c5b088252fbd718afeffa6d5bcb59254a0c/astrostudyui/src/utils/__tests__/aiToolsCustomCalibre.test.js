// save_custom_calibre:自定义界表整张写 / 新增自定义恒星黄道槽;与页面同一份存储与校验;可撤销,之后被改过则拒撤。
import { registerBuiltinTools } from '../aiTools';
import { runTool, listTools, __resetToolsForTests } from '../aiTools/registry';
import { undoAction, __resetLedgerForTests } from '../aiTools/ledger';
import { loadCustomTerms, saveCustomTerms, loadCustomAyanamsa, saveCustomAyanamsa, EGYPT_TEMPLATE, AYAN_MAX_SLOTS } from '../customCalibreStores';
import { termsTableProblem, jdOfYear } from '../aiTools/tools/saveCustomCalibre';

const ctx = ()=>({ origin: 'in-app', requestId: 'r1' });
const clone = (x)=>JSON.parse(JSON.stringify(x));
// 埃及界的白羊行木金互换度数(6/6 不变 → 换成 木5 金7)
const variant = ()=>{ const t = clone(EGYPT_TEMPLATE); t[0][0] = ['jupiter', 5]; t[0][1] = ['venus', 7]; return t; };

beforeEach(()=>{ window.localStorage.clear(); __resetToolsForTests(); __resetLedgerForTests(); registerBuiltinTools(); });

test('目录形状:写入级、可撤销(有撤销种类,不在免撤销表里)、两种来源都能用', ()=>{
	const t = listTools().find((x)=>x.name === 'save_custom_calibre');
	expect([t.level, t.undoKind, t.origins]).toEqual(['additive', 'restore-custom-calibre', ['in-app', 'mcp']]);
});

describe('界表', ()=>{
	test('🔴 新建:写进与页面同一份存储;撤销回到「没有表」', async ()=>{
		const r = await runTool('save_custom_calibre', { kind: 'terms', day: EGYPT_TEMPLATE }, ctx());
		expect(r.ok).toBe(true);
		expect(r.data).toEqual({ kind: 'terms', hadTable: false });
		expect(loadCustomTerms()).toEqual({ day: EGYPT_TEMPLATE, night: null });
		expect(undoAction(r.undo.actionId).ok).toBe(true);
		expect(loadCustomTerms()).toBeNull();
	});
	test('改写:撤销回到原表;写好后又被改过 → 拒撤、表不动', async ()=>{
		saveCustomTerms(EGYPT_TEMPLATE, null);
		const r = await runTool('save_custom_calibre', { kind: 'terms', day: variant(), night: EGYPT_TEMPLATE }, ctx());
		expect(r.ok).toBe(true);
		expect(r.data.hadTable).toBe(true);
		expect(undoAction(r.undo.actionId).ok).toBe(true);
		expect(loadCustomTerms()).toEqual({ day: EGYPT_TEMPLATE, night: null });
		const r2 = await runTool('save_custom_calibre', { kind: 'terms', day: variant() }, ctx());
		saveCustomTerms(EGYPT_TEMPLATE, variant());   // 用户之后在编辑器里又改了
		const u = undoAction(r2.undo.actionId);
		expect([u.ok, u.code]).toEqual([false, 'E_UNDO_RECORD_CHANGED']);
		expect(loadCustomTerms().night).toEqual(variant());
	});
	test('不合规:指出第几行哪里不对;写同一张表 = 没有变化', async ()=>{
		const bad = clone(EGYPT_TEMPLATE); bad[2][0] = ['mercury', 7];
		const r = await runTool('save_custom_calibre', { kind: 'terms', day: bad }, ctx());
		expect([r.ok, r.code]).toEqual([false, 'E_ARGS_INVALID']);
		expect(r.message).toBe('昼表第 3 行(双子)度数相加是 31,要恰好 30');
		const dup = clone(EGYPT_TEMPLATE); dup[0][1] = ['jupiter', 6];
		expect(termsTableProblem(dup, '夜表')).toBe('夜表第 1 行(白羊)五星要各占一段');
		expect(termsTableProblem([], '昼表')).toContain('12 行');
		saveCustomTerms(EGYPT_TEMPLATE, null);
		const same = await runTool('save_custom_calibre', { kind: 'terms', day: EGYPT_TEMPLATE }, ctx());
		expect([same.ok, same.code]).toEqual([false, 'E_SETTING_NO_CHANGE']);
	});
});

describe('恒星黄道槽', ()=>{
	test('🔴 新增一个槽(按公历年给历元)并选为当前;撤销删掉它、当前槽回到写前', async ()=>{
		saveCustomAyanamsa({ slots: [{ name: '旧槽', t0: 2451545, deg: 23.8 }], current: 0 });
		const r = await runTool('save_custom_calibre', { kind: 'ayanamsa', name: '公元 285 零点', epochYear: 285, deg: 0, select: true }, ctx());
		expect(r.ok).toBe(true);
		expect(r.data).toEqual({ kind: 'ayanamsa', slotIndex: 1, slots: 2, selected: true });
		const st = loadCustomAyanamsa();
		expect(st.current).toBe(1);
		expect(st.slots[1]).toEqual({ name: '公元 285 零点', t0: jdOfYear(285), deg: 0 });
		expect(undoAction(r.undo.actionId).ok).toBe(true);
		expect(loadCustomAyanamsa()).toEqual({ slots: [{ name: '旧槽', t0: 2451545, deg: 23.8 }], current: 0 });
	});
	test('历元按儒略日给;同名 / 满了 / 历元两种都给或都不给 → 拒', async ()=>{
		const ok = await runTool('save_custom_calibre', { kind: 'ayanamsa', name: 'J2000', epochJd: 2451545, deg: 23.85 }, ctx());
		expect(ok.ok).toBe(true);
		expect(loadCustomAyanamsa().current).toBeNull();   // 没要求就不选
		expect((await runTool('save_custom_calibre', { kind: 'ayanamsa', name: 'J2000', epochJd: 2451545, deg: 1 }, ctx())).message).toContain('同名');
		expect((await runTool('save_custom_calibre', { kind: 'ayanamsa', name: 'x', deg: 1 }, ctx())).code).toBe('E_ARGS_INVALID');
		expect((await runTool('save_custom_calibre', { kind: 'ayanamsa', name: 'x', epochJd: 1, epochYear: 2000, deg: 1 }, ctx())).code).toBe('E_ARGS_INVALID');
		saveCustomAyanamsa({ slots: Array.from({ length: AYAN_MAX_SLOTS }, (_, i)=>({ name: `s${i}`, t0: 2451545, deg: 1 })), current: null });
		const full = await runTool('save_custom_calibre', { kind: 'ayanamsa', name: '再一个', epochYear: 2000, deg: 1 }, ctx());
		expect(full.message).toContain(`已满 ${AYAN_MAX_SLOTS} 个槽`);
	});
	test('撤销前用户又动过槽位 → 拒撤、不动', async ()=>{
		const r = await runTool('save_custom_calibre', { kind: 'ayanamsa', name: 'A', epochYear: 2000, deg: 1 }, ctx());
		const st = loadCustomAyanamsa();
		saveCustomAyanamsa({ slots: st.slots.concat([{ name: 'B', t0: 2451545, deg: 2 }]), current: null });
		const u = undoAction(r.undo.actionId);
		expect([u.ok, u.code]).toEqual([false, 'E_UNDO_RECORD_CHANGED']);
		expect(loadCustomAyanamsa().slots.map((s)=>s.name)).toEqual(['A', 'B']);
	});
});
