// 对照底本的金线(左边选中的那句在底本里落在哪几个字)与竖排眉批的摆位(纯函数 + 底本页渲染)
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { contentUnits, contentKeys, locateUnits, rangesByLine, locateInFolios, locateInParagraphs, splitGold, unitsIntoPage, paraByRatio } from '../reader/folioMark';
import DianJiFolios, { Folio } from '../reader/DianJiFolio';
import { uniquePageKeys, pageIdOf, pageLabel } from '../reader/blocks';
import { GoldNote } from '../DianJiReader';
import DianJiMeipi, { meiText, packMeipi, laneOf, meiBandPx, meiPerCol, meiTextRoom, meiDriftMax, MEI_MIN_CHARS, MEI_TEXT_MIN, MEI_GAP } from '../reader/DianJiMeipi';
import { ensureNeutralMatcher } from '../../../utils/scriptNeutralMatch';

beforeAll(async ()=>{ await ensureNeutralMatcher(); });

describe('金线:选中的那句在底本里的位置', ()=>{
	test('只比字:标点、空格、双行小注的括号与斜线都不算;简繁两种写法互认', ()=>{
		const units = contentUnits(['　天道', '欲識三元萬法宗', '先觀帝載與神功(帝載/天也)']);
		// 比的是折回后的字(简繁两种写法同一个键)
		expect(units.map((u)=>u.ch)).toEqual(contentKeys('天道欲識三元萬法宗先觀帝載與神功帝載天也'));
		expect(units).toHaveLength(20);
		const hit = locateUnits(units, '先觀帝載與神功。(帝載,天也)');
		expect(hit).toEqual({ from: 9, to: 20, partial: false });
		// 一行里描金的字下标(UTF-16;中间只隔一个括号 / 斜线的并成一段,画出来是一道连着的线)
		expect(rangesByLine(units, hit)).toEqual({ 2: [[0, 13]] });
		expect(rangesByLine(contentUnits(['甲乙,,丙']), { from: 0, to: 3 })).toEqual({ 0: [[0, 2], [4, 5]] });
		expect(locateUnits(units, '先观帝载与神功')).toMatchObject({ from: 9, to: 16 });
	});
	test('跨页:句子从这一页末尾起头(接到下一页)或在这一页开头收尾(从上一页接来),页边那一截至少对上四个字;四个字以内的句子只认整句', ()=>{
		const units = contentUnits(['天道', '欲識三元萬法宗']);
		expect(locateUnits(units, '欲識三元萬法宗,先觀帝載與神功')).toEqual({ from: 2, to: 9, partial: true });
		// 这一页开头就是句尾(后面接着下一句):从上一页接来的那一截
		expect(locateUnits(contentUnits(['先觀帝載與神功', '其餘']), '三元萬法宗,先觀帝載與神功')).toEqual({ from: 0, to: 7, partial: true });
		expect(locateUnits(contentUnits(['其先觀帝載與神功']), '三元萬法宗,先觀帝載與神功')).toBeNull();   // 句尾不在页首、整句也不在:不画
		expect(locateUnits(contentUnits(['甲乙丙']), '丙丁戊己')).toBeNull();   // 只对上一个字:巧合
		expect(locateUnits(contentUnits(['羊刃重重飛']), '飛刃')).toBeNull();     // 短句不认半截
		expect(locateUnits(units, '')).toBeNull();
	});
	test('按行款转录的书:先在选区起头那一页找,再看下一页、上一页;页内的「* 」行(说明)不算、行号照底本页显示的数;跨页两边逐字对上就两边各描一截', ()=>{
		const pages = [{ id: 'a', lines: ['* 校记', '天道', '欲識三元'] }, { id: 'b', lines: ['萬法宗先觀'] }];
		expect(locateInFolios(pages, 'a', '萬法宗')).toEqual({ page: 'b', index: 1, ranges: { 0: [[0, 3]] }, partial: false });
		expect(locateInFolios(pages, 'a', '欲識三元萬法宗')).toEqual({ page: 'a', index: 0, ranges: { 1: [[0, 4]] }, partial: true, parts: [{ page: 'b', index: 1, ranges: { 0: [[0, 3]] } }] });
		expect(locateInFolios(pages, 'b', '不在書裡的字')).toBeNull();
	});
	test('同一页里这句不止一处:挑离选区在这一页里的位置最近的那一处,不是一律第一处', ()=>{
		const pages = [{ id: 'p', lines: ['其命可知貴如年日', '其命可知又曰'] }];
		expect(locateInFolios(pages, 'p', '其命可知', 0).ranges).toEqual({ 0: [[0, 4]] });
		expect(locateInFolios(pages, 'p', '其命可知', 9).ranges).toEqual({ 1: [[0, 4]] });
		expect(locateUnits(contentUnits(['急急如律令急急如律令']), '急急如律令', 5)).toMatchObject({ from: 5, to: 10 });
	});
	test('句子起头那一页只有一两个字(其余在下一页):仍停在起头那一页,两页各描一截', ()=>{
		const pages = [{ id: 'a', lines: ['天道欲'] }, { id: 'b', lines: ['識三元萬法宗'] }];
		expect(locateInFolios(pages, 'a', '欲識三元萬法')).toEqual({ page: 'a', index: 0, ranges: { 0: [[2, 3]] }, partial: true, parts: [{ page: 'b', index: 1, ranges: { 0: [[0, 5]] } }] });
		// 跨三页:起头那页一个字、中间整页、末页开头 —— 三页各描一截
		const three = [{ id: 'a', lines: ['天道欲'] }, { id: 'b', lines: ['識三', '元'] }, { id: 'c', lines: ['萬法宗先'] }];
		expect(locateInFolios(three, 'a', '欲識三元萬法宗')).toEqual({ page: 'a', index: 0, ranges: { 0: [[2, 3]] }, partial: true, parts: [{ page: 'b', index: 1, ranges: { 0: [[0, 2]], 1: [[0, 1]] } }, { page: 'c', index: 2, ranges: { 0: [[0, 3]] } }] });
		// 选区记在中间那页(阅读层的页码与底本差一页):从前面接来的也认,主页仍是选区那一页
		expect(locateInFolios(three, 'b', '道欲識三元萬法')).toMatchObject({ page: 'b', ranges: { 0: [[0, 2]], 1: [[0, 1]] }, parts: [{ page: 'a' }, { page: 'c' }] });
		// 短句不认两头凑巧对上
		expect(locateInFolios([{ id: 'a', lines: ['天道欲'] }, { id: 'b', lines: ['識三'] }], 'a', '欲識')).toBeNull();
	});
	test('来源按段落转录的书:全卷先找整句(离起找的那一段由近到远);只对上段尾段首半截的不认;前段尾 + 后段首两边逐字对上的认、两段各描一截', ()=>{
		const paras = ['羊刃重重', '飛刃相沖', '羊刃重重必克妻'];
		expect(locateInParagraphs(paras, 2, '羊刃重重')).toEqual({ para: 2, ranges: [[0, 4]], partial: false });
		expect(locateInParagraphs(paras, null, '飛刃')).toEqual({ para: 1, ranges: [[0, 2]], partial: false });
		// 远处有整句:不认近处段尾的半截
		const flow = ['其性喜水及春', '中間', '別的', '喜水及春夏得土而神'];
		expect(locateInParagraphs(flow, 0, '喜水及春夏、得土而神')).toEqual({ para: 3, ranges: [[0, 9]], partial: false });
		expect(locateInParagraphs(['其性喜水及春', '中間'], 0, '喜水及春夏、得土而神')).toBeNull();
		// 真的跨两段
		expect(locateInParagraphs(['甲乙丙丁戊', '己庚辛壬'], 0, '丁戊己庚辛')).toEqual({ para: 0, ranges: [[3, 5]], partial: true, parts: [{ para: 1, ranges: [[0, 3]] }] });
		// 同一段里几处:挑离选区最近的;整句有几段都有:离起找的那一段最近的
		expect(locateInParagraphs(['余仿此例甲余仿此例乙'], 0, '余仿此例', 6).ranges).toEqual([[5, 9]]);
		expect(locateInParagraphs(['余仿此例', '中', '余仿此例'], 2, '余仿此例').para).toBe(2);
	});
	test('同一句底本几段都有:按左边选区前后的原文挑对得最多的那一处(左边是整段、底本那一处也是整段的优先),不看哪段离起找处近', ()=>{
		// 图题:底本第 0 段就是这四个字,第 2 段是图说里提到它;起找的那一段估在第 2 段
		const paras = ['順杖之圖', '圖略', '順杖之圖說曰杖自上而下'];
		expect(locateInParagraphs(paras, 2, '順杖之圖', 0, { before: '', after: '' }).para).toBe(0);
		// 前后文对上的那一处,即使离得远
		const twice = ['甲曰天地玄黃乙', '中', '丙曰天地玄黃丁'];
		expect(locateInParagraphs(twice, 2, '天地玄黃', 2, { before: '甲曰', after: '乙' }).para).toBe(0);
		expect(locateInParagraphs(twice, 0, '天地玄黃', 2, { before: '丙曰', after: '丁' }).para).toBe(2);
		// 前后文都对不上:照旧离起找处近的
		expect(locateInParagraphs(twice, 2, '天地玄黃', 2, { before: '戊', after: '己' }).para).toBe(2);
	});
	test('选区在这一页上已经过了几个字:从这一页的换页处数起(夹注记号不算、歌诀按行首);往前没有换页处从卷首数', ()=>{
		const blocks = [{ k: 'p', t: '甲乙丙丁', pb: [[2, 'x2']] }, { k: 'p', t: '戊⦅己⦆庚' }];
		expect(unitsIntoPage(blocks, 1, 2)).toBe(4);
		expect(unitsIntoPage(blocks, 0, 1)).toBe(1);
		expect(unitsIntoPage([{ k: 'v', lines: ['甲乙', '丙丁'], pb: [[1, 'y']] }], 0, 4)).toBe(1);
	});
	test('来源原段落从哪一段起找:按左边读到全卷的几成(字数)换算到底本的段', ()=>{
		expect(paraByRatio(['甲乙', '丙丁戊己'], 1, 2, ['甲乙丙', '丁戊', '己'])).toBe(1);
		expect(paraByRatio(['甲乙'], 0, 0, ['甲', '乙'])).toBe(0);
		expect(paraByRatio([], 0, 0, [])).toBeNull();
	});
	test('同一卷里页号重复(后半另起一篇、页号从头数):第二张起加后缀区分,阅读层的换页处按先后对到同一张;显示照原页号', ()=>{
		const d = { firstPage: '001-1a', basePages: [{ id: '001-1a' }, { id: '001-1b' }, { id: '001-1a' }, { id: '001-1b' }],
			blocks: [{ k: 'p', t: '甲乙丙', pb: [[0, '001-1a'], [2, '001-1b']] }, { k: 'p', t: '丁戊己', pb: [[0, '001-1a'], [2, '001-1b']] }] };
		const u = uniquePageKeys(d);
		expect(u.basePages.map((p)=>p.id)).toEqual(['001-1a', '001-1b', '001-1a~2', '001-1b~2']);
		expect(u.blocks.map((b)=>b.pb.map((x)=>x[1]))).toEqual([['001-1a', '001-1b'], ['001-1a~2', '001-1b~2']]);
		expect(pageIdOf('001-1a~2')).toBe('001-1a');
		expect(pageLabel('001-1a~2').long).toBe('第 1 叶前半叶');
		const plain = { basePages: [{ id: 'a' }, { id: 'b' }], blocks: [] };
		expect(uniquePageKeys(plain)).toBe(plain);
	});
	test('底本连着两张同号:两个换页处各对一张(第二张不再到不了);只取阅读层时按换页处先后数出同样的键', ()=>{
		const d = { firstPage: '009-31b', basePages: [{ id: '009-31b' }, { id: '009-32b' }, { id: '009-32b' }, { id: '009-33a' }],
			blocks: [{ k: 'p', t: '甲乙丙丁', pb: [[1, '009-32b'], [2, '009-32b'], [3, '009-33a']] }] };
		const u = uniquePageKeys(d);
		expect(u.blocks[0].pb.map((x)=>x[1])).toEqual(['009-32b', '009-32b~2', '009-33a']);
		// 卷里头一个换页处就是卷首那一张:落在它上面,不往后走
		const start = { firstPage: 'a', basePages: [{ id: 'a' }, { id: 'b' }, { id: 'a' }], blocks: [{ k: 'p', t: '甲乙丙', pb: [[0, 'a'], [1, 'b'], [2, 'a']] }] };
		expect(uniquePageKeys(start).blocks[0].pb.map((x)=>x[1])).toEqual(['a', 'b', 'a~2']);
		// 只取了阅读层(没有底本页):键与带底本页时一样 —— 点阅读层的页码到对照里翻到同一张
		const readingOnly = (x)=>{ const o = { ...x }; delete o.basePages; return o; };
		expect(uniquePageKeys(readingOnly(d)).blocks[0].pb.map((x)=>x[1])).toEqual(['009-32b', '009-32b~2', '009-33a']);
		expect(uniquePageKeys(readingOnly(start)).blocks[0].pb.map((x)=>x[1])).toEqual(['a', 'b', 'a~2']);
		const noDup = { firstPage: 'a', blocks: [{ k: 'p', t: '甲乙', pb: [[1, 'b']] }] };
		expect(uniquePageKeys(noDup)).toBe(noDup);
	});
	test('来源原段落的篇名行也描金(区间按整段原文的下标,篇名在井号之后);跨段的另一截也描', ()=>{
		const host = document.createElement('div');
		document.body.appendChild(host);
		act(()=>{ ReactDOM.render(<DianJiFolios data={{ base: ['### 論羊刃', '羊刃重重'] }} mark={{ para: 0, ranges: [[4, 7]], parts: [{ para: 1, ranges: [[0, 2]] }] }} />, host); });
		expect(Array.from(host.querySelectorAll('.dianji-folio-mark')).map((x)=>x.textContent)).toEqual(['論羊刃', '羊刃']);
		expect(host.querySelector('.dianji-baseflow-h').textContent).toBe('論羊刃');
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		host.remove();
	});
	test('来源原段落里的插图行「![图名](images/…)」:画成原书图(不印 Markdown 原文);金线不在插图行上找、各段字数也不算它', ()=>{
		const host = document.createElement('div');
		document.body.appendChild(host);
		act(()=>{ ReactDOM.render(<DianJiFolios data={{ base: ['#### 順杖之圖', '![順杖之圖](images/1781e74f.png)', '圖說'] }} />, host); });
		expect(host.textContent).not.toMatch(/!\[|images\//);
		expect(host.querySelector('.dianji-figure').textContent).toBe('原书此处有图:順杖之圖');
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		host.remove();
		// 起找的那一段估在插图行上、左边这句又是整段:落在篇名那一段,不落在插图行的图名上
		expect(locateInParagraphs(['#### 順杖之圖', '![順杖之圖](images/1781e74f.png)', '圖說'], 1, '順杖之圖', 0, { before: '', after: '' })).toEqual({ para: 0, ranges: [[5, 9]], partial: false });
		expect(locateInParagraphs(['甲', '![天地](images/a.png)'], 1, '天地')).toBeNull();
		expect(paraByRatio(['甲乙', '丙丁'], 1, 0, ['甲乙', '![圖](images/abcdefabcdef1234.png)', '丙丁'])).toBe(2);
	});
	test('对照栏的金线说明:翻到了别的页写明金线在哪一页、给「回到那一页」;跨页的另一页照说接着在哪', ()=>{
		const host = document.createElement('div');
		document.body.appendChild(host);
		const onBack = jest.fn();
		const gold = { page: '001-2a', index: 3, ranges: {}, partial: true, parts: [{ page: '001-2b', index: 4, ranges: {} }] };
		act(()=>{ ReactDOM.render(<GoldNote gold={gold} viewId="001-3a" onBack={onBack} />, host); });
		expect(host.textContent).toContain('第 2 叶前半叶');
		act(()=>{ host.querySelector('button').dispatchEvent(new MouseEvent('click', { bubbles: true })); });
		expect(onBack).toHaveBeenCalledWith('001-2a');
		act(()=>{ ReactDOM.render(<GoldNote gold={gold} viewId="001-2a" onBack={onBack} />, host); });
		expect(host.textContent).toContain('接着在第 2 叶后半叶');
		act(()=>{ ReactDOM.render(<GoldNote gold={gold} viewId="001-2b" onBack={onBack} />, host); });
		expect(host.textContent).toContain('起头在第 2 叶前半叶');
		expect(host.querySelector('button')).toBe(null);
		act(()=>{ ReactDOM.render(<GoldNote gold={null} viewId="001-2b" onBack={onBack} />, host); });
		expect(host.textContent).toContain('没对上');
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		host.remove();
	});
	test('一截字按描金区间切开(区间是整行下标,base = 这一截在行里的起点)', ()=>{
		expect(splitGold('先觀帝載', [[1, 3]], 0)).toEqual([{ text: '先', gold: false }, { text: '觀帝', gold: true }, { text: '載', gold: false }]);
		expect(splitGold('天也', [[11, 13]], 11)).toEqual([{ text: '天也', gold: true }]);
		expect(splitGold('天也', null, 0)).toEqual([{ text: '天也', gold: false }]);
	});
	test('底本页:描金的字包在 .dianji-folio-mark 里,小注两小列各自描', ()=>{
		const host = document.createElement('div');
		document.body.appendChild(host);
		const page = { id: '001-1b', lines: ['先觀帝載與神功(帝載/天也)'] };
		act(()=>{ ReactDOM.render(<Folio page={page} chapterTitle="通神論" active mark={{ 0: [[2, 7], [11, 13]] }} />, host); });
		expect(Array.from(host.querySelectorAll('.dianji-folio-mark')).map((x)=>x.textContent)).toEqual(['帝載與神功', '天也']);
		expect(host.querySelector('.dianji-col').textContent).toBe('先觀帝載與神功帝載天也');
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		host.remove();
	});
});

describe('竖排眉批的摆位', ()=>{
	test('天头高:一列写八个字;不超过正文一列可用高的三成;太矮写不下四个字、或正文一列剩不下八个字就不画', ()=>{
		const band = meiBandPx(17, 900);
		expect(meiPerCol(17, band)).toBe(8);
		expect(meiBandPx(17, 300)).toBe(90);
		expect(meiPerCol(17, meiBandPx(17, 160))).toBeLessThan(MEI_MIN_CHARS);
		expect(meiTextRoom(17, 900, band)).toBeGreaterThanOrEqual(MEI_TEXT_MIN);
		// 矮窗口、大字号:天头写得下四个字,但正文一列只剩七个字 —— 不画
		const low = meiBandPx(28, 430);
		expect(meiPerCol(28, low)).toBeGreaterThanOrEqual(MEI_MIN_CHARS);
		expect(meiTextRoom(28, 430, low)).toBeLessThan(MEI_TEXT_MIN);
	});
	test('批注过长:至多三列,末字换省略号;按列数算宽', ()=>{
		expect(meiText('三元謂天地人', 8)).toEqual({ text: '三元謂天地人', cols: 1, cut: false });
		const long = meiText('甲'.repeat(30), 8);
		expect(Array.from(long.text)).toHaveLength(24);
		expect(long.text.endsWith('…')).toBe(true);
		expect(long).toMatchObject({ cols: 3, cut: true });
		expect(meiText('  多 \n 空白  ', 8).text).toBe('多 空白');
	});
	test('自右往左排:靠右的先摆;挨得近的依次往左让开、互不相压;放得下就正对被批的那一列', ()=>{
		const placed = packMeipi([{ id: 'a', x: 300, w: 30 }, { id: 'b', x: 500, w: 30 }, { id: 'c', x: 490, w: 50 }]);
		expect(placed.map((p)=>p.id)).toEqual(['b', 'c', 'a']);
		expect(placed[0]).toMatchObject({ left: 485, cx: 500 });
		expect(placed[1].left + 50).toBeLessThanOrEqual(placed[0].left - MEI_GAP);
		expect(placed[2].cx).toBe(300);
		for(let i = 1; i < placed.length; i += 1){ expect(placed[i].left + (placed[i].cx - placed[i].left) * 2).toBeLessThanOrEqual(placed[i - 1].left); }
	});
	test('让开有上限:只有挤的那一簇改成一列;还挤的不摆(hidden),紧挨那一簇左边写一枚「还有 N 条」;远处别的眉批照旧写全', ()=>{
		const cap = meiDriftMax(17);
		const dense = (x0, tag)=>Array.from({ length: 8 }, (_, i)=>({ id: `${tag}${i}`, x: x0 - i * 6, w: 68, w1: 34 }));
		const placed = packMeipi([...dense(1000, 'a'), ...dense(600, 'b'), { id: 'z', x: 200, w: 68, w1: 34 }], MEI_GAP, cap, 34);
		const shown = placed.filter((p)=>!p.hidden && !p.more);
		shown.forEach((p)=>expect(p.x - p.cx).toBeLessThanOrEqual(cap));
		// 两簇各一枚,紧挨各自那一簇最左一条(只隔 gap),藏起的都归到某一枚里
		const more = placed.filter((p)=>p.more);
		expect(more).toHaveLength(2);
		more.forEach((m)=>{
			const own = shown.filter((p)=>p.id[0] === m.ids[0][0]);
			expect(m.left + m.w).toBe(Math.min(...own.map((p)=>p.left)) - MEI_GAP);
		});
		expect(placed.filter((p)=>p.hidden).map((p)=>p.id).sort()).toEqual(more.flatMap((m)=>m.ids).sort());
		// 挤的两簇改成一列;远处那一条照旧按全文宽、正对自己那一列
		shown.filter((p)=>p.id !== 'z').forEach((p)=>expect(p.narrow).toBe(true));
		expect(placed.find((p)=>p.id === 'z')).toMatchObject({ cx: 200, w: 68, narrow: false });
		// 不挤就都按全文写、一条不藏
		expect(packMeipi([{ id: 'p', x: 900, w: 68, w1: 34 }, { id: 'q', x: 700, w: 68, w1: 34 }], MEI_GAP, cap, 34).every((p)=>!p.hidden && !p.more && !p.narrow)).toBe(true);
	});
	test('眉批层:挤的一簇写「还有 N 条」、点了打开头一条;停着的那一条重摆后不见了,被批字上的框撤掉', ()=>{
		const box = document.createElement('div');
		const inner = document.createElement('div');
		inner.className = 'dianji-text';
		box.appendChild(inner);
		document.body.appendChild(box);
		for(let i = 0; i < 8; i += 1){ const s = document.createElement('span'); s.setAttribute('data-ann', `a${i}`); s.setAttribute('data-x', `${1000 - i * 6}`); inner.appendChild(s); }
		const rects = jest.spyOn(Element.prototype, 'getClientRects').mockImplementation(function r(){ const x = this.getAttribute && this.getAttribute('data-x'); return x ? [{ left: +x - 10, right: +x + 10, top: 200, bottom: 260, width: 20, height: 60 }] : []; });
		const host = document.createElement('div');
		document.body.appendChild(host);
		const onOpen = jest.fn();
		const onHot = jest.fn();
		const ref = { current: box };
		const items = Array.from({ length: 8 }, (_, i)=>({ id: `a${i}`, note: `批注第${i}條甲乙丙丁戊己庚辛壬癸`, text: `原文${i}` }));
		try{
			act(()=>{ ReactDOM.render(<DianJiMeipi boxRef={ref} items={items} fs={17} bandPx={140} onOpen={onOpen} onHot={onHot} relayout="1" />, host); });
			const more = host.querySelector('.dianji-mei.is-more');
			expect(more.textContent).toMatch(/^还有\d+条$/);
			expect(more.getAttribute('aria-hidden')).toBe('true');
			act(()=>{ more.click(); });
			const shownIds = Array.from(host.querySelectorAll('.dianji-mei:not(.is-more)')).map((b)=>b.getAttribute('data-mei'));
			expect(shownIds).not.toContain(onOpen.mock.calls[0][0]);
			// 停在头一条上 → 框;这一条的批注删了(不再是眉批)→ 重摆后框撤掉
			const first = host.querySelector('.dianji-mei[data-mei="a0"]');
			act(()=>{ first.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })); });
			expect(onHot).toHaveBeenLastCalledWith('a0');
			act(()=>{ ReactDOM.render(<DianJiMeipi boxRef={ref} items={items.slice(1)} fs={17} bandPx={140} onOpen={onOpen} onHot={onHot} relayout="2" />, host); });
			expect(onHot).toHaveBeenLastCalledWith('');
		}finally{
			rects.mockRestore();
			act(()=>{ ReactDOM.unmountComponentAtNode(host); });
			host.remove();
			box.remove();
		}
	});
	test('横引线分道:相交的放进不同的道,不相交的同一道', ()=>{
		expect(laneOf([[100, 130], [90, 120], [10, 20]])).toEqual([0, 1, 0]);
	});
});
