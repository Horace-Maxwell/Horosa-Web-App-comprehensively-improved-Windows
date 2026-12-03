// AI 回答里引过的典籍书名 → 点回原文:只认用户引过的书;链接加在安全渲染之后,代码与已有链接里不动;点了落到引的那一段。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { parseCiteKey, citeIndexFromMaterials, linkDianjiCitations, requestOpenDianjiCite, takePendingDianjiOpen, DIANJI_OPEN_EVENT } from '../dianjiCiteLinks';
import { citeKeyOf, DIANJI_CITE_TAG } from '../dianjiCite';
import { AssistantMarkdown } from '../../components/aianalysis/main/AssistantMarkdown';
import { registerWorkspaceUi } from '../aiTools/workspaceBridge';

const K1 = citeKeyOf({ book: 'ditiansui', mine: false, chapter: 2, from: 7, to: 7 });
const K2 = citeKeyOf({ book: 'local-material-9', mine: true, chapter: 0 });

describe('定位键', ()=>{
	test('引一段 / 引整卷 / 自己的藏书都解得回位置;坏键回 null', ()=>{
		expect(parseCiteKey(K1)).toEqual({ mine: false, book: 'ditiansui', chapter: 2, paragraph: 7 });
		expect(parseCiteKey(citeKeyOf({ book: 'ditiansui', chapter: 3, from: 4, to: 9 }))).toEqual({ mine: false, book: 'ditiansui', chapter: 3, paragraph: 4 });
		expect(parseCiteKey(K2)).toEqual({ mine: true, book: 'local-material-9', chapter: 0, paragraph: null });
		['', 'dianji:a', 'x:a:1:2', 'dianji:a:b:c', null].forEach((k)=>expect(parseCiteKey(k)).toBeNull());
	});
	test('资料清单 → 每本书一条,取最近引的那一处;不是典籍引用 / 没定位键 / 名字不是《》开头的不算', ()=>{
		const idx = citeIndexFromMaterials([
			{ name: '《滴天髓》 六親論 第 8 段', tags: [DIANJI_CITE_TAG], citeKey: K1, updatedAt: '2026-11-20T00:00:00Z' },
			{ name: '《滴天髓》 通神論', tags: [DIANJI_CITE_TAG], citeKey: citeKeyOf({ book: 'ditiansui', chapter: 0 }), updatedAt: '2026-11-01T00:00:00Z' },
			{ name: '《我的筆記》', tags: [DIANJI_CITE_TAG], citeKey: K2, updatedAt: '2026-11-21T00:00:00Z' },
			{ name: '《三命通會》', tags: ['藏书'], citeKey: K1 },
			{ name: '《葬書》', tags: [DIANJI_CITE_TAG] },
			{ name: '无书名号', tags: [DIANJI_CITE_TAG], citeKey: K1 },
			null,
		]);
		expect(idx).toEqual([{ title: '我的筆記', key: K2 }, { title: '滴天髓', key: K1 }]);
		expect(citeIndexFromMaterials(undefined)).toEqual([]);
	});
});

describe('回答里的书名链接', ()=>{
	const T = [{ title: '滴天髓', key: K1 }, { title: '滴天髓闡微', key: K2 }];
	test('🔴 只包引过的书名;长书名优先;代码块与已有链接里不动;标签属性不动', ()=>{
		const html = '<p>据《滴天髓》与《滴天髓闡微》,又见《三命通會》。</p><pre><code>《滴天髓》</code></pre><p><a href="https://x">《滴天髓》</a></p><p title="《滴天髓》">尾</p>';
		const out = linkDianjiCitations(html, T);
		expect(out).toContain(`<a href="#" class="dianji-cite-link" data-dianji-cite="${K1}" title="在典籍里打开引的这段原文">《滴天髓》</a>与`);
		expect(out).toContain(`data-dianji-cite="${K2}" title="在典籍里打开引的这段原文">《滴天髓闡微》</a>`);
		expect(out).toContain('又见《三命通會》。');
		expect(out).toContain('<pre><code>《滴天髓》</code></pre>');
		expect(out).toContain('<a href="https://x">《滴天髓》</a>');
		expect(out).toContain('<p title="《滴天髓》">尾</p>');
		expect((out.match(/dianji-cite-link/g) || []).length).toBe(2);
	});
	test('没有引过的书 / 空正文:原样;定位键里有不该有的字符的条目不用', ()=>{
		expect(linkDianjiCitations('<p>《滴天髓》</p>', [])).toBe('<p>《滴天髓》</p>');
		expect(linkDianjiCitations('', T)).toBe('');
		expect(linkDianjiCitations('<p>《滴天髓》</p>', [{ title: '滴天髓', key: 'dianji:a"><script>:0:1' }])).toBe('<p>《滴天髓》</p>');
	});
	test('点书名:记下要去的位置、发事件、切到典籍页;坏键什么都不做', ()=>{
		const seen = [];
		const on = (e)=>seen.push(e.detail);
		window.addEventListener(DIANJI_OPEN_EVENT, on);
		const nav = jest.fn();
		expect(requestOpenDianjiCite(K1, nav)).toBe(true);
		expect(nav).toHaveBeenCalledWith('dianji');
		expect(seen).toEqual([{ mine: false, book: 'ditiansui', chapter: 2, paragraph: 7 }]);
		expect(takePendingDianjiOpen()).toEqual({ mine: false, book: 'ditiansui', chapter: 2, paragraph: 7 });
		expect(takePendingDianjiOpen()).toBeNull();   // 取一次就清
		expect(requestOpenDianjiCite('bad', nav)).toBe(false);
		expect(nav).toHaveBeenCalledTimes(1);
		window.removeEventListener(DIANJI_OPEN_EVENT, on);
	});
});

describe('回答气泡', ()=>{
	let host;
	// jest 里 Markdown 解析库是桩件,渲染器按设计退回纯文字(经同一套净化)并打一条警告;链接是在那之后加的,照样要成立
	let warn;
	beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); takePendingDianjiOpen(); warn = jest.spyOn(console, 'warn').mockImplementation(()=>{}); });
	afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); warn.mockRestore(); });
	test('🔴 写完的回答里书名成链接,点了切到典籍页并落到引的那一段;流式中不加', ()=>{
		const nav = jest.fn(()=>({ ok: true }));
		const off = registerWorkspaceUi({ navigate: nav });
		act(()=>{ ReactDOM.render(<AssistantMarkdown content="见《滴天髓》。" streaming={false} citeTitles={[{ title: '滴天髓', key: K1 }]} />, host); });
		const a = host.querySelector('a.dianji-cite-link');
		expect(a.textContent).toBe('《滴天髓》');
		act(()=>{ a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
		expect(nav).toHaveBeenCalledWith('dianji');
		expect(takePendingDianjiOpen()).toEqual({ mine: false, book: 'ditiansui', chapter: 2, paragraph: 7 });
		act(()=>{ ReactDOM.render(<AssistantMarkdown content="见《滴天髓》。" streaming citeTitles={[{ title: '滴天髓', key: K1 }]} />, host); });
		expect(host.querySelector('a.dianji-cite-link')).toBeNull();
		off();
	});
});
