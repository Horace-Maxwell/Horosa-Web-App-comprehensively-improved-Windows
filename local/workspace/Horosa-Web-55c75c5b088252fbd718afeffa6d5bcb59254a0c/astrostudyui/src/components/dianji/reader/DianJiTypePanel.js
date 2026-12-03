import React from 'react';
import { UserTermList } from './DianJiEntityCard';
import { XQButton, XQSegmented, XQSlider, XQSwitch } from '../../xq-ui';
import { DIANJI_FONT_FAMILIES, DIANJI_READ_THEMES, DIANJI_TYPO_PRESETS, DIANJI_TYPO_RANGE, presetOf, charsPerLine, parseCssColor, contrastRatio } from '../../../utils/dianjiTypography';
import { DIANJI_CITE_FORMATS, DIANJI_CITE_FORMAT_LABELS } from '../../../utils/dianjiCiteFormat';
import { DIANJI_SCRIPT_VIEWS } from '../../../utils/dianjiScriptView';

// 「Aa」排版面板:预设(标准 / 舒适 / 大字 / 高对比)+ 字体、字号、行距、字距、版心、底色、正文字形、两端对齐 + 看清度实时检查,
// 以及页边段号、原书页码、朱批、出处写法。改了即时生效、软件记住。
// 看清度:量正文与夹注在当前底色上的实际对比度(WCAG 1.4.3 正文 ≥ 4.5:1)、夹注字号、每行字数(1.4.8 中日韩 ≤ 40 字),不达标给一键修正。
//
// 版面(同常见电子书阅读器的「主题与设置」/「Aa」面板):分三页 ——
//   外观:预设 · 字号 · 底色 · 字体 · 字形(最常调的,打开就是这一页);
//   版式:行距 · 字距 · 版心 · 两端对齐 · 夹注加深 + 看清度;
//   显示:页边段号 · 原书页码 · 朱批 · 人名标注 · 段旁「⋯」· 出处写法 · 我的词表。
// 每页在 1.0 缩放下一屏放得下,不在面板里滚;底色画成色块、字体用各自的字形写出来(看得到再选,不靠记字名)。

// 从页面上量:正文段、夹注各取一个,背景沿祖先找第一个不透明的
function measure(root){
	if(!root || typeof window === 'undefined' || !window.getComputedStyle){ return null; }
	const body = root.querySelector('.dianji-b-p') || root.querySelector('.dianji-p-body');
	const note = root.querySelector('.dianji-note-inline') || root.querySelector('.dianji-b-n');
	const bgOf = (el)=>{
		let n = el;
		while(n && n.nodeType === 1){
			const c = parseCssColor(window.getComputedStyle(n).backgroundColor);
			if(c && c.a > 0.95){ return c; }
			n = n.parentElement;
		}
		return { r: 255, g: 255, b: 255, a: 1 };
	};
	const one = (el)=>{
		if(!el){ return null; }
		const cs = window.getComputedStyle(el);
		const r = contrastRatio(parseCssColor(cs.color), bgOf(el));
		return { ratio: r ? Math.round(r * 10) / 10 : null, px: Math.round(parseFloat(cs.fontSize) || 0) };
	};
	return { body: one(body), note: one(note) };
}

const SLIDER_LABEL = { fontPx: '字号', lineHeight: '行距', letterSpacing: '字距', measure: '版心宽' };
export const DIANJI_TYPE_TABS = Object.freeze([
	{ key: 'look', label: '外观' },
	{ key: 'layout', label: '版式' },
	{ key: 'show', label: '显示' },
]);
// 预设卡片上的一句话(写清这一档改了什么,不用点了才知道)
const PRESET_NOTE = { standard: '17 px', comfort: '19 px · 宽行', large: '24 px', contrast: '黑白底' };   // 与字号滑杆同一单位(「号」在中文排版里另有字号制的意思)
// 字体卡片的全名(常量里的短名留给别处)
const fontName = (f)=>(f.label.length === 1 ? `${f.label}体` : f.label);
// 上次看的是哪一页:同一次运行里再打开「Aa」回到这一页(主流阅读器的 Aa 面板也记着上次的分页)
let lastTab = 'look';
let panelSeq = 0;   // 每个面板一组不撞名的 id(分页条与分页互指、单选组同名)

