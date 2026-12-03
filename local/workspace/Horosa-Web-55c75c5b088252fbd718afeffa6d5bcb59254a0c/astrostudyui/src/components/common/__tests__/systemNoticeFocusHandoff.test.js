// 提示条按钮统一件:按下后这颗按钮随之消失(「知道了」/ 处理完就收起),焦点交给 Tab 次序里紧跟这条提示的下一个控件;
// 鼠标点的不挪焦点(WebKit 里点按钮不给焦点,挪了还会带着滚动)、按钮还在的不动、处理函数自己把焦点交到别处的不抢
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { SystemNoticeHost, SystemNotice, SystemNoticeButton } from '../SystemNotice';

const flush = async (ms = 10)=>{ await act(async ()=>{ await new Promise((r)=>setTimeout(r, ms)); }); };
let host;
let after;
beforeEach(()=>{
	host = document.createElement('div'); document.body.appendChild(host);
	after = document.createElement('button'); after.textContent = '正文第一个按钮'; document.body.appendChild(after);
});
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); after.remove(); });

function Bar({ onOther }){
	const [open, setOpen] = React.useState(true);
	return (
		<SystemNoticeHost>
			{open ? (
				<SystemNotice tone="info">
					<span>说明</span>
					<SystemNoticeButton id="keep" onClick={()=>{ if(onOther){ onOther(); } }}>打开列表</SystemNoticeButton>
					<SystemNoticeButton id="dismiss" onClick={()=>setOpen(false)}>知道了</SystemNoticeButton>
				</SystemNotice>
			) : null}
		</SystemNoticeHost>
	);
}

test('🔴 键盘按「知道了」:条收起后焦点交给紧跟提示条的下一个控件', async ()=>{
	act(()=>{ ReactDOM.render(<Bar />, host); });
	const b = host.querySelector('#dismiss');
	b.focus();
	act(()=>{ b.click(); });
	await flush();
	expect(host.querySelector('#dismiss')).toBe(null);
	expect(document.activeElement).toBe(after);
});

test('🔴 鼠标点「知道了」(WebKit 里点按钮不给焦点,焦点在 body):不挪焦点、不把页面滚到正文第一个控件', async ()=>{
	act(()=>{ ReactDOM.render(<Bar />, host); });
	if(document.activeElement && document.activeElement !== document.body){ document.activeElement.blur(); }
	act(()=>{ host.querySelector('#dismiss').click(); });
	await flush();
	expect(document.activeElement).toBe(document.body);
});

test('按钮还在(打开列表不收提示):焦点不动;处理函数自己把焦点交到别处:不抢', async ()=>{
	const elsewhere = document.createElement('button'); document.body.appendChild(elsewhere);
	act(()=>{ ReactDOM.render(<Bar onOther={()=>elsewhere.focus()} />, host); });
	const k = host.querySelector('#keep');
	k.focus();
	act(()=>{ k.click(); });
	await flush();
	expect(document.activeElement).toBe(elsewhere);
	elsewhere.remove();
});
