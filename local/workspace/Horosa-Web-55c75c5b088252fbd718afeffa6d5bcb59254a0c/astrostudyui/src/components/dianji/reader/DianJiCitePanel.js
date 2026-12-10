import React from 'react';
import { XQButton, XQSegmented } from '../../xq-ui';
import { DIANJI_CITE_FORMATS, DIANJI_CITE_FORMAT_LABELS } from '../../../utils/dianjiCiteFormat';

// 右栏「引用」页:这一卷和 AI 分析、和别处文章之间的来往,集中在一页 ——
// ① 整卷加入 AI 分析的参考(原在「本书」页);② 本卷的引文一条一行(与段旁「⋯」的「被引」是同一批记录:一条引文跨几段,
// 那几段的「⋯」各算一次,这里一行写段号范围),点了跳到它的头一段;存回的 AI 解释在「笔记」页;
// ③ 复制出处的写法(与「Aa → 显示」里的是同一个设置),下面按读着的那一段现写一份样子。

// citeRecs = 每段的引文记录(utils/dianjiCite.listChapterCiteRecs 的 byPara)→ 一条引文一行(按资料并),按头一段的段序;
// 段号用页边段号(nums;没有页边段号的块退回块序 + 1)
export function chapterCitationList(citeRecs, nums){
	const byId = new Map();
	Object.keys(citeRecs || {}).map(Number).filter((p)=>Number.isInteger(p)).sort((a, b)=>a - b).forEach((p)=>{
		(citeRecs[p] || []).forEach((r)=>{
			const it = byId.get(r.materialId);
			if(it){ it.to = Math.max(it.to, p); if(r.active){ it.active = true; } return; }
			byId.set(r.materialId, { id: r.materialId, from: p, to: p, name: r.name || '', citeNo: r.citeNo, active: !!r.active });
		});
	});
	const noOf = (p)=>(nums && nums[p]) || p + 1;
	return Array.from(byId.values()).sort((x, y)=>x.from - y.from || x.to - y.to).map((x)=>({ ...x, fromNo: noOf(x.from), toNo: noOf(x.to) }));
}

export default function DianJiCitePanel({ whole, wholeCited, onCiteWhole, citeDisabled, citations = [], onOpenPara, citeFormat, onCiteFormat, preview }){
	return (
		<div className="dianji-cites">
			{whole ? (
				<section>
					<h4>这一卷</h4>
					<XQButton onClick={onCiteWhole} disabled={citeDisabled} aria-pressed={wholeCited}>{wholeCited ? '整卷已在参考里 · 移出' : '整卷加入 AI 分析的参考'}</XQButton>
					<p className="dianji-side-hint">加入后到「AI分析」提问,模型会按这段原文作答并标注出处。只引一段:段落右侧「⋯」→「加入 AI 分析的参考」(或按 Q)。</p>
				</section>
			) : null}
			<section aria-label="本卷引进 AI 分析的原文">
				<h4>本卷引进 AI 分析的原文<i aria-hidden="true">{citations.length}</i><span className="dianji-sr-only">,{citations.length} 处</span></h4>
				{citations.length ? (
					<ul className="dianji-cites-list">
						{citations.map((x)=>(
							<li key={x.id}>
								<button type="button" onClick={()=>onOpenPara(x.from)} title="跳到引的那一段">
									<span className="dianji-cites-no">{x.fromNo === x.toNo ? `第 ${x.fromNo} 段` : `第 ${x.fromNo}–${x.toNo} 段`}</span>
									{x.active ? <span className="dianji-cites-n">现在在参考里</span> : null}
									<span className="dianji-cites-name horosa-script-keep">{x.citeNo ? `〔典${x.citeNo}〕` : ''}{x.name}</span>
								</button>
							</li>
						))}
					</ul>
				) : <p className="dianji-side-hint">这一卷还没有原文引进 AI 分析。</p>}
				<p className="dianji-side-hint">段旁「⋯」里的「被引 N 次」还算上存回的 AI 解释,那些在「笔记」页。</p>
			</section>
			<section aria-label="复制出处的写法">
				<h4>复制出处的写法</h4>
				<XQSegmented name="dianji-side-cite-format" aria-label="复制出处的写法" value={citeFormat}
					options={DIANJI_CITE_FORMATS.map((k)=>({ value: k, label: DIANJI_CITE_FORMAT_LABELS[k] }))} onChange={(e)=>onCiteFormat(e.target.value)} />
				{preview ? <figure className="dianji-cites-sample"><figcaption className="dianji-sr-only">按读着的那一段写出来的样子</figcaption><pre className="dianji-cites-preview horosa-script-keep">{preview}</pre></figure> : null}
				<p className="dianji-side-hint">选中文字点「复制带出处」、或段旁「⋯」→「复制本段」时用这种写法;与「Aa → 显示」里的是同一个设置。</p>
			</section>
		</div>
	);
}