// 一组带名字的设置:组名给看得见的人,控件自己带读屏名(分段 = radiogroup 的名、滑块 = 柄的名),不再套一层同名的 group(读屏会念两遍)
function Field({ label, extra, children }){
	return (
		<div className="dianji-type-field">
			<div className="dianji-type-fieldhead"><span className="dianji-type-label" aria-hidden="true">{label}</span>{extra ? <span className="dianji-type-extra">{extra}</span> : null}</div>
			{children}
		</div>
	);
}
// 开关一行:左字右钮,整行可点
function SwitchRow({ label, checked, onChange, ariaLabel }){
	return <label className="dianji-type-switch"><span>{label}</span><XQSwitch size="small" checked={checked} onChange={(v)=>onChange(!!v)} aria-label={ariaLabel || label} /></label>;
}
// 卡片式单选(WAI-ARIA APG Radio Group:role=radio 的按钮,一组一个 Tab 停顿 —— 停在选中的那张;方向键换项并即时生效,Home / End 到头尾)
function Cards({ label, value, options, onChange, className = '', disabled }){
	const boxRef = React.useRef(null);
	const at = options.findIndex((o)=>o.value === value);
	const stop = at >= 0 ? at : 0;   // 一个都没选中(如一键档是「自定义」):停在第一张
	const onKey = (e)=>{
		const btns = boxRef.current ? [...boxRef.current.querySelectorAll('[role="radio"]')] : [];
		const n = btns.length;
		if(!n){ return; }
		const cur = Math.max(0, btns.indexOf(document.activeElement));
		let nx = -1;
		if(e.key === 'ArrowRight' || e.key === 'ArrowDown'){ nx = (cur + 1) % n; }
		else if(e.key === 'ArrowLeft' || e.key === 'ArrowUp'){ nx = (cur - 1 + n) % n; }
		else if(e.key === 'Home'){ nx = 0; }
		else if(e.key === 'End'){ nx = n - 1; }
		if(nx < 0){ return; }
		e.preventDefault();
		onChange(options[nx].value);
		btns[nx].focus();
	};
	return (
		<div className={`dianji-type-cards ${className}`.trim()} role="radiogroup" aria-label={label} ref={boxRef} onKeyDown={disabled ? undefined : onKey}>
			{options.map((o, i)=>(
				<button key={o.value} type="button" role="radio" aria-checked={o.value === value} tabIndex={i === stop ? 0 : -1} disabled={disabled} className={`dianji-type-card${o.value === value ? ' is-on' : ''}${o.cls ? ` ${o.cls}` : ''}`} title={o.title || undefined} aria-label={o.aria || undefined} onClick={()=>onChange(o.value)}>
					<span className="dianji-type-cardbox">
						<span className="dianji-type-cardface" style={o.faceStyle} aria-hidden={o.name ? 'true' : undefined}>{o.face}</span>
						{o.name ? <span className="dianji-type-cardname">{o.name}</span> : null}
						{o.note ? <span className="dianji-type-cardnote">{o.note}</span> : null}
					</span>
				</button>
			))}
		</div>
	);
}

