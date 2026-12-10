// 本地计算通道合同:
//   · 登记表为空(桌面版)→ request 照旧走网络,本模块不介入;
//   · 登记后 → 不发网络请求,结果按后端统一外壳 { ResultCode: 0, Result } 返回,请求体原样交给处理函数;
//   · 严格模式 → 未登记接口当场失败、不联网(silent 吞错 resolve undefined);
//   · 处理函数出错 → 与远端失败同口径(silent 不提示,只留痕)。
jest.mock('dva', ()=>({
	fetch: jest.fn(()=>Promise.resolve({
		status: 200,
		url: 'http://127.0.0.1:9999/chart',
		headers: { get: ()=>null },
		text: ()=>Promise.resolve('{"ResultCode":0,"Result":{"from":"network"}}'),
	})),
}));
jest.mock('../backendIdentity', ()=>({
	renegotiateLocalServerRoot: jest.fn(async ()=>null),
}));
jest.mock('../rsahelper', ()=>({
	encryptRSA: (s)=>`enc:${s}`,
	decryptRSA: (s)=>s,
	responseCryptoCapability: ()=>null,
	decryptGcmResponse: (s)=>s,
	RESPONSE_CRYPTO_HEADER: 'X-Resp-Crypto',
}));

import request from '../request';
import { fetch as dvaFetch } from 'dva';
import {
	registerLocalComputeRoute, resetLocalCompute, setLocalComputeStrict,
	matchLocalComputeRoute, localComputePathOf, localComputeActive, runLocalCompute,
} from '../localCompute';
import { ServerRoot } from '../constants';

let warn = null;
let log = null;
beforeEach(()=>{
	resetLocalCompute();
	dvaFetch.mockClear();
	warn = jest.spyOn(console, 'warn').mockImplementation(()=>{});
	log = jest.spyOn(console, 'log').mockImplementation(()=>{});
});
afterEach(()=>{
	resetLocalCompute();
	warn.mockRestore();
	log.mockRestore();
});

describe('接口路径解析', ()=>{
	it('去服务根 / 协议主机 / 查询串,只留路径', ()=>{
		expect(localComputePathOf(`${ServerRoot}/chart3d/state?x=1`)).toBe('/chart3d/state');
		expect(localComputePathOf('https://example.com/predict/pd3d/')).toBe('/predict/pd3d');
		expect(localComputePathOf('/planetarium/state')).toBe('/planetarium/state');
		expect(localComputePathOf('chart')).toBe('/chart');
	});
	it('精确匹配:/chart 不吞 /india/chart', ()=>{
		registerLocalComputeRoute('/chart', ()=>({}));
		expect(matchLocalComputeRoute(`${ServerRoot}/chart`)).toBeTruthy();
		expect(matchLocalComputeRoute(`${ServerRoot}/india/chart`)).toBeNull();
		expect(matchLocalComputeRoute(`${ServerRoot}/chart13`)).toBeNull();
	});
});

describe('桌面版(登记表为空)零介入', ()=>{
	it('未启用时不匹配任何接口', ()=>{
		expect(localComputeActive()).toBe(false);
		expect(matchLocalComputeRoute(`${ServerRoot}/chart`)).toBeNull();
	});
	it('request 照旧走网络', async ()=>{
		const out = await request(`${ServerRoot}/probe/net-only`, { body: '{"a":1}', silent: true });
		expect(dvaFetch).toHaveBeenCalledTimes(1);
		expect(out.Result).toEqual({ from: 'network' });
	});
});

describe('登记后走本机计算', ()=>{
	it('不发网络请求;请求体原样交给处理函数;结果包成统一外壳', async ()=>{
		const handler = jest.fn(async (body)=>({ echo: body, ok: true }));
		registerLocalComputeRoute('/probe/local-ok', handler);
		const out = await request(`${ServerRoot}/probe/local-ok`, { body: JSON.stringify({ date: '1990/06/15', hsys: 0 }) });
		expect(dvaFetch).not.toHaveBeenCalled();
		expect(handler).toHaveBeenCalledTimes(1);
		expect(handler.mock.calls[0][0]).toEqual({ date: '1990/06/15', hsys: 0 });
		expect(out.ResultCode).toBe(0);
		expect(out.Result).toEqual({ echo: { date: '1990/06/15', hsys: 0 }, ok: true });
	});
	it('业务错误(Result.err)原样透出,不当成通道失败', async ()=>{
		registerLocalComputeRoute('/probe/local-bizerr', async ()=>({ err: 'param error' }));
		const out = await request(`${ServerRoot}/probe/local-bizerr`, { body: '{}', silent: true });
		expect(out.Result).toEqual({ err: 'param error' });
	});
	it('处理函数抛错:silent → resolve undefined,打一行 warn,不联网', async ()=>{
		registerLocalComputeRoute('/probe/local-throw', async ()=>{ throw new Error('engine down'); });
		const out = await request(`${ServerRoot}/probe/local-throw`, { body: '{}', silent: true });
		expect(out).toBeUndefined();
		expect(dvaFetch).not.toHaveBeenCalled();
		const hits = warn.mock.calls.filter((c)=>`${c[0]}`.indexOf('silent failure') >= 0);
		expect(hits.length).toBe(1);
		expect(hits[0][2]).toBe('local');
	});
	it('已取消的请求抛 AbortError(调用方按取消静默处理)', async ()=>{
		registerLocalComputeRoute('/probe/local-abort', async ()=>({ ok: true }));
		const ctl = new AbortController();
		ctl.abort();
		await expect(runLocalCompute(matchLocalComputeRoute(`${ServerRoot}/probe/local-abort`), 'x', { signal: ctl.signal }))
			.rejects.toMatchObject({ name: 'AbortError' });
	});
	it('注销函数只撤自己登记的那一条', ()=>{
		const off = registerLocalComputeRoute('/probe/a', ()=>1);
		off();
		expect(matchLocalComputeRoute(`${ServerRoot}/probe/a`)).toBeNull();
	});
});

describe('严格模式(完全离线运行)', ()=>{
	it('未登记接口当场失败,不联网', async ()=>{
		setLocalComputeStrict(true);
		const out = await request(`${ServerRoot}/probe/not-registered`, { body: '{}', silent: true });
		expect(out).toBeUndefined();
		expect(dvaFetch).not.toHaveBeenCalled();
	});
});
