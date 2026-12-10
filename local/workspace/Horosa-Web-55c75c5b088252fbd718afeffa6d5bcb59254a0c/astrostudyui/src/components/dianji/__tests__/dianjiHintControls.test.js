// 提示与手册里说「点哪个」的控件必须真有:空状态 / 侧栏提示 / 手册曾写段旁的「选」「藏」「引」与「底部会出工具条」,
// 界面早已改成段旁「⋯」菜单与贴着选区浮出的工具条,新用户照着找不到入口。
// 判别:① 已撤掉的旧写法在这些文字里不许再出现;② 提示里引的菜单项名在段旁菜单里真有。
const path = require('path');
const { readSource } = require('../../../utils/__tests__/helpers/sourceSet');

const DIR = path.join(__dirname, '..');
const read = (rel)=>readSource(path.join(DIR, rel));
const HINT_FILES = ['DianJiNotebook.js', 'reader/DianJiNotesPanel.js', 'reader/DianJiSide.js', 'reader/DianJiCitePanel.js', 'reader/DianJiEntityPanel.js', '../help/DianjiHelpDoc.js'];

test('🔴 提示里不再写已撤掉的段旁按钮(「选」「藏」「引」)与「底部会出工具条」', ()=>{
	const stale = [/点段落右侧的?「[选藏引]」/, /段落右侧点「[选藏引]」/, /底部会出工具条/];
	const bad = [];
	HINT_FILES.forEach((f)=>{ const s = read(f); stale.forEach((re)=>{ if(re.test(s)){ bad.push(`${f} ${re}`); } }); });
	expect(bad).toEqual([]);
	// 判别力:旧写法放回去即红
	expect(stale[0].test('整段收藏点段落右侧的「藏」')).toBe(true);
});

test('🔴 提示里引的段旁菜单项都在段旁菜单里', ()=>{
	const menu = read('reader/DianJiParaActs.js');
	['选中整段', '加入 AI 分析的参考', '整段收藏', '复制本段'].forEach((label)=>{ expect(menu).toContain(label); });
	const quoted = new Set();
	HINT_FILES.forEach((f)=>{
		const s = read(f);
		const re = /「⋯」\s*→\s*「([^」]+)」/g;
		let m = re.exec(s);
		while(m){ quoted.add(m[1]); m = re.exec(s); }
	});
	expect(quoted.size).toBeGreaterThan(0);
	const missing = [...quoted].filter((label)=>menu.indexOf(label) < 0);
	expect(missing).toEqual([]);
});
