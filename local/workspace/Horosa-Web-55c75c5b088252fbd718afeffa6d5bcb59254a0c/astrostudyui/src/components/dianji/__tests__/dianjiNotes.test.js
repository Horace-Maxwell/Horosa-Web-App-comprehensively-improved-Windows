// 典籍批注:存取、锚点找回(书库更新后段号 / 字位变了也找得回)、选区换算字位、导出与出处写法
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { listDianjiNotes, saveDianjiNote, removeDianjiNote, resolveAnchor, makeAnchor, normalizeNote, notesToMarkdown, noteTagCounts, normalizeTags, DIANJI_NOTES_KEY, DIANJI_NOTE_EXACT_MAX } from '../../../utils/dianjiNotes';
import { formatDianjiCitation, quoteWithCitation, leafText, editionText } from '../../../utils/dianjiCiteFormat';
import { BlockView, sourceText, pageAtOffset } from '../reader/blocks';
import { sourceOffsetIn, selectionAnchor } from '../reader/selection';

beforeEach(()=>{ localStorage.clear(); });

test('🔴 存取:新建 / 改 / 删;同 id 改写不重复;坏条目读时丢掉;满了不挤旧的', ()=>{
	const a = saveDianjiNote({ book: 'sm', title: '三命通會', chapter: 2, anchor: { para: 3, start: 1, end: 3, exact: '羊刃' }, color: 'red' });
	expect(a.ok).toBe(true);
	expect(listDianjiNotes()).toHaveLength(1);
	const b = saveDianjiNote({ ...a.note, note: '刃逢冲主血光' });
	expect(listDianjiNotes()).toHaveLength(1);
	expect(listDianjiNotes()[0].note).toBe('刃逢冲主血光');
	expect(b.note.createdAt).toBe(a.note.createdAt);
	localStorage.setItem(DIANJI_NOTES_KEY, JSON.stringify(listDianjiNotes().concat([{ id: '', book: 'x' }, { id: 'y' }, null])));
	expect(listDianjiNotes()).toHaveLength(1);
	expect(removeDianjiNote(a.note.id).ok).toBe(true);
	expect(listDianjiNotes()).toEqual([]);
	expect(normalizeNote({ id: 'z', book: 'b' })).toBe(null);   // 没有原文、没有批注、没有 AI 解释:不是一条批注
});

test('标签:去 #、去重、限长限个数;按次数排', ()=>{
	expect(normalizeTags('#羊刃 七政,羊刃、 ')).toEqual(['羊刃', '七政']);
	expect(noteTagCounts([{ tags: ['a', 'b'] }, { tags: ['b'] }])).toEqual([{ tag: 'b', count: 2 }, { tag: 'a', count: 1 }]);
});

test('🔴 锚点找回:原处对得上 = exact;段号变了按原文 + 前后文找回 = moved;同段多处按前后文挑;找不到 = lost', ()=>{
	const texts = ['天地之初', '羊刃者劫財也,羊刃逢冲主血光', '五行'];
	const a = makeAnchor(texts[1], 1, 7, 9);   // 第二个「羊刃」
	expect(a).toMatchObject({ para: 1, start: 7, end: 9, exact: '羊刃', prefix: '羊刃者劫財也,', suffix: '逢冲主血光' });
	expect(resolveAnchor(a, texts)).toEqual({ para: 1, start: 7, end: 9, status: 'exact' });
	// 书库更新:前面多了一段、这一段前面多了两个字
	const moved = ['卷首', '天地之初', '按:羊刃者劫財也,羊刃逢冲主血光', '五行'];
	expect(resolveAnchor(a, moved)).toEqual({ para: 2, start: 9, end: 11, status: 'moved' });   // 挑前后文吻合的第二处,不是第一处
	expect(resolveAnchor(a, ['全不相干'])).toMatchObject({ status: 'lost' });
	expect(resolveAnchor(null, texts)).toMatchObject({ status: 'lost' });
});

