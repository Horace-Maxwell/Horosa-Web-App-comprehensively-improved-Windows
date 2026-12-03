import React from 'react';
import { Modal } from 'antd';
import { XQModal, XQButton } from '../xq-ui';
import XQIcon from '../xq-icons';
import { listNavPages } from '../../utils/navCatalog';
import { getDockPins, setDockPins, isDefaultPins, QUICK_DOCK_DEFAULT_PINS, QUICK_DOCK_MAX_PINS } from '../../utils/quickDockPrefs';
import { DIRECTION_SUBS } from './quickDockTargets';

// 底栏「自定义」:这一类页(命 / 卜 / 工具)的中间区放哪些常用按钮。
//   依据 桌面应用工具栏的通行规范:中间区可加、删、排;左端(当前盘、同盘看 / 起课)与右端(记·问、AI助手)固定,对话框里写明;
//   桌面系统自定义工具栏的做法是「已放的」与「可放的」两边对照、可一键回到默认 —— 这里照此,用按钮排序(键盘可达,不靠拖拽)。
//   挪动 / 拿掉之后焦点留在同一项(或相邻项)上,到头的按钮用 aria-disabled 不用 disabled(禁用的按钮会把焦点丢掉):
//   WAI-ARIA APG《Listbox》可重排示例、WCAG 2.4.3 焦点顺序。
const KIND_LABEL = { ming: '命类页', bu: '卜类页', tool: '工具页' };
const FIXED_TEXT = {
	ming: '左端的「当前盘 ▾」「同盘看」与右端的「笔记 · 命主实况 · AI助手」固定不动;',
	bu: '左端的「当前这一课 ▾」、起课动作与右端的「存为事盘 · 断语与结果 · AI助手」固定不动;',
	tool: '右端的「AI助手」固定不动;',
};

// 可放的按钮,分组列出(页目录取自主导航登记表)
export function dockCatalog(){
	const pages = listNavPages().filter((p)=>p.key !== 'aianalysis');   // AI助手 恒在右端
	const pageItem = (p)=>({ id: `nav:${p.key}`, label: p.label === '其他' ? `${p.group}·其他` : p.label, icon: p.icon });
	const groups = [['命', '命'], ['卜', '卜'], ['工具', '工具']].map(([g, title])=>({ title, items: pages.filter((p)=>p.group === g).map(pageItem) })).filter((g)=>g.items.length);
	groups.splice(1, 0, { title: '星运里的页签', items: DIRECTION_SUBS.map((d)=>({ id: `nav:direction|${d.sub}`, label: d.label, icon: d.icon })) });
	groups.push({ title: '档案', items: [{ id: 'drawer:chartlist', label: '命盘列表', icon: 'folder' }, { id: 'drawer:caselist', label: '事盘列表', icon: 'inbox' }] });
	return groups;
}

