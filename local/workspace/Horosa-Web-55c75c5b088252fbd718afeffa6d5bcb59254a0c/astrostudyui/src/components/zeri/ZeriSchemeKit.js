// 择日方案库的两块界面(九家共用壳 ZeriWorkbenchShell 与天星征象搜索 ConditionBuilderModal 同用一份):
//   ZeriSchemeBar     条件页底部一排:方案名 / 保存方案 / 载入方案▾ / 方案管理…
//   ZeriSchemeManager 方案管理视图:载入(只载条件 / 连时间地点)/ 改名 / 导出 / 删除 / 导入 / 最近记录
// 数据管理的几条约定(此前两处各写一份,都静默覆盖、静默挤掉、一键删除,保存连个回音都没有):
//   ① 会丢东西的写入先说清楚再做:同名覆盖、方案满额挤掉最旧的、改名撞名顶掉另一条、导入覆盖 / 挤掉 —— 先确认;
//      做完回一句做了什么(新增 / 覆盖 / 移除各几条)。写不进本机存储也明说。
//   ② 删除方案、清空最近记录先确认(删除不可恢复,提示先导出留底)。
//   ③ 下拉里点方案 = 只载条件(条件 / 参数 / 本命),时间范围与地点留当前的 —— 去年存的方案今年载入不再把范围拉回去年;
//      要连时间地点一起载,到方案管理点「连时间地点载入」。最近记录是「当时那一次」,整份载回。
//   ④ 时刻一律按本机时区显示(存的是 UTC 的 ISO 串)。
import { useState, useRef } from 'react';
import { Menu, message } from 'antd';
import { XQButton, XQInput, XQDropdown, XQPopconfirm } from '../xq-ui';
import { SCHEME_MAX } from '../../divination/zeri/schemeIdentity';
import { downloadJson, localStampText, countLeaves, dateStrOf } from './zeriTreeOps';

const CAPTION = { fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)' };
const SMALL = { fontSize: 'var(--horosa-fs-small)' };

function namesText(list, max = 3){
	const arr = list || [];
	return `${arr.slice(0, max).map((n)=>`「${n}」`).join('、')}${arr.length > max ? ` 等 ${arr.length} 个` : ''}`;
}

// 保存 / 导入后的回音(做了什么都写明)
export function saveResultText(name, r){
	if(!r || !r.ok){ return (r && r.msg) || '保存失败'; }
	return `已保存方案「${name}」${r.replaced ? '(覆盖了同名的旧方案)' : ''}${r.evicted && r.evicted.length ? `;方案已满 ${SCHEME_MAX} 个,移除了最旧的${namesText(r.evicted)}` : ''}`;
}
export function importResultText(r){
	if(!r || !r.ok){ return `导入失败:${(r && r.msg) || '文件不对'}`; }
	const parts = [`新增 ${r.added} 个`];
	if(r.replaced && r.replaced.length){ parts.push(`覆盖 ${r.replaced.length} 个(${namesText(r.replaced)})`); }
	if(r.evicted && r.evicted.length){ parts.push(`因满 ${SCHEME_MAX} 个移除最旧的 ${r.evicted.length} 个(${namesText(r.evicted)})`); }
	return `已导入:${parts.join(';')}`;
}
// 保存前要不要确认、确认什么
export function savePlanText(plan){
	const p = plan || {};
	const lines = [];
	if(p.replaced){ lines.push(`已有同名方案「${p.replaced}」,保存会覆盖它。`); }
	if(p.evicted && p.evicted.length){ lines.push(`方案已满 ${SCHEME_MAX} 个,保存会移除最旧的${namesText(p.evicted)}。`); }
	return lines.join('');
}

