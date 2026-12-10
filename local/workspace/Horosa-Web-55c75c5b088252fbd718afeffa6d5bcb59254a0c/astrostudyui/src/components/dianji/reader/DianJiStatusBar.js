import React from 'react';

// 阅读器底边的状态栏:随时写明读到哪(卷 · 篇 · 第几段 · 原书第几页)、句读是谁加的、文字从哪来(来源与许可);
// 右头是本书笔记、本书起过的断语与本卷被引(一条引文算一处;有才出)—— 读 → 摘 → 证 走到哪一步一眼看见;点了把右栏切到那一页(断语在「笔记」页里)。不用 <footer>:不在文章 / 区段里的 footer 会成整页的「页脚」地标。只写字不抢眼:读到哪随滚动变,不做读屏播报(顶上「在哪」换卷时已念)。
// 句读来源按书的版式说(见 readingLayout.js):按原书行款还原的句读是机器初步加的;来源自带标点的照来源。

export default function DianJiStatusBar({ where, page, punct, source, notes, claims, cites, onNotes, onClaims, onCites }){
	return (
		<div className="dianji-statusbar" role="group" aria-label="读到哪与出处">
			{where ? <span className="dianji-statusbar-where horosa-script-keep" title={where}>{where}</span> : null}
			{page ? <span>{page}</span> : null}
			{punct ? <span title={punct.long}>{punct.short}</span> : null}
			{source ? <span className="dianji-statusbar-src" title={source}>{source}</span> : null}
			<span className="dianji-statusbar-r">
				{notes ? <button type="button" onClick={onNotes} title="右栏打开「笔记」">本书笔记 {notes}</button> : null}
				{claims ? <button type="button" onClick={onClaims} title="右栏打开「笔记」,看这本书起过的断语">本书断语 {claims}</button> : null}
				{cites ? <button type="button" onClick={onCites} title="右栏打开「引用」">本卷被引 {cites} 处</button> : null}
			</span>
		</div>
	);
}
