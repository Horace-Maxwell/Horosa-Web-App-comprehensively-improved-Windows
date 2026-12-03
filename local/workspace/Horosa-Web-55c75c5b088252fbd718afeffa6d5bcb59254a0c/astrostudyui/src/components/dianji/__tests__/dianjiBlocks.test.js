// 阅读层块的画法:词跨了原书换页照样认得出、算一处;关掉页码时换页处只留定位点(对照栏靠它跟着翻页)
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { BlockView, blockHitCount, inlineHitCount } from '../reader/blocks';

function mount(el){
	const box = document.createElement('div');
	document.body.appendChild(box);
	act(()=>{ ReactDOM.render(el, box); });
	return box;
}

test('🔴 检索词跨原书换页:算一处、两半都标出来,换页记号夹在中间', ()=>{
	const b = { k: 'p', t: '論羊刃者劫財也', pb: [[2, '001-3b']] };   // 「羊|刃」之间换页
	expect(blockHitCount(b, ['羊刃'])).toBe(1);
	expect(inlineHitCount(b.t, ['羊刃'], b.pb)).toBe(1);
	const box = mount(<BlockView block={b} queries={['羊刃']} current={0} onPage={()=>{}} />);
	const marks = Array.from(box.querySelectorAll('mark'));
	expect(marks.map((m)=>m.textContent)).toEqual(['羊', '刃']);
	expect(marks.every((m)=>m.className === 'is-current')).toBe(true);
	expect(box.querySelector('.dianji-pb').textContent).toBe('3b');
	expect(box.textContent).toBe('論羊3b刃者劫財也');
});

test('夹注与正文不连成一个词;夹注里的换页也认', ()=>{
	const b = { k: 'p', t: '羊⦅刃⦆刃', pb: [] };
	expect(blockHitCount(b, ['羊刃'])).toBe(0);
	const n = { k: 'p', t: '甲⦅羊刃者⦆', pb: [[3, '001-2a']] };
	expect(blockHitCount(n, ['羊刃'])).toBe(1);
	const box = mount(<BlockView block={n} queries={['羊刃']} />);
	expect(box.querySelector('.dianji-note-inline mark').textContent).toBe('羊');
});

test('关掉原书页码:不显示页码,但换页处留不可见定位点', ()=>{
	const box = mount(<BlockView block={{ k: 'p', t: '甲乙丙丁', pb: [[2, '001-4a']] }} showPages={false} onPage={()=>{}} />);
	expect(box.querySelector('.dianji-pb')).toBe(null);
	const a = box.querySelector('[data-pb]');
	expect(a.getAttribute('data-pb')).toBe('001-4a');
	expect(a.getAttribute('aria-hidden')).toBe('true');
	expect(box.textContent).toBe('甲乙丙丁');
});

test('检索词跨过原书行内的分隔空格照样认(字与字之间隔一个全角空格)', ()=>{
	// eslint-disable-next-line global-require
	const { splitByQueries } = require('../../../utils/dianjiText');
	const parts = splitByQueries('閒步前途慢著鞭　好將舟楫', ['著鞭好將']);
	expect(parts.filter((x)=>x.hit).map((x)=>x.text)).toEqual(['著鞭　好將']);
	expect(blockHitCount({ k: 'v', lines: ['閒步前途慢著鞭　好將舟楫'] }, ['著鞭好將'])).toBe(1);
	expect(blockHitCount({ k: 'by', t: '明　萬民英　撰' }, ['萬民英'])).toBe(1);   // 题署里的命中也计数
});
