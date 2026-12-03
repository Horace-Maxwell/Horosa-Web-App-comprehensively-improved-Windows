// 快捷功能栏契约守卫:两层防线,防「目录化」回潜。
// 1) QuickDockBar 组件行为:恒序/键数上限/AI 恒在/无盘禁用/溢出折叠;
// 2) 全站源码静态契约:裸 dock 白名单、tab 镜像与跨页目录标签禁复现、卜类必带保存。
// 改快捷栏请连本测试一起改——契约即设计文档。
import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import QuickDockBar, { caseTypeOfPage, dockFitLevel } from '../QuickDockBar';
import { isCaseOfPage, pageShowsCase, markCaseDetached } from '../quickDockTargets';
import { saveModuleAISnapshot } from '../../../utils/moduleAiSnapshot';
const { readSource, isSourceSetPart } = require('../../../utils/__tests__/helpers/sourceSet');   // 拆成子模块的大文件按「门面 + 子模块」全集读,其余文件原样读

const COMPONENTS_DIR = path.resolve(__dirname, '../..');

function listMainFiles(){
	const out = [];
	const walk = (dir)=>{
		fs.readdirSync(dir, { withFileTypes: true }).forEach((ent)=>{
			const full = path.join(dir, ent.name);
			if(ent.isDirectory()){
				if(ent.name === '__tests__' || ent.name === 'node_modules'){ return; }
				walk(full);
			}else if(ent.isFile() && ent.name.endsWith('.js') && !ent.name.endsWith('.test.js')){
				out.push(full);
			}
		});
	};
	walk(COMPONENTS_DIR);
	return out;
}

