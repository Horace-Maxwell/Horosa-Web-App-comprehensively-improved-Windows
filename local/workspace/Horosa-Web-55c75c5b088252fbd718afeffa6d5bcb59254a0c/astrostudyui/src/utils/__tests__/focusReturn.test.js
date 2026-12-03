// 焦点交回的公用判据:丢了 = body / 根 / 指定的正在收起的那一处;别的弹窗里的焦点不算丢
import { focusIsLost, nextFocusableAfter, firstFocusableIn, hasLayoutBox, focusSoft } from '../focusReturn';

afterEach(()=>{ document.body.innerHTML = ''; });

test('🔴 只认指定的收起范围:在它里面算丢,在别的弹窗壳里不算', ()=>{
	document.body.innerHTML = '<div class="ant-modal-wrap closing"><button id="a">a</button></div><div class="ant-modal-wrap"><button id="b">b</button></div>';
	document.getElementById('a').focus();
	expect(focusIsLost('.closing')).toBe(true);
	document.getElementById('b').focus();
	expect(focusIsLost('.closing')).toBe(false);
	document.activeElement.blur();
	expect(focusIsLost('.closing')).toBe(true);   // 在 body 上
});

test('下一个可聚焦控件:文档次序紧跟、跳过 aria-hidden 与禁用的;容器第一个', ()=>{
	document.body.innerHTML = '<div id="bar"><button>x</button></div><button disabled>d</button><div aria-hidden="true"><button>h</button></div><a href="#n" id="n">n</a>';
	expect(nextFocusableAfter(document.getElementById('bar')).id).toBe('n');
	expect(firstFocusableIn(document.getElementById('bar')).textContent).toBe('x');
	expect(hasLayoutBox(document.getElementById('n'))).toBe(true);   // jsdom 没有布局:一律当看得见
	expect(focusSoft(document.getElementById('n'))).toBe(true);
	expect(focusSoft(null)).toBe(false);
});
