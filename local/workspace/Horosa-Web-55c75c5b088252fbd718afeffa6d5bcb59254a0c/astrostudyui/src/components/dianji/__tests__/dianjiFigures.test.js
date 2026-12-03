// 典籍图版(可选数据):图版包读包校验 / 逐张安装(进度、取消、已装跳过、失败如实列)/ 阅读页按装没装画图或写图名。
jest.mock('../../../services/dianji', ()=>{
	const actual = jest.requireActual('../../../services/dianji');
	return { ...actual, fetchDianjiFigureStatus: jest.fn(async ()=>({ installed: 0, total: 2 })), fetchDianjiFigure: jest.fn(async ()=>'blob:fig-1') };
});
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import JSZip from 'jszip';
import { readFigurePack, installFigurePack, figurePackError, DIANJI_FIGURE_PACK_FORMAT } from '../../../utils/dianjiFigurePack';
import DianJiFigure, { __resetDianjiFigureStatusForTests } from '../reader/DianJiFigure';
import { BlockView } from '../reader/blocks';
import { fetchDianjiFigureStatus, fetchDianjiFigure } from '../../../services/dianji';

const IMG_A = '0123456789abcdef0123.png';
const IMG_B = 'abcdefabcdefabcdef01.png';
async function pack({ manifest, files }){
	const z = new JSZip();
	if(manifest !== undefined){ z.file('manifest.json', typeof manifest === 'string' ? manifest : JSON.stringify(manifest)); }
	Object.keys(files || {}).forEach((n)=>z.file(n, files[n]));
	return z.generateAsync({ type: 'uint8array' });
}
const goodManifest = { format: DIANJI_FIGURE_PACK_FORMAT, version: 1, count: 2, files: [{ book: 'shuilong', img: IMG_A }, { book: 'other-book', img: IMG_B }, { book: '../x', img: IMG_A }] };

describe('读包', ()=>{
	test('🔴 清单与条目校验:只列 figures/<书>/<指纹文件名>;清单里有包里没有的记缺', async ()=>{
		const p = await readFigurePack(await pack({ manifest: goodManifest, files: { [`figures/shuilong/${IMG_A}`]: 'A' } }));
		expect(p.entries.map((e)=>[e.book, e.img])).toEqual([['shuilong', IMG_A]]);
		expect(p.missing).toEqual([`figures/other-book/${IMG_B}`]);   // 「../x」那条名字不合法,直接不认
	});
	test('不是 zip / 没清单 / 格式不对 / 来自更新版本 / 一幅都没有:各自报', async ()=>{
		const code = async (data)=>{ try{ await readFigurePack(data); return 'ok'; }catch(e){ return e.code; } };
		expect(await code(new Uint8Array([1, 2, 3]))).toBe('pack.not_zip');
		expect(await code(await pack({ files: { 'a.txt': 'x' } }))).toBe('pack.no_manifest');
		expect(await code(await pack({ manifest: '{坏', files: {} }))).toBe('pack.bad_format');
		expect(await code(await pack({ manifest: { format: 'other', files: [] }, files: {} }))).toBe('pack.bad_format');
		expect(await code(await pack({ manifest: { ...goodManifest, version: 9 }, files: {} }))).toBe('pack.newer');
		expect(await code(await pack({ manifest: goodManifest, files: {} }))).toBe('pack.empty');
		expect(figurePackError('pack.newer')).toContain('更新');
	});
});