describe('QuickDockBar 组件契约(本盘动作栏:全站三组同序)', () => {
	const btnCount = (html)=>(html.match(/horosa-bottom-quick-button/g) || []).length;
	const pos = (html, s)=>html.indexOf(s);
	const seg = (html, label)=>{ const idx = html.indexOf(label); expect(idx).toBeGreaterThan(-1); return html.slice(html.lastIndexOf('<button', idx), idx); };

	test('命类:① 同盘看 → ② 本法 → ③ 笔记 · 命主实况 · AI助手;不出「快捷功能」标题', () => {
		const html = renderToStaticMarkup(<QuickDockBar page="ziwei" hasResult extras={[{ key: 'x', label: '运限对齐今天', onClick: ()=>{} }]} note={()=>{}} />);
		expect(html).not.toContain('horosa-bottom-quick-title');
		const order = ['horosa-quick-current', '同盘看', '运限对齐今天', '添加常用', '笔记', '命主实况', 'AI助手'].map((t)=>pos(html, t));
		expect(order.every((x)=>x > -1)).toBe(true);
		expect([...order].sort((a, b)=>a - b)).toEqual(order);
		expect(html).toContain('data-quickdock-kind="ming"');
		expect(html).not.toContain('存为事盘');
	});

	test('卜类:① 当前这一课 ▾ · 此刻起课(取本法里的「此刻…」)→ ② 本法 → ③ 存为事盘 · 断语与结果 · AI助手;左栏有的「起课」不进栏', () => {
		const html = renderToStaticMarkup(<QuickDockBar page="lrzhan" hasResult={false} primary={{ key: 'p', label: '起课', onClick: ()=>{} }} extras={[{ key: 'nowCast', label: '此刻起课', needsResult: false, onClick: ()=>{} }, { key: 'g', label: '要盘的动词', onClick: ()=>{} }]} save={()=>{}} />);
		const order = ['这一课还没存', '此刻起课', '要盘的动词', '存为事盘', '断语与结果', 'AI助手'].map((t)=>pos(html, t));
		expect(order.every((x)=>x > -1)).toBe(true);
		expect([...order].sort((a, b)=>a - b)).toEqual(order);
		expect(html.match(/>起课</g)).toBeNull();
		// 「载入」并进了 ① 位的「当前这一课 ▾」(最近打开 + 全部事盘),右端不再单列
		expect(html).not.toContain('>载入<');
		// 无盘:要盘的动词与存为事盘禁用;此刻起课、AI 不禁用
		expect(seg(html, '要盘的动词')).toContain('disabled');
		expect(seg(html, '存为事盘')).toContain('disabled');
		expect(seg(html, '此刻起课')).not.toContain('disabled');
		expect(seg(html, 'AI助手')).not.toContain('disabled');
	});

	test('卜类没有「此刻…」时用页面主键(这一法的本名动词);显式 cast 优先', () => {
		const a = renderToStaticMarkup(<QuickDockBar page="taixuan" primary={{ key: 'p', label: '起筮', onClick: ()=>{} }} save={()=>{}} />);
		expect(pos(a, '起筮')).toBeLessThan(pos(a, '存为事盘'));
		const b = renderToStaticMarkup(<QuickDockBar page="guazhan" cast={{ label: '时间卦', onClick: ()=>{} }} save={()=>{}} />);
		expect(b).toContain('时间卦');
	});

	test('本法动作超过 4 个折进「更多」;按钮总数 ≤ 9', () => {
		const html = renderToStaticMarkup(<QuickDockBar page="jieqi" kind="tool" extras={[1, 2, 3, 4, 5, 6].map((i)=>({ key: `e${i}`, label: `动词${i}`, needsResult: false, onClick: ()=>{} }))} />);
		expect(html).toContain('更多');
		expect(html).not.toContain('同盘看');
		expect(html).not.toContain('命主实况');
		expect(html).not.toContain('horosa-quick-current');   // 工具页不对某张盘做事,不出「当前盘」
		expect(btnCount(html)).toBeLessThanOrEqual(9);
	});

	test('「断语与结果」只认当前页这一法的事盘:页面键 → 事盘类型', () => {
		expect(caseTypeOfPage('lrzhan')).toBe('liureng');
		expect(caseTypeOfPage('dunjia')).toBe('qimen');
		expect(caseTypeOfPage('guazhan')).toBe('liuyao');
		expect(caseTypeOfPage('cnyibu-tongshefa')).toBe('tongshefa');
		expect(caseTypeOfPage('cnyibu-jinkou')).toBe('jinkou');
	});

	test('常用按钮(用户自定义):按登记的页目录出按钮,当前页那一项亮着不可点;认不出的跳过;放了之后「添加常用」收成「自定义」', () => {
		const { registerNavPages } = require('../../../utils/navCatalog');
		const prefs = require('../../../utils/quickDockPrefs');
		registerNavPages([{ key: 'bazi', label: '八字', icon: 'bazi', group: '命' }, { key: 'ziwei', label: '紫微', icon: 'ziwei', group: '命' }, { key: 'mingother', label: '其他', icon: 'other', group: '命' }]);
		try{
			prefs.setDockPins('ming', ['nav:bazi', 'nav:mingother', 'nav:direction|firdaria', 'nav:nosuchpage', 'drawer:caselist']);
			const html = renderToStaticMarkup(<QuickDockBar page="ziwei" hasResult note={()=>{}} />);
			const order = ['>八字<', '>命·其他<', '>法达星限<', '>事盘列表<', '>自定义<', '>笔记<'].map((t)=>pos(html, t));
			expect(order.every((x)=>x > -1)).toBe(true);
			expect([...order].sort((a, b)=>a - b)).toEqual(order);
			expect(html).not.toContain('nosuchpage');
			expect(html).not.toContain('添加常用');
			expect(html).toContain('is-pinned');
			// 上限 6、去重、乱写的条目不收
			prefs.setDockPins('ming', ['nav:a', 'nav:a', 'x:y', 'nav:b', 'nav:c', 'nav:d', 'nav:e', 'nav:f', 'nav:g']);
			expect(prefs.getDockPins('ming')).toEqual(['nav:a', 'nav:b', 'nav:c', 'nav:d', 'nav:e', 'nav:f']);
			// 恢复默认
			prefs.setDockPins('ming', null);
			expect(prefs.isDefaultPins('ming')).toBe(true);
			expect(prefs.getDockPins('ming')).toEqual(prefs.QUICK_DOCK_DEFAULT_PINS.ming.slice());
		}finally{
			prefs.setDockPins('ming', null);
			registerNavPages([]);
		}
	});

	test('自定义对话框的可放清单:页目录 + 星运页签 + 档案;AI 分析不进(AI助手 恒在右端)', () => {
		const { registerNavPages } = require('../../../utils/navCatalog');
		const { dockCatalog } = require('../QuickDockCustomize');
		registerNavPages([{ key: 'bazi', label: '八字', icon: 'bazi', group: '命' }, { key: 'liureng', label: '六壬', icon: 'liureng', group: '卜' }, { key: 'aianalysis', label: 'AI分析', icon: 'ai', group: '工具' }, { key: 'dianji', label: '典籍', icon: 'classics', group: '工具' }]);
		try{
			const ids = dockCatalog().reduce((a, g)=>a.concat(g.items.map((it)=>it.id)), []);
			expect(ids).toEqual(expect.arrayContaining(['nav:bazi', 'nav:liureng', 'nav:dianji', 'nav:direction|primarydirect', 'drawer:chartlist', 'drawer:caselist']));
			expect(ids).not.toContain('nav:aianalysis');
		}finally{
			registerNavPages([]);
		}
	});

	test('放得下的必须摆出来:宽够 = 0 档全展开;不够先把常用收成「常用 ▾」,再收窄「当前盘」;越窄档位只升不降', () => {
		const c = { chip: true, start: 1, mid: 4, pins: 3, tail: 3 };
		expect(dockFitLevel(1900, c)).toBe(0);
		expect(dockFitLevel(1280, c)).toBe(0);
		let prev = 0;
		for(let w = 1300; w >= 300; w -= 20){ const lv = dockFitLevel(w, c); expect(lv).toBeGreaterThanOrEqual(prev); prev = lv; }
		expect(prev).toBe(2);
		// 没放常用:收常用那一档不起作用,宽够时照样 0 档
		expect(dockFitLevel(1280, { ...c, pins: 0 })).toBe(0);
		// 量不到宽(还没挂上 / 无头渲染)按全展开
		expect(dockFitLevel(0, c)).toBe(0);
	});

	test('放不下时常用收成一枚「常用 ▾」,右端 AI助手 仍在', () => {
		const { registerNavPages } = require('../../../utils/navCatalog');
		registerNavPages([{ key: 'bazi', label: '八字', icon: 'bazi', group: '命' }]);
		try{
			const html = renderToStaticMarkup(<QuickDockBar page="ziwei" hasResult note={()=>{}} />);
			expect(html).toContain('data-quickdock-fit="0"');
		}finally{ registerNavPages([]); }
	});

	test('「当前这一课」与「断语与结果」同一把尺认事盘(类型按事盘类型表归一)', () => {
		expect(isCaseOfPage({ caseType: 'liureng' }, 'lrzhan')).toBe(true);
		expect(isCaseOfPage({ caseType: 'qimen' }, 'lrzhan')).toBe(false);
		expect(isCaseOfPage(null, 'lrzhan')).toBe(false);
		expect(isCaseOfPage({ caseType: 'jinkou' }, 'cnyibu-jinkou')).toBe(true);
	});

	test('载入事盘后又在本页重新起课:只认确凿的信号(底栏起课动作 / 起课时刻对不上),不比盘面文字', () => {
		// ① 底栏点了起课动作:这一条、这一次载入作废;同一条再载入一次(载入代次变)即复原
		const gz = { cid: 'c-gz', caseType: 'liuyao', divTime: '2026-10-03 14:20:00' };
		expect(pageShowsCase(gz, 'guazhan', 'dock|c-gz|3')).toBe(true);
		markCaseDetached('guazhan', 'c-gz', 'dock|c-gz|3');
		expect(pageShowsCase(gz, 'guazhan', 'dock|c-gz|3')).toBe(false);
		expect(pageShowsCase(gz, 'guazhan', 'dock|c-gz|4')).toBe(true);
		// ② 起课时刻(到分钟)对不上
		const lr = { cid: 'c-lr', caseType: 'liureng', divTime: '2026-10-03 14:20:00' };
		saveModuleAISnapshot('liureng', '六壬 甲课', { date: '2026-10-03', time: '14:20:41' });
		expect(pageShowsCase(lr, 'lrzhan', null)).toBe(true);
		saveModuleAISnapshot('liureng', '六壬 乙课', { date: '2026-11-26', time: '09:05:00' });
		expect(pageShowsCase(lr, 'lrzhan', null)).toBe(false);
		// 载入时原样回写的是整份快照对象(六壬 / 金口诀):正文照常存下,不变成「[object Object]」,也不误判
		saveModuleAISnapshot('liureng', { content: '六壬 甲课', meta: { date: '2026-10-03', time: '14:20:00' } });
		expect(require('../../../utils/moduleAiSnapshot').loadModuleAISnapshot('liureng').content).toBe('六壬 甲课');
		expect(pageShowsCase(lr, 'lrzhan', null)).toBe(true);
		// 奇门:改了显示设置、快照文字不同,但起课时刻没变 —— 仍是这一条
		const qm = { cid: 'c-qm', caseType: 'qimen', divTime: '2026-10-03 14:20:00' };
		saveModuleAISnapshot('qimen', '奇门 阴遁二局 显示甲');
		saveModuleAISnapshot('qimen', '奇门 阴遁二局 显示乙');
		expect(pageShowsCase(qm, 'dunjia', null)).toBe(true);
	});

	test('ai={false} 才可去 AI(默认必在),data-quickdock-page 落地供巡检', () => {
		const bare = renderToStaticMarkup(<QuickDockBar page="t4" hasResult ai={false} />);
		expect(bare).not.toContain('AI助手');
		expect(bare).toContain('data-quickdock-page="t4"');
	});
});

