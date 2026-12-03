// 「验证」断语每次运行的逐例明细(展示用、重跑一次就能得回的派生明细)住独立 IndexedDB 库 horosa.verify.rundetails.v1。
//
// 为什么:断语库在 localStorage 一把键里,而 localStorage 每个 origin 约 5MB、全软件共用(命盘记录库也在里面)。
// 一条断语的体积八成以上是最近一次运行的逐例明细 —— 人名表(最多 60 人)、各判据「是 / 否 / 不详」的例子、分组效应表。
// 断语本身(命题、出处、锁定、旧版留档、每次运行的裁决与计数、凭据指纹、各技法起盘计数)仍留在 localStorage,
// 随全量备份走、享配额自愈与备份合并(断语库这把键没有影子副本);明细搬到这里(IndexedDB 配额磁盘量级)。
//
// 语义保证(调用方 verifyStore 依赖):
// - 全部 API 永不 throw、永不 reject;本环境没有 IndexedDB(jest 默认、无头命令行)或预载没读成时 durable() = false,
//   调用方据此不瘦身 —— 明细照旧内联在 localStorage,行为与改动前一字不差。预载读成之后 durable() 恒真:
//   之后某一次打开 / 写入失败只让那一次落空(明细留在内联),打开按退避重试(0.5 秒起翻倍,封顶 30 秒),不把整个会话钉成不可用。
// - 内存镜像供同步读:启动预载一次(ensureLoaded),之后 get() 同步取。预载的三种结局分开报(loadState):
//   'ok' 读完了 · 'unavailable' 本环境没有 IndexedDB · 'failed' 有 IndexedDB 但打不开 / 读不出 / 打开或读取超时(可 retryLoad 重试)——
//   界面据此分开说「明细不在本机」与「明细库暂时读不出来」。
// - 两段式:put() 先写进 IndexedDB,事务完成才记入 persisted(连同内容签名);调用方只把「已落盘且内容相同」的那份从
//   localStorage 里拿掉,落盘之前退出软件也不丢(那一刻 localStorage 里还是整份)。
// - 同一拍里的多次 put 并成一个事务(旧数据迁移几百条只开一个事务、只通知一次);事务失败 → 断开重连再试一次,
//   连接被浏览器关掉(onclose)或升级(onversionchange)后下一次自动重开。
// - 删除按断语 id 的键区间在库里删(预载完之前删也删得干净)。prune(referenced, liveClaims) 只清「断语还在(库里或回收站里)、
//   但这一次运行已不再被引用」的明细(重跑盖掉的旧运行);断语本身已不在的一条不动 —— 那要么是彻底删除(dropClaim 各自带着清),
//   要么是断语库那把键坏了 / 被清空(此时按引用去清会把整库明细删光)。
// - 镜像里没有的运行 id(另一个窗口刚写进来的)先去库里补读(lookup;同一拍并成一个事务、只通知一次),读到了并回,
//   读不到才算「不在本机」;另一个窗口改过断语库时(storage 事件)这个结论作废、再补读;那边彻底删掉的断语,本窗口的「已落盘」记号一并作废。
// - 定性:派生明细,不进全量备份。当前版重新运行即可得到一份新的(本机运行用当前设置、不钉此刻,与原来那次不一定逐字相同);
//   旧版留档不能就地重跑,换机 / 恢复备份后它的明细就没有了(裁决与计数都在)。
const DB_NAME = 'horosa.verify.rundetails.v1';
const STORE = 'runDetails';
const OPEN_TIMEOUT_MS = 8000;      // 打开 / 预载读取各自超过这么久没有结局 → 这一次落空(被别的窗口的旧连接挡住时不无限等)
const BACKOFF_MIN_MS = 500;        // 打开失败后的退避:0.5 秒起翻倍,封顶 30 秒(退避期内的调用直接落空,不反复撞)
const BACKOFF_MAX_MS = 30000;
const PRUNE_GRACE_MS = 60 * 1000;  // 刚写进来的不清(另一个窗口可能正在把引用它的断语写进 localStorage)