describe('安装', ()=>{
	const twoEntries = async ()=>readFigurePack(await pack({ manifest: goodManifest, files: { [`figures/shuilong/${IMG_A}`]: 'A', [`figures/other-book/${IMG_B}`]: 'B' } }));
	test('🔴 逐张交给服务端:新装 / 已装跳过 / 失败如实列;进度逐张回报', async ()=>{
		const p = await twoEntries();
		const put = jest.fn(async (book)=>{ if(book === 'other-book'){ throw new Error('dianji.figure.bad'); } return { written: true }; });
		const progress = jest.fn();
		const r = await installFigurePack(p, { put, onProgress: progress, concurrency: 1 });
		expect(r).toMatchObject({ total: 2, written: 1, skipped: 0, cancelled: false });
		expect(r.failed).toEqual([{ book: 'other-book', img: IMG_B, code: 'dianji.figure.bad' }]);
		expect(put.mock.calls[0][2]).toBeInstanceOf(Uint8Array);
		expect(progress.mock.calls.map((c)=>c[0])).toEqual([1, 2]);
		const again = await installFigurePack(p, { put: jest.fn(async ()=>({ written: false })) });
		expect([again.written, again.skipped]).toEqual([0, 2]);
	});
	test('🔴 计算服务连不上:连着几幅都连不上就停下(不一幅一幅空转),写明停在第几幅;服务端拒收(内容不符)不算连不上', async ()=>{
		const entries = Array.from({ length: 12 }, (_, i)=>`${String(i).padStart(2, '0')}${IMG_A.slice(2)}`);
		const p = { entries: entries.map((img)=>({ book: 'shuilong', img, entry: { async: async ()=>new Uint8Array([1]) } })), missing: [] };
		const put = jest.fn(async ()=>{ throw new TypeError('Failed to fetch'); });
		const r = await installFigurePack(p, { put, concurrency: 1 });
		expect(r.offline).toBe(true);
		expect(put.mock.calls.length).toBeLessThan(12);
		expect(r.stoppedAt).toBeGreaterThan(0);
		const bad = await installFigurePack(p, { put: jest.fn(async ()=>{ throw new Error('dianji.figure.bad'); }), concurrency: 1 });
		expect([bad.offline, bad.failed.length]).toEqual([false, 12]);
	});
	test('🔴 取消:停在已装完的那几张,不再往下交', async ()=>{
		const p = await twoEntries();
		const ctl = new AbortController();
		const put = jest.fn(async ()=>{ ctl.abort(); return { written: true }; });
		const r = await installFigurePack(p, { put, signal: ctl.signal, concurrency: 1 });
		expect(r.cancelled).toBe(true);
		expect(put).toHaveBeenCalledTimes(1);
		expect(r.written).toBe(1);
	});
});

describe('阅读页', ()=>{
	let host;
	beforeEach(()=>{ __resetDianjiFigureStatusForTests(); fetchDianjiFigure.mockClear(); host = document.createElement('div'); document.body.appendChild(host); });
	afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); });
	const render = async (el)=>{ await act(async ()=>{ ReactDOM.render(el, host); }); await act(async ()=>{ await Promise.resolve(); }); };

	test('没装图版:写图名并说明在详情里可装;不去取图', async ()=>{
		fetchDianjiFigureStatus.mockResolvedValueOnce({ installed: 0, total: 2 });
		await render(<DianJiFigure book="shuilong" block={{ k: 'f', t: '幹水散氣', img: IMG_A }} />);
		expect(host.textContent).toContain('原书此处有图:幹水散氣');
		expect(host.textContent).toContain('图版未安装');
		expect(fetchDianjiFigure).not.toHaveBeenCalled();
	});
	test('🔴 装了:取图画出来(图名作说明),替代文字写明是原书图', async ()=>{
		fetchDianjiFigureStatus.mockResolvedValueOnce({ installed: 2, total: 2 });
		await render(<DianJiFigure book="shuilong" block={{ k: 'f', t: '幹水散氣', img: IMG_A }} />);
		await act(async ()=>{ await Promise.resolve(); });
		expect(fetchDianjiFigure).toHaveBeenCalledWith('shuilong', IMG_A);
		const img = host.querySelector('img');
		expect(img.getAttribute('src')).toBe('blob:fig-1');
		expect(img.getAttribute('alt')).toBe('原书图:幹水散氣');
		expect(host.querySelector('figcaption').textContent).toBe('幹水散氣');
	});
	test('块上没有 img(来源没给图):只写图名;不给书 id 的地方(抽屉)照旧写图名', async ()=>{
		fetchDianjiFigureStatus.mockResolvedValueOnce({ installed: 2, total: 2 });
		await render(<DianJiFigure book="shuilong" block={{ k: 'f', t: '原书图表' }} />);
		expect(host.textContent).toContain('本库不带这一幅的图版');
		await render(<BlockView block={{ k: 'f', t: '幹水散氣', img: IMG_A }} />);
		expect(host.textContent).toContain('原书此处有图:幹水散氣');
		expect(host.querySelector('img')).toBe(null);
		await render(<BlockView block={{ k: 'f', t: '来源此处缺图', missing: true }} figureBook="shuilong" />);
		expect(host.textContent).toBe('来源此处注明缺图');
	});
});
