import { ResultKey } from '../utils/constants';
import { buildKentangEndpoint } from '../integrations/kentang/serviceRoot';
import { cachedKentangFetch } from '../utils/kentangCache';

// 天星择日·征象搜索(POST /electionscan/scan,直连 :8899)。
// 与 qizhengelection 同为「挂在主 chart 服务上的非 kentang 引擎」,但**不做 Java 回退**:
// Java 侧无此路由,回退必 404 只会把真错误(本地服务未起)伪装成参数错——失败就明说。
// 缓存:cachedKentangFetch 三层(同参确定性;ResultCode≠0 不入缓存);取消:透传 AbortSignal。


// 远端扫描 / 判读的结构化错误码 → 用户话。此前只译 span_too_large,其余(invalid_range「end must be after start」、
// 判读失败的「qizhengelectionscan.explain.failed」)英文工程串直接顶在结果区 / 详情里,违反全站中文标准。
// 只译**结构化已知码**;未知码保留原码(排障要看得到真错误,宁生勿瞒)。detail 只在含中文时附上(引擎抛出的英文异常串不给用户看)
const SERVICE_DOWN = '本地计算服务没有响应(服务未运行或正在启动),请稍后重试';
const hasCjk = (t)=>/[\u3400-\u9fff]/.test(`${t || ''}`);
export function humanizeScanError(payload, fallback){
	const code = payload && payload.err;
	const detail = payload && payload.detail ? `${payload.detail}` : '';
	if(code === 'span_too_large'){
		const m2 = /([\d.]+)d exceeds ([\d.]+)d/.exec(detail);
		const got = m2 ? Math.round(parseFloat(m2[1])) : null;
		const cap = m2 ? Math.round(parseFloat(m2[2])) : 93;
		return `时间范围${got ? ` ${got} 天` : ''}超过单次扫描上限 ${cap} 天——请缩短范围,或分段搜索`;
	}
	if(code === 'invalid_range'){
		return /end must be after start/i.test(detail) ? '时间范围无效:结束须晚于起始' : `时间范围无效:日期或时刻的格式不对${hasCjk(detail) ? `(${detail})` : ''}`;
	}
	if(code === 'invalid_conditions'){ return `条件设置无效,请检查各条件的取值${hasCjk(detail) ? `(${detail})` : ''}`; }
	if(code === 'invalid_time'){ return '判读时刻无效(日期或时刻的格式不对)'; }
	if(code === 'internal'){ return '本地计算服务出错,请重试;仍失败请到诊断中心查看日志'; }
	if(code){ return `扫描失败(${code}${detail ? `: ${detail}` : ''})`; }
	return fallback || SERVICE_DOWN;
}

export async function fetchElectionScan(values, options){
	const opts = options || {};
	const response = await cachedKentangFetch(buildKentangEndpoint('electionscan', 'scan'), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=UTF-8' },
		body: JSON.stringify(values || {}),
		signal: opts.signal,
	});
	const text = await response.text();
	const rsp = text ? JSON.parse(text) : null;
	if(!rsp || rsp.ResultCode !== 0){
		const payload = rsp && rsp[ResultKey];
		const err = new Error(humanizeScanError(payload, SERVICE_DOWN));
		err.scanError = payload || null;
		throw err;
	}
	return rsp[ResultKey];
}

// R4 单时刻逐叶判读(详情面板):pass 复用扫描求值器(引擎侧同源),actual=实测文本。
export async function fetchElectionExplain(values, options){
	const opts = options || {};
	const response = await cachedKentangFetch(buildKentangEndpoint('electionscan', 'explain'), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=UTF-8' },
		body: JSON.stringify(values || {}),
		signal: opts.signal,
	});
	const text = await response.text();
	const rsp = text ? JSON.parse(text) : null;
	if(!rsp || rsp.ResultCode !== 0){
		const payload = rsp && rsp[ResultKey];
		const err = new Error(humanizeScanError(payload, `判读失败:${SERVICE_DOWN}`));
		err.scanError = payload || null;
		throw err;
	}
	return rsp[ResultKey];
}


// 七政择日·征象扫描(端点 /qizhengelectionscan;算法 astropy qizheng_election_scan,
// 判定表与前端 guolaoData 同源[guolao_const 成对],与天星 electionscan 同形薄壳)。
export async function fetchQizhengElectionScan(values, options){
	const opts = options || {};
	const response = await cachedKentangFetch(buildKentangEndpoint('qizhengelectionscan', 'scan'), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=UTF-8' },
		body: JSON.stringify(values || {}),
		signal: opts.signal,
	});
	const text = await response.text();
	const rsp = text ? JSON.parse(text) : null;
	if(!rsp || rsp.ResultCode !== 0){
		const payload = rsp && rsp[ResultKey];
		const err = new Error(humanizeScanError(payload, SERVICE_DOWN));
		err.scanError = payload || null;
		throw err;
	}
	return rsp[ResultKey];
}

export async function fetchQizhengElectionExplain(values, options){
	const opts = options || {};
	const response = await cachedKentangFetch(buildKentangEndpoint('qizhengelectionscan', 'explain'), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=UTF-8' },
		body: JSON.stringify(values || {}),
		signal: opts.signal,
	});
	const text = await response.text();
	const rsp = text ? JSON.parse(text) : null;
	if(!rsp || rsp.ResultCode !== 0){
		throw new Error(humanizeScanError(rsp && rsp[ResultKey], `判读失败:${SERVICE_DOWN}`));
	}
	return rsp[ResultKey];
}


// 印度择日·征象扫描(端点 /indiaelectionscan;算法 astropy india_election_scan)。
export async function fetchIndiaElectionScan(values, options){
	const opts = options || {};
	const response = await cachedKentangFetch(buildKentangEndpoint('indiaelectionscan', 'scan'), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=UTF-8' },
		body: JSON.stringify(values || {}),
		signal: opts.signal,
	});
	const text = await response.text();
	const rsp = text ? JSON.parse(text) : null;
	if(!rsp || rsp.ResultCode !== 0){
		const payload = rsp && rsp[ResultKey];
		const err = new Error(humanizeScanError(payload, SERVICE_DOWN));
		err.scanError = payload || null;
		throw err;
	}
	return rsp[ResultKey];
}

export async function fetchIndiaElectionExplain(values, options){
	const opts = options || {};
	const response = await cachedKentangFetch(buildKentangEndpoint('indiaelectionscan', 'explain'), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=UTF-8' },
		body: JSON.stringify(values || {}),
		signal: opts.signal,
	});
	const text = await response.text();
	const rsp = text ? JSON.parse(text) : null;
	if(!rsp || rsp.ResultCode !== 0){
		throw new Error(humanizeScanError(rsp && rsp[ResultKey], `判读失败:${SERVICE_DOWN}`));
	}
	return rsp[ResultKey];
}
