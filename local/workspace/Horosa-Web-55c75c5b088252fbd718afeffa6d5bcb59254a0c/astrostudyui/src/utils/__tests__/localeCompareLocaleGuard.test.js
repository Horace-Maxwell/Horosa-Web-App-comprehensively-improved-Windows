// 字符串排序的地区参数守卫。
// localeCompare 不给地区参数时按运行环境的语言排:同一组中文键在不同机器 / 不同系统语言下先后可能不同,
// 落到导出正文、挂载快照、盘面列表里就是「同一张盘两台机器出的字不一样」。
// 规矩:排给人看的名字 / 键一律带 'zh-Hans-CN';只有排时间戳、日期、编号这类纯 ASCII 串的可以不带(与地区无关)。
import fs from 'fs';
import path from 'path';

const SRC = path.resolve(__dirname, '../..');

function walk(dir, out){
	fs.readdirSync(dir, { withFileTypes: true }).forEach((e)=>{
		if(e.name === '__tests__' || e.name === 'node_modules' || e.name.startsWith('.umi')){ return; }
		const p = path.join(dir, e.name);
		if(e.isDirectory()){ walk(p, out); }else if(/\.(js|jsx)$/.test(e.name)){ out.push(p); }
	});
	return out;
}

// 不带地区参数也无妨的比较对象:时间戳 / 日期 / 编号(纯 ASCII)
const ASCII_OPERAND = /(At\b|\.at\b|\.date\b|lruStamp\(|\.t\b|\.id\b)/;

describe('字符串排序带地区参数', ()=>{
	const files = walk(SRC, []);
	const calls = [];
	files.forEach((f)=>{
		fs.readFileSync(f, 'utf8').split('\n').forEach((line, i)=>{
			if(line.indexOf('localeCompare(') < 0){ return; }
			calls.push({ where: `${path.relative(SRC, f)}:${i + 1}`, line: line.trim() });
		});
	});

	test('扫描范围不空', ()=>{
		expect(files.length).toBeGreaterThan(500);
		expect(calls.length).toBeGreaterThan(20);
	});

	test('🔴 不带地区参数的 localeCompare 只用在时间戳 / 日期 / 编号上;排名字与键的一律带 zh-Hans-CN', ()=>{
		const bare = calls.filter((c)=>!/localeCompare\([^)]*,\s*'[A-Za-z-]+'\s*\)/.test(c.line) && !/localeCompare\([\s\S]*'zh-Hans-CN'/.test(c.line));
		const bad = bare.filter((c)=>!ASCII_OPERAND.test(c.line));
		expect(bad.map((c)=>`${c.where}  ${c.line.slice(0, 120)}`)).toEqual([]);
	});

	test('正文路径上的五处兜底排序都带了地区参数', ()=>{
		[['utils/aiExport/meaning.js', /return `\$\{a\}`\.localeCompare\(`\$\{b\}`, 'zh-Hans-CN'\);/],
			['components/suzhan/SuZhanMain.js', /return `\$\{a\}`\.localeCompare\(`\$\{b\}`, 'zh-Hans-CN'\);/],
			['components/guolao/main/snapshot.js', /if\(ia < 0 && ib < 0\)\{\n\s+return `\$\{a\}`\.localeCompare\(`\$\{b\}`, 'zh-Hans-CN'\);/],
			['components/jieqi/main/snapshot.js', /return `\$\{a\}`\.localeCompare\(`\$\{b\}`, 'zh-Hans-CN'\);/],
			['components/astro/indiaMain/statePanels.js', /return a\.localeCompare\(b, 'zh-Hans-CN'\);/]].forEach(([rel, re])=>{
			expect(fs.readFileSync(path.join(SRC, rel), 'utf8')).toMatch(re);
		});
	});
});
