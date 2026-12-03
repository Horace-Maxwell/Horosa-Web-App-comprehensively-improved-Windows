// 典籍:书架筛选(时代归类 / 三项筛选)、EPUB 读成文字版、本卷内查找的计数口径。
import JSZip from 'jszip';
import { eraOf, filterBooks, DIANJI_ERAS } from '../dianjiText';
import { normalizeDianjiState } from '../dianjiState';
import { parseEpub, xhtmlToLines, resolveEpubPath, isEpubFile, epubErrorText } from '../dianjiEpub';
import { paragraphHitCount } from '../../components/dianji/DianJiReader';

describe('时代归类', ()=>{
	test('书目里的各种写法都落进七段之一;写两个朝代的按先出现的算;认不出的归待考', ()=>{
		const cases = { 宋: '宋辽金元', 清雍正輯錄本: '清', 明: '明', 明清傳本: '明', 清傳本: '清', 漢: '先秦两汉', 唐傳本: '隋唐五代', 北周: '魏晋南北朝', 明刊傳本: '明', 遼: '宋辽金元',
			晉代舊題傳本: '魏晋南北朝', 傳本待考: '年代待考', 晉: '魏晋南北朝', 南唐: '隋唐五代', 傳本年代待考: '年代待考', 宋元傳本: '宋辽金元', 周: '先秦两汉', 隋: '隋唐五代',
			漢代舊題傳本: '先秦两汉', 金: '宋辽金元', 後周傳本: '隋唐五代', 南唐傳本: '隋唐五代', 明代傳本: '明', 元: '宋辽金元', '': '年代待考' };
		Object.keys(cases).forEach((d)=>{ expect(`${d}→${eraOf(d)}`).toBe(`${d}→${cases[d]}`); });
		Object.values(cases).forEach((e)=>expect(DIANJI_ERAS).toContain(e));
		expect(eraOf(undefined)).toBe('年代待考');
	});
	test('三项筛选可叠加;空 = 不筛', ()=>{
		const books = [
			{ id: 'a', dynasty: '宋', completeness: 'complete', provider: 'kanripo' },
			{ id: 'b', dynasty: '明清傳本', completeness: 'partial', provider: 'wikisource' },
			{ id: 'c', dynasty: '清雍正輯錄本', completeness: 'complete', provider: 'wikisource' },
		];
		const ids = (f)=>filterBooks(books, f).map((b)=>b.id).join('');
		expect(ids({})).toBe('abc'); expect(ids(null)).toBe('abc');
		expect(ids({ completeness: 'complete' })).toBe('ac');
		expect(ids({ era: '明' })).toBe('b');
		expect(ids({ provider: 'wikisource', completeness: 'complete' })).toBe('c');
		expect(ids({ era: '清', provider: 'kanripo' })).toBe('');
	});
	test('筛选条件随视图状态保存;坏值回空', ()=>{
		const s = normalizeDianjiState({ filterCompleteness: 'complete', filterEra: '明', filterProvider: 'kanripo' });
		expect([s.filterCompleteness, s.filterEra, s.filterProvider]).toEqual(['complete', '明', 'kanripo']);
		const bad = normalizeDianjiState({ filterCompleteness: 3, filterEra: null, filterProvider: {} });
		expect([bad.filterCompleteness, bad.filterEra, bad.filterProvider]).toEqual(['', '', '']);
	});
});

