// 焦点交回的公用判据与动作(弹窗 / 抽屉 / 确认气泡 / 提示条关掉之后,焦点交给谁)。
// 依据:WCAG 2.2 SC 2.4.3 焦点次序;WAI-ARIA APG 对话框模式 —— 关掉时焦点回到打开它的控件,那个控件没了就交给合乎逻辑的下一处。
// 真 WebKit 与 jsdom 的差别(实测):WebKit 聚焦不了看不见的元素(已收起的菜单项、display:none 里的按钮),焦点留在原处或落到 body;
// jsdom 照样聚焦、而且没有布局(getClientRects 恒为空)。所以「看不看得见」只在有布局的环境里判,jsdom 里一律当看得见 ——
// 这一条只在这里判一次,各处不再各自认环境。

const HAS_LAYOUT = typeof navigator === 'undefined' || !/jsdom/i.test(navigator.userAgent || '');

// 有布局盒(看得见、聚焦得上)。没有布局的环境(jsdom)恒为真
export function hasLayoutBox(el){
	if(!el){ return false; }
	if(!HAS_LAYOUT || typeof el.getClientRects !== 'function'){ return true; }
	return el.getClientRects().length > 0;
}

// Tab 停得上的控件(粗筛;再按 hasLayoutBox 与 aria-hidden 细筛)
export const FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function usable(x){
	return !(x.closest && x.closest('[aria-hidden="true"]')) && hasLayoutBox(x);
}

// 文档次序里紧跟 el(不含 el 里面)的下一个可聚焦控件 —— 就是按 Tab 本来会到的那一个
export function nextFocusableAfter(el, root){
	if(!el || typeof document === 'undefined'){ return null; }
	const list = Array.from((root || document).querySelectorAll(FOCUSABLE_SELECTOR));
	return list.find((x)=>!el.contains(x) && (el.compareDocumentPosition(x) & 4) && usable(x)) || null;
}

// 容器里全部可聚焦控件(文档次序)/ 第一个
export function focusablesIn(root){
	if(!root || !root.querySelectorAll){ return []; }
	return Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR)).filter(usable);
}
export function firstFocusableIn(root){
	return focusablesIn(root)[0] || null;
}

// 焦点丢了:在 body / 根上,或停在看不见的元素上(WebKit 随后会把它丢到 body)。
// gone:另算「丢了」的范围(正在收起的那个弹窗壳 / 已收起的下拉等)——给元素或选择器;只认这一个范围,别的弹窗里的焦点不算丢
export function focusIsLost(gone){
	if(typeof document === 'undefined'){ return false; }
	const a = document.activeElement;
	if(!a || a === document.body || a === document.documentElement){ return true; }
	if(gone){
		if(typeof gone === 'string'){ if(a.closest && a.closest(gone)){ return true; } }
		else if(gone.contains && gone.contains(a)){ return true; }
	}
	return !hasLayoutBox(a);
}

// 程序聚焦:不带滚动(鼠标操作里程序聚焦不显示焦点环,:focus-visible 只对键盘亮)
export function focusSoft(el){
	if(!el || typeof el.focus !== 'function'){ return false; }
	try{ el.focus({ preventScroll: true }); }catch(e){ el.focus(); }
	return typeof document === 'undefined' || document.activeElement === el;
}