// 条件页底部一排
export function ZeriSchemeBar({ store, tree, schemeConfig, onApply, summarize, describe, actionLabel, onOpenManager, trailing, nameStyle }){
	const [name, setName] = useState('');
	const [, setTick] = useState(0);
	const saveBtnRef = useRef(null);
	const trimmed = name.trim();
	const plan = trimmed ? store.planSave(trimmed) : { replaced: null, evicted: [] };
	const confirmText = savePlanText(plan);
	const doSave = ()=>{
		const r = store.saveScheme(trimmed, schemeConfig(), tree);
		if(r && r.ok){
			message.success(saveResultText(trimmed, r));
			setName('');
		}else{
			message.error(saveResultText(trimmed, r));
		}
		setTick((t)=>t + 1);
	};
	const schemes = store.listSchemes();
	const history = store.listHistory();
	const menu = (
		<Menu>
			{schemes.length ? schemes.map((s)=>{
				const d = describe ? describe(s) : {};
				return (
					// 整项点击 / 回车 = 只载条件(时间范围与地点留当前的);删除在「方案管理」里(带确认)
					<Menu.Item key={s.id} onClick={()=>onApply(s, { mode: 'conditions', source: 'scheme' })}
						title={`只载条件(时间范围与地点留当前的)${d.range ? `;方案里存的范围 ${d.range}` : ''}`}>
						<span className="horosa-zeri-scheme-item">
							<span>{s.name}</span>
							{d.range ? <span style={CAPTION}>{d.range}</span> : null}
						</span>
					</Menu.Item>
				);
			}) : <Menu.Item key="none" disabled>暂无已存方案</Menu.Item>}
			{history.length ? (
				<Menu.SubMenu key="his" title={`最近${actionLabel}(整份载回)`}>
					{history.map((h, i)=>(
						<Menu.Item key={`h${i}`} onClick={()=>onApply(h, { mode: 'all', source: 'history' })}>
							{historyLabel(h, summarize)}
						</Menu.Item>
					))}
				</Menu.SubMenu>
			) : null}
		</Menu>
	);
	return (
		<>
			<XQInput size="small" placeholder="给方案取名…" aria-label="给方案取名" value={name} style={nameStyle}
				onChange={(e)=>setName(e.target.value)}
				// 回车 = 点「保存方案」:撞名 / 满额时打开同一个确认气泡(此前回车遇到这两种情况什么都不发生)
				onPressEnter={()=>{ if(trimmed && saveBtnRef.current){ saveBtnRef.current.click(); } }} />
			<XQPopconfirm disabled={!trimmed || !confirmText} title={confirmText || '保存方案'} okText="仍然保存" cancelText="取消" onConfirm={doSave}>
				<XQButton ref={saveBtnRef} size="small" disabled={!trimmed} onClick={confirmText ? undefined : doSave}>保存方案</XQButton>
			</XQPopconfirm>
			<XQDropdown overlay={menu} trigger={['click']}>
				<XQButton size="small">载入方案▾</XQButton>
			</XQDropdown>
			<XQButton size="small" onClick={onOpenManager}>方案管理…</XQButton>
			{trailing}
		</>
	);
}

// 最近记录一行的说明:本机时刻 + 前两条条件摘要
export function historyLabel(h, summarize){
	const when = localStampText(h && h.at) || '(时刻不明)';
	const sum = summarize ? summarize(h && h.tree) : '';
	return sum ? `${when} · ${sum}` : when;
}

