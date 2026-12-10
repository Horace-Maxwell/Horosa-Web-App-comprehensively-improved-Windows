// 本地计算通道:把登记过的计算类接口交给本页内的计算引擎处理,不发网络请求。
//
// 合同(utils/__tests__/localCompute.test.js 守):
//   · 登记表为空且未开严格模式时 matchLocalComputeRoute 恒返回 null —— request 的一切行为照旧。
//     桌面版从不登记,所以桌面版请求路径逐字节不变。
//   · 登记的处理函数收到「请求体对象 + { url, signal }」,返回计算服务的原始结果对象;
//     这里按后端统一外壳包成 { ResultCode: 0, Result: 结果 },消费方拿到的形状与走网络时相同。
//   · 严格模式:未登记的接口一律当场失败(不联网)—— 给完全离线运行的场合用。
import { ServerRoot } from './constants';

const routes = new Map();
let strictMode = false;

function normalizePath(path){
	const text = `${path || ''}`.trim();
	if(!text){
		return '';
	}
	const noQuery = text.split('?')[0].split('#')[0];
	const withSlash = noQuery.charAt(0) === '/' ? noQuery : `/${noQuery}`;
	return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : withSlash;
}

// 接口路径:先去掉服务根(可能带路径前缀),再去掉协议 + 主机;只留 /a/b 形态,不含查询串。
export function localComputePathOf(url){
	const text = `${url || ''}`;
	if(!text){
		return '';
	}
	const root = `${ServerRoot || ''}`.replace(/\/+$/, '');
	if(root && text.indexOf(root) === 0){
		return normalizePath(text.slice(root.length) || '/');
	}
	const m = text.match(/^[a-z][a-z0-9+.-]*:\/\/[^/]+(\/[^?#]*)?/i);
	if(m){
		return normalizePath(m[1] || '/');
	}
	return normalizePath(text);
}

export function registerLocalComputeRoute(path, handler){
	const key = normalizePath(path);
	if(!key || typeof handler !== 'function'){
		throw new Error('registerLocalComputeRoute: 需要接口路径与处理函数');
	}
	routes.set(key, handler);
	return () => {
		if(routes.get(key) === handler){
			routes.delete(key);
		}
	};
}

export function setLocalComputeStrict(on){
	strictMode = !!on;
}

export function resetLocalCompute(){
	routes.clear();
	strictMode = false;
}

export function localComputeActive(){
	return strictMode || routes.size > 0;
}

export function localComputeRoutes(){
	return Array.from(routes.keys());
}

export const LOCAL_COMPUTE_UNAVAILABLE = 'local.compute.unavailable';

function unavailableHandler(path){
	return () => {
		const err = new Error(`本机计算不支持这个功能(${path})`);
		err.code = LOCAL_COMPUTE_UNAVAILABLE;
		throw err;
	};
}

// 命中返回处理函数;未启用(桌面版)恒 null。
export function matchLocalComputeRoute(url){
	if(!localComputeActive()){
		return null;
	}
	const path = localComputePathOf(url);
	if(routes.has(path)){
		return routes.get(path);
	}
	return strictMode ? unavailableHandler(path) : null;
}

function parseBody(body){
	if(body === undefined || body === null || body === ''){
		return {};
	}
	if(typeof body === 'string'){
		return JSON.parse(body);
	}
	return body;
}

function abortError(){
	const err = new Error('请求已取消');
	err.name = 'AbortError';
	return err;
}

// 跑处理函数并包成后端统一外壳;失败时抛出的错误带 Result(给 innerHandleError 取提示文字)。
export async function runLocalCompute(handler, url, options){
	const opts = options || {};
	const signal = opts.signal;
	if(signal && signal.aborted){
		throw abortError();
	}
	let result;
	try{
		result = await handler(parseBody(opts.body), { url, signal });
	}catch(e){
		if(signal && signal.aborted){
			throw abortError();
		}
		const err = e instanceof Error ? e : new Error(`${e}`);
		if(err.Result === undefined){
			err.Result = err.message || '本机计算失败';
		}
		throw err;
	}
	if(signal && signal.aborted){
		throw abortError();
	}
	return {
		ResultCode: 0,
		Result: result,
		headers: { ResultCode: 0, Result: null },
	};
}
