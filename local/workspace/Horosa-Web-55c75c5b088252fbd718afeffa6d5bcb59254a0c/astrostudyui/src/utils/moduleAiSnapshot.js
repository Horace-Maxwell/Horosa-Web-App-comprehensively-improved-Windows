import { scheduleStorageWrite, removeStorageNow } from './deferredStorage';
import { pickFresherSnapshot } from './snapshotSlotRead';
import { lazySnapshotBuildEnabled } from './perfFlags';
import { mountCalibreSignature } from './mountCalibreSignature';
import { pageChartOrbSignature } from './pageChartOrb';

// 模块快照写入时打全局口径签名(读侧 aiAnalysisContext.getTechniqueSnapshotFromCache 比对);mountCalibreSignature 读存储失败也照样给出签名串、永不抛。
// 模块快照存储键前缀(单一来源;读快照一律经 loadModuleAISnapshot,别处不直读这把键)
export const MODULE_SNAPSHOT_PREFIX = 'horosa.ai.snapshot.module.v1.';
const MODULE_SNAPSHOT_MEMORY = new Map();
const MODULE_SNAPSHOT_GLOBAL_KEY = '__horosa_module_ai_snapshot_map';

// 惰性构建登记(流畅度):moduleName -> token。排盘完成路径只登记 factory,真正的快照文本
// 构建挪到空闲时段(与延迟落盘同一时机)或首次读取时(read-time 强制物化,见
// loadModuleAISnapshot 顶部)——AI 挂载/导出读到的内容与同步构建逐字节一致,只是构建变晚。
// 同名后写覆盖(latest-wins):连续重排只构建最后一次,旧 factory 永不执行。
const PENDING_BUILDS = new Map();

// 快照的容许度签名:写入方在 meta 里明说的(AI 挂载按自己的口径重算后写槽)优先,否则取页面当前这张盘的。
// 读侧(aiAnalysisContext.getTechniqueSnapshotFromCache)拿它与挂载口径比,对不上就不复用。
function snapshotOrbSignature(meta){
	if(meta && typeof meta.orbSig === 'string'){ return meta.orbSig; }
	try{ return pageChartOrbSignature(); }catch(e){ return '{}'; }
}

function createPendingToken(moduleName, contentFactory, meta){
	const token = {
		// createdAt/meta 在登记时打点:与同步版「save 时刻」语义一致,物化不重算。
		createdAt: new Date().toISOString(),
		calibreSig: mountCalibreSignature(),   // 登记时刻的全局口径签名
		orbSig: snapshotOrbSignature(meta),    // 登记时刻这张盘的容许度签名
		meta: meta || {},
		done: false,
		cancelled: false,   // 清槽时置位:之后的物化(空闲刷盘 / 读取)不再构建、不写内存,清掉的旧快照不会复活
		payload: null,
		materialize(){
			if(token.done || token.cancelled){
				return token.cancelled ? null : token.payload;
			}
			token.done = true;
			try{
				const text = `${contentFactory() || ''}`.trim();
				if(text){
					token.payload = {
						module: moduleName,
						version: 1,
						calibreSig: token.calibreSig,
						orbSig: token.orbSig,
						createdAt: token.createdAt,
						meta: token.meta,
						content: text,
					};
					saveToMemoryAndGlobal(moduleName, token.payload);
				}
				// 空内容与同步版语义一致:不覆盖旧快照、不落盘。
			}catch(e){
				// factory 异常:保留旧快照。(同步版在调用方构建,抛错会中断其后续;
				// 这里吞掉只丢本次快照,属更稳的一侧。)
			}
			if(PENDING_BUILDS.get(moduleName) === token){
				PENDING_BUILDS.delete(moduleName);
			}
			return token.payload;
		},
	};
	return token;
}