// 方案管理视图
export function ZeriSchemeManager({ store, exportBaseName, onApply, describe, summarize, actionLabel, allLabel, onBack, height }){
	const [, setTick] = useState(0);
	const [msg, setMsg] = useState('');
	const [renameId, setRenameId] = useState(null);
	const [renameText, setRenameText] = useState('');
	const [pendingImport, setPendingImport] = useState(null);   // { text, plan }:会覆盖 / 挤掉东西的导入,等确认
	const fileRef = useRef(null);
	const renameSaveRef = useRef(null);
	const refresh = ()=>setTick((t)=>t + 1);
	const schemes = store.listSchemes();
	const history = store.listHistory();

	const doImport = (text)=>{
		const r = store.importSchemes(text);
		setMsg(importResultText(r));
		setPendingImport(null);
		refresh();
	};
	const onImportFile = (e)=>{
		const file = e.target.files && e.target.files[0];
		e.target.value = '';
		if(!file){ return; }
		const reader = new FileReader();
		reader.onload = ()=>{
			const text = reader.result;
			const plan = store.planImport(text);
			if(!plan.ok){ setMsg(importResultText(plan)); setPendingImport(null); return; }
			if((plan.replaced && plan.replaced.length) || (plan.evicted && plan.evicted.length)){
				setPendingImport({ text, plan });
				setMsg('');
				return;
			}
			doImport(text);
		};
		reader.readAsText(file);
	};

	const renamePlan = renameId ? store.planRename(renameId, renameText) : { replaced: null };
	const commitRename = ()=>{
		const r = store.renameScheme(renameId, renameText);
		setMsg(r.ok ? `已重命名${r.replaced ? `(顶掉了同名的「${r.replaced}」)` : ''}` : r.msg);
		if(r.ok){ setRenameId(null); }
		refresh();
	};
	const today = dateStrOf(new Date());

	return (
		<div style={{ height, display: 'flex', flexDirection: 'column' }}>
			<div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
				<XQButton size="small" onClick={()=>{ setMsg(''); setPendingImport(null); onBack(); }}>← 返回条件</XQButton>
				<span style={{ fontWeight: 600 }}>方案管理</span>
				<span style={{ flex: 1 }} />
				{/* 统一按钮件 + 隐藏的文件框(键盘可达;不用手写 span.ant-btn) */}
				<input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={onImportFile} />
				<XQButton size="small" onClick={()=>{ if(fileRef.current){ fileRef.current.value = ''; fileRef.current.click(); } }}>导入方案(JSON)</XQButton>
				<XQButton size="small" disabled={!schemes.length}
					onClick={()=>downloadJson(store.exportSchemes(), `${exportBaseName}方案_${today}.json`)}>
					导出全部(JSON)
				</XQButton>
			</div>
			{pendingImport ? (
				<div className="horosa-zeri-import-confirm" role="alert" style={{ ...SMALL, padding: '6px 10px', marginBottom: 8, borderRadius: 6, border: '1px solid rgba(var(--horosa-gold-rgb), .45)', background: 'rgba(var(--horosa-gold-rgb), .10)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
					<span style={{ flex: 1, minWidth: 0 }}>
						将新增 {pendingImport.plan.added} 个
						{pendingImport.plan.replaced.length ? `;覆盖本机同名的${namesText(pendingImport.plan.replaced)}` : ''}
						{pendingImport.plan.evicted.length ? `;方案满 ${SCHEME_MAX} 个,会移除最旧的${namesText(pendingImport.plan.evicted)}` : ''}。
					</span>
					<XQButton size="small" type="primary" onClick={()=>doImport(pendingImport.text)}>确认导入</XQButton>
					<XQButton size="small" onClick={()=>{ setPendingImport(null); setMsg('已取消导入'); }}>取消</XQButton>
				</div>
			) : null}
			{msg ? <div role="status" style={{ ...SMALL, marginBottom: 8, opacity: 0.85 }}>{msg}</div> : null}
			<div style={{ flex: 1, minHeight: 0, overflowY: 'auto', border: '1px solid var(--horosa-border)', borderRadius: 8 }}>
				<div style={{ display: 'flex', ...SMALL, color: 'var(--horosa-text-secondary)', padding: '8px 12px', gap: 10, borderBottom: '1px solid var(--horosa-border)' }}>
					<span style={{ flex: 1, minWidth: 0 }}>方案名</span>
					<span style={{ width: 200, whiteSpace: 'nowrap' }}>时间范围 · 地点</span>
					<span style={{ width: 130, whiteSpace: 'nowrap' }}>保存时间</span>
					<span style={{ width: 54, whiteSpace: 'nowrap', textAlign: 'right' }}>条件数</span>
					<span style={{ width: 330, whiteSpace: 'nowrap', textAlign: 'right' }}>操作</span>
				</div>
				{!schemes.length ? <div style={{ padding: 24, color: 'var(--horosa-text-secondary)' }}>暂无已存方案——条件页底部「保存方案」。</div> : null}
				{schemes.map((s)=>{
					const d = describe ? describe(s) : {};
					return (
						<div key={s.id} style={{ display: 'flex', gap: 10, padding: '8px 12px', alignItems: 'center', borderBottom: '1px dashed var(--horosa-border)' }}>
							{renameId === s.id ? (
								<span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
									<span style={{ display: 'inline-flex', gap: 6 }}>
										<XQInput size="small" value={renameText} style={{ flex: 1 }} aria-label="方案的新名字" autoFocus
											onChange={(e)=>setRenameText(e.target.value)}
											onKeyDown={(e)=>{
												// 回车 = 存(撞名先确认);Esc 只取消改名,不连带关掉整个工作台
												if(e.key === 'Enter'){ e.preventDefault(); if(renameSaveRef.current){ renameSaveRef.current.click(); } }
												if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); if(e.nativeEvent && e.nativeEvent.stopImmediatePropagation){ e.nativeEvent.stopImmediatePropagation(); } setRenameId(null); }
											}} />
										<XQPopconfirm disabled={!renamePlan.replaced} title={`已有同名方案「${renamePlan.replaced}」,改名会覆盖它。`} okText="仍然改名" cancelText="取消" onConfirm={commitRename}>
											<XQButton ref={renameSaveRef} size="small" type="primary" disabled={!renameText.trim()} onClick={renamePlan.replaced ? undefined : commitRename}>存</XQButton>
										</XQPopconfirm>
										<XQButton size="small" onClick={()=>setRenameId(null)}>取消</XQButton>
									</span>
									{renamePlan.replaced ? <span style={{ ...CAPTION, color: 'var(--horosa-sev-medium)' }}>已有同名方案「{renamePlan.replaced}」,存了会覆盖它</span> : null}
								</span>
							) : (
								<span style={{ flex: 1, minWidth: 0, fontWeight: 600, overflowWrap: 'break-word' }}>{s.name}</span>
							)}
							{/* 两行(范围 / 地点)各占一行不折,太长省略、悬停看全 */}
							<span title={[d.range, d.place].filter(Boolean).join(' · ') || undefined}
								style={{ width: 200, ...SMALL, opacity: 0.8, display: 'flex', flexDirection: 'column', lineHeight: 1.35, whiteSpace: 'nowrap', overflow: 'hidden' }}>
								<span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.range || '—'}</span>
								{d.place ? <span style={{ ...CAPTION, overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.place}</span> : null}
							</span>
							<span style={{ width: 130, whiteSpace: 'nowrap', ...SMALL, opacity: 0.7 }}>{localStampText(s.savedAt)}</span>
							<span style={{ width: 54, whiteSpace: 'nowrap', textAlign: 'right', ...SMALL }}>{countLeaves(s.tree)}</span>
							<span style={{ width: 330, whiteSpace: 'nowrap', textAlign: 'right', display: 'inline-flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
								<XQButton size="small" type="primary" title="只载条件(条件 / 参数 / 本命);时间范围与地点留当前的" onClick={()=>onApply(s, { mode: 'conditions', source: 'scheme' })}>载入条件</XQButton>
								<XQButton size="small" title="条件连同方案里存的时间范围与地点一起载入" onClick={()=>onApply(s, { mode: 'all', source: 'scheme' })}>{allLabel}</XQButton>
								<XQButton size="small" onClick={()=>{ setRenameId(s.id); setRenameText(s.name); }}>改名</XQButton>
								<XQButton size="small" onClick={()=>downloadJson(store.exportSchemes([s.id]), `${exportBaseName}方案_${s.name}.json`)}>导出</XQButton>
								<XQPopconfirm title={`删除方案「${s.name}」?删除后无法恢复;要留底请先点「导出」。`} okText="删除" okButtonProps={{ danger: true }} cancelText="取消"
									onConfirm={()=>{ store.deleteScheme(s.id); setMsg(`已删除方案「${s.name}」`); refresh(); }}>
									<XQButton size="small" danger>删除</XQButton>
								</XQPopconfirm>
							</span>
						</div>
					);
				})}
				<div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px 6px', borderTop: schemes.length ? '1px solid var(--horosa-border)' : 'none', marginTop: schemes.length ? 8 : 0 }}>
					<span style={{ fontWeight: 600, ...SMALL }}>最近{actionLabel}</span>
					<span style={CAPTION}>每次{actionLabel}自动记下,最多 20 条;载入 = 连当时的时间范围与地点整份载回</span>
					<span style={{ flex: 1 }} />
					<XQPopconfirm title={`清空全部 ${history.length} 条最近记录?清空后无法恢复。`} okText="清空" okButtonProps={{ danger: true }} cancelText="取消" disabled={!history.length}
						onConfirm={()=>{ store.clearHistory(); setMsg('已清空最近记录'); refresh(); }}>
						<XQButton size="small" disabled={!history.length}>清空记录</XQButton>
					</XQPopconfirm>
				</div>
				{!history.length ? <div style={{ padding: '4px 12px 12px', ...CAPTION }}>暂无记录。</div> : null}
				{history.map((h, i)=>{
					const d = describe ? describe(h) : {};
					return (
						<div key={`h${i}_${h.at || ''}`} style={{ display: 'flex', gap: 10, padding: '6px 12px', alignItems: 'center', borderBottom: '1px dashed var(--horosa-border)', ...SMALL }}>
							<span style={{ flex: 1, minWidth: 0, overflowWrap: 'break-word' }}>{historyLabel(h, summarize)}</span>
							<span title={[d.range, d.place].filter(Boolean).join(' · ') || undefined}
								style={{ width: 200, opacity: 0.8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.range || '—'}{d.place ? ` · ${d.place}` : ''}</span>
							<XQButton size="small" onClick={()=>onApply(h, { mode: 'all', source: 'history' })}>载入</XQButton>
						</div>
					);
				})}
			</div>
			<div style={{ ...CAPTION, marginTop: 8 }}>
				导出为 JSON 可跨设备 / 跨用户分享;导入时同名方案以文件内容覆盖本机(先列出要覆盖哪些,确认后才导入)。
			</div>
		</div>
	);
}

// 条件树摘要(最近记录用):前两条条件 + 共几条
export function treeSummary(tree, leafText){
	const leaves = [];
	const walk = (n)=>{
		if(!n){ return; }
		if(n.kind === 'group' || Array.isArray(n.children)){ (n.children || []).forEach(walk); return; }
		leaves.push(n);
	};
	walk(tree);
	if(!leaves.length){ return ''; }
	const head = leaves.slice(0, 2).map((l)=>{ try{ return leafText(l); }catch(e){ return ''; } }).filter(Boolean).join(';');
	return leaves.length > 2 ? `${head} 等 ${leaves.length} 条` : head;
}