// 搬出去的字段:run.names、run.defExamples、run.extras.forest(其余 —— 裁决、计数、起盘计数、凭据 —— 都小,且有地方要同步读)
export const RUN_DETAIL_FIELDS = Object.freeze(['names', 'defExamples', 'forest']);

const isObj = (v)=>!!v && typeof v === 'object' && !Array.isArray(v);
const nonEmpty = (v)=>(Array.isArray(v) ? v.length > 0 : isObj(v) && Object.keys(v).length > 0);

// 一次运行的身份:断语 id + 跑的那一版命题的指纹 + 运行时刻(同一版同一刻不会跑两次)
export function runDetailId(claimId, run){
	if(!claimId || !isObj(run) || typeof run.at !== 'number' || !Number.isFinite(run.at)){ return ''; }
	return `${claimId}|${`${run.claimFp || ''}`.slice(0, 80)}@${run.at}`;
}
// 这次运行身上带着明细吗(内联)
export function hasInlineDetails(run){
	return isObj(run) && (nonEmpty(run.names) || nonEmpty(run.defExamples) || !!(isObj(run.extras) && nonEmpty(run.extras.forest)));
}
// 拆:回 { slim, details };slim 去掉明细、记 detailsExternal(读出时据此去镜像里找、找不到就照实说)
export function splitRunDetails(run){
	if(!hasInlineDetails(run)){ return { slim: run, details: null }; }
	const details = { names: isObj(run.names) ? run.names : {}, defExamples: Array.isArray(run.defExamples) ? run.defExamples : [], forest: isObj(run.extras) && isObj(run.extras.forest) ? run.extras.forest : {} };
	const slim = { ...run, names: {}, defExamples: [], extras: { ...(isObj(run.extras) ? run.extras : {}), forest: {} }, detailsExternal: true };
	return { slim, details };
}
// 并:把明细放回一次运行身上(运行本身带着明细的不动)
export function mergeRunDetails(run, details){
	if(!isObj(run) || !details){ return run; }
	return { ...run, names: details.names || {}, defExamples: details.defExamples || [], extras: { ...(isObj(run.extras) ? run.extras : {}), forest: details.forest || {} } };
}
// 内容签名(长度 + 32 位 FNV-1a):「已落盘」要内容也相同才算 —— 同一个运行 id 的两份明细不一样时(恢复合并、旧版本写的),不拿掉内联那份
export function detailsSignature(details){
	let text = '';
	try{ text = JSON.stringify(details) || ''; }catch(_e){ return ''; }
	let h = 0x811c9dc5;
	for(let i = 0; i < text.length; i += 1){ h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
	return `${text.length}:${h.toString(16)}`;
}

let dbPromise = null;
let loadState = 'idle';        // 'idle' | 'loading' | 'ok' | 'unavailable' | 'failed'
let loading = null;
let gen = 0;                   // 镜像每变一次 +1(调用方据此重算读出的缓存)
const mem = new Map();         // id → details
const persisted = new Map();   // 已确认落盘的 id → 内容签名
const listeners = new Set();
let queue = [];                // 本拍待写的 { id, details, sig, resolve }
let flushScheduled = false;
let openBackoff = 0;           // 当前退避时长(0 = 没在退避)
let openRetryAt = 0;           // 退避到这个时刻之前不再尝试打开
const looked = new Map();      // lookup 过的 id → Promise(同一个 id 只补读一次)
const absent = new Set();      // 补读过、库里确实没有的 id

function idbAvailable(){
	try{ return typeof window !== 'undefined' && !!window.indexedDB; }catch(_e){ return false; }
}
const dropHandle = (db)=>{ if(db){ try{ db.close(); }catch(_e){ /* 已关 */ } } dbPromise = null; };
function openDb(){
	if(!idbAvailable()){ return Promise.resolve(null); }
	if(dbPromise){ return dbPromise; }
	if(openRetryAt && Date.now() < openRetryAt){ return Promise.resolve(null); }   // 退避期内:这一次直接落空(明细照旧内联,不丢)
	const p = new Promise((resolve)=>{
		let settled = false;
		// 打不开(被旧连接阻塞 / 偶发错误 / 超时)只让这一次落空,不缓存空句柄,进入退避;调用方这一次不瘦身(明细照旧内联,不丢)
		const fail = ()=>{
			if(settled){ return; } settled = true; if(dbPromise === p){ dbPromise = null; }
			openBackoff = openBackoff ? Math.min(BACKOFF_MAX_MS, openBackoff * 2) : BACKOFF_MIN_MS;
			openRetryAt = Date.now() + openBackoff;
			resolve(null);
		};
		const timer = typeof setTimeout === 'function' ? setTimeout(fail, OPEN_TIMEOUT_MS) : null;
		try{
			const req = window.indexedDB.open(DB_NAME, 1);
			req.onupgradeneeded = ()=>{ try{ const db = req.result; if(!db.objectStoreNames.contains(STORE)){ db.createObjectStore(STORE, { keyPath: 'id' }); } }catch(_e){ /* 走 onerror */ } };
			req.onsuccess = ()=>{
				const db = req.result;
				if(settled){ try{ db.close(); }catch(_e){ /* 超时后才开成:不用了 */ } return; }
				settled = true; if(timer){ clearTimeout(timer); }
				// 别的窗口要升级 / 浏览器回收连接:放掉句柄,下一次用时重开
				db.onversionchange = ()=>{ if(dbPromise === p){ dropHandle(db); } else { try{ db.close(); }catch(_e){ /* 已关 */ } } };
				db.onclose = ()=>{ if(dbPromise === p){ dbPromise = null; } };
				openBackoff = 0; openRetryAt = 0; resolve(db);
			};
			req.onerror = ()=>{ if(timer){ clearTimeout(timer); } fail(); };
			req.onblocked = ()=>{ if(timer){ clearTimeout(timer); } fail(); };
		}catch(_e){ if(timer){ clearTimeout(timer); } fail(); }
	});
	dbPromise = p;
	return p;
}
const bump = ()=>{ gen += 1; listeners.forEach((fn)=>{ try{ fn(); }catch(_e){ /* 订阅方自己的错不外溢 */ } }); };

// 能放心瘦身吗:本环境有 IndexedDB、且预载读成了(读成之后某一次打开 / 写入失败只让那一次落空,不改这个结论;
// 预载失败时镜像不全,不拿掉任何内联明细)
export function durable(){ return loadState === 'ok' && idbAvailable(); }
export function isLoaded(){ return loadState === 'ok' || loadState === 'unavailable' || loadState === 'failed'; }
export function getLoadState(){ return loadState; }
export function generation(){ return gen; }
export function get(id){ return id ? mem.get(id) || null : null; }
// 已落盘吗;给了 details 时还要内容签名相同
export function isPersisted(id, details){
	if(!id || !persisted.has(id)){ return false; }
	return details === undefined ? true : persisted.get(id) === detailsSignature(details);
}
export function onChange(fn){ listeners.add(fn); return ()=>listeners.delete(fn); }

// 启动预载:把库里全部明细读进镜像(只读一次;并发调用共用同一次)
export function ensureLoaded(){
	if(isLoaded()){ return Promise.resolve(loadState === 'ok'); }
	if(loading){ return loading; }
	loadState = 'loading';
	loading = openDb().then((db)=>new Promise((resolve)=>{
		const done = (state)=>{ loadState = state; loading = null; bump(); resolve(state === 'ok'); };
		if(!db){ done(idbAvailable() ? 'failed' : 'unavailable'); return; }
		let over = false;
		const timer = typeof setTimeout === 'function' ? setTimeout(()=>{ if(!over){ over = true; dropHandle(db); done('failed'); } }, OPEN_TIMEOUT_MS) : null;
		const finish = (state)=>{ if(over){ return; } over = true; if(timer){ clearTimeout(timer); } done(state); };
		try{
			const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
			req.onsuccess = ()=>{
				if(over){ return; }
				(req.result || []).forEach((r)=>{ if(r && r.id && r.details){ if(!mem.has(r.id)){ mem.set(r.id, r.details); } persisted.set(r.id, detailsSignature(r.details)); } });
				finish('ok');
			};
			req.onerror = ()=>{ dropHandle(db); finish('failed'); };
		}catch(_e){ dropHandle(db); finish('failed'); }
	}));
	return loading;
}
// 预载失败后再试一次(界面「重试」):镜像里已有的不丢;进入读取时就通知一次(界面立刻换成「正在读取…」,看得出点上了)
export function retryLoad(){
	if(loadState !== 'failed'){ return ensureLoaded(); }
	const old = dbPromise;
	loadState = 'idle'; dbPromise = null; openBackoff = 0; openRetryAt = 0; forgetLookups();
	if(old){ old.then((db)=>{ try{ if(db){ db.close(); } }catch(_e){ /* 已关 */ } }); }   // 失败期间别处开着的连接不留着
	const p = ensureLoaded();
	bump();
	return p;
}

// 镜像里没有的那几个(另一个窗口刚写进来的):去库里补读。同一拍里的并成一个只读事务、全部回来后只通知一次
// (换机恢复备份后几百条都缺明细时,不再一条一次通知 → 一次整库重读);读到了放进镜像,读不到记 absent。
// 这一次读失败(打不开 / 出错):记 lookupFailed(界面显示「暂时读不出来」+ 重试),按退避排一次自动重试
let lookupQueue = [];
let lookupScheduled = false;
const lookupFailed = new Set();
let lookupRetryTimer = null;
function flushLookups(){
	lookupScheduled = false;
	const batch = lookupQueue; lookupQueue = [];
	if(!batch.length){ return; }
	const settle = (found)=>{ batch.forEach((x)=>{ looked.delete(x.id); x.resolve(!!(found && found.has(x.id))); }); bump(); };
	const failAll = ()=>{
		batch.forEach((x)=>lookupFailed.add(x.id));
		settle(null);
		if(!lookupRetryTimer && typeof setTimeout === 'function'){
			lookupRetryTimer = setTimeout(()=>{ lookupRetryTimer = null; lookupFailed.clear(); bump(); }, Math.max(BACKOFF_MIN_MS, openBackoff || BACKOFF_MIN_MS));
		}
	};
	(loadState === 'ok' ? openDb() : Promise.resolve(null)).then((db)=>{
		if(!db){ failAll(); return; }
		try{
			const st = db.transaction(STORE, 'readonly').objectStore(STORE);
			const found = new Set(); let left = batch.length; let broke = false;
			batch.forEach((x)=>{
				const req = st.get(x.id);
				req.onsuccess = ()=>{
					const r = req.result;
					if(r && r.details){ if(!mem.has(x.id)){ mem.set(x.id, r.details); } persisted.set(x.id, detailsSignature(r.details)); found.add(x.id); }
					else{ absent.add(x.id); }
					lookupFailed.delete(x.id);
					left -= 1; if(left === 0 && !broke){ settle(found); }
				};
				req.onerror = ()=>{ if(!broke){ broke = true; failAll(); } };
			});
		}catch(_e){ failAll(); }
	});
}
export function lookup(id){
	if(!id || mem.has(id)){ return Promise.resolve(!!(id && mem.has(id))); }
	if(looked.has(id)){ return looked.get(id); }
	const p = new Promise((resolve)=>{
		lookupQueue.push({ id, resolve });
		if(!lookupScheduled){ lookupScheduled = true; Promise.resolve().then(flushLookups); }
	});
	looked.set(id, p);
	return p;
}
// 补读都回来了吗(导出前等一等,免得把还在读的算成「不在本机」)
export function lookupsSettled(){ return Promise.all([...looked.values()]).then(()=>true); }
export function isLookupFailed(id){ return !!id && lookupFailed.has(id); }
// 另一个窗口改过断语库 / 回收站(storage 事件)时:之前「库里没有」的结论作废,下一次读出再补读
export function forgetLookups(){ absent.clear(); lookupFailed.clear(); }
export function isAbsent(id){ return !!id && absent.has(id); }
// 另一个窗口改过断语库时:断语已不在(库里、回收站里都没了 —— liveClaims 之外)的那些运行,本窗口记的「已落盘」作废
// (那边彻底删除时已把库里那几份删掉;记号留着,这条断语之后回来时会按它把内联明细瘦掉、而库里已没有)。
// 只撤记号、不删镜像与库里的任何东西;回撤掉了几个
export function forgetPersistedExcept(liveClaims){
	if(!(liveClaims instanceof Set)){ return 0; }
	let n = 0;
	[...persisted.keys()].forEach((id)=>{ if(!liveClaims.has(`${id}`.split('|')[0])){ persisted.delete(id); n += 1; } });
	return n;
}

// 一个事务写完一批;oncomplete 才算数
function writeBatch(db, batch){
	return new Promise((resolve)=>{
		try{
			const tx = db.transaction(STORE, 'readwrite');
			const st = tx.objectStore(STORE);
			const now = Date.now();
			batch.forEach((x)=>st.put({ id: x.id, claimId: x.id.split('|')[0], at: now, details: x.details }));
			tx.oncomplete = ()=>resolve(true);
			tx.onerror = ()=>resolve(false);
			tx.onabort = ()=>resolve(false);
		}catch(_e){ resolve(false); }   // 连接已被关掉(InvalidStateError)等
	});
}
function flush(){
	flushScheduled = false;
	const batch = queue; queue = [];
	if(!batch.length){ return; }
	const finish = (ok)=>{
		if(ok){ batch.forEach((x)=>persisted.set(x.id, x.sig)); }
		bump();
		batch.forEach((x)=>x.resolve(ok));
	};
	openDb().then((db)=>{
		if(!db){ finish(false); return; }
		writeBatch(db, batch).then((ok)=>{
			if(ok){ finish(true); return; }
			// 失败一次:多半是连接失效(浏览器关了 / 被升级挡掉)—— 放掉句柄重开,再试一次
			dropHandle(db);
			openDb().then((db2)=>(db2 ? writeBatch(db2, batch) : false)).then(finish);
		});
	});
}
// 存一份:镜像立刻有;同一拍里的并成一个事务;事务完成才记「已落盘」并回 true
export function put(id, details){
	if(!id || !details){ return Promise.resolve(false); }
	mem.set(id, details); absent.delete(id); lookupFailed.delete(id);
	return new Promise((resolve)=>{
		queue.push({ id, details, sig: detailsSignature(details), resolve });
		if(!flushScheduled){ flushScheduled = true; Promise.resolve().then(flush); }
	});
}

// 按键区间逐条看,pred(record) 为真的删掉;回删掉的 id
function deleteWhere(range, pred){
	return openDb().then((db)=>new Promise((resolve)=>{
		if(!db){ resolve(null); return; }
		const gone = [];
		try{
			const tx = db.transaction(STORE, 'readwrite');
			const req = tx.objectStore(STORE).openCursor(range);
			req.onsuccess = ()=>{
				const cur = req.result;
				if(!cur){ return; }
				try{ if(pred(cur.value)){ cur.delete(); gone.push(cur.value.id); } }catch(_e){ /* 这一条跳过 */ }
				cur.continue();
			};
			tx.oncomplete = ()=>resolve(gone);
			tx.onerror = ()=>resolve(null);
			tx.onabort = ()=>resolve(null);
		}catch(_e){ resolve(null); }
	}));
}
const inFlight = (id)=>queue.some((x)=>x.id === id);

// 断语彻底删掉时连同它的明细一起删(按断语 id 的键区间,预载完之前删也删得干净);keep = 仍要留着的运行 id。回 Promise<是否在库里删成>
export function dropClaim(claimId, keep){
	if(!claimId){ return Promise.resolve(true); }
	const prefix = `${claimId}|`;
	const keepSet = keep instanceof Set ? keep : new Set(keep || []);
	const local = [...new Set([...mem.keys(), ...persisted.keys()])].filter((id)=>id.indexOf(prefix) === 0 && !keepSet.has(id));
	local.forEach((id)=>{ mem.delete(id); persisted.delete(id); looked.delete(id); });
	let range = null;
	try{ range = typeof IDBKeyRange !== 'undefined' ? IDBKeyRange.bound(prefix, `${prefix}￿`) : null; }catch(_e){ range = null; }
	if(!range || !idbAvailable()){ if(local.length){ bump(); } return Promise.resolve(true); }
	// 回 true = 库里那一份也删成了;false = 库这一次打不开 / 删失败(调用方记墓碑,下次再删 —— 不让人名留在库里)
	return deleteWhere(range, (r)=>!!r && !keepSet.has(r.id)).then((gone)=>{
		(gone || []).forEach((id)=>{ mem.delete(id); persisted.delete(id); looked.delete(id); });
		bump();
		return gone !== null;
	});
}

// 清孤儿:断语还在(liveClaims = 库里与回收站里的断语 id)、但这一次运行已不再被引用(referenced = 库里、回收站里、旧版留档里
// 仍引用着的运行 id)的明细删掉 —— 即重跑盖掉的旧运行。断语本身不在 liveClaims 里的记录一律不动(见文件头)。
// 只在预载完、库可用时做;刚写进来的(PRUNE_GRACE_MS 内)不动 —— 另一个窗口「先写 localStorage 再落盘」的顺序加上这段宽限,
// 是不误删正在写的那一份的真正保证(inFlight 只挡本窗口同一拍里还没出队的)
export function prune(referenced, liveClaims){
	if(!durable() || !(referenced instanceof Set) || !(liveClaims instanceof Set)){ return Promise.resolve(0); }
	const cutoff = Date.now() - PRUNE_GRACE_MS;
	const claimOf = (r)=>`${r.claimId || `${r.id}`.split('|')[0]}`;
	return deleteWhere(null, (r)=>!!r && liveClaims.has(claimOf(r)) && !referenced.has(r.id) && !inFlight(r.id) && !(Number(r.at) > cutoff)).then((gone)=>{
		if(!gone || !gone.length){ return 0; }
		gone.forEach((id)=>{ mem.delete(id); persisted.delete(id); looked.delete(id); });
		bump();
		return gone.length;
	});
}

// 测试用:只从本窗口镜像里拿掉一份(模拟「另一个窗口写进库里、本窗口镜像里没有」)
export function __dropFromMirrorForTests(id){ mem.delete(id); persisted.delete(id); }

// 测试用:清空镜像与状态(各测试之间不串)
export function __resetRunDetailsForTests(){
	mem.clear(); persisted.clear(); listeners.clear(); loadState = 'idle'; loading = null; gen = 0; queue = []; flushScheduled = false;
	openBackoff = 0; openRetryAt = 0; looked.clear(); absent.clear(); lookupQueue = []; lookupScheduled = false; lookupFailed.clear(); if(lookupRetryTimer){ clearTimeout(lookupRetryTimer); lookupRetryTimer = null; }
	if(dbPromise){ dbPromise.then((db)=>{ try{ if(db){ db.close(); } }catch(_e){ /* 已关 */ } }); }
	dbPromise = null;
}
