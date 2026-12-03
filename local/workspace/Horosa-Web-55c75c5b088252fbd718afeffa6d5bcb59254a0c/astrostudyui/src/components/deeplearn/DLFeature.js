import React from 'react';
import { XQSegmented, XQInputNumber, XQTabs } from '../xq-ui';
import * as AstroText from '../../constants/AstroText';
import { formatZoneLabel } from '../../utils/zoneText';   // 时区一律 UTC±HH:MM
import { FATE_EVENT_GROUPS } from '../../utils/localdeeplearn';

// 命主实况问卷:某张命盘本人的真实情况(六亲 / 富贵程度 / 职业 / 死亡方式)。
//   每题三态:是非题「是 / 否 / 不详」、数值题空着 = 不详;缺省一律「不详」——「已知为否」与「没有资料」分开,
//   不详的题不发给 AI、也不进验证统计(验证页用「我的命盘」做样本时就读这里)。
//   底部的「返回列表 / 保存」在抽屉自己的页脚里(recordDrawers),内容多长都钉在底边。
//   答案先写进 astro.deeplearn(不可变更新),点「保存」才落盘。
const YN = [{ value: 1, label: '是' }, { value: 0, label: '否' }, { value: 'unknown', label: '不详' }];
const filled = (vals)=>Object.keys(vals || {}).filter((k)=>vals[k] !== null && vals[k] !== undefined && vals[k] !== '').length;

export default function DLFeature({ deeplearn, dispatch, birth, gender, lon, lat, zone, name }){
	const [tab, setTab] = React.useState('10000');
	if(!deeplearn){ return null; }
	const set = (gid, key, val)=>{
		const vk = `Val${gid}`;
		const next = { ...deeplearn, [vk]: { ...(deeplearn[vk] || {}), [key]: val } };
		if(dispatch){ dispatch({ type: 'astro/save', payload: { deeplearn: next } }); }
	};
	const v = (f)=>(f && f.value !== undefined ? f.value : f);
	const b = v(birth);
	const dtstr = b && typeof b.format === 'function' ? b.format('yyyy-MM-dd HH:mm:ss') : `${b || ''}`;
	const who = [v(name), AstroText.Gender[`${v(gender)}`], dtstr, formatZoneLabel(v(zone)) || v(zone), v(lon) && v(lat) ? `${v(lon)} ${v(lat)}` : ''].filter(Boolean).join(' · ');
	const items = FATE_EVENT_GROUPS.map((g)=>{
		const evts = deeplearn[`Evt${g.id}`] || g.events;
		const vals = deeplearn[`Val${g.id}`] || {};
		const total = Object.keys(evts).length;
		const n = filled(vals);
		return {
			key: g.id,
			label: <span>{g.title}<em className="dl-tab-n" aria-label={`已填 ${n} 题,共 ${total} 题`}>{n} / {total}</em></span>,
			children: (
				<div className="dl-grid" role="list" aria-label={g.title}>
					{Object.keys(evts).map((key)=>{
						const rec = evts[key];
						const val = vals[key];
						const unknown = val === null || val === undefined || val === '';
						return (
							<div key={key} role="listitem" className={`dl-row${unknown ? ' is-unknown' : ''}`}>
								<span className="dl-label" id={`dl-${key}`}>{rec.label}</span>
								{rec.type === 0 ? (
									<XQSegmented size="small" className="dl-yn" name={`dl-${g.id}-${key}`} aria-labelledby={`dl-${key}`} value={unknown ? 'unknown' : Number(val)} options={YN}
										onChange={(e)=>set(g.id, key, e.target.value === 'unknown' ? null : e.target.value)} />
								) : (
									<XQInputNumber size="small" className="dl-num" min={0} step={1} value={unknown ? null : val} placeholder="不详"
										aria-labelledby={`dl-${key}`} onChange={(x)=>set(g.id, key, x === null || x === undefined || x === '' ? null : x)} />
								)}
							</div>
						);
					})}
				</div>
			),
		};
	});
	return (
		<div className="dl-feature">
			<p className="dl-who">{who}</p>
			<p className="dl-hint">只填有把握的;没把握就留「不详」—— 不详的不发给 AI,也不进验证统计。</p>
			<XQTabs activeKey={tab} onChange={setTab} items={items} />
		</div>
	);
}
