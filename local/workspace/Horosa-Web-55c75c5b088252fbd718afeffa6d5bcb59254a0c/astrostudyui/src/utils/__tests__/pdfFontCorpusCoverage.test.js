// 矢量 PDF 内嵌字体的语料覆盖守卫。
// 内嵌的中文子集字体没有的字,PDF 里只有三条出路:① 字形对照表换成通行写法(src/data/pdfGlyphFallback.json);
// ② 兼容分解后字体里有;③ 都不行 → 印成方框(Word / TXT 用系统字体,不受影响,所以这类缺字只在 PDF 里才看得到)。
// 这条守卫把③堵在提交前:全库语料(前端源码与无头入口、Python 计算引擎、内置引擎的源码与数据、Java 后端)里出现的
// 基本平面汉字,必须落在①②或字体本身里。红了 = 新进来的文本带了字体没有的字:
//   跑 python3 scripts/extend_cjk_subset.py 把它们补进两份子集,再跑 npm run build:pdf-glyph-fallback。
// 扩展区(U+20000 以上)的罕见字不在此列,走 utils/rareChars 的拆字回退。
import fs from 'fs';
import path from 'path';

const UI = path.resolve(__dirname, '../../..');
const WEB = path.resolve(UI, '..');
const ROOTS = [path.join(UI, 'src'), path.join(UI, 'headless'), path.join(WEB, 'astropy'), path.join(WEB, 'vendor'), path.join(WEB, 'flatlib-ctrad2'), path.join(WEB, 'astrostudysrv')];
const TEXT_EXT = /\.(js|jsx|json|py|txt|csv|tsv|md|java|properties|xml|yml|yaml|html)$/i;
const SKIP_DIR = new Set(['node_modules', '__tests__', '__pycache__', 'dist', 'dist-file', '.umi', '.umi-production', 'target', 'tests', 'test', '.git', 'swefiles', 'fonts', 'build', '.horosa-cache']);
const MAX_FILE_BYTES = 60 * 1024 * 1024;
// 只作正则区间端点出现的码位(不是正文用字;源字体里也没有)
const RANGE_SENTINELS = new Set([0x4dbf, 0x9fff]);

const isBmpHan = (cp)=>(cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x4e00 && cp <= 0x9fff);

function charSet(file){
	// eslint-disable-next-line global-require
	const fontkit = require('@pdf-lib/fontkit');
	return new Set(fontkit.create(fs.readFileSync(path.join(UI, 'public', 'fonts', file))).characterSet);
}

function walk(dir, out){
	let ents = [];
	try{ ents = fs.readdirSync(dir, { withFileTypes: true }); }catch(e){ return out; }
	ents.forEach((e)=>{
		const p = path.join(dir, e.name);
		if(e.isDirectory()){ if(!SKIP_DIR.has(e.name)){ walk(p, out); } }
		else if(TEXT_EXT.test(e.name)){ out.push(p); }
	});
	return out;
}

describe('矢量 PDF 内嵌字体接得住全库语料里的汉字', ()=>{
	const regular = charSet('HorosaCJK-subset.ttf');
	const bold = charSet('HorosaCJK-Bold-subset.ttf');
	const fallback = JSON.parse(fs.readFileSync(path.join(UI, 'src', 'data', 'pdfGlyphFallback.json'), 'utf8'));

	test('两份子集(常规 / 粗体)码位集合完全相同(不同 = 粗体段出空白方块)', ()=>{
		expect(regular.size).toBeGreaterThan(10000);
		expect([...regular].filter((cp)=>!bold.has(cp))).toEqual([]);
		expect([...bold].filter((cp)=>!regular.has(cp))).toEqual([]);
	});

	test('🔴 语料里的基本平面汉字:字体里有,或对照表能换成字体里有的写法,或兼容分解后字体里有', ()=>{
		const files = ROOTS.reduce((acc, r)=>walk(r, acc), []);
		expect(files.length).toBeGreaterThan(1500);
		const missing = new Map();
		files.forEach((f)=>{
			let st;
			try{ st = fs.statSync(f); }catch(e){ return; }
			if(st.size > MAX_FILE_BYTES){ return; }
			const text = fs.readFileSync(f, 'utf8');
			const seen = new Set();
			for(let i = 0; i < text.length; i += 1){
				const cp = text.charCodeAt(i);
				if(cp < 0x3400 || !isBmpHan(cp) || regular.has(cp) || seen.has(cp)){ continue; }
				seen.add(cp);
				const ch = String.fromCharCode(cp);
				if(RANGE_SENTINELS.has(cp) || fallback[ch]){ continue; }
				const nk = ch.normalize('NFKC');
				if(nk !== ch && [...nk].every((c)=>regular.has(c.codePointAt(0)))){ continue; }
				if(!missing.has(ch)){ missing.set(ch, path.relative(WEB, f)); }
			}
		});
		const list = [...missing.entries()].map(([ch, f])=>`U+${ch.codePointAt(0).toString(16).toUpperCase()} ${ch}  ${f}`);
		expect(list).toEqual([]);
	});

	test('对照表的目标字都在两份字体里;实测见过的方框字(兆辞、梵语音译)现在字体里直接有', ()=>{
		Object.keys(fallback).forEach((k)=>{
			[...fallback[k]].forEach((c)=>{ expect([k, regular.has(c.codePointAt(0)) && bold.has(c.codePointAt(0))]).toEqual([k, true]); });
		});
		['慭', '鬘', '阇', '獴'].forEach((c)=>{ expect([c, regular.has(c.codePointAt(0)), bold.has(c.codePointAt(0))]).toEqual([c, true, true]); });
	});
});
