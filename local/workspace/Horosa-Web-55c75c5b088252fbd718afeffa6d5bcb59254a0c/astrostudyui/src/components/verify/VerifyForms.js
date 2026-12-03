import React from 'react';
import { Popover } from 'antd';
import { XQButton, XQInput, XQSelect, XQSegmented, XQInputNumber } from '../xq-ui';
import XQIcon from '../xq-icons';
import { techniqueSpec, SAMPLE_PRESETS, CASE_FIELDS, COMMON_EVENT_TYPES, ALL_EVENT_TYPES, eventTypeLabel, eventTypeHits } from '../../utils/verify/claimDraft';
import { predKind, predPhrase, wordsOf, wordsToRegex, wordsOfRegex } from '../../utils/verify/claimText';
import { pointerLocalRatio } from '../../utils/zoomDomain';
import { myChartFieldCatalog, casesFromMyCharts, EVENT_PREFIX } from '../../utils/verify/myCharts';

// 条件 / 样本浮层里的下拉与输入框同一宽度(与「从哪看」分段控件差不多宽):一列控件右缘对齐,不参差
const CTL_W = 268;

// 「验证」页一句话命题里的词块与它们的编辑框。

const PRED_SOURCES = [{ value: 'technique', label: '盘面文字' }, { value: 'event', label: '生平事件' }, { value: 'field', label: '资料' }];
// 事件下拉:先常见的几十种,再「其余类型」(常见表已列的不重复列)
const EVENT_OPTIONS = (()=>{
	const common = new Set(COMMON_EVENT_TYPES.map((t)=>t.value));
	return [{ label: '常见', options: COMMON_EVENT_TYPES.map((t)=>({ value: t.value, label: t.label })) }, { label: '其余类型', options: ALL_EVENT_TYPES.filter((x)=>!common.has(x.value)).map((t)=>({ value: t.value, label: t.label })) }];
})();
const ALL_EVENT_VALUES = new Set(ALL_EVENT_TYPES.map((t)=>t.value));

// 浮层里能用 Tab 走到的控件(没选中的单选不在 Tab 顺序里)
const TABBABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
const tabbables = (root)=>Array.from(root.querySelectorAll(TABBABLE)).filter((el)=>!(el.type === 'radio' && !el.checked) && el.getClientRects().length > 0);

