import React from 'react';
import { message, Modal } from 'antd';
import { XQModal, XQButton, XQSelect, XQSegmented, XQInput } from '../xq-ui';
import { ASK_CATEGORIES, OUTCOME_STATUS, caseVerdictOf, judgmentLocked, validOutcomeDate, outcomeDateBeforeCast, statsExclusionReason, saveCaseVerdict } from '../../utils/caseOutcome';
import { getCaseTypeLabel } from '../../utils/localcases';

// 事盘「断语与结果」:问事类别 · 当时的断语 · 结果 · 应期 · 结果说明(存法与口径见 utils/caseOutcome.js)。
//   · 结果第一次回填前断语可改;回填之后断语锁住(改回待回访也不解锁)。第一次回填时先确认一次(不可逆)。
//   · 真要改锁住的断语:「撤销锁定并改断语」,旧断语留档、记录上永久注明「回填结果后改过」—— 预先登记的要点是改动公开(开放科学的预先登记规范)。
//   · 不计入应验率的(没写断语 / 补录 / 回填后改过)在表上写明原因。
//   · 有没保存的改动时关闭先问(与命主实况、验证页同一套);页脚次要在前、主操作最右。
export default function CaseVerdictModal({ record, open, onClose, onSaved }){
	const v0 = React.useMemo(()=>caseVerdictOf(record), [record]);
	const init = React.useCallback(()=>({ cat: v0.askCategory, jt: v0.judgment ? v0.judgment.text : '', status: v0.outcome.status, date: v0.outcome.date, note: v0.outcome.note }), [v0]);
	const [f, setF] = React.useState(init);
	const [revising, setRevising] = React.useState(false);
	React.useEffect(()=>{ setF(init()); setRevising(false); }, [init]);
	if(!record){ return null; }
	const set = (k)=>(val)=>setF((x)=>({ ...x, [k]: val }));
	const base = init();
	const dirty = ['cat', 'jt', 'status', 'date', 'note'].some((k)=>`${f[k] || ''}` !== `${base[k] || ''}`);
	const locked = judgmentLocked(v0);
	const editable = !locked || revising;
	const dateOk = validOutcomeDate(f.date);
	const dateBefore = dateOk && outcomeDateBeforeCast(record, f.date);
	const reason = statsExclusionReason(v0);
	const doSave = ()=>{
		const r = saveCaseVerdict(record.cid, { askCategory: f.cat, judgmentText: f.jt, status: f.status, date: f.date, note: f.note, reviseJudgment: revising });
		if(!r.ok){ message.error(r.reason === 'missing' ? '这条事盘已经不在了' : (r.reason === 'date' || r.reason === 'before' ? '应期写得不对' : '没能保存:本机存储写不进')); return; }
		message.success('已保存断语与结果');
		if(onSaved){ onSaved(r.record); }
		onClose();
	};
	const save = ()=>{
		if(!dateOk){ message.warning('应期写成 年-月-日,比如 2026-10-28'); return; }
		if(dateBefore){ message.warning('应期早于起课那天:请核对'); return; }
		// 第一次回填结果:断语从此锁住,先说清楚
		if(!locked && f.status !== 'pending'){
			Modal.confirm({ title: '回填结果后,断语就锁住了', content: f.jt ? '之后再改断语要走「撤销锁定并改断语」,记录上会永久注明。确定现在回填吗?' : '这一课还没写断语:回填后就不能补写了(补录的不计入应验率)。确定现在回填吗?',
				okText: '回填结果', cancelText: '再想想', onOk: doSave });
			return;
		}
		if(revising){
			Modal.confirm({ title: '改锁住的断语', content: '旧断语会留档,记录上永久注明「回填结果后改过断语」,这一条不再计入应验率。确定吗?', okText: '确定改', cancelText: '取消', onOk: doSave });
			return;
		}
		doSave();
	};
	const close = ()=>{
		if(!dirty){ onClose(); return; }
		let ref = null;
		ref = Modal.confirm({ title: '断语与结果有没保存的改动', closable: true, okText: '保存', cancelText: '继续写',
			content: <span>要先保存吗?<XQButton size="small" type="link" onClick={()=>{ if(ref){ ref.destroy(); } onClose(); }}>不保存</XQButton></span>,
			onOk: (closeConfirm)=>{ closeConfirm(); save(); } });
	};
	const title = record.event || '未命名';
	return (
		<XQModal open={open} title={`断语与结果:${title}`} width={600} onCancel={close} maskClosable={false} destroyOnClose className="case-verdict-modal"
			footer={<div className="case-verdict-foot"><XQButton onClick={close}>取消</XQButton><XQButton type="primary" onClick={save}>保存</XQButton></div>}>
			<p className="case-verdict-who">{getCaseTypeLabel(record.caseType)} · 起课 {record.divTime}{record.pos ? ` · ${record.pos}` : ''}</p>
			{reason ? <p className="case-verdict-note" role="note">这一条不计入应验率:{reason}</p> : null}
			<div className="case-verdict-grid">
				<label htmlFor="cv-cat">问事类别</label>
				<div><XQSelect id="cv-cat" value={f.cat || undefined} onChange={(x)=>set('cat')(x || '')} allowClear placeholder="选一类" options={ASK_CATEGORIES.map((c)=>({ value: c, label: c }))} style={{ width: 180 }} aria-label="问事类别" /></div>

				<label htmlFor="cv-j">当时的断语</label>
				<div>
					{editable ? (
						<React.Fragment>
							<XQInput.TextArea id="cv-j" value={f.jt} onChange={(e)=>set('jt')(e.target.value)} autoSize={{ minRows: 2, maxRows: 6 }} maxLength={600} placeholder="起课时怎么断的(成不成、应在何时、何方…)" aria-describedby="cv-j-help" />
							<small id="cv-j-help" className="case-verdict-help">{revising ? '改锁住的断语:旧断语留档,记录上永久注明' : `${v0.judgment && v0.judgment.at ? `记于 ${v0.judgment.at}(本机时间);` : ''}回填结果之后就锁住`}</small>
						</React.Fragment>
					) : (
						<div className="case-verdict-locked">
							<p>{v0.judgment ? v0.judgment.text : <span className="case-verdict-muted">当时没写断语</span>}</p>
							<small>{v0.judgment && v0.judgment.at ? `记于 ${v0.judgment.at}(本机时间) · ` : ''}结果已回填,断语锁住{v0.judgment && v0.judgment.revisedAfterOutcome ? ' · 回填结果后改过' : ''}</small>
							{v0.judgment ? <XQButton size="small" type="link" onClick={()=>setRevising(true)}>撤销锁定并改断语…</XQButton> : null}
						</div>
					)}
				</div>

				<span id="cv-st-l" className="case-verdict-label">结果</span>
				<div><XQSegmented name="cv-status" aria-labelledby="cv-st-l" value={f.status} options={OUTCOME_STATUS.map((o)=>({ value: o.value, label: o.label }))} onChange={(e)=>set('status')(e.target.value)} /></div>

				<label htmlFor="cv-date">应期</label>
				<div>
					<XQInput id="cv-date" value={f.date} onChange={(e)=>set('date')(e.target.value)} placeholder="如 2026-10-28" style={{ width: 180 }} status={dateOk && !dateBefore ? undefined : 'error'} aria-invalid={!dateOk || dateBefore} aria-describedby="cv-date-help" />
					<small id="cv-date-help" className="case-verdict-help" role={dateOk && !dateBefore ? undefined : 'alert'}>{!dateOk ? '写成 年-月-日' : (dateBefore ? '应期早于起课那天,请核对' : '实际发生的日子;没发生或说不准就空着')}</small>
				</div>

				<label htmlFor="cv-note">结果说明</label>
				<div><XQInput.TextArea id="cv-note" value={f.note} onChange={(e)=>set('note')(e.target.value)} autoSize={{ minRows: 2, maxRows: 6 }} maxLength={600} placeholder="后来怎样(一两句)" /></div>
			</div>
		</XQModal>
	);
}