test('🔴 渲染划线:按原文字位落在对的字上;跨夹注、跨换页照样连着;朱批写在划线之后;不改原文', ()=>{
	const b = { k: 'p', t: '一氣⦅注文⦆肇判兮', pb: [[3, '001-1b']] };
	expect(sourceText(b)).toBe('一氣注文肇判兮');
	const box = document.createElement('div');
	document.body.appendChild(box);
	act(()=>{ ReactDOM.render(<div className="dianji-p-body"><BlockView block={b} highlights={[{ id: 'n1', start: 1, end: 5, color: 'yellow', note: '起首' }]} zhupi onNote={()=>{}} /></div>, box); });
	const hl = Array.from(box.querySelectorAll('[data-ann="n1"]'));
	expect(hl.map((x)=>x.textContent).join('')).toBe('氣注文肇');
	expect(box.querySelector('.dianji-zhupi').textContent).toBe('〔起首〕');
	expect(box.querySelector('.dianji-pb').textContent).toBe('1b');
	// 选区换算:页码、朱批不算字;从头到「肇」后 = 5
	const body = box.querySelector('.dianji-p-body');
	const zhao = Array.from(body.querySelectorAll('*')).concat([body]).map((el)=>Array.from(el.childNodes)).flat().find((n)=>n.nodeType === 3 && n.nodeValue.indexOf('肇') >= 0);
	expect(sourceOffsetIn(body, zhao, zhao.nodeValue.indexOf('肇') + 1)).toBe(5);
	expect(sourceOffsetIn(body, body, body.childNodes.length)).toBe(sourceText(b).length);
	act(()=>{ ReactDOM.unmountComponentAtNode(box); });
});

test('选区 → 第几段 + 起止字位(外字按原文占位;歌诀换行算一个字)', ()=>{
	const box = document.createElement('div');
	document.body.appendChild(box);
	const blocks = [{ k: 'p', t: '甲&KR0101;乙丙' }, { k: 'v', lines: ['子丑寅', '卯辰巳'] }];
	act(()=>{ ReactDOM.render(<div>{blocks.map((b, i)=><div key={i} data-p={i}><div className="dianji-p-body"><BlockView block={b} /></div></div>)}</div>, box); });
	const pick = (para, from, to)=>{
		const body = box.querySelector(`[data-p="${para}"] .dianji-p-body`);
		const nodes = [];
		const walk = (n)=>{ n.childNodes.forEach((c)=>{ if(c.nodeType === 3){ nodes.push(c); }else{ walk(c); } }); };
		walk(body);
		const r = document.createRange();
		r.setStart(nodes[from[0]], from[1]); r.setEnd(nodes[to[0]], to[1]);
		const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
		return selectionAnchor(box);
	};
	// 「乙丙」:前面是「甲」+ 外字(原文 8 个字位)
	const a = pick(0, [2, 0], [2, 2]);
	expect(a).toEqual({ para: 0, start: 9, end: 11 });
	expect(sourceText(blocks[0]).slice(a.start, a.end)).toBe('乙丙');
	// 歌诀第二行的「辰巳」:第一行 3 字 + 换行 1
	const v = pick(1, [1, 1], [1, 3]);
	expect(sourceText(blocks[1]).slice(v.start, v.end)).toBe('辰巳');
	act(()=>{ ReactDOM.unmountComponentAtNode(box); });
});

test('字位落在原书哪一叶:段内换页按含夹注记号的字位记', ()=>{
	const b = { k: 'p', t: '一氣⦅注文⦆肇判兮', pb: [[0, '001-1a'], [7, '001-1b']] };
	expect(pageAtOffset(b, '001-1a', 1)).toBe('001-1a');
	expect(pageAtOffset(b, '001-1a', 5)).toBe('001-1b');   // 「判」在换页之后
});

test('出处写法:简短 / GB/T 7714 / 学术脚注;没有的项不写', ()=>{
	const src = { title: '三命通會', author: '萬民英', dynasty: '明', chapterTitle: '卷三', head: '論羊刃', edition: 'WYG · 【四庫全書 · 文淵閣】', page: '003-55b', sourceName: 'Kanseki Repository', license: 'CC BY-SA 4.0' };
	expect(leafText('003-55b')).toBe('叶55b');
	expect(editionText(src.edition)).toBe('四庫全書 · 文淵閣');
	expect(formatDianjiCitation(src, 'short')).toBe('《三命通會》卷三〈論羊刃〉,叶55b');
	expect(formatDianjiCitation(src, 'gbt')).toBe('萬民英. 三命通會: 卷三[M]. 四庫全書 · 文淵閣. 数字文本: Kanseki Repository, CC BY-SA 4.0. 叶55b.');
	expect(formatDianjiCitation(src, 'note')).toBe('〔明〕萬民英:《三命通會》卷三〈論羊刃〉,四庫全書 · 文淵閣,叶55b。');
	expect(formatDianjiCitation({ title: '滴天髓闡微', chapterTitle: '卷一' }, 'short')).toBe('《滴天髓闡微》卷一');
	expect(quoteWithCitation('羊刃', src)).toBe('「羊刃」\n—— 《三命通會》卷三〈論羊刃〉,叶55b');
});