export default function QuickDockCustomize({ kind, open, onClose, afterClose }){
	const catalog = React.useMemo(()=>dockCatalog(), []);
	const byId = React.useMemo(()=>{ const m = {}; catalog.forEach((g)=>g.items.forEach((it)=>{ m[it.id] = it; })); return m; }, [catalog]);
	const start = React.useMemo(()=>getDockPins(kind).filter((id)=>byId[id]), [kind, byId]);
	const [list, setList] = React.useState(start);
	const dirty = list.join(',') !== start.join(',');
	const full = list.length >= QUICK_DOCK_MAX_PINS;
	// 操作后要把焦点放回哪一个按钮(id + 动作);渲染完再落
	const btnRefs = React.useRef({});
	const [focusTo, setFocusTo] = React.useState(null);
	React.useEffect(()=>{
		if(!focusTo){ return; }
		const el = btnRefs.current[focusTo];
		if(el && typeof el.focus === 'function'){ el.focus(); }
		setFocusTo(null);
	}, [focusTo, list]);
	const move = (i, d)=>{
		const j = i + d;
		if(j < 0 || j >= list.length){ return; }
		const id = list[i];
		setList((x)=>{ const y = x.slice(); [y[i], y[j]] = [y[j], y[i]]; return y; });
		// 挪到头了:那一头的按钮失效,焦点换到反方向的按钮上
		const atEnd = (d < 0 && j === 0) || (d > 0 && j === list.length - 1);
		setFocusTo(`${id}|${atEnd ? (d < 0 ? 'down' : 'up') : (d < 0 ? 'up' : 'down')}`);
	};
	const remove = (id)=>{
		const i = list.indexOf(id);
		const next = list.filter((v)=>v !== id);
		setList(next);
		// 焦点落到原位置的下一项(没有就上一项)的「拿掉」;一项都不剩就落到「可以放的」第一枚
		const nb = next[i] || next[i - 1];
		setFocusTo(nb ? `${nb}|remove` : 'pool-first');
	};
	// 放进来之后焦点落到新那一项的「拿掉」上(放过的、放满后的可放钮用 aria-disabled,焦点不会掉到页面上)
	const add = (id)=>{
		if(list.indexOf(id) >= 0 || list.length >= QUICK_DOCK_MAX_PINS){ return; }
		setList((x)=>x.concat([id]));
		setFocusTo(`${id}|remove`);
	};
	// 和缺省一模一样就存成「用缺省」(以后缺省调整时跟着走),否则存这一份
	const save = ()=>{ setDockPins(kind, list.join(',') === QUICK_DOCK_DEFAULT_PINS[kind].filter((id)=>byId[id]).join(',') ? null : list); onClose(); };
	const reset = ()=>setList(QUICK_DOCK_DEFAULT_PINS[kind].filter((id)=>byId[id]));
	// 有没保存的改动时关闭先问:保存 / 继续改 / 不保存(与断语与结果、命主实况同一套)
	const close = ()=>{
		if(!dirty){ onClose(); return; }
		let ref = null;
		ref = Modal.confirm({ title: '底栏的改动还没保存', closable: true, okText: '保存', cancelText: '继续改',
			content: <span>要先保存吗?<XQButton size="small" type="link" onClick={()=>{ if(ref){ ref.destroy(); } onClose(); }}>不保存</XQButton></span>,
			onOk: (closeConfirm)=>{ closeConfirm(); save(); } });
	};
	return (
		<XQModal open={open} title={`自定义底栏 · ${KIND_LABEL[kind] || ''}`} width={640} centered onCancel={close} afterClose={afterClose} maskClosable={false} destroyOnClose className="quick-dock-customize"
			footer={(
				<div className="quick-dock-customize-foot">
					<XQButton onClick={reset} disabled={isDefaultPins(kind) && list.join(',') === QUICK_DOCK_DEFAULT_PINS[kind].join(',')}>恢复默认</XQButton>
					<span className="quick-dock-customize-spacer" />
					<XQButton onClick={close}>取消</XQButton>
					<XQButton type="primary" onClick={save}>保存</XQButton>
				</div>
			)}>
			<p className="quick-dock-customize-intro">{FIXED_TEXT[kind] || ''}中间先放这一页自己的动作,再放这里选的常用按钮(最多 {QUICK_DOCK_MAX_PINS} 个)。所有{KIND_LABEL[kind] || '同类页'}共用这一组,位置每页一样。也可以在底栏上点右键打开这里。</p>
			<div className="quick-dock-customize-cols">
				<section aria-labelledby="qdc-placed">
					<h4 id="qdc-placed">已放的 <small>{list.length} / {QUICK_DOCK_MAX_PINS}</small></h4>
					{list.length ? (
						<ol className="quick-dock-customize-placed">
							{list.map((id, i)=>{
								const it = byId[id];
								return (
									<li key={id}>
										<span className="quick-dock-customize-icon"><XQIcon name={it.icon} /></span>
										<span className="quick-dock-customize-name">{it.label}</span>
										<XQButton ref={(el)=>{ btnRefs.current[`${id}|up`] = el; }} size="small" type="text" className={i === 0 ? 'is-inert' : ''} aria-disabled={i === 0} onClick={()=>move(i, -1)} aria-label={`${it.label} 往前挪`} title="往前挪"><XQIcon name="up" /></XQButton>
										<XQButton ref={(el)=>{ btnRefs.current[`${id}|down`] = el; }} size="small" type="text" className={i === list.length - 1 ? 'is-inert' : ''} aria-disabled={i === list.length - 1} onClick={()=>move(i, 1)} aria-label={`${it.label} 往后挪`} title="往后挪"><XQIcon name="down" /></XQButton>
										<XQButton ref={(el)=>{ btnRefs.current[`${id}|remove`] = el; }} size="small" type="text" onClick={()=>remove(id)} aria-label={`拿掉 ${it.label}`} title="拿掉"><XQIcon name="close" /></XQButton>
									</li>
								);
							})}
						</ol>
					) : <p className="quick-dock-customize-empty">还没放。点右边的按钮放进来。</p>}
				</section>
				<section aria-labelledby="qdc-pool">
					<h4 id="qdc-pool">可以放的{full ? <small>已放满,先拿掉一个</small> : null}</h4>
					{catalog.map((g)=>(
						<div key={g.title} className="quick-dock-customize-group">
							<div className="quick-dock-customize-group-title">{g.title}</div>
							<div className="quick-dock-customize-pool">
								{g.items.map((it, gi)=>{
									const placed = list.indexOf(it.id) >= 0;
									return (
										<button key={it.id} ref={g === catalog[0] && gi === 0 ? (el)=>{ btnRefs.current['pool-first'] = el; } : undefined} type="button" className={`quick-dock-customize-chip${placed ? ' is-placed' : ''}${placed || full ? ' is-inert' : ''}`} aria-disabled={placed || full} onClick={()=>add(it.id)}
											title={placed ? `${it.label}(已放)` : (full ? '已放满,先拿掉一个' : `放进底栏:${it.label}`)}>
											<XQIcon name={it.icon} /><span>{it.label}</span>
										</button>
									);
								})}
							</div>
						</div>
					))}
				</section>
			</div>
		</XQModal>
	);
}
