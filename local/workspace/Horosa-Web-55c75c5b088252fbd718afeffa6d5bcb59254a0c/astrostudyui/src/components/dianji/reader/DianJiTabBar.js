import React from 'react';

// 一排分页签(WAI-ARIA APG Tabs:左右键换页并即时显示,Home / End 到头尾;只有选中的那个进 Tab 序)。
// 典籍里两处共用:阅读器右栏的五页(实体 · 笔记 · 引用 · 书内检索 · 本书)与「Aa」排版与显示的三页。
// 方向键在这里处理掉(preventDefault):阅读器的全局快捷键见到已处理的键就不再拿去翻卷。
// tabs:[{ key, label, count?, title? }];count 是这一页里有几条(0 不显示,过 99 写 99+)。
// 条数给读屏:数字本身不念(「实体3」),另写「,3 条」(看不见、读得到;分页条也用在浮层面板里,不靠阅读器作用域里的类)
const SR_ONLY = { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0 };

export default function DianJiTabBar({ tabs, value, onChange, idBase, ariaLabel, className = '' }){
	const ref = React.useRef(null);
	const onKey = (e)=>{
		const keys = tabs.map((t)=>t.key);
		const at = keys.indexOf(value);
		let nx = -1;
		if(e.key === 'ArrowRight'){ nx = (at + 1) % keys.length; }
		else if(e.key === 'ArrowLeft'){ nx = (at - 1 + keys.length) % keys.length; }
		else if(e.key === 'Home'){ nx = 0; }
		else if(e.key === 'End'){ nx = keys.length - 1; }
		if(nx < 0){ return; }
		e.preventDefault();
		onChange(keys[nx]);
		const b = ref.current && ref.current.querySelectorAll('[role="tab"]')[nx];
		if(b){ b.focus(); }
	};
	return (
		<div className={className} role="tablist" aria-label={ariaLabel} ref={ref} onKeyDown={onKey}>
			{tabs.map((t)=>(
				<button key={t.key} type="button" role="tab" id={`${idBase}-tab-${t.key}`} aria-selected={value === t.key} aria-controls={value === t.key ? `${idBase}-page-${t.key}` : undefined}
					tabIndex={value === t.key ? 0 : -1} className={value === t.key ? 'is-on' : ''} onClick={()=>onChange(t.key)} title={t.title || undefined}>
					{t.label}{t.count ? <React.Fragment><i className="dianji-tab-n" aria-hidden="true">{t.count > 99 ? '99+' : t.count}</i><span style={SR_ONLY}>,{t.count} 条</span></React.Fragment> : null}
				</button>
			))}
		</div>
	);
}