// 句子里的一个词块:点开就地编辑(浮层宽度按内容定)。
//   主句里的词块:浮层从整句下沿弹出,不盖住正在拼的句子;打开后焦点进浮层第一个控件,Esc 收起并把焦点还给词块;
//   在浮层最后一个控件上按 Tab = 收起并走到词块后面的下一个控件,在第一个上按 ⇧Tab = 收起回到词块
//   (非模态对话框,W3C APG Dialog 模式:浮层挂在页面末尾,不接住 Tab 的话焦点会掉到页面最后;antd 的 Popover 自己不处理 Esc)
export function Token({ text, empty, placeholder = '＋ 选一个条件', label, render, wide }){
	const [open, setOpen] = React.useState(false);
	const [dy, setDy] = React.useState(0);
	const btnRef = React.useRef(null);
	const boxRef = React.useRef(null);
	const close = (to)=>{
		setOpen(false);
		setTimeout(()=>{
			const btn = btnRef.current;
			if(!btn){ return; }
			if(to === 'next'){
				const all = tabbables(document.body).filter((el)=>!el.closest('.ant-popover'));
				const i = all.indexOf(btn);
				if(i >= 0 && all[i + 1]){ all[i + 1].focus(); return; }
			}
			btn.focus();
		}, 0);
	};
	const onOpenChange = (v)=>{
		if(v){
			const btn = btnRef.current;
			const sent = btn && btn.closest ? btn.closest('.verify-sent-main') : null;
			// 浮层顶边让到句子下面那一行「问法 · 样本 · 判得」之下(再留一点缝):要么整行不碰,不留半截字被拦腰切掉
			const card = sent && sent.closest ? sent.closest('.verify-sent') : null;
			const sub = card ? card.querySelector('.verify-sent-sub') : null;
			if(btn && sent){ const br = btn.getBoundingClientRect(); const { ky } = pointerLocalRatio(btn, br); setDy(Math.max(0, ((sub || sent).getBoundingClientRect().bottom - br.bottom) * ky + (sub ? 4 : 0))); }
			else{ setDy(0); }
		}
		setOpen(v);
	};
	React.useEffect(()=>{
		if(!open){ return undefined; }
		// 焦点先给当前选中的那一项(几选一的按钮 / 单选),没有就给第一个不是「没选中的单选」的控件
		// (落在没选中的「从哪看」单选上,一按空格就换了来源、现有判据当场清空)
		const t = setTimeout(()=>{
			const box = boxRef.current;
			if(!box){ return; }
			const el = box.querySelector('[aria-pressed="true"], input[type="radio"]:checked') || Array.from(box.querySelectorAll('input:not([disabled]), button:not([disabled]), textarea:not([disabled])')).find((x)=>!(x.type === 'radio' && !x.checked));
			if(el && el.focus){ el.focus(); }
		}, 60);
		return ()=>clearTimeout(t);
	}, [open]);
	const onKey = (e)=>{
		if(e.nativeEvent.isComposing || e.keyCode === 229){ return; }
		if(e.key === 'Tab'){
			const box = boxRef.current;
			const list = box ? tabbables(box) : [];
			if(!list.length){ return; }
			if(!e.shiftKey && document.activeElement === list[list.length - 1]){ e.preventDefault(); close('next'); }
			else if(e.shiftKey && document.activeElement === list[0]){ e.preventDefault(); close(); }
			return;
		}
		if(e.key !== 'Escape'){ return; }
		if(e.target && e.target.closest && e.target.closest('.ant-select-open')){ return; }   // 先关开着的下拉
		e.stopPropagation();
		close();
	};
	return (
		<Popover trigger="click" open={open} onOpenChange={onOpenChange} placement="bottomLeft" align={{ offset: [0, 4 + dy] }} overlayClassName={`verify-pop${wide ? ' is-wide' : ''}${dy > 0 ? ' is-below' : ''}`} destroyTooltipOnHide
			content={<div ref={boxRef} role="dialog" aria-label={label} onKeyDown={onKey}>{render(()=>close())}</div>}>
			<button ref={btnRef} type="button" data-tok={label} className={`verify-tok${empty ? ' is-empty' : ''}`} aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}:${empty ? `${placeholder}`.replace(/^＋\s*/, '') : text}(点开修改)`}>
				{empty ? placeholder : text}
			</button>
		</Popover>
	);
}

// 一个控件 + 下面常驻的一行说明(说明不放在占位字里:一输入就看不见了 —— 表单可用性研究:占位字不能代替标签;WCAG 3.3.2)。
// 行名与说明都挂到控件上:读屏聚焦控件时念「行名 + 说明」(aria-labelledby 只补在没有自己名字的控件上;说明 = aria-describedby)
let fieldSeq = 0;
export function Field({ label, help, children }){
	const ids = React.useRef(null);
	if(!ids.current){ fieldSeq += 1; ids.current = { label: `verify-f-${fieldSeq}`, help: `verify-f-${fieldSeq}-h` }; }
	const kids = React.Children.map(children, (ch, i)=>{
		if(i !== 0 || !React.isValidElement(ch) || typeof ch.type === 'string'){ return ch; }
		const extra = {};
		if(help){ extra['aria-describedby'] = ids.current.help; }
		if(!ch.props['aria-label'] && !ch.props['aria-labelledby']){ extra['aria-labelledby'] = ids.current.label; }
		return Object.keys(extra).length ? React.cloneElement(ch, extra) : ch;
	});
	return <div className="verify-f"><label id={ids.current.label}>{label}</label><div className="verify-f-ctl">{kids}{help ? <small id={ids.current.help}>{help}</small> : null}</div></div>;
}

const FormFoot = ({ ph, done })=>(
	// 没写完时按钮只是「先收起」(不是实心的「完成」):句子里会留着虚线块提醒
	<div className="verify-form-foot"><span>{ph.empty ? '还没写完:句子里会留着虚线块' : ph.text}</span>{ph.empty ? <XQButton size="small" onClick={done}>先收起</XQButton> : <XQButton size="small" type="primary" onClick={done}>完成</XQButton>}</div>
);

// 生平事件:下拉里有的照常选;判据里写的是下拉里没有的式子(命题文件 / 早先版本写的)时,另列一项「当前写法」,并说清它会一起数进哪几种
function EventField({ value, onChange }){
	const cur = `${value || ''}`;
	const legacy = cur && !ALL_EVENT_VALUES.has(cur);
	const hits = legacy ? eventTypeHits(cur) : [];
	const options = legacy ? [{ label: '当前写法', options: [{ value: cur, label: eventTypeLabel(cur) }] }].concat(EVENT_OPTIONS) : EVENT_OPTIONS;
	const help = hits.length > 1 ? `现在的写法会一起数进:${hits.slice(0, 6).map((h)=>h.label).join('、')}${hits.length > 6 ? ` 等 ${hits.length} 种` : ''} —— 重选一项就只算那一种` : '';
	return (
		<Field label="事件" help={help}>
			<XQSelect showSearch value={cur || undefined} onChange={(v)=>onChange({ event: { type: v || '', flags: 'i' } })} options={options} optionFilterProp="label" placeholder="选一种生平事件(可输入搜)" style={{ width: CTL_W }} aria-label="生平事件" />
		</Field>
	);
}

// 判据编辑框:从哪看(盘面文字 / 生平事件 / 资料)+ 各自的两三个字段 + 一行预览
export function PredicateForm({ spec, onChange, techOptions, done, mine }){
	const kind = predKind(spec) === 'none' ? 'technique' : predKind(spec);
	const fieldDef = CASE_FIELDS.find((f)=>f.value === spec.field);
	// 样本是「我的命盘」:生平事件 = 自己记的人生事件;资料 = 性别 / 出生年 / 标签 / 备注 / 命主实况(都写成字段,三态,不详不进计数)
	const setKind = (k)=>onChange(k === 'technique' ? { technique: 'bazi', contains: '' } : (k === 'event' ? (mine ? { field: '', eq: 'yes', unknown: true } : { event: { type: '' } }) : { field: 'gender', eq: '' }));
	if(mine && kind !== 'technique'){ return <MyPredicateForm spec={spec} kind={kind} setKind={setKind} onChange={onChange} done={done} />; }
	const ph = predPhrase(spec, techOptions);
	return (
		<div className="verify-form">
			<Field label="从哪看"><XQSegmented name="verify-pred-source" aria-label="从哪看" value={kind} options={PRED_SOURCES} onChange={(e)=>setKind(e.target.value)} /></Field>
			{kind === 'technique' ? (
				<React.Fragment>
					<Field label="技法"><XQSelect value={spec.technique} onChange={(v)=>onChange(techniqueSpec({ ...spec, technique: v }))} options={techOptions} showSearch optionFilterProp="label" style={{ width: CTL_W }} aria-label="看哪个技法" /></Field>
					<Field label="只看" help="段名里含的字;空着 = 看全文"><XQInput value={spec.section || ''} onChange={(e)=>onChange(techniqueSpec({ ...spec, section: e.target.value }))} placeholder="全文" aria-label="只看哪一段(段名里含的字,空着看全文)" style={{ width: CTL_W }} /></Field>
					<Field label="含有" help="输入一个词按回车;几个词 = 都要含"><XQSelect mode="tags" value={wordsOf(spec)} onChange={(v)=>{ const w = (v || []).map((x)=>`${x}`.trim()).filter(Boolean); onChange(techniqueSpec({ ...spec, contains: w.length > 1 ? w : (w[0] || '') })); }} open={false} tokenSeparators={[' ', ',', '，', '、']} style={{ width: CTL_W }} aria-label="正文里要含的词(几个词都要含)" /></Field>
				</React.Fragment>
			) : null}
			{kind === 'event' ? <EventField value={spec.event && spec.event.type} onChange={onChange} /> : null}
			{kind === 'field' ? (
				<React.Fragment>
					<Field label="资料"><XQSelect value={spec.field} onChange={(v)=>onChange(v === 'summary' ? { field: v, regex: '', flags: 'i' } : { field: v, eq: '' })} options={CASE_FIELDS.map((f)=>({ value: f.value, label: f.label }))} style={{ width: CTL_W }} aria-label="资料字段" /></Field>
					<Field label={(fieldDef && fieldDef.op) || '是'} help={fieldDef && !fieldDef.options ? fieldDef.hint : ''}>{fieldDef && fieldDef.options
						? <XQSelect value={spec.eq || undefined} onChange={(v)=>onChange({ field: spec.field, eq: v })} options={fieldDef.options} placeholder="选一个" style={{ width: CTL_W }} aria-label="值" />
						// 简介:几个词按字面找(转义正则符号)、不分大小写 —— 写 C++、a.b 也只认这几个字;输入框不受控,打空格不会被吃掉
						: (spec.field === 'summary'
							? <XQInput key="summary" defaultValue={wordsOfRegex(spec.regex)} onChange={(e)=>onChange({ field: 'summary', regex: wordsToRegex(e.target.value), flags: 'i' })} aria-label="简介里含的词" style={{ width: CTL_W }} />
							: <XQInput value={spec.eq === undefined ? '' : spec.eq} onChange={(e)=>onChange({ field: spec.field, eq: e.target.value })} aria-label="值" style={{ width: CTL_W }} />)}</Field>
				</React.Fragment>
			) : null}
			<FormFoot ph={ph} done={done} />
		</div>
	);
}

// 「我的命盘」样本的判据编辑:生平事件 = 人生事件类型;资料 = 基本资料 + 命主实况
const MY_BASIC_FIELDS = [{ value: 'gender', label: '性别' }, { value: 'birthYear', label: '出生年' }, { value: '标签', label: '标签里含', text: true }, { value: '备注', label: '备注里含', text: true }, { value: '事件记录', label: '人生事件记录里含', text: true }];
function MyPredicateForm({ spec, kind, setKind, onChange, done }){
	const cat = React.useMemo(()=>myChartFieldCatalog(), []);
	const ph = predPhrase(spec, []);
	const f = `${spec.field || ''}`;
	const factOpt = cat.facts.reduce((hit, g)=>hit || g.options.find((o)=>o.value === f), null);
	const basic = MY_BASIC_FIELDS.find((x)=>x.value === f);
	const fieldOptions = [{ label: '基本资料', options: MY_BASIC_FIELDS.map((x)=>({ value: x.value, label: x.label })) }].concat(cat.facts.map((g)=>({ label: g.label, options: g.options.map((o)=>({ value: o.value, label: o.label })) })));
	const pickField = (v)=>{
		const b = MY_BASIC_FIELDS.find((x)=>x.value === v);
		if(b && b.text){ onChange({ field: v, regex: '' }); return; }
		if(v === 'gender' || v === 'birthYear'){ onChange({ field: v, eq: '' }); return; }
		const fo = cat.facts.reduce((hit, g)=>hit || g.options.find((o)=>o.value === v), null);
		onChange(fo && fo.numeric ? { field: v, gte: 1, unknown: true } : { field: v, eq: 'yes', unknown: true });
	};
	let valueCtl = null;
	if(kind === 'field' && f){
		if(basic && basic.text){ valueCtl = <Field label={f === '标签' ? '是' : '含'} help={f === '标签' ? '几个标签之间用空格隔开 = 带其中任一个(按整个标签比)' : '几个词之间用空格隔开 = 含其中任一个(按字面找)'}><XQInput key={f} defaultValue={wordsOfRegex(spec.regex)} onChange={(e)=>onChange({ field: f, regex: wordsToRegex(e.target.value, f === '标签') })} aria-label={f === '标签' ? '标签' : '含的词'} style={{ width: CTL_W }} /></Field>; }
		else if(f === 'gender'){ valueCtl = <Field label="是"><XQSelect value={spec.eq || undefined} onChange={(v)=>onChange({ field: f, eq: v })} options={CASE_FIELDS[0].options} placeholder="选一个" style={{ width: CTL_W }} aria-label="性别" /></Field>; }
		else if(f === 'birthYear'){ valueCtl = <Field label="是"><XQInput value={spec.eq || ''} onChange={(e)=>onChange({ field: f, eq: e.target.value })} aria-label="出生年" style={{ width: CTL_W }} /></Field>; }
		else if(factOpt && factOpt.numeric){ valueCtl = <Field label="至少" help="不详的人不进计数"><XQInputNumber min={0} value={spec.gte} onChange={(v)=>onChange(v === null || v === undefined || `${v}`.trim() === '' || !Number.isFinite(Number(v)) ? { field: f, unknown: true } : { field: f, gte: Number(v), unknown: true })} aria-label="至少多少" style={{ width: 140 }} /></Field>; }
		else if(factOpt){ valueCtl = <Field label="是" help="答「不详」的人不进计数"><XQSegmented name="verify-fact-eq" aria-label="是或否" value={spec.eq === 'no' ? 'no' : 'yes'} options={[{ value: 'yes', label: '是' }, { value: 'no', label: '否' }]} onChange={(e)=>onChange({ field: f, eq: e.target.value, unknown: true })} /></Field>; }
	}
	return (
		<div className="verify-form">
			<Field label="从哪看"><XQSegmented name="verify-pred-source" aria-label="从哪看" value={kind} options={PRED_SOURCES} onChange={(e)=>setKind(e.target.value)} /></Field>
			{kind === 'event' ? (
				<Field label="事件" help={cat.events.length ? '给命盘记的人生事件;一条都没记的人不进计数' : '这一版没有人生事件记录'}>
					<XQSelect showSearch value={f.indexOf(EVENT_PREFIX) === 0 && f.length > EVENT_PREFIX.length ? f : undefined} onChange={(v)=>onChange({ field: v, eq: 'yes', unknown: true })} options={cat.events.map((g)=>({ label: g.label, options: g.options }))} optionFilterProp="label" placeholder="选一类人生事件(可输入搜)" style={{ width: CTL_W }} aria-label="人生事件" />
				</Field>
			) : null}
			{kind === 'field' ? <Field label="资料"><XQSelect showSearch value={f || undefined} onChange={pickField} options={fieldOptions} optionFilterProp="label" placeholder="选一项资料或命主实况" style={{ width: CTL_W }} aria-label="资料" /></Field> : null}
			{valueCtl}
			<FormFoot ph={ph} done={done} />
		</div>
	);
}

// 人数:打字时不夹值(打「500」的「5」不该当场变成 10);合法的整数随打随生效,失焦 / 回车时夹到 10–2000
const LIMIT_MIN = 10; const LIMIT_MAX = 2000;
function LimitInput({ value, onCommit }){
	const [v, setV] = React.useState(value);
	React.useEffect(()=>{ setV(value); }, [value]);
	const ok = (x)=>Number.isInteger(x) && x >= LIMIT_MIN && x <= LIMIT_MAX;
	const commit = ()=>{ const n = Math.round(Number(v)); const c = Number.isFinite(n) ? Math.max(LIMIT_MIN, Math.min(LIMIT_MAX, n)) : value; setV(c); if(c !== value){ onCommit(c); } };
	return <XQInputNumber value={v} onChange={(x)=>{ setV(x); if(ok(x) && x !== value){ onCommit(x); } }} onBlur={commit} onPressEnter={commit} aria-label={`至多几人(${LIMIT_MIN}–${LIMIT_MAX})`} addonAfter="人" style={{ width: 140 }} />;
}

// 样本:内置名人库(按资料等级取前若干人),或「我的命盘」(全部,或带某些标签的)
export function SampleForm({ sample, onChange, done }){
	const isMine = !!sample.mine;
	const cat = React.useMemo(()=>(isMine ? myChartFieldCatalog() : null), [isMine]);
	const preset = SAMPLE_PRESETS.find((p)=>JSON.stringify(p.cases.celebrities) === JSON.stringify(sample.celebrities));
	const tags = React.useMemo(()=>(isMine && Array.isArray(sample.mine.tags) ? sample.mine.tags : []), [isMine, sample.mine]);
	const count = React.useMemo(()=>(isMine ? casesFromMyCharts({ mine: { tags }, limit: 2000 }).length : 0), [isMine, tags]);
	const limit = Number.isInteger(sample.limit) ? sample.limit : null;
	return (
		<div className="verify-form">
			<Field label="从哪取"><XQSegmented name="verify-sample-from" aria-label="样本从哪取" value={isMine ? 'mine' : 'cel'} options={[{ value: 'cel', label: '名人库' }, { value: 'mine', label: '我的命盘' }]}
				onChange={(e)=>onChange(e.target.value === 'mine' ? { mine: { tags: [] } } : JSON.parse(JSON.stringify(SAMPLE_PRESETS[0].cases)))} /></Field>
			{isMine ? (
				<Field label="标签" help={`共 ${count} 张命盘${tags.length ? '(带所选标签之一的)' : ''};命主实况与人生事件可当判据`}>
					<XQSelect mode="multiple" allowClear value={tags} onChange={(v)=>onChange({ mine: { tags: v || [] }, ...(sample.limit ? { limit: sample.limit } : {}) })} options={(cat ? cat.tags : []).map((t)=>({ value: t, label: t }))} placeholder="不选 = 全部命盘" style={{ width: CTL_W }} aria-label="只取带这些标签的命盘" />
				</Field>
			) : (
				<React.Fragment>
					<Field label="样本"><XQSelect value={preset ? preset.key : undefined} onChange={(v)=>{ const p = SAMPLE_PRESETS.find((x)=>x.key === v); if(p){ onChange({ ...JSON.parse(JSON.stringify(p.cases)), limit: limit || p.cases.limit }); } }} options={SAMPLE_PRESETS.map((p)=>({ value: p.key, label: p.label }))} placeholder="自定义(见命题文件)" style={{ width: CTL_W }} aria-label="样本" /></Field>
					<Field label="人数" help={`按名人库编号取前若干人(${LIMIT_MIN}–${LIMIT_MAX})`}>{limit === null
						? <span className="verify-f-note">命题里没写人数 = 全部符合条件的人;软件里一次最多跑 {LIMIT_MAX} 人 <XQButton size="small" type="link" onClick={()=>onChange({ ...sample, limit: 300 })}>改成前 300 人</XQButton></span>
						: <LimitInput value={limit} onCommit={(n)=>onChange({ ...sample, limit: n })} />}</Field>
				</React.Fragment>
			)}
			<div className="verify-form-foot"><span>{isMine ? '换样本后,原来按名人库生平写的条件要重选' : '内置名人库:资料等级 AA / A、有出生时刻'}</span><XQButton size="small" type="primary" onClick={done}>完成</XQButton></div>
		</div>
	);
}

// 对照比例(占几成)
export function ProportionForm({ value, onChange, done }){
	return (
		<div className="verify-form">
			<Field label="对照" help="0 到 1 之间;写成分数最准(1/2、1/12)"><XQInput value={value || ''} onChange={(e)=>onChange(e.target.value)} placeholder="如 1/2、0.3" style={{ width: 140 }} aria-label="对照比例" /></Field>
			<div className="verify-form-foot"><span>「大多如此」= 比 1/2 高</span><XQButton size="small" type="primary" onClick={done}>完成</XQButton></div>
		</div>
	);
}

// 几个选项选一个:一组按钮,选中的 aria-pressed(不用 listbox —— 那要求方向键在选项间走)
export function Choice({ options, value, onPick, label }){
	return (
		<div className="verify-choice" role="group" aria-label={label}>
			{options.map((o)=><button key={o.value} type="button" aria-pressed={o.value === value} className={`verify-choice-item${o.value === value ? ' is-on' : ''}`} onClick={()=>onPick(o.value)}><b>{o.label}</b>{o.hint ? <span>{o.hint}</span> : null}</button>)}
		</div>
	);
}

// 断语名:平时是标题字,点一下才变成输入框;回车 / 失焦存下,Esc 还原。
//   改名直接存在这一条上(不进命题、不改指纹:只改名不该让已锁定的结果作废、也不算「没存的改动」);导出命题文件时写进命题的 title。
//   输入法选字时的回车 / Esc 归输入法(isComposing / keyCode 229,同 useEscapeClose 的约定)。
export function TitleEdit({ value, onCommit, btnRef: outerRef }){
	const [editing, setEditing] = React.useState(false);
	const [text, setText] = React.useState(value);
	const innerRef = React.useRef(null);
	const btnRef = outerRef || innerRef;
	const doneRef = React.useRef(false);
	const finish = (commit)=>{
		if(doneRef.current){ return; }
		doneRef.current = true;
		const t = `${text}`.trim();
		if(commit && t && t !== value){ onCommit(t); }
		setEditing(false);
		setTimeout(()=>{ if(btnRef.current){ btnRef.current.focus(); } }, 0);
	};
	if(editing){
		return <XQInput autoFocus className="verify-title-input horosa-script-keep" value={text} onChange={(e)=>setText(e.target.value)} onBlur={()=>finish(true)}
			onKeyDown={(e)=>{ if(e.nativeEvent.isComposing || e.keyCode === 229){ return; } if(e.key === 'Enter'){ e.preventDefault(); finish(true); } else if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); finish(false); } }}
			aria-label="断语名" placeholder="给这条断语起个名" maxLength={120} />;
	}
	return (
		<h2 className="verify-title">
			<button ref={btnRef} type="button" className={`verify-title-btn horosa-script-keep${value ? '' : ' is-empty'}`} onClick={()=>{ doneRef.current = false; setText(value); setEditing(true); }} aria-label={`断语名:${value || '还没起'}(点开修改)`}>
				<span>{value || '给这条断语起个名'}</span><XQIcon name="edit" className="verify-title-pen" />
			</button>
		</h2>
	);
}
