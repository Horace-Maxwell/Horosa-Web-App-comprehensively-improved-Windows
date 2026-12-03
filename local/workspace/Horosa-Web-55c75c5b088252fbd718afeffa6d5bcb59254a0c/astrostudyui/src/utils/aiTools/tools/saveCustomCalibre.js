// AI 助手·自定义口径:写自定义界表、新增自定义恒星黄道槽位。与星盘页「界表编辑器」「自定义恒星黄道」同一份存储与校验。
// · 界表:整张写(昼表必给、夜表可选,不给 = 夜同昼);每宫五段、五星各一段、度数相加恰 30。写前原表记进撤销载荷,撤销 = 回到原表。
// · 恒星黄道:只新增一个槽(满了拒、同名拒),可顺带选为当前槽;撤销 = 删掉这个槽、当前槽回到写前。
// 写好的口径要在盘上用,还得选「自定义」那一档(界:termsVariant=4;黄道:恒星黄道 user 档)—— 本工具不替用户切档。
import { validateTermsTable, rowSum, loadCustomTerms, saveCustomTerms, loadCustomAyanamsa, saveCustomAyanamsa, TERMS_STARS, TERMS_SIGNS_CN, AYAN_MAX_SLOTS, CUSTOM_TERMS_STORAGE_KEY } from '../../customCalibreStores';
import { safeLocalStorageRemove } from '../../safeStorage';
import { registerUndoHandler } from '../ledger';
import { GUIDE } from './_shared';

export const CUSTOM_CALIBRE_UNDO_KIND = 'restore-custom-calibre';
const STARS = TERMS_STARS.map((s)=>s.value);
const sameJson = (a, b)=>JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
// 儒略日 ↔ 公历年(小数):J2000.0 = JD 2451545.0;一年按 365.25 日(与槽位管理器的近似换算同口径)
export const jdOfYear = (y)=>2451545.0 + (Number(y) - 2000) * 365.25;

// 一张界表哪里不合规:回第一处人话说明;合规回 ''
export function termsTableProblem(rows, which){
	if(!Array.isArray(rows) || rows.length !== 12){ return `${which}要 12 行(白羊到双鱼各一行)`; }
	for(let i = 0; i < 12; i += 1){
		const row = rows[i];
		const where = `${which}第 ${i + 1} 行(${TERMS_SIGNS_CN[i]})`;
		if(!Array.isArray(row) || row.length !== 5){ return `${where}要五段`; }
		const bad = row.find((c)=>!Array.isArray(c) || STARS.indexOf(c[0]) < 0 || !(Number(c[1]) > 0));
		if(bad){ return `${where}有一段写法不对:每段写成 ["木星英文小写", 度数],星只能是 ${STARS.join(' / ')},度数要大于 0`; }
		if(new Set(row.map((c)=>c[0])).size !== 5){ return `${where}五星要各占一段`; }
		if(Math.abs(rowSum(row) - 30) > 1e-9){ return `${where}度数相加是 ${rowSum(row)},要恰好 30`; }
	}
	return validateTermsTable(rows) ? '' : `${which}不合规`;
}

function undoCustomCalibre(action, undo){
	const p = (undo && undo.payload) || {};
	if(p.kind === 'terms'){
		const now = loadCustomTerms();
		if(!sameJson(now, p.written)){ return { ok: false, code: 'E_UNDO_RECORD_CHANGED', message: '自定义界表写好后又被改过,未自动恢复;请在界表编辑器里手工回改' }; }
		if(p.before && validateTermsTable(p.before.day)){ saveCustomTerms(p.before.day, p.before.night); }
		else{ safeLocalStorageRemove(CUSTOM_TERMS_STORAGE_KEY); }   // 写前没有表 = 回到没有
		return { ok: true };
	}
	if(p.kind === 'ayanamsa'){
		const st = loadCustomAyanamsa();
		const slot = st.slots[p.index];
		if(st.slots.length !== p.count || !slot || !sameJson(slot, p.slot) || st.current !== p.currentAfter){
			return { ok: false, code: 'E_UNDO_RECORD_CHANGED', message: '自定义恒星黄道槽位之后又被改过,未自动恢复;请在槽位管理里手工删除' };
		}
		const slots = st.slots.filter((s, i)=>i !== p.index);
		saveCustomAyanamsa({ slots, current: p.currentBefore !== null && p.currentBefore < slots.length ? p.currentBefore : null });
		return { ok: true };
	}
	return { ok: false, code: 'E_UNDO_NOT_APPLICABLE' };
}
try{ registerUndoHandler(CUSTOM_CALIBRE_UNDO_KIND, undoCustomCalibre); }catch(e){ /* 重复注册(热更新)忽略 */ }

