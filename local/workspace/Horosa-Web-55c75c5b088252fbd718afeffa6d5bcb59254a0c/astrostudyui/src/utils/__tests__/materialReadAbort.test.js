// 加书读大文件可中途取消:取消后回 AbortError(读文件 / 编码 / 送去抽文字各步之间都认),不取消照常读出
import { parseMaterialFile, throwIfAborted } from '../aiAnalysisMaterial';
import { parseEpubAsMaterial } from '../../components/dianji/DianJiMine';

// jsdom 没有 crypto.subtle:借 Node 的 webcrypto(只为算文件指纹)
if(!window.crypto || !window.crypto.subtle){ Object.defineProperty(window, 'crypto', { value: require('crypto').webcrypto, configurable: true }); }
const txt = ()=>new File(['甲乙丙丁'.repeat(1000)], 'a.txt', { type: 'text/plain' });

test('先取消 → AbortError;不取消 → 正常读出文字', async ()=>{
	const ctl = new AbortController();
	ctl.abort();
	await expect(parseMaterialFile(txt(), { signal: ctl.signal })).rejects.toMatchObject({ name: 'AbortError' });
	await expect(parseEpubAsMaterial(new File(['x'], 'b.epub'), { signal: ctl.signal })).rejects.toMatchObject({ name: 'AbortError' });
	const ok = await parseMaterialFile(txt());
	expect(ok.extractedText.length).toBe(4000);
});

test('读到一半取消也停', async ()=>{
	const ctl = new AbortController();
	const p = parseMaterialFile(txt(), { signal: ctl.signal });
	ctl.abort();
	await expect(p).rejects.toMatchObject({ name: 'AbortError' });
	expect(()=>throwIfAborted(ctl.signal)).toThrow('aborted');
});
