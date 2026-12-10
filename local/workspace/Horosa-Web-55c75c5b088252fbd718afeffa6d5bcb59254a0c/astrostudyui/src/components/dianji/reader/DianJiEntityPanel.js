import React from 'react';
import { XQButton, XQSegmented, XQState } from '../../xq-ui';
import { DIANJI_ENTITY_KIND_LABELS } from '../../../utils/dianjiEntities';

// 右栏「实体」页:这一卷正文里标出的人名 / 书名 / 术语一览。
// 同一个词(同一条名录)并成一行:写它是什么、在本卷标了几处;点一下跳到第一处并打开它的小卡(与在正文里点那个词是同一张卡),
// 再点跳到下一处。正文里每一节只在第一次出现处标,所以「标了几处」= 出现在几节里,不是全文出现次数(全库出现几处看小卡)。
const KINDS = ['person', 'book', 'term'];
const FILTERS = [{ value: 'all', label: '全部' }].concat(KINDS.map((k)=>({ value: k, label: DIANJI_ENTITY_KIND_LABELS[k] })));

// entsByPara(每段认出的实体,见 utils/dianjiEntities.chapterEntities)→ 一词一行,按第一次出现的先后;
// at = 这个词在本卷各处的定位键「段号:字位」(与正文里标注的键同一种写法)
export function chapterEntityList(entsByPara){
	const rows = [];
	const byId = new Map();
	(entsByPara || []).forEach((list, p)=>{
		(list || []).forEach((x)=>{
			const ent = (x && x.ent) || {};
			const id = ent.id || `${ent.kind}:${ent.label}`;
			let row = byId.get(id);
			if(!row){
				row = { id, kind: ent.kind, label: ent.label || ent.surface || '', sub: ent.sub || '', user: !!ent.user, surfaces: [], at: [] };
				byId.set(id, row);
				rows.push(row);
			}
			row.at.push(`${p}:${x.start}`);
			const s = ent.surface || ent.label;
			if(s && row.surfaces.indexOf(s) < 0){ row.surfaces.push(s); }
		});
	});
	return rows;
}

export default function DianJiEntityPanel({ rows, enabled, ready, activeKey, onOpen, onEnable }){
	const [kind, setKind] = React.useState('all');
	if(!enabled){
		return (
			<div className="dianji-side-empty">
				<p>正文里没有标出人名、书名、术语(「Aa」→ 显示里关掉了)。</p>
				<XQButton size="small" onClick={onEnable}>标出来</XQButton>
			</div>
		);
	}
	if(!ready){ return <XQState status="loading" title="正在读人名、术语名录…" layout="inline" />; }
	if(!rows.length){
		return <p className="dianji-side-hint">这一卷没认出人名、书名、术语。读到想标的词:选中它点「⋯ → 加进词表」,以后全书库都会标出来。</p>;
	}
	const counts = {};
	rows.forEach((r)=>{ counts[r.kind] = (counts[r.kind] || 0) + 1; });
	// 换了一卷、这一卷没有选着的那一种:按「全部」显示(不留一页空白)
	const k0 = kind === 'all' || counts[kind] ? kind : 'all';
	const shown = k0 === 'all' ? rows : rows.filter((r)=>r.kind === k0);
	const groups = KINDS.map((k)=>({ kind: k, rows: shown.filter((r)=>r.kind === k) })).filter((g)=>g.rows.length);
	return (
		<div className="dianji-ents">
			<XQSegmented className="dianji-ents-filter" name="dianji-ents-kind" aria-label="只看哪一种" value={k0}
				options={FILTERS.filter((f)=>f.value === 'all' || counts[f.value]).map((f)=>(f.value === 'all' ? f : { ...f, label: `${f.label} ${counts[f.value]}` }))}
				onChange={(e)=>setKind(e.target.value)} />
			<p className="dianji-side-hint">本卷认出 {rows.length} 个词;正文里每一节只在第一次出现处标。点词跳到那一处,再点跳到下一处。</p>
			{groups.map((g)=>(
				<section key={g.kind} className="dianji-ents-group" aria-label={`${DIANJI_ENTITY_KIND_LABELS[g.kind]} ${g.rows.length} 个`}>
					<h4>{DIANJI_ENTITY_KIND_LABELS[g.kind]}<i>{g.rows.length}</i></h4>
					<ul>
						{g.rows.map((r)=>{
							const at = r.at.indexOf(activeKey);
							const other = r.surfaces.filter((s)=>s !== r.label);
							return (
								<li key={r.id}>
									<button type="button" className={`dianji-ents-row horosa-script-keep${at >= 0 ? ' is-on' : ''}`} aria-current={at >= 0 ? 'true' : undefined}
										onClick={()=>onOpen(r.at[at >= 0 ? (at + 1) % r.at.length : 0])}
										title={r.at.length > 1 ? (at >= 0 ? `跳到下一处(本卷标了 ${r.at.length} 处)` : `跳到第一处(本卷标了 ${r.at.length} 处,再点跳到下一处)`) : '跳到这一处,打开说明'}>
										<span className={`dianji-entcard-kind is-${r.kind}`} aria-hidden="true">{DIANJI_ENTITY_KIND_LABELS[r.kind]}</span>
										<b>{r.label}</b>
										{other.length && r.kind !== 'book' ? <em>文中作「{other.join('」「')}」</em> : null}
										<span className="dianji-ents-n">{at >= 0 && r.at.length > 1 ? `第 ${at + 1} / ${r.at.length} 处` : `${r.at.length} 处`}</span>
									</button>
								</li>
							);
						})}
					</ul>
				</section>
			))}
		</div>
	);
}
