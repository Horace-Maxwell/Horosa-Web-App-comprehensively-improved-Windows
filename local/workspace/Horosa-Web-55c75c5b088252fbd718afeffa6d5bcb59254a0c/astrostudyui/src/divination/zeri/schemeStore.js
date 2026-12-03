// 征象搜索方案库(命名保存/载入/删除 + 最近计算历史)。
// 存储走 safeStorage(FL-4 配额纪律:满配额静默降级绝不抛);键版本化,结构变更升 v 号新键。
// [奇门择日] 工厂化:同一套方案库逻辑按 storageKey/exportFormat 实例化——天星与奇门择日
// 各持独立键与导出格式头,绝不混存(两技法 tree 结构不同,互导必污染,mismatchMsg 把门)。
// 既有天星导出函数绑定原键 horosa.zeri.schemes.v1/horosa-zeri-schemes,行为字节不变。
// 「同一条方案」= 同名(去首尾空白):口径单源 schemeIdentity.js,全量恢复的并集规格(storageKeyRegistry)引用同一份。
import { safeJsonParseFromStorage, safeJsonStringifyToStorage } from '../../utils/safeStorage';
import { SCHEME_MAX, SCHEME_HISTORY_MAX as HISTORY_MAX, schemeIdentityName, sameSchemeIdentity } from './schemeIdentity';

export { SCHEME_IDENTITY_FIELDS, SCHEME_RESTORE_MERGE, sameSchemeIdentity } from './schemeIdentity';

