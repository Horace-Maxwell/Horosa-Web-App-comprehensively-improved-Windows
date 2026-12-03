// 底栏「当前盘 ▾」打开的列表抽屉关上后,焦点接回底栏按钮 —— 但列表里点「编辑 / 新增」时是先关列表、再开编辑抽屉,
// 那时焦点已经在新开的抽屉里,不能把它抢回底栏(键盘用户按 Tab 会走到抽屉后面的页面上)
import { dockListFocusShouldReturn } from '../QuickDockBar';

afterEach(()=>{ document.body.innerHTML = ''; });

const drawer = (open)=>{
	const d = document.createElement('div');
	d.className = `ant-drawer ant-drawer-right${open ? ' ant-drawer-open' : ''}`;
	const b = document.createElement('button');
	b.textContent = '保存';
	d.appendChild(b);
	document.body.appendChild(d);
	return b;
};

test('焦点落在 body:接回', ()=>{
	document.body.focus();
	expect(dockListFocusShouldReturn()).toBe(true);
});
test('焦点还停在关上的列表抽屉里:接回', ()=>{
	const b = drawer(false);
	b.focus();
	expect(document.activeElement).toBe(b);
	expect(dockListFocusShouldReturn()).toBe(true);
});
test('另一个抽屉开着(编辑 / 新增):焦点归它,不接', ()=>{
	drawer(false);
	const b = drawer(true);
	b.focus();
	expect(dockListFocusShouldReturn()).toBe(false);
	document.body.focus();
	expect(dockListFocusShouldReturn()).toBe(false);
});
