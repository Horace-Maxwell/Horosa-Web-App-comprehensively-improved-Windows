import React from 'react';
import { XQButton, XQState, XQSelect, XQInputNumber, XQSegmented } from '../../xq-ui';
import { fetchDianjiScanPage, dianjiErrorText } from '../../../services/dianji';
import { createDeferredResizeObserver } from '../../../utils/deferredResizeObserver';

// 影印本翻页:原书扫描页(公有领域,维基共享资源)。第一次看某一页要联网,本机计算服务取来后留在本机缓存,之后不联网。
// 顶上:哪一册(多册时)· 第几页 / 共几页(可直接输入)· 上一页 / 下一页 · 适屏 / 原大(分段按钮,文字不随状态变);下一页提前取好,翻得快。
// 适屏 = 整页落进阅读区可见的高度(按滚动区实测,不靠视口单位 —— 应用外壳缩放下视口单位不准)。
// 键盘:← → 翻页(由阅读器转来)。只是原书影像,不提供文字 —— 文字以阅读层为准(有的话)。

export function clampPage(p, pages){ const n = Math.max(1, Number(pages) || 1); const v = Math.round(Number(p) || 1); return Math.max(1, Math.min(n, v)); }

export default function DianJiScan({ scans, vol, onVol, page, onPage, title }){
	const list = Array.isArray(scans) ? scans : [];
	const v = Math.max(0, Math.min(list.length - 1, vol || 0));
	const scan = list[v] || null;
	const pages = scan ? Math.max(1, Number(scan.pages) || 1) : 1;
	const p = clampPage(page, pages);
	const [url, setUrl] = React.useState('');
	const [err, setErr] = React.useState('');
	const [busy, setBusy] = React.useState(false);
	const [fit, setFit] = React.useState(true);
	const seq = React.useRef(0);
	const stageRef = React.useRef(null);
	const [fitH, setFitH] = React.useState(0);
	// 适屏高度 = 滚动区可见高度 − 影像区在滚动区里的起点(留一点底边)。版面定下来之前量不准:
	// 挂上后隔一帧再量,图取到后再量,滚动区或翻页条尺寸变了也再量
	const calcFit = React.useCallback(()=>{
		const stage = stageRef.current;
		const box = stage && stage.closest ? stage.closest('.dianji-reader-text, .dianji-compare-scroll') : null;
		if(!stage || !box || !box.clientHeight){ return; }
		let y = 0; let n = stage;
		while(n && n !== box){ y += n.offsetTop || 0; n = n.offsetParent; }
		const h = Math.max(240, box.clientHeight - (n === box ? y : 0) - 24);
		setFitH((v)=>(Math.abs(v - h) < 2 ? v : h));
	}, []);
	React.useEffect(()=>{
		const stage = stageRef.current;
		const box = stage && stage.closest ? stage.closest('.dianji-reader-text, .dianji-compare-scroll') : null;
		calcFit();
		const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(calcFit) : 0;
		const ro = box ? createDeferredResizeObserver(()=>calcFit()) : null;   // 统一入口:回调推到下一帧,不在同一帧改祖先尺寸
		if(!ro){ return ()=>{ if(raf){ cancelAnimationFrame(raf); } }; }
		ro.observe(box);
		const bar = stage.previousElementSibling;
		if(bar){ ro.observe(bar); }
		// 影像区上面的卷名、说明等字体载入后会变高:看着影像区所在的那一栏
		let host = stage.parentElement;
		while(host && host !== box){ ro.observe(host); host = host.parentElement; }
		return ()=>{ ro.disconnect(); if(raf){ cancelAnimationFrame(raf); } };
	}, [scan, calcFit]);
	const load = React.useCallback(()=>{
		if(!scan){ return; }
		const mySeq = (seq.current += 1);
		setBusy(true); setErr('');
		fetchDianjiScanPage(scan.file, p, 1280).then((u)=>{
			if(mySeq !== seq.current){ return; }
			setUrl(u); setBusy(false);
			if(p < pages){ fetchDianjiScanPage(scan.file, p + 1, 1280).catch(()=>{}); }   // 预取下一页
		}).catch((e)=>{ if(mySeq !== seq.current){ return; } setErr(dianjiErrorText(e)); setBusy(false); });
	}, [scan, p, pages]);
	React.useEffect(()=>{ load(); }, [load]);
	React.useEffect(()=>{ if(url){ calcFit(); } }, [url, calcFit]);
	if(!scan){ return <XQState status="empty" title="这本书没有影印本" />; }
	return (
		<div className="dianji-scan">
			<div className="dianji-scan-bar" role="group" aria-label="影印本翻页">
				{list.length > 1 ? (
					<XQSelect size="small" value={v} onChange={(x)=>{ onVol(x); onPage(1); }} options={list.map((s, i)=>({ value: i, label: `${s.label || `第 ${i + 1} 册`}(${s.pages} 页)` }))} style={{ width: 200 }} dropdownMatchSelectWidth={false} aria-label="选哪一册" />
				) : <span className="dianji-scan-vol">{scan.label || '全书'}</span>}
				<span className="dianji-scan-nav">
					<XQButton size="small" disabled={p <= 1} onClick={()=>onPage(p - 1)} aria-label="上一页">‹ 上一页</XQButton>
					<span className="dianji-scan-n">第 <XQInputNumber size="small" min={1} max={pages} value={p} onChange={(x)=>{ if(x){ onPage(clampPage(x, pages)); } }} aria-label="跳到第几页" style={{ width: 72 }} /> / {pages} 页</span>
					<XQButton size="small" disabled={p >= pages} onClick={()=>onPage(p + 1)} aria-label="下一页">下一页 ›</XQButton>
				</span>
				<XQSegmented name="dianji-scan-fit" aria-label="影印页大小" className="dianji-scan-fit" style={{ flex: '0 0 auto', width: 'auto' }} value={fit ? 'fit' : 'full'} options={[{ value: 'fit', label: '适屏' }, { value: 'full', label: '原大' }]} onChange={(e)=>setFit(e.target.value === 'fit')} />
				{scan.institution ? <span className="dianji-scan-src">{scan.institution}藏 · 公有领域影像</span> : null}
			</div>
			<div ref={stageRef} className={`dianji-scan-stage${fit ? ' is-fit' : ''}`}>
				{err ? <XQState status="error" title="这一页没取到" error={err} onRetry={load} /> : null}
				{!err && busy && !url ? <XQState status="loading" title="正在取原书这一页…" /> : null}
				{!err && url ? <img src={url} alt={`${title || ''} ${scan.label || ''} 第 ${p} 页(原书影像)`} className={busy ? 'is-busy' : ''} style={fit && fitH ? { maxHeight: fitH } : undefined} onLoad={calcFit} draggable={false} /> : null}
			</div>
		</div>
	);
}
