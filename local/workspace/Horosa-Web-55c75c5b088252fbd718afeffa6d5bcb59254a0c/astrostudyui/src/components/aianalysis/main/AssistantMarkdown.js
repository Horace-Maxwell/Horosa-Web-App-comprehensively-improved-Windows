// AI 分析主页 · 助手消息的 Markdown 渲染小组件。
// 只被 components/aianalysis/AIAnalysisMain.js 引用。
import React from 'react';
import { closeStreamingInlineMd } from '../../../utils/reportMarkdownNormalize';
import { stripActionBlockForDisplay } from '../../../utils/aiAgent/textProtocol';
import { renderRichMarkdownToHtml as renderMarkdownToHtml } from '../../../utils/aiMarkdownRender';
import { linkDianjiCitations, linkDianjiCiteChips, requestOpenDianjiCite } from '../../../utils/dianjiCiteLinks';
import { getWorkspaceUi } from '../../../utils/aiTools/workspaceBridge';

// 回答里引过的典籍书名是链接:点了切到典籍页、落到引的那一段(其余点击照常)
function onCiteClick(e){
	const a = e.target && e.target.closest ? e.target.closest('[data-dianji-cite]') : null;
	if(!a){ return; }
	e.preventDefault();
	const ui = getWorkspaceUi() || {};
	const key = a.getAttribute('data-dianji-cite');
	// AI 分析页有右侧典籍抽屉:就地打开、不离开对话;没有时切到典籍页
	if(typeof ui.openDianjiPeek === 'function' && ui.openDianjiPeek(key)){ return; }
	requestOpenDianjiCite(key, typeof ui.navigate === 'function' ? (k)=>ui.navigate(k) : null);
}

// [流式渲染合帧·B] 单条助手正文的 markdown 渲染按 (content, streaming, hasTrace) 记忆化:消息列表任一状态变化
// (某条气泡流式中/审批 tick/trace 更新)不再让全部历史气泡逐条重解析 markdown——长会话下这是主线程被打满的乘数项。
// citeTitles:用户引过的典籍书名 [{ title, key }](流式中不加链接,写完再加)
// citeNos / fold:引文永久编号 → 引文,回答里的〔典N〕变成可点的芯片并逐字核对(见 utils/dianjiCiteLinks)
export const AssistantMarkdown = React.memo(function AssistantMarkdown({ content, streaming, hasTrace, className, citeTitles, citeNos, fold }){
	const html = React.useMemo(()=>{
		const out = renderMarkdownToHtml(streaming ? closeStreamingInlineMd(content) : (hasTrace ? stripActionBlockForDisplay(content) : content));
		return streaming ? out : linkDianjiCiteChips(linkDianjiCitations(out, citeTitles), content, citeNos, fold);
	}, [content, streaming, hasTrace, citeTitles, citeNos, fold]);
	// 书名链接的点击在原生层委托接(容器本身不是可点的控件;链接是 <a href>,键盘可聚焦、回车即触发 click)
	const ref = React.useRef(null);
	React.useEffect(()=>{
		const el = ref.current;
		if(!el){ return undefined; }
		el.addEventListener('click', onCiteClick);
		return ()=>el.removeEventListener('click', onCiteClick);
	}, []);
	return <div ref={ref} className={className} dangerouslySetInnerHTML={{ __html: html }} />;
});