// 每段 ["星", 度数]。不用元组写法(items 写成数组):JSON Schema 2020-12 不认,外部客户端会剔掉这件工具、模型接口会整次退回;
// 也不用 prefixItems(各家模型接口支持不齐)。这里只限「两项、每项是星名或度数」,先后次序由 run 里的 termsTableProblem 判并回人话
const CELL = { type: 'array', minItems: 2, maxItems: 2, items: { anyOf: [{ type: 'string', enum: STARS }, { type: 'number', exclusiveMinimum: 0, maximum: 30 }] } };
const TABLE = { type: 'array', minItems: 12, maxItems: 12, items: { type: 'array', minItems: 5, maxItems: 5, items: CELL } };

export const saveCustomCalibreTool = {
	name: 'save_custom_calibre',
	level: 'additive',
	category: 'settings',
	undoKind: CUSTOM_CALIBRE_UNDO_KIND,
	origins: ['in-app', 'mcp'],
	outputSchema: { type: 'object', required: ['kind'], properties: { kind: { type: 'string' }, slotIndex: { type: 'integer' }, slots: { type: 'integer' }, selected: { type: 'boolean' }, hadTable: { type: 'boolean' } } },
	description: `写自定义占星口径(与星盘页「界表编辑器」「自定义恒星黄道」同一份存储,可撤销):kind=terms 整张写自定义界表(day 昼表必给、night 夜表可选;12 行 × 5 段,每段 ["星", 度数],星为 saturn / jupiter / mars / venus / mercury,每行五星各一段、相加恰 30;覆盖原表,可撤销恢复原表);kind=ayanamsa 新增一个自定义恒星黄道槽(name + 历元 epochYear 公历年或 epochJd 儒略日 + 该历元的岁差度数 deg;select=true 同时选为当前槽;满 ${AYAN_MAX_SLOTS} 个或同名拒)。写好后盘上要用还得选「自定义」那一档:界用 set_settings 把 termsVariant 设 4,黄道选恒星黄道的自定义档。${GUIDE}:用户给出一张界表、或要按某个历元与度数定义恒星黄道时调用。`,
	inputSchema: {
		type: 'object', additionalProperties: false, required: ['kind'],
		properties: {
			kind: { type: 'string', enum: ['terms', 'ayanamsa'] },
			day: { ...TABLE, description: 'kind=terms:昼表(白羊到双鱼 12 行)' },
			night: { ...TABLE, description: 'kind=terms:夜表(可选;不给 = 夜同昼)' },
			name: { type: 'string', minLength: 1, maxLength: 30, description: 'kind=ayanamsa:槽名' },
			epochYear: { type: 'number', minimum: -5000, maximum: 5000, description: 'kind=ayanamsa:历元(公历年,可带小数,如 285 或 2000.0);与 epochJd 二选一' },
			epochJd: { type: 'number', exclusiveMinimum: 0, maximum: 5000000, description: 'kind=ayanamsa:历元(儒略日)' },
			deg: { type: 'number', minimum: -60, maximum: 60, description: 'kind=ayanamsa:该历元时的岁差度数' },
			select: { type: 'boolean', default: false, description: 'kind=ayanamsa:同时选为当前槽' },
		},
	},
	preview(args){
		if(args.kind === 'terms'){
			const had = !!loadCustomTerms();
			return { title: had ? '改写自定义界表' : '新建自定义界表', before: had ? '(原有一张自定义界表,写入后被替换;撤销可回到原表)' : '(还没有自定义界表)',
				after: `昼表${args.night ? ' + 夜表' : '(夜同昼)'}:${(args.day || []).slice(0, 3).map((row, i)=>`${TERMS_SIGNS_CN[i]} ${(row || []).map((c)=>`${c[0]}${c[1]}`).join(' ')}`).join(';')}…` };
		}
		return { title: `新增自定义恒星黄道槽:${args.name || ''}`, before: `现有 ${loadCustomAyanamsa().slots.length} 个槽`,
			after: `历元 ${args.epochJd !== undefined ? `JD ${args.epochJd}` : `${args.epochYear} 年`} · ${args.deg}°${args.select ? ' · 选为当前槽' : ''}` };
	},
	run(args){
		if(args.kind === 'terms'){
			const p1 = termsTableProblem(args.day, '昼表');
			if(p1){ return { ok: false, code: 'E_ARGS_INVALID', message: p1 }; }
			if(args.night !== undefined){ const p2 = termsTableProblem(args.night, '夜表'); if(p2){ return { ok: false, code: 'E_ARGS_INVALID', message: p2 }; } }
			const before = loadCustomTerms();
			const next = { day: args.day, night: args.night || null };
			if(sameJson(before, next)){ return { ok: false, code: 'E_SETTING_NO_CHANGE', message: '给的界表与现有自定义界表相同,未写入' }; }
			if(!saveCustomTerms(next.day, next.night)){ return { ok: false, code: 'E_STORE_QUOTA', message: '界表没写进本机存储' }; }
			const written = loadCustomTerms();
			return { ok: true, data: { kind: 'terms', hadTable: !!before }, summary: before ? '改写自定义界表' : '新建自定义界表',
				message: `已${before ? '改写' : '新建'}自定义界表(可撤销)。盘上要用,把界的档位设为「自定义」(set_settings termsVariant=4)`,
				undo: { kind: CUSTOM_CALIBRE_UNDO_KIND, payload: { kind: 'terms', before, written } } };
		}
		const name = `${args.name || ''}`.trim();
		if(!name){ return { ok: false, code: 'E_ARGS_INVALID', message: 'kind=ayanamsa 要给 name' }; }
		if((args.epochJd === undefined) === (args.epochYear === undefined)){ return { ok: false, code: 'E_ARGS_INVALID', message: '历元给 epochYear(公历年)或 epochJd(儒略日)其中一个' }; }
		if(!Number.isFinite(Number(args.deg))){ return { ok: false, code: 'E_ARGS_INVALID', message: 'kind=ayanamsa 要给 deg(该历元的岁差度数)' }; }
		const t0 = args.epochJd !== undefined ? Number(args.epochJd) : jdOfYear(args.epochYear);
		if(!(t0 > 0)){ return { ok: false, code: 'E_ARGS_INVALID', message: '历元换成儒略日后要大于 0(公元前 4713 年之后)' }; }
		const st = loadCustomAyanamsa();
		if(st.slots.length >= AYAN_MAX_SLOTS){ return { ok: false, code: 'E_ARGS_INVALID', message: `自定义恒星黄道已满 ${AYAN_MAX_SLOTS} 个槽:请用户先在槽位管理里删掉一个` }; }
		if(st.slots.some((s)=>s.name === name)){ return { ok: false, code: 'E_ARGS_INVALID', message: `已有同名的槽「${name}」;换个名字(改已有的槽请用户在槽位管理里改)` }; }
		const slot = { name, t0, deg: Number(args.deg) };
		const slots = st.slots.concat([slot]);
		const index = slots.length - 1;
		const current = args.select ? index : st.current;
		saveCustomAyanamsa({ slots, current });
		const after = loadCustomAyanamsa();
		return { ok: true, data: { kind: 'ayanamsa', slotIndex: index, slots: after.slots.length, selected: !!args.select }, summary: `新增恒星黄道槽 ${name}`,
			message: `已新增自定义恒星黄道槽「${name}」${args.select ? '并选为当前槽' : ''}(可撤销)。盘上要用,黄道选恒星黄道的「自定义」档`,
			undo: { kind: CUSTOM_CALIBRE_UNDO_KIND, payload: { kind: 'ayanamsa', index, slot: after.slots[index], count: after.slots.length, currentBefore: st.current, currentAfter: after.current } } };
	},
};

export default saveCustomCalibreTool;
