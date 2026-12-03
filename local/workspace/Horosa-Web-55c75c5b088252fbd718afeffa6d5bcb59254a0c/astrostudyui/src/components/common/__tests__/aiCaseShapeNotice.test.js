// 开机自动整理 AI 事盘后的提示条:走系统提示条宿主(页头下方、不压页头),信息语气 role=status;
// 「打开事盘列表」「知道了」是真按钮(键盘可达、回车即触发);不限时,只有用户点「知道了」才关。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import AiCaseShapeNotice from '../AiCaseShapeNotice';
import { SystemNoticeHost } from '../SystemNotice';
import { AI_CASE_SHAPE_NOTICE_EVENT } from '../../../utils/aiCaseShapeNoticeEvent';
import { legacyAiCaseMigrationNotice } from '../../../utils/aiCaseShapeMigration';

let host;
beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); });

test('收到整理事件 → 宿主里出一条提示,写明是哪几条与历史版本只留 10 版;播报走常驻状态区(先在后填);两个按钮都是 button', async ()=>{
	const opened = [];
	act(()=>{ ReactDOM.render(<SystemNoticeHost><AiCaseShapeNotice onOpenList={()=>opened.push(1)} /></SystemNoticeHost>, host); });
	expect(host.querySelector('[data-ai-case-shape-notice]')).toBe(null);
	const live = host.querySelector('.horosa-sr-only[role="status"]');
	expect(live && live.textContent).toBe('');   // 没提示时状态区也在(空)
	const n = legacyAiCaseMigrationNotice({ migrated: 4, names: ['甲', '乙', '丙', '丁'] });
	act(()=>{ window.dispatchEvent(new CustomEvent(AI_CASE_SHAPE_NOTICE_EVENT, { detail: n })); });
	const want = `${n.message}：「甲」「乙」「丙」等，现在在技法页打开，与 AI 分析读到的是同一张盘。整理前的样子留在各条的「历史版本」里（标「自动整理前」；历史版本每条只留最近 10 版）。`;
	expect(host.querySelector('.horosa-sr-only[role="status"]')).toBe(live);   // 同一个状态区,填入这句
	expect(live.textContent).toBe(want);
	const bar = host.querySelector('.horosa-notice-bar');
	expect(bar && bar.getAttribute('role')).toBe(null);   // 看得见的条不再带播报角色(免得念两遍)
	expect(host.querySelector('[data-ai-case-shape-notice]').textContent).toBe(want);
	expect((want.match(/：/g) || []).length).toBe(1);   // 一句话里只一个冒号
	const buttons = Array.from(host.querySelectorAll('button'));
	expect(buttons.map((b)=>`${b.getAttribute('type')}:${b.textContent}`)).toEqual(['button:打开事盘列表', 'button:知道了']);
	act(()=>{ buttons[0].click(); });
	expect(opened.length).toBe(1);
	expect(host.querySelector('[data-ai-case-shape-notice]')).toBeTruthy();   // 打开列表不关提示(还要照着找)
	const after = document.createElement('button'); after.textContent = '正文里的第一个按钮'; document.body.appendChild(after);
	buttons[1].focus();
	act(()=>{ buttons[1].click(); });
	expect(host.querySelector('[data-ai-case-shape-notice]')).toBe(null);
	await new Promise((r)=>setTimeout(r, 10));
	expect(document.activeElement).toBe(after);   // 关掉后焦点交给 Tab 次序里的下一个控件,不落到 body
	after.remove();
});
