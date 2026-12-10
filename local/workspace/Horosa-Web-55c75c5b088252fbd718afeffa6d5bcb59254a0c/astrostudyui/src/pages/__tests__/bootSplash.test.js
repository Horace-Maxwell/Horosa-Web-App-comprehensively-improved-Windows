import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StartupGateView, sgStyle, sgMetrics, PALETTE } from '../../components/common/StartupGate';

// HTML 模板(document.ejs)里的启动骨架 = 生成物:umi.js 下载 / 解析那不到一秒里先画出来的画面,
// 必须与启动等待层(StartupGate)、壳启动窗口「请稍候」那一态完全一样 —— 否则启动时「浑天仪 → 别的画面 → 浑天仪」来回跳。
// 骨架由本测试从三处单一来源拼出来,与模板里标记之间的内容逐字比对:
//   · 版面与文字:StartupGateView 的静态渲染(去掉按暗色烘好的仪器与转义过的样式);
//   · 样式:sgStyle(标志蒙版改成内联 data URI —— 骨架零请求);
//   · 仪器:壳启动窗口的 launcher_armillary.js 原文内联,按系统明暗现画;版面量:sgMetrics 原文内联。
// 改了 StartupGate / 壳浑天仪而没重生成 = 红。重生成:UPDATE_BOOT_SPLASH=1 跑本测试。
const DOC = path.join(__dirname, '..', 'document.ejs');
const ENGINE = path.resolve(__dirname, '../../../../../Horosa_Desktop_Installer/web/launcher_armillary.js');
const GLYPH = path.join(__dirname, '..', '..', 'assets', 'horosa-glyph-mask-160.png');
const BEGIN = '<!-- boot-splash:begin 生成物,勿手改:由 src/pages/__tests__/bootSplash.test.js 生成(UPDATE_BOOT_SPLASH=1) -->';
const END = '<!-- boot-splash:end -->';
const present = fs.existsSync(ENGINE);

function buildBlock(){
	const markup = renderToStaticMarkup(
		<StartupGateView firstLaunch={false} mainMsg="正在连接本地排盘服务，通常十秒左右。" extraMsg={null} elapsed={0} showElapsed={false}
			hasTauri={false} restarting={false} restartMsg="" probeUrl="" onRetry={()=>{}} onRestart={()=>{}} onDiagnostics={()=>{}} />
	);
	const body = markup
		.replace(/<style>[\s\S]*?<\/style>/, '')
		.replace(/(<div class="horosa-sg-art"[^>]*>)[\s\S]*?(<\/div><div class="horosa-sg-main">)/, '$1$2')
		.replace('<div class="horosa-sg"', '<div id="horosa-boot-splash" class="horosa-sg"');
	const glyph = `data:image/png;base64,${fs.readFileSync(GLYPH).toString('base64')}`;
	const script = [
		'(function () {',
		"  var root = document.getElementById('horosa-boot-splash');",
		'  if (!root) return;',
		fs.readFileSync(ENGINE, 'utf8').trim(),
		`  var sgMetrics = ${sgMetrics.toString()};`,
		`  var PALETTE = ${JSON.stringify(PALETTE)};`,
		'  var dark = true;',
		"  try { dark = window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { dark = true; }",
		"  var art = root.querySelector('.horosa-sg-art');",
		"  var title = root.querySelector('.horosa-sg-title');",
		"  var num = root.querySelector('.horosa-sg-num');",
		"  art.innerHTML = window.HorosaArmillary.render({ uid: 'boot', palette: dark ? PALETTE.dark : PALETTE.light });",
		'  function fit() {',
		'    var w = root.offsetWidth, h = root.offsetHeight;',
		'    if (!(w > 0 && h > 0)) return;',
		'    var k = sgMetrics(w, h);',
		"    root.setAttribute('data-layout', k.row ? 'row' : 'column');",
		"    art.style.width = k.artW + 'px';",
		"    title.style.fontSize = k.titleSize + 'px';",
		"    num.style.fontSize = k.numSize + 'px';",
		'  }',
		'  fit();',
		"  window.addEventListener('resize', fit);",
		"  var anim = art.querySelector('.lx-orbit');",
		'  var reduce = false;',
		"  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { reduce = false; }",
		'  if (anim && anim.beginElement && !reduce) anim.beginElement();',
		'})();',
	].join('\n');
	return [BEGIN, body, `<style>${sgStyle(glyph)}</style>`, `<script>\n${script}\n</script>`, END].join('\n');
}

describe('HTML 模板启动骨架 = 启动等待层同款(生成物)', ()=>{
	it('模板里标记之间的内容 = 从单一来源重新拼出来的结果', ()=>{
		if(!present){ return; }
		const doc = fs.readFileSync(DOC, 'utf8');
		const i = doc.indexOf(BEGIN), j = doc.indexOf(END);
		const block = buildBlock();
		if(process.env.UPDATE_BOOT_SPLASH === '1'){
			if(i < 0 || j < 0){ throw new Error('document.ejs 里找不到 boot-splash 标记'); }
			fs.writeFileSync(DOC, doc.slice(0, i) + block + doc.slice(j + END.length));
		}
		const now = fs.readFileSync(DOC, 'utf8');
		const a = now.indexOf(BEGIN), b = now.indexOf(END);
		expect(a).toBeGreaterThanOrEqual(0);
		expect(now.slice(a, b + END.length)).toBe(block);
	});

	it('骨架零外部请求、不含模板语法、外层仍是 #root(React 挂载即整体替换)', ()=>{
		if(!present){ return; }
		const block = buildBlock();
		expect(block).not.toMatch(/<%|%>/);
		expect(block).not.toMatch(/\bsrc="(?!data:)|url\("(?!data:)/);
		const doc = fs.readFileSync(DOC, 'utf8');
		expect(doc.indexOf('<div id="root">')).toBeLessThan(doc.indexOf(BEGIN));
	});
});