export function makeSchemeStore({ storageKey, exportFormat, mismatchMsg }){
	function newId(){
		return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
	}

	// 返回是否写进去了(配额满 / 存储坏档时为 false;不抛)
	function save(data){
		return safeJsonStringifyToStorage(storageKey, data) !== false;
	}

	function load(){
		const data = safeJsonParseFromStorage(storageKey);
		if(data && typeof data === 'object' && Array.isArray(data.schemes) && Array.isArray(data.history)){
			// 旧版导入留下的同 id 方案(导入照抄 id 那时存下的):后出现的那条换新 id 并写回一次 ——
			// 否则删一条两条一起没、改名只改到第一条、列表两行同一个键
			const seen = new Set();
			let fixed = false;
			data.schemes.forEach((sc)=>{
				if(!sc || typeof sc !== 'object'){ return; }
				if(!sc.id || seen.has(sc.id)){ sc.id = newId(); fixed = true; }
				seen.add(sc.id);
			});
			if(fixed){ save(data); }
			return data;
		}
		return { version: 1, schemes: [], history: [] };
	}

	function listSchemes(){
		return load().schemes;
	}

	// 按某名字保存会怎样(界面保存前确认用):覆盖哪条同名方案、方案满额时挤掉哪几条最旧的
	function planSave(name){
		const trimmed = schemeIdentityName(name);
		const data = load();
		const replaced = trimmed ? data.schemes.find((s) => sameSchemeIdentity(s, { name: trimmed })) || null : null;
		const rest = data.schemes.filter((s) => s !== replaced);
		const evicted = rest.length + 1 > SCHEME_MAX ? rest.slice(SCHEME_MAX - 1).map((s) => s.name) : [];
		return { replaced: replaced ? replaced.name : null, evicted };
	}

	// 返回 { ok, id, replaced: 被覆盖的同名方案名 | null, evicted: [因满额移除的方案名] }
	function saveScheme(name, config, tree){
		const data = load();
		const trimmed = schemeIdentityName(name);
		if(!trimmed){
			return { ok: false, msg: '方案名不能为空' };
		}
		const rec = {
			id: newId(),
			name: trimmed,
			savedAt: new Date().toISOString(),
			config: JSON.parse(JSON.stringify(config || {})),
			tree: JSON.parse(JSON.stringify(tree || null)),
		};
		// 同名覆盖(用户心智:保存到同一个名字=更新;界面先按 planSave 确认)
		const replaced = data.schemes.find((s) => sameSchemeIdentity(s, rec)) || null;
		data.schemes = data.schemes.filter((s) => !sameSchemeIdentity(s, rec));
		data.schemes.unshift(rec);
		let evicted = [];
		if(data.schemes.length > SCHEME_MAX){
			evicted = data.schemes.slice(SCHEME_MAX).map((s) => s.name);
			data.schemes.length = SCHEME_MAX;
		}
		if(!save(data)){
			return { ok: false, msg: '没能写进本机存储(空间可能已满),方案未保存' };
		}
		return { ok: true, id: rec.id, replaced: replaced ? replaced.name : null, evicted };
	}

	function deleteScheme(id){
		const data = load();
		data.schemes = data.schemes.filter((s) => s.id !== id);
		save(data);
	}

	// 改名撞上另一条方案的名字 → 那条被顶掉(同名覆盖语义与保存一致;界面先按 planRename 确认)
	function planRename(id, name){
		const trimmed = schemeIdentityName(name);
		const other = trimmed ? load().schemes.find((s) => s.id !== id && sameSchemeIdentity(s, { name: trimmed })) : null;
		return { replaced: other ? other.name : null };
	}

	function renameScheme(id, name){
		const trimmed = schemeIdentityName(name);
		if(!trimmed){
			return { ok: false, msg: '方案名不能为空' };
		}
		const data = load();
		const hit = data.schemes.find((s) => s.id === id);
		if(!hit){
			return { ok: false, msg: '方案不存在' };
		}
		const other = data.schemes.find((s) => s.id !== id && sameSchemeIdentity(s, { name: trimmed })) || null;
		data.schemes = data.schemes.filter((s) => s.id === id || !sameSchemeIdentity(s, { name: trimmed }));
		hit.name = trimmed;
		save(data);
		return { ok: true, replaced: other ? other.name : null };
	}

	/** 导出方案(全部或指定 ids)为带格式头的 JSON 字符串(与本地事盘 JSON 导出同范式)。 */
	function exportSchemes(ids){
		const data = load();
		const schemes = Array.isArray(ids) && ids.length
			? data.schemes.filter((s) => ids.indexOf(s.id) >= 0)
			: data.schemes;
		return JSON.stringify({ format: exportFormat, version: 1, exportedAt: new Date().toISOString(), schemes }, null, 2);
	}

	// 导入方案 JSON 的结果(不落盘):同名以导入者胜(与保存同名覆盖语义一致)。
	// 文件里的 id 若已被本机另一条(不同名)方案占用 → 换新 id:此前照抄 id,导出再改名导入后两条同 id,删一条两条一起没。
	// 返回 { ok, msg, next, added: 新增条数, replaced: [被覆盖的本机方案名], evicted: [因满额移除的方案名] }
	function computeImport(text){
		let parsed = null;
		try{
			parsed = JSON.parse(String(text || ''));
		}catch(e){
			return { ok: false, added: 0, replaced: [], evicted: [], msg: 'JSON 解析失败' };
		}
		if(!parsed || parsed.format !== exportFormat || !Array.isArray(parsed.schemes)){
			return { ok: false, added: 0, replaced: [], evicted: [], msg: mismatchMsg || '不是本技法的方案导出文件' };
		}
		const data = load();
		const localNames = new Set(data.schemes.map((x) => schemeIdentityName(x.name)));
		const imported = new Set();
		let added = 0;
		const replaced = [];
		parsed.schemes.forEach((s) => {
			const nm = s ? schemeIdentityName(s.name) : '';
			if(!s || !nm || !s.tree){ return; }
			// 名字按同一口径归一(去首尾空白)再比:此前导入不 trim,「婚期 」与本机「婚期」成了两份
			data.schemes = data.schemes.filter((x) => !sameSchemeIdentity(x, { name: nm }));
			const idTaken = !s.id || data.schemes.some((x) => x.id === s.id);
			data.schemes.unshift({
				id: idTaken ? newId() : s.id,
				name: nm,
				savedAt: s.savedAt || new Date().toISOString(),
				config: s.config || {},
				tree: s.tree,
			});
			if(imported.has(nm)){ return; }   // 同一文件里同名多条:后者覆盖前者,只算一条
			imported.add(nm);
			if(localNames.has(nm)){ replaced.push(nm); }else{ added += 1; }
		});
		let evicted = [];
		if(data.schemes.length > SCHEME_MAX){
			evicted = data.schemes.slice(SCHEME_MAX).map((x) => x.name);
			data.schemes.length = SCHEME_MAX;
		}
		return { ok: true, msg: '', next: data, added, replaced, evicted };
	}

	/** 导入前预览(界面确认用,不落盘):新增 / 覆盖 / 因满额移除各几条 */
	function planImport(text){
		const r = computeImport(text);
		return { ok: r.ok, msg: r.msg, added: r.added, replaced: r.replaced, evicted: r.evicted };
	}

	/** 导入方案 JSON 并落盘;返回 {ok, added, replaced, evicted, msg}(各项同 planImport) */
	function importSchemes(text){
		const r = computeImport(text);
		if(r.ok && !save(r.next)){
			return { ok: false, msg: '没能写进本机存储(空间可能已满),未导入', added: 0, replaced: [], evicted: [] };
		}
		return { ok: r.ok, msg: r.msg, added: r.added, replaced: r.replaced, evicted: r.evicted };
	}

	function pushHistory(config, tree){
		const data = load();
		data.history.unshift({
			at: new Date().toISOString(),
			config: JSON.parse(JSON.stringify(config || {})),
			tree: JSON.parse(JSON.stringify(tree || null)),
		});
		if(data.history.length > HISTORY_MAX){
			data.history.length = HISTORY_MAX;
		}
		save(data);
	}

	function listHistory(){
		return load().history;
	}

	function clearHistory(){
		const data = load();
		data.history = [];
		save(data);
	}

	return { listSchemes, planSave, saveScheme, deleteScheme, planRename, renameScheme, exportSchemes, planImport, importSchemes, pushHistory, listHistory, clearHistory };
}

