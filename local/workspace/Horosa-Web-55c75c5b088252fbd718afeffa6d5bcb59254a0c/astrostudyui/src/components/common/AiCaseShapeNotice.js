import React from 'react';
import { SystemNotice, SystemNoticeButton, SystemNoticeLive } from './SystemNotice';
import { AI_CASE_SHAPE_NOTICE_EVENT } from '../../utils/aiCaseShapeNoticeEvent';

// 开机自动整理了早先由 AI 建的事盘之后的提示(不限时、用户自己关:带找回指引的提示不该限时,WCAG 2.2 SC 2.2.1)。
// 走站内系统提示条宿主:位置在页头下方、不压页头与弹窗;读屏经常驻状态区礼貌播报(不打断);
// 两个真按钮(键盘可达):「打开事盘列表」直达要找的那几条,「知道了」关掉。onOpenList 由宿主页给(打开事盘列表抽屉)
// 「知道了」关掉后焦点去向由提示条按钮统一件负责(键盘按的才交给下一个控件,见 SystemNoticeButton)

export default function AiCaseShapeNotice({ onOpenList }){
	const [notice, setNotice] = React.useState(null);
	const dismiss = ()=>setNotice(null);
	React.useEffect(()=>{
		const on = (e)=>{ const d = e && e.detail; if(d && d.message){ setNotice({ message: `${d.message}`, description: `${d.description || ''}` }); } };
		window.addEventListener(AI_CASE_SHAPE_NOTICE_EVENT, on);
		return ()=>window.removeEventListener(AI_CASE_SHAPE_NOTICE_EVENT, on);
	}, []);
	const text = notice ? `${notice.message}${notice.description ? `：${notice.description}` : ''}` : '';
	// 播报走常驻状态区(一直挂着、有提示才填字);看得见的提示条本身不带播报角色,免得念两遍
	return (
		<>
			<SystemNoticeLive text={text} />
			{notice ? (
				<SystemNotice tone="info" layer="under" live={false}>
					<span data-ai-case-shape-notice="1"><b>{notice.message}</b>{notice.description ? `：${notice.description}` : ''}</span>
					{typeof onOpenList === 'function' ? <SystemNoticeButton onClick={()=>onOpenList()}>打开事盘列表</SystemNoticeButton> : null}
					<SystemNoticeButton onClick={dismiss}>知道了</SystemNoticeButton>
				</SystemNotice>
			) : null}
		</>
	);
}