test('导出 Markdown:按书卷分组,原文作引用块,批注、AI 解释、标签、叶码随后;整段收藏也列', ()=>{
	const n = normalizeNote({ id: 'a', book: 'sm', title: '三命通會', chapterTitle: '卷三', page: '003-55b', anchor: { para: 0, start: 0, end: 2, exact: '羊刃' }, paraNo: 1, note: '要紧', tags: ['羊刃'], ai: { materialId: 'm1', question: '怎么理解', excerpt: '羊刃是…' } });
	const md = notesToMarkdown([n], { title: '我的', marks: [{ book: 'sm', mine: false, chapter: 9, title: '三命通會', chapterTitle: '卷十', text: '整段' }] });
	expect(md).toContain('# 我的');
	expect(md).toContain('## 《三命通會》 卷三');
	expect(md).toContain('> 羊刃');
	expect(md).toContain('要紧');
	expect(md).toContain('AI 解释(问:怎么理解):羊刃是…');
	expect(md).toContain('#羊刃 · 叶55b · 第 1 段');
	// 段号用记下时页边的号;旧数据没有段号就不写(不拿内部块序号冒充)
	expect(notesToMarkdown([{ ...n, paraNo: 0 }])).not.toContain('段');
	expect(md).toContain('> 整段');
});

test('锚点:选得超过上限时连同终点一起收短(存了不判「挪了位置」);很短的原文前后文对不上就判找不到,不乱挂', ()=>{
	const long = '甲'.repeat(DIANJI_NOTE_EXACT_MAX + 50);
	const a = makeAnchor(long, 0, 0, long.length);
	expect(a.end - a.start).toBe(DIANJI_NOTE_EXACT_MAX);
	expect(resolveAnchor(a, [long]).status).toBe('exact');
	const short = makeAnchor('甲丙乙', 0, 1, 2);   // 「丙」,前后文「甲」「乙」
	expect(resolveAnchor(short, ['子丑寅', '丙寅年']).status).toBe('lost');
	expect(resolveAnchor(short, ['子丑寅', '甲丙乙']).status).toBe('moved');
});
test('🔴 锚点:四个字的常见词跑到别的段、前后文一个字都对不上 → 找不到(不挂到不相干的那一段);还在原段只是挪了字位 → 找回', ()=>{
	const texts = Array.from({ length: 40 }, (_, i)=>`第${i}段无关文字`);
	texts[10] = '其法以甲乙丙丁为序而推之';
	texts[30] = '又见甲乙丙丁四字于此处';
	const a = makeAnchor(texts[10], 10, 3, 7);   // 「甲乙丙丁」
	const rebuilt = texts.slice();
	rebuilt[10] = '其法以甲乙,丙丁为序而推之';   // 书库重新标点:原段里那四个字不连着了
	expect(resolveAnchor(a, rebuilt)).toMatchObject({ para: 10, status: 'lost' });
	const shifted = texts.slice();
	shifted[10] = '按:其法以甲乙丙丁为序而推之';   // 原段前面多了两个字
	expect(resolveAnchor(a, shifted)).toMatchObject({ para: 10, start: 5, status: 'moved' });
	const resplit = texts.slice();
	resplit.splice(10, 1, '其法以', '甲乙丙丁为序而推之');   // 一段拆成两段:前文没了、后文还在
	expect(resolveAnchor(a, resplit)).toMatchObject({ para: 11, start: 0, status: 'moved' });
});

test('撤销删除:放回的批注保留原来的创建时间', ()=>{
	const r = saveDianjiNote({ book: 'sm', chapter: 0, anchor: { para: 0, start: 0, end: 2, exact: '羊刃' }, note: 'x', createdAt: 12345 });
	expect(r.note.createdAt).toBe(12345);
});