// ── 天星择日(既有键,字节兼容) ──
const tianxingStore = makeSchemeStore({
	storageKey: 'horosa.zeri.schemes.v1',
	exportFormat: 'horosa-zeri-schemes',
	mismatchMsg: '不是天星择日方案导出文件',
});
export const listSchemes = tianxingStore.listSchemes;
export const saveScheme = tianxingStore.saveScheme;
export const deleteScheme = tianxingStore.deleteScheme;
export const renameScheme = tianxingStore.renameScheme;
export const exportSchemes = tianxingStore.exportSchemes;
export const importSchemes = tianxingStore.importSchemes;
export const pushHistory = tianxingStore.pushHistory;
export const listHistory = tianxingStore.listHistory;
// 天星的整套实例(方案管理统一件按实例取用)
export const tianxingSchemeStore = tianxingStore;

// ── 奇门择日(独立键,独立导出格式头) ──
export const qimenZeriSchemeStore = makeSchemeStore({
	storageKey: 'horosa.zeri.qimen.schemes.v1',
	exportFormat: 'horosa-qimen-zeri-schemes',
	mismatchMsg: '不是奇门择日方案导出文件',
});

// ── 黄历择日专属实例(独立键+独立导出格式头,跨技法互导必拒同律) ──
export const huangliZeriSchemeStore = makeSchemeStore({
	storageKey: 'horosa.zeri.huangli.schemes.v1',
	exportFormat: 'horosa-huangli-zeri-schemes',
	mismatchMsg: '不是黄历择日方案文件',
});

// ── 八字择日专属实例 ──
export const baziZeriSchemeStore = makeSchemeStore({
	storageKey: 'horosa.zeri.bazi.schemes.v1',
	exportFormat: 'horosa-bazi-zeri-schemes',
	mismatchMsg: '不是八字择日方案文件',
});

// ── 太乙择日专属实例 ──
export const taiyiZeriSchemeStore = makeSchemeStore({
	storageKey: 'horosa.zeri.taiyi.schemes.v1',
	exportFormat: 'horosa-taiyi-zeri-schemes',
	mismatchMsg: '不是太乙择日方案文件',
});

export const ziweiZeriSchemeStore = makeSchemeStore({
	storageKey: 'horosa.zeri.ziwei.schemes.v1',
	exportFormat: 'horosa-ziwei-zeri-schemes',
	mismatchMsg: '不是紫微择日方案文件',
});

export const liurengZeriSchemeStore = makeSchemeStore({
	storageKey: 'horosa.zeri.liureng.schemes.v1',
	exportFormat: 'horosa-liureng-zeri-schemes',
	mismatchMsg: '不是六壬择日方案文件',
});

export const sanshiZeriSchemeStore = makeSchemeStore({
	storageKey: 'horosa.zeri.sanshi.schemes.v1',
	exportFormat: 'horosa-sanshi-zeri-schemes',
	mismatchMsg: '不是三式择日方案文件',
});

export const qizhengZeriSchemeStore = makeSchemeStore({
	storageKey: 'horosa.zeri.qizheng.schemes.v1',
	exportFormat: 'horosa-qizheng-zeri-schemes',
	mismatchMsg: '不是七政择日方案文件',
});

export const indiaZeriSchemeStore = makeSchemeStore({
	storageKey: 'horosa.zeri.india.schemes.v1',
	exportFormat: 'horosa-india-zeri-schemes',
	mismatchMsg: '不是印度择日方案文件',
});