// 各技法盘面「此刻显示的是哪一刻」的轻量登记(只记 meta 里的 date / time,不物化快照正文):
// 本盘动作栏据此判断页面上这一课还是不是载入的那条事盘;变了广播一次,订阅方自己比对要不要重画
export const MODULE_SNAPSHOT_META_EVENT = 'horosa:module-snapshot-meta';
const LAST_CAST_META = new Map();
const SNAPSHOT_VERSION = new Map();
function noteCastMeta(moduleName, meta){
	if(!moduleName){ return; }
	// 每写一次快照,这一法的快照版本 +1(盘面可能换了:重新起课 / 重摇 / 改设置);订阅方按版本缓存比对结果,不每次重算
	SNAPSHOT_VERSION.set(moduleName, (SNAPSHOT_VERSION.get(moduleName) || 0) + 1);
	if(!meta || typeof meta !== 'object' || !meta.date || !meta.time){
		// 这一次没写起课时刻(载入事盘时原样回写快照、随机起的卦 / 牌等):清掉旧的那条,不拿上一课的时刻去比
		LAST_CAST_META.delete(moduleName);
	}else{
		LAST_CAST_META.set(moduleName, { date: `${meta.date}`, time: `${meta.time}` });
	}
	try{ if(typeof window !== 'undefined'){ window.dispatchEvent(new CustomEvent(MODULE_SNAPSHOT_META_EVENT, { detail: { module: moduleName } })); } }catch(e){ /* 无窗口不广播 */ }
}
// 这一法的快照写过几次(本次会话;0 = 还没写过)
export function moduleSnapshotVersion(moduleName){
	return SNAPSHOT_VERSION.get(moduleName) || 0;
}
// 这一法盘面最近一次写下的起课时刻(本次会话里没起过 = null)
export function moduleCastMeta(moduleName){
	return LAST_CAST_META.get(moduleName) || null;
}

// 惰性版 save:contentFactory 在空闲/读取时才执行。排盘完成的关键路径上只做 Map.set,
// 不再同步遍历整盘拼文本(改设置/改时间「卡一下」的主要来源之一)。
export function saveModuleAISnapshotLazy(moduleName, contentFactory, meta){
	if(!moduleName || typeof contentFactory !== 'function'){
		return null;
	}
	if(!lazySnapshotBuildEnabled()){
		// kill-switch:退化为同步构建,行为==现状。
		return saveModuleAISnapshot(moduleName, contentFactory(), meta);
	}
	const token = createPendingToken(moduleName, contentFactory, meta);
	PENDING_BUILDS.set(moduleName, token);
	noteCastMeta(moduleName, meta);
	if(typeof window !== 'undefined' && window.localStorage){
		scheduleStorageWrite(snapshotKey(moduleName), ()=>{
			const payload = token.materialize();
			// 非 string 返回值 deferredStorage 天然跳过写入(空内容不落盘)。
			return payload ? JSON.stringify(payload) : undefined;
		});
	}
	return token;
}

function snapshotKey(moduleName){
	return `${MODULE_SNAPSHOT_PREFIX}${moduleName}`;
}

function getGlobalSnapshotMap(){
	try{
		if(typeof window === 'undefined'){
			return null;
		}
		if(!window[MODULE_SNAPSHOT_GLOBAL_KEY] || typeof window[MODULE_SNAPSHOT_GLOBAL_KEY] !== 'object'){
			window[MODULE_SNAPSHOT_GLOBAL_KEY] = {};
		}
		return window[MODULE_SNAPSHOT_GLOBAL_KEY];
	}catch(e){
		return null;
	}
}

function saveToMemoryAndGlobal(moduleName, payload){
	if(!moduleName || !payload || !payload.content){
		return;
	}
	MODULE_SNAPSHOT_MEMORY.set(moduleName, payload);
	const globalMap = getGlobalSnapshotMap();
	if(globalMap){
		globalMap[moduleName] = payload;
	}
}

function loadFromMemoryAndGlobal(moduleName){
	const mem = MODULE_SNAPSHOT_MEMORY.get(moduleName);
	if(mem && mem.content){
		return mem;
	}
	const globalMap = getGlobalSnapshotMap();
	if(globalMap && globalMap[moduleName] && globalMap[moduleName].content){
		const payload = globalMap[moduleName];
		MODULE_SNAPSHOT_MEMORY.set(moduleName, payload);
		return payload;
	}
	return null;
}