describe('EPUB 读成文字版', ()=>{
	const xhtml = (body)=>`<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title><style>p{color:red}</style></head><body>${body}</body></html>`;
	async function makeEpub({ encryptBody, noContainer, opfPath = 'OEBPS/content.opf' } = {}){
		const zip = new JSZip();
		zip.file('mimetype', 'application/epub+zip');
		if(!noContainer){ zip.file('META-INF/container.xml', `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="${opfPath}" media-type="application/oebps-package+xml"/></rootfiles></container>`); }
		zip.file(opfPath, `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>滴天髓 闡微</dc:title><dc:creator>任鐵樵</dc:creator></metadata>
			<manifest><item id="c1" href="text/ch%201.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/><item id="img" href="img/a.png" media-type="image/png"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest>
			<spine><itemref idref="c2"/><itemref idref="c1"/><itemref idref="img"/></spine></package>`);
		zip.file('OEBPS/text/ch 1.xhtml', xhtml('<h1>卷二 六親</h1><p>夫妻因緣<br/>宿世來。</p><div><p>子女根枝一世傳。</p></div><script>alert(1)</script>'));
		zip.file('OEBPS/text/ch2.xhtml', xhtml('<h2>卷一 通神</h2><p>欲識三元   萬法宗,<ruby>先<rt>xian</rt></ruby>觀帝載與神功。</p><ul><li>其一</li><li>其二</li></ul>'));
		zip.file('OEBPS/nav.xhtml', xhtml('<nav><ol><li>目录</li></ol></nav>'));
		zip.file('OEBPS/img/a.png', new Uint8Array([1, 2, 3]));
		if(encryptBody){ zip.file('META-INF/encryption.xml', `<?xml version="1.0"?><encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:CipherData><enc:CipherReference URI="${encryptBody}"/></enc:CipherData></enc:EncryptedData></encryption>`); }
		return zip.generateAsync({ type: 'arraybuffer' });
	}
	test('🔴 按阅读顺序取正文:标题成卷名、段落一行一段、换行拆段;脚本 / 样式 / 注音 / 图片不进', async ()=>{
		const r = await parseEpub(await makeEpub());
		expect([r.title, r.author]).toEqual(['滴天髓 闡微', '任鐵樵']);
		expect(r.text).toBe(['## 卷一 通神', '欲識三元 萬法宗,先觀帝載與神功。', '其一', '其二', '# 卷二 六親', '夫妻因緣', '宿世來。', '子女根枝一世傳。'].join('\n\n'));
		expect(r.chapters).toBe(2);
		expect(r.chars).toBe(r.text.replace(/\s+/g, '').length);
		expect(r.text).not.toMatch(/alert|color|xian|目录/);
	});
	test('书目文件在根目录、路径带百分号编码与上级目录都认', async ()=>{
		expect(resolveEpubPath('OEBPS/', 'text/ch%201.xhtml#p3')).toBe('OEBPS/text/ch 1.xhtml');
		expect(resolveEpubPath('OEBPS/text/', '../img/a.png')).toBe('OEBPS/img/a.png');
		expect(resolveEpubPath('', './a/b.xhtml')).toBe('a/b.xhtml');
	});
	test('带版权加密(加密清单点到正文)→ 如实拒;只加密字体不算', async ()=>{
		await expect(parseEpub(await makeEpub({ encryptBody: 'OEBPS/text/ch2.xhtml' }))).rejects.toThrow('epub.encrypted');
		const fontOnly = await parseEpub(await makeEpub({ encryptBody: 'OEBPS/fonts/a.otf' }));
		expect(fontOnly.chapters).toBe(2);
		expect(epubErrorText(new Error('epub.encrypted'))).toContain('版权加密');
	});
	test('不是压缩包 / 缺目录文件:各有说法;认不出的错误回空串(调用方给兜底话)', async ()=>{
		await expect(parseEpub(new TextEncoder().encode('not a zip').buffer)).rejects.toThrow('epub.not_zip');
		await expect(parseEpub(await makeEpub({ noContainer: true }))).rejects.toThrow('epub.no_container');
		expect(epubErrorText(new Error('whatever'))).toBe('');
		expect([isEpubFile({ name: '书.EPUB' }), isEpubFile({ name: '书.pdf' }), isEpubFile(null)]).toEqual([true, false, false]);
	});
	test('正文文件 → 行:小标题分三级,表格行、引文各成一段', ()=>{
		expect(xhtmlToLines(xhtml('<h4>四級題</h4><blockquote>引文</blockquote><table><tr><td>甲</td><td>乙</td></tr></table>尾巴'))).toEqual(['### 四級題', '引文', '甲乙', '尾巴']);
		expect(xhtmlToLines(xhtml(''))).toEqual([]);
	});
});

describe('本卷内查找的计数', ()=>{
	test('只数正文段与歌诀段里的命中;小标题 / 图注 / 表不数(与标记的口径一致)', ()=>{
		expect(paragraphHitCount('羊刃重重,羊刃叠叠。', ['羊刃'])).toBe(2);
		expect(paragraphHitCount('陽刃者羊刃也', ['羊刃', '陽刃'])).toBe(2);
		expect(paragraphHitCount('甲子乙丑海中金\n羊刃在卯', ['羊刃'])).toBe(1);
		expect(paragraphHitCount('### 論羊刃', ['羊刃'])).toBe(0);
		expect(paragraphHitCount('〔图:羊刃圖〕', ['羊刃'])).toBe(0);
		expect(paragraphHitCount('| 羊刃 | 卯 |\n| 飛刃 | 酉 |', ['羊刃'])).toBe(0);
		expect(paragraphHitCount('羊刃', [])).toBe(0);
	});
});