// readingLayer:当前看的是阅读层(底本层照原书版式与字形、影印本是页图 —— 字形一项在那里不起作用,置灰并说明)
export default function DianJiTypePanel({ typo, onPrefs, getRoot, mine, showParaNo, showPages, zhupi, citeFormat, entities = true, userTerms = [], paraActs = 'hover', readingLayer = true, onManageTerms }){
	const [m, setM] = React.useState(null);
	const [tab, setTabState] = React.useState(()=>(DIANJI_TYPE_TABS.some((t)=>t.key === lastTab) ? lastTab : 'look'));
	const setTab = (k)=>{ lastTab = k; setTabState(k); };
	const tabsRef = React.useRef(null);
	const uid = React.useRef(null);
	if(!uid.current){ panelSeq += 1; uid.current = `dj-type-${panelSeq}`; }
	const id = uid.current;
	// 设置变了、面板开着:隔一帧量一次(等样式生效)
	React.useEffect(()=>{
		const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(()=>setM(measure(getRoot && getRoot()))) : 0;
		return ()=>{ if(raf){ cancelAnimationFrame(raf); } };
	}, [typo, getRoot]);
	// 分页条:左右键换页并即时显示(WAI-ARIA APG Tabs,自动激活),Home / End 到头尾
	const onTabKey = (e)=>{
		const keys = DIANJI_TYPE_TABS.map((t)=>t.key);
		const at = keys.indexOf(tab);
		let nx = -1;
		if(e.key === 'ArrowRight'){ nx = (at + 1) % keys.length; }
		else if(e.key === 'ArrowLeft'){ nx = (at - 1 + keys.length) % keys.length; }
		else if(e.key === 'Home'){ nx = 0; }
		else if(e.key === 'End'){ nx = keys.length - 1; }
		if(nx < 0){ return; }
		e.preventDefault();
		setTab(keys[nx]);
		const b = tabsRef.current && tabsRef.current.querySelectorAll('[role="tab"]')[nx];
		if(b){ b.focus(); }
	};
	const preset = presetOf(typo);
	const cpl = charsPerLine(typo);
	const vertical = readingLayer && typo.writing === 'v';
	const ok = (r)=>r !== null && r !== undefined && r >= 4.5;
	const [fMin, fMax] = DIANJI_TYPO_RANGE.fontPx;
	const slider = (key, fmt)=>{
		const [min, max, step] = DIANJI_TYPO_RANGE[key];
		// 读屏念中文名与带单位的值(WCAG 2.2 SC 2.5.3 名称含可见标签、SC 4.1.2 名称角色值)
		return <XQSlider className="dianji-type-slider" min={min} max={max} step={step} value={typo[key]} onChange={(v)=>onPrefs({ [key]: v })} tooltip={{ formatter: fmt }} ariaLabelForHandle={SLIDER_LABEL[key]} ariaValueTextFormatterForHandle={fmt} />;
	};
	const sliderField = (key, label, valueText, fmt)=>(
		<Field label={label} extra={<b className="dianji-type-value">{valueText}</b>}>{slider(key, fmt)}</Field>
	);

	const look = (
		<>
			<Field label="预设" extra={preset === 'custom' ? <span className="dianji-type-hint">现在是自定义</span> : null}>
				<Cards label="预设" className="is-preset" value={preset === 'custom' ? '' : preset}
					options={DIANJI_TYPO_PRESETS.map((p)=>({ value: p.value, face: p.label, note: PRESET_NOTE[p.value] }))}
					onChange={(v)=>{ const p = DIANJI_TYPO_PRESETS.find((x)=>x.value === v); if(p){ onPrefs({ ...p.set }); } }} />
			</Field>
			<Field label="字号" extra={<b className="dianji-type-value">{typo.fontPx} px</b>}>
				<div className="dianji-type-fontsize">
					<button type="button" className="dianji-type-step is-small" disabled={typo.fontPx <= fMin} onClick={()=>onPrefs({ fontPx: Math.max(fMin, typo.fontPx - 1) })} aria-label="字小一号" title="字小一号">字</button>
					{slider('fontPx', (v)=>`${v} px`)}
					<button type="button" className="dianji-type-step is-large" disabled={typo.fontPx >= fMax} onClick={()=>onPrefs({ fontPx: Math.min(fMax, typo.fontPx + 1) })} aria-label="字大一号" title="字大一号">字</button>
				</div>
			</Field>
			<Field label="底色">
				<Cards label="底色" className="is-swatch" value={typo.readTheme}
					options={DIANJI_READ_THEMES.map((t)=>({ value: t.value, face: t.value === 'auto' ? '' : '文', name: t.label, cls: `is-sw-${t.value}`, title: t.value === 'auto' ? '跟随界面的亮 / 暗' : undefined }))}
					onChange={(v)=>onPrefs({ readTheme: v })} />
			</Field>
			<Field label="字体">
				<Cards label="字体" className="is-font" value={typo.fontFamily}
					options={DIANJI_FONT_FAMILIES.map((f)=>({ value: f.value, face: '永', faceStyle: { fontFamily: f.css }, name: fontName(f) }))}
					onChange={(v)=>onPrefs({ fontFamily: v })} />
			</Field>
			<Field label="字形">
				<XQSegmented className="dianji-type-seg" name={`${id}-script`} aria-label="字形" value={typo.scriptView || 'orig'} disabled={!readingLayer} options={DIANJI_SCRIPT_VIEWS.map((v)=>({ value: v.value, label: v.label }))} onChange={(e)=>onPrefs({ scriptView: e.target.value })} />
				{readingLayer && typo.scriptView && typo.scriptView !== 'orig' ? <p className="dianji-type-hint">只换屏上显示的字形;检索、划线批注、引用与出处、发给 AI 一律用原文</p> : null}
				{!readingLayer ? <p className="dianji-type-hint">字形只对阅读层生效:底本层照原书版式与字形,影印本是原书页图</p> : null}
			</Field>
		</>
	);

	const layout = (
		<>
			{sliderField('lineHeight', '行距', `${typo.lineHeight.toFixed(2)} 倍`, (v)=>`${v} 倍`)}
			{sliderField('letterSpacing', '字距', `${typo.letterSpacing.toFixed(2)} 字`, (v)=>`${v} 字`)}
			{sliderField('measure', vertical ? '列高' : '版心', `${typo.measure} 字宽`, (v)=>`${v} 字宽`)}
			<div className="dianji-type-switches">
				<SwitchRow label="两端对齐" checked={typo.justify} onChange={(v)=>onPrefs({ justify: v })} />
				<SwitchRow label="夹注加深(与正文同色)" ariaLabel="夹注加深" checked={typo.noteBoost} onChange={(v)=>onPrefs({ noteBoost: v })} />
			</div>
			<div className="dianji-type-check" role="status" aria-live="polite">
				<div className="dianji-type-checkhead" title="依据:WCAG 2.2 无障碍规范 SC 1.4.3(正文对比 ≥ 4.5 : 1,AA 级)与 SC 1.4.8(每行不超过 40 个中日韩字、行距至少 1.5 倍,AAA 级,建议性)">看清度</div>
				{m && m.body && m.body.ratio ? <div className="dianji-type-checkrow"><span>正文对比</span><b className={ok(m.body.ratio) ? 'is-ok' : 'is-bad'}>{m.body.ratio} : 1 {ok(m.body.ratio) ? '✓' : '✗'}</b></div> : <div className="dianji-type-hint">打开一卷正文后显示</div>}
				{m && m.note && m.note.ratio ? (
					<div className="dianji-type-checkrow"><span>夹注对比</span><b className={ok(m.note.ratio) ? 'is-ok' : 'is-bad'}>{m.note.ratio} : 1 {ok(m.note.ratio) ? '✓' : '✗'}</b>
						{!ok(m.note.ratio) && !typo.noteBoost ? <XQButton size="small" type="link" onClick={()=>onPrefs({ noteBoost: true })}>夹注加深</XQButton> : null}
					</div>
				) : null}
				{m && m.note && m.note.px ? (
					<div className="dianji-type-checkrow"><span>夹注字号</span><b className={m.note.px >= 12 ? 'is-ok' : 'is-warn'}>{m.note.px} px {m.note.px >= 12 ? '✓' : '✗'}</b>{m.note.px < 12 ? <XQButton size="small" type="link" onClick={()=>onPrefs({ fontPx: Math.min(fMax, typo.fontPx + 2) })}>字大一点</XQButton> : null}</div>
				) : null}
				<div className="dianji-type-checkrow"><span>{vertical ? '实际每列' : '实际每行'}</span><b className={cpl <= 40 ? 'is-ok' : 'is-warn'}>{cpl} 字 {cpl <= 40 ? '✓' : '✗'}</b>{cpl > 40 ? <XQButton size="small" type="link" onClick={()=>onPrefs({ measure: 36 })}>{vertical ? '缩短列高' : '收窄版心'}</XQButton> : null}</div>
				<p className="dianji-type-hint">字与底色反差够大、一行不超过 40 字、行距至少 1.5 倍就看得清;没达到的一项旁边有一键修正。</p>
			</div>
		</>
	);

	const show = (
		<>
			<div className="dianji-type-switches">
				<SwitchRow label="页边段号" checked={showParaNo} onChange={(v)=>onPrefs({ showParaNo: v })} />
				{!mine ? <SwitchRow label="原书页码" checked={showPages} onChange={(v)=>onPrefs({ showPages: v })} /> : null}
				<SwitchRow label="批注以朱批写在旁边" checked={zhupi} onChange={(v)=>onPrefs({ zhupi: v })} />
				<SwitchRow label="标出人名 / 书名 / 术语" ariaLabel="标出人名、书名、术语" checked={entities} onChange={(v)=>onPrefs({ entities: v })} />
			</div>
			<Field label="段旁「⋯」按钮">
				<XQSegmented className="dianji-type-seg" name={`${id}-para-acts`} aria-label="段旁操作「⋯」" value={paraActs} options={[{ value: 'hover', label: '停到段上才显示' }, { value: 'always', label: '一直显示' }]} onChange={(e)=>onPrefs({ paraActs: e.target.value })} />
			</Field>
			<Field label="复制出处的写法">
				<XQSegmented className="dianji-type-seg" name={`${id}-cite-format`} aria-label="复制出处写法" value={citeFormat} options={DIANJI_CITE_FORMATS.map((k)=>({ value: k, label: DIANJI_CITE_FORMAT_LABELS[k] }))} onChange={(e)=>onPrefs({ citeFormat: e.target.value })} />
			</Field>
			{onManageTerms ? (
				<div className="dianji-type-switches"><div className="dianji-type-switch is-action"><span>我的词表 <b className="dianji-type-value">{userTerms.length}</b> 条</span><XQButton size="small" onClick={onManageTerms}>管理…</XQButton></div></div>
			) : <details className="dianji-termlist-box"><summary>我的词表 {userTerms.length} 条</summary><UserTermList terms={userTerms} /></details>}
		</>
	);

	const pages = { look, layout, show };
	return (
		<div className="dianji-type-panel">
			<div className="dianji-type-tabs" role="tablist" aria-label="排版与显示的分页" ref={tabsRef} onKeyDown={onTabKey}>
				{DIANJI_TYPE_TABS.map((t)=>(
					<button key={t.key} type="button" role="tab" id={`${id}-tab-${t.key}`} aria-selected={tab === t.key} aria-controls={`${id}-page-${t.key}`} tabIndex={tab === t.key ? 0 : -1} className={tab === t.key ? 'is-on' : ''} onClick={()=>setTab(t.key)}>{t.label}</button>
				))}
			</div>
			{/* 三页叠在同一格里(不在看的那两页 visibility:hidden —— 不占焦点、读屏不念,但撑住高度):换页时面板高度不跳 */}
			<div className="dianji-type-pages">
				{DIANJI_TYPE_TABS.map((t)=>(
					<div key={t.key} className={`dianji-type-page${tab === t.key ? ' is-on' : ''}`} role="tabpanel" id={`${id}-page-${t.key}`} aria-labelledby={`${id}-tab-${t.key}`} aria-hidden={tab === t.key ? undefined : 'true'} data-page={t.key}>
						{pages[t.key]}
					</div>
				))}
			</div>
		</div>
	);
}