export function saveModuleAISnapshot(moduleName, content, meta){
	// 传进来的是整份快照对象(事盘里存的 payload.snapshot 原样回写时就是这样):取它的正文与 meta。
	// 此前直接拿对象当正文 → .trim() 抛错,兜底分支把正文存成了字面量「[object Object]」
	if(content && typeof content === 'object'){
		if(meta === undefined && content.meta && typeof content.meta === 'object'){ meta = content.meta; }
		content = typeof content.content === 'string' ? content.content : '';
	}
	try{
		if(!moduleName){
			return null;
		}
		// 同步 save 即最新真值:丢弃同名 pending,防止读取时旧 factory 物化盖过本次内容。
		PENDING_BUILDS.delete(moduleName);
		const text = (content || '').trim();
		if(!text){
			return null;
		}
		noteCastMeta(moduleName, meta);
		const payload = {
			module: moduleName,
			version: 1,
			calibreSig: mountCalibreSignature(),
			orbSig: snapshotOrbSignature(meta),
			createdAt: new Date().toISOString(),
			meta: meta || {},
			content: text,
		};
		saveToMemoryAndGlobal(moduleName, payload);
		if(typeof window !== 'undefined' && window.localStorage){
			// 流畅度:大快照落盘移到空闲时段(内存态已可用,见 deferredStorage 说明)。
			scheduleStorageWrite(snapshotKey(moduleName), ()=>JSON.stringify(payload));
		}
		return payload;
	}catch(e){
		// localStorage 写入失败时，仍保留本次会话内快照，保证 AI 导出可用。
		try{
			if(moduleName && content){
				const text = `${content}`.trim();
				if(text){
					const payload = {
						module: moduleName,
						version: 1,
						calibreSig: mountCalibreSignature(),
						orbSig: snapshotOrbSignature(meta),
						createdAt: new Date().toISOString(),
						meta: meta || {},
						content: text,
					};
					saveToMemoryAndGlobal(moduleName, payload);
					return payload;
				}
			}
		}catch(inner){
			// ignore
		}
		return null;
	}
}

// 显式清槽:save 遇空文只 return null、不覆盖旧值(有意:防空快照冲掉好快照),
// 但「当前页签本就不产快照」这类语义上应为空的场合需要真清(节气盘 jieqi_current 在总览页签恒残留上次单盘)。
export function clearModuleAISnapshot(moduleName){
	if(!moduleName){ return false; }
	try{
		const pendingToken = PENDING_BUILDS.get(moduleName);
		if(pendingToken){ pendingToken.cancelled = true; }
		PENDING_BUILDS.delete(moduleName);
		MODULE_SNAPSHOT_MEMORY.delete(moduleName);
		noteCastMeta(moduleName, null);   // 清槽也算盘面变了:起课时刻作废、版本 +1
		const globalMap = getGlobalSnapshotMap();
		if(globalMap && globalMap[moduleName]){ delete globalMap[moduleName]; }
		// 删键连同队列里还没落盘的那份一起丢:只删存储不丢待写,空闲刷盘会把清掉的旧快照写回去
		removeStorageNow(snapshotKey(moduleName));
		return true;
	}catch(e){
		return false;
	}
}

export function loadModuleAISnapshot(moduleName){
	try{
		if(!moduleName){
			return null;
		}
		// read-time 强制物化(铁律):pending 即最新快照,必须先于 localStorage 直返——
		// localStorage 此刻还是上一次的旧值(延迟落盘窗口),走旧分支会读到过期内容。
		const pending = PENDING_BUILDS.get(moduleName);
		if(pending){
			const fresh = pending.materialize();
			if(fresh){
				return fresh;
			}
			// 物化为空(本次快照为空)→ 按同步版语义回落旧快照。
		}
		// 读序单一来源(snapshotSlotRead.pickFresherSnapshot):内存不比存储旧就用内存;存储更新(别的窗口刚写过)以存储为准。
		// 写槽落盘是延迟的,先读存储会读回上一份(页面刚按此刻所见重存、紧接着读槽就读到旧的)。
		const mem = loadFromMemoryAndGlobal(moduleName);
		if(typeof window !== 'undefined' && window.localStorage){
			const raw = window.localStorage.getItem(snapshotKey(moduleName));
			const picked = pickFresherSnapshot(mem, raw, {
				legacy: (txt)=>({ module: moduleName, version: 1, createdAt: '', meta: {}, content: txt }),
			});
			if(picked.source === 'disk' || picked.source === 'legacy'){
				saveToMemoryAndGlobal(moduleName, picked.payload);
			}
			return picked.payload;
		}
		return loadFromMemoryAndGlobal(moduleName);
	}catch(e){
		return loadFromMemoryAndGlobal(moduleName);
	}
}
