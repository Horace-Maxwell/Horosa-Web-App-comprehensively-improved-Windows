// 全站提示读屏念得到:提示挂在常驻的 role="status" 容器里(容器先在、后加提示)
import { message } from 'antd';
import { installAccessibleToasts, __toastHostForTests } from '../accessibleToasts';

test('🔴 提示进常驻播报区;装两次只有一个容器', async ()=>{
	const h = installAccessibleToasts();
	expect(installAccessibleToasts()).toBe(h);
	expect(document.querySelectorAll('.horosa-toast-live').length).toBe(1);
	expect([h.getAttribute('role'), h.getAttribute('aria-live')]).toEqual(['status', 'polite']);
	message.success('已保存');
	await new Promise((r)=>setTimeout(r, 50));
	expect(__toastHostForTests().textContent).toContain('已保存');
	message.destroy();
});

test('通知卡关闭钮:读屏名「关闭」;焦点在关闭钮上按回车 / 空格就关(此前只有鼠标点得掉)', async ()=>{
	const { notification } = require('antd');
	installAccessibleToasts();
	const fire = (el, key)=>el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
	for(const key of ['Enter', ' ']){
		notification.info({ message: `提醒 ${key}`, description: '说明', duration: 0 });
		await new Promise((r)=>setTimeout(r, 50));
		const close = document.querySelector('.ant-notification-notice-close');
		expect(close).toBeTruthy();
		expect(close.querySelector('[aria-label]').getAttribute('aria-label')).toBe('关闭');
		expect([close.getAttribute('role'), close.getAttribute('aria-label')]).toEqual(['button', '关闭']);   // 读屏当它是按钮
		// 焦点从页面上一个按钮 Tab 进关闭钮,键盘关掉后交回那个按钮(不落到 body)
		const before = document.createElement('button'); before.textContent = '页面上的按钮'; document.body.appendChild(before);
		before.focus();
		close.focus();
		close.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: before }));
		fire(close, key);
		expect(document.activeElement).toBe(before);
		before.remove();
		await new Promise((r)=>setTimeout(r, 400));
		expect(`${key}:${document.querySelectorAll('.ant-notification-notice').length}`).toBe(`${key}:0`);
	}
	notification.destroy();
});

test('🔴 进卡前焦点每回重记:这回从 body 进来的(来处为空),键盘关掉后不跳回上一回的旧控件', async ()=>{
	const { notification } = require('antd');
	installAccessibleToasts();
	const old = document.createElement('button'); old.textContent = '上一回的按钮'; document.body.appendChild(old);
	notification.info({ message: '第一张', duration: 0 });
	await new Promise((r)=>setTimeout(r, 50));
	let close = document.querySelector('.ant-notification-notice-close');
	old.focus();
	close.focus();
	close.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: old }));   // 第一回从 old 进来(记下 old)
	notification.destroy();   // 这一张被鼠标关掉 / 自动消失,没走键盘关
	await new Promise((r)=>setTimeout(r, 50));
	notification.info({ message: '第二张', duration: 0 });
	await new Promise((r)=>setTimeout(r, 50));
	close = document.querySelector('.ant-notification-notice-close');
	close.focus();
	close.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: null }));   // 这回从 body 进来
	close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
	expect(document.activeElement).not.toBe(old);
	old.remove();
	notification.destroy();
});