describe('全站快捷栏静态契约(源码扫描)', () => {
	const files = listMainFiles();
	const read = (f)=>readSource(f);
	// horosa_win_pathsep_posix_v1:path.relative 在 Windows 返回反斜杠分隔,与下方
	// WHITELIST/EXEMPT 的正斜杠字面量不匹配 → 白名单页被误判为 offender、契约测试假红。
	// 归一到 POSIX 分隔符再比对(macOS path.sep='/' 时为 no-op,行为逐字节不变;跨平台 bug,建议上游化 Mac)。
	const relPosix = (f)=>path.relative(COMPONENTS_DIR, f).split(path.sep).join('/');

	test('裸 dock 标记只允许出现在保形白名单(其余页必须走 QuickDockBar)', () => {
		// 全站只有 QuickDockBar 画底栏(各类页此前各画一条,已收回单源)
		const WHITELIST = ['common/QuickDockBar.js'];
		const offenders = files.filter((f)=>!isSourceSetPart(f) && (read(f).includes('horosa-bottom-quick-title') || read(f).includes('className="horosa-bottom-quick-dock')))   // 子模块折回门面:门面按全集读
			.map((f)=>relPosix(f))
			.filter((rel)=>!WHITELIST.includes(rel));
		expect(offenders).toEqual([]);
	});

	test('禁复现:tab 镜像/跨页目录/页头重复 标签不得再进任何 dock 配置', () => {
		// 只扫 dock 配置区(getQuickDockConfig / renderQuickDock / renderBottomQuickDock 方法体),
		// 页面其它 UI(选项/面板标题)用同名词是合法的;保形白名单页整档豁免。
		const FORBIDDEN = ['概览', '快照', '导出', '帮助', '金口诀', '统摄法', '皇极经世', '太玄', '荆诀', '神易数', '遁甲', '太乙', '主限', '法达', '合盘', '牌位', '牌义', '十六宫', '八宫', '释义显示', '锁定复现', '并列 2×2'];
		const EXEMPT = ['common/QuickDockBar.js'];
		const dockSpans = (src)=>{
			const spans = [];
			const re = /\t(getQuickDockConfig|renderQuickDock|renderBottomQuickDock)\([^)]*\)\s*\{/g;
			let m = re.exec(src);
			while(m){
				const end = src.indexOf('\n\t}', m.index);
				spans.push(src.slice(m.index, end === -1 ? src.length : end));
				m = re.exec(src);
			}
			return spans;
		};
		const hits = [];
		files.forEach((f)=>{
			const rel = relPosix(f);
			if(EXEMPT.includes(rel)){ return; }
			dockSpans(read(f)).forEach((span)=>{
				FORBIDDEN.forEach((label)=>{
					if(span.includes(`label: '${label}'`) || span.includes(`label: "${label}"`)){
						hits.push(`${rel} → ${label}`);
					}
				});
			});
		});
		expect(hits).toEqual([]);
	});

	test('信息不进栏:全站 QuickDockBar 用例不得携带 lookup 信息弹层(信息必须常驻右栏 tab)', () => {
		// 六壬神煞/七政速查已分别落进右栏「信息」tab 与 Moira 面板 extraTabs;
		// QuickDockBar 已无 lookup 能力,此断言防有人在调用侧重新造一个。
		const offenders = files.filter((f)=>{
			const src = read(f);
			return src.includes('QuickDockBar') && (/\blookup=\{/.test(src) || /\blookup:\s*\{/.test(src));
		}).map((f)=>relPosix(f));
		expect(offenders).toEqual([]);
	});

	test('卜类页 dock 必带保存(事例入库),命类不経 dock 复置命例保存', () => {
		const DIVINATION = [
			'lrzhan/LiuRengMain.js', 'dunjia/DunJiaMain.js', 'taiyi/TaiYiMain.js', 'sanshi/SanShiUnitedMain.js',
			'guazhan/GuaZhanMain.js', 'suzhan/SuZhanMain.js', 'jinkou/JinKouMain.js', 'tongshefa/TongSheFaMain.js',
			'huangji/HuangJiMain.js', 'wuzhao/WuZhaoMain.js', 'taixuan/TaiXuanMain.js', 'jingjue/JingJueMain.js',
			'shenyishu/ShenYiShuMain.js', 'geomancy/GeomancyMain.js', 'tarot/TarotMain.js',
		];
		const missing = DIVINATION.filter((rel)=>{
			const src = read(path.join(COMPONENTS_DIR, rel));
			// tongshefa 等 config-only 子页无独立 dock 渲染,由 cnyibu 容器透传(tarot 已升一级自渲)
			const wired = src.includes('QuickDockBar') || src.includes('getQuickDockConfig()');
			return !(/save[:=]\s*[\({]|save=\{/.test(src) && wired);
		});
		expect(missing).toEqual([]);
		// 命类(紫微/印度/七政/辅盘/节气)不得在 dock 里放「保存」——页头命例保存已有
		['ziwei/ZiWeiMain.js', 'astro/IndiaChartMain.js', 'guolao/GuoLaoChartMain.js', 'auxchart/AuxChartMain.js', 'jieqi/JieQiChartsMain.js'].forEach((rel)=>{
			const src = read(path.join(COMPONENTS_DIR, rel));
			const dockSpan = src.slice(src.indexOf('QuickDockBar'));
			expect(dockSpan.includes('save={')).toBe(false);
		});
	});

	test('cnyibu 九子页均自述 getQuickDockConfig,容器零硬编码分支(tarot 已升一级,独立自渲另测)', () => {
		const SUBPAGES = ['suzhan/SuZhanMain.js', 'jinkou/JinKouMain.js', 'tongshefa/TongSheFaMain.js', 'huangji/HuangJiMain.js', 'wuzhao/WuZhaoMain.js', 'taixuan/TaiXuanMain.js', 'jingjue/JingJueMain.js', 'shenyishu/ShenYiShuMain.js', 'geomancy/GeomancyMain.js'];
		SUBPAGES.forEach((rel)=>{
			expect(read(path.join(COMPONENTS_DIR, rel))).toContain('getQuickDockConfig()');
		});
		// 塔罗已升一级:独立页必须自渲 dock(config-only 时代靠容器透传;升一级丢容器=丢存档,此锁防倒退):
		const tarotSrc = read(path.join(COMPONENTS_DIR, 'tarot/TarotMain.js'));
		expect(tarotSrc).toContain('QuickDockBar');
		expect(tarotSrc).toContain('getQuickDockConfig()');
		// 聚合容器零塔罗残留(双宿主 = keep-alive 双实例串扰):
		const container = read(path.join(COMPONENTS_DIR, 'cnyibu/CnYiBuMain.js'));
		expect(container).toContain('getQuickDockConfig');
		expect(container).not.toContain('TarotMain');
		expect(container).not.toContain('runChildAction');
		// horosa_win_pathsep_posix_v1(同补丁承载,单键纪律 #29):
		// 「容器零硬编码分支」守的是:容器不得按子页 if/else 拼快捷栏配置(那会让新增子页
		// 必须同时改容器,正是本契约要根除的耦合)。原判据用 `tab === 'suzhan'` 这个**字符串代理**
		// 来表达它。PERF-R9 Ship 6 之后该代理会误伤:子页签冻结的可见性判定天然就是
		// `<FreezeSubTab active={tab === 'xxx'}>`,那与快捷栏无关(它决定「哪个子页可见」,
		// 不决定「快捷栏放什么」)。
		// 因此这里**只剥掉 FreezeSubTab 的 active 判定**再查 —— 守卫对任何**其它**形式的
		// 按子页硬编码分支仍然完全有效(已复核:容器内 14 处 `tab ===` 全部是 active 判定,
		// runChildAction 为 0,配置仍由子页自述)。
		// ⚠️ 不要把这条断言整条删掉:它是「新增子页不必改容器」这一架构性质的唯一自动守卫。
		// ⚠️ v3.9.0 教训:本收窄此前**只存在于工作区、没进任何补丁**,靠「上游一直没碰这个文件」
		//    苟活了好几轮;上游 v3.9.0 第一次改它,port 就把它静默抹掉了(靠本测试转红才发现)。
		//    现已并入 pathsep 补丁受五层契约保护 —— 任何 Windows-only 改动都必须进补丁,无例外。
		const dockRelevant = container.replace(/active=\{\s*tab === '[A-Za-z0-9_]+'\s*\}/g, '');
		expect(dockRelevant.includes("tab === 'suzhan'")).toBe(false);
	});
});
