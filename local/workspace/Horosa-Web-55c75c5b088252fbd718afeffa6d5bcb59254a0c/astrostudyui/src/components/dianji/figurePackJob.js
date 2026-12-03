import React from 'react';
import { message } from 'antd';
import { putDianjiFigure, dianjiErrorText, DIANJI_FIGURES_CHANGED_EVENT } from '../../services/dianji';
import { readFigurePack, installFigurePack, figurePackError } from '../../utils/dianjiFigurePack';

// 装典籍图版包是整页一件事,不挂在某一个面板上:书目详情收起、换了一本书、进了阅读页,装照样往下走,进度在哪儿都看得到;
// 只有点「取消」才停(此前装的控制器跟着详情面板卸载,点一下别的书就悄悄取消了)。
// 状态:{ prog: { done, total } | null };订阅者在状态变了时重画。结果用全局提示报(装完时人可能在别的页面)。
const job = { prog: null, ctl: null, seq: 0 };
const subs = new Set();
const emit = ()=>{ subs.forEach((fn)=>{ try{ fn(); }catch(e){ /* 单个订阅者出错不连坐 */ } }); };
const changed = ()=>{ try{ window.dispatchEvent(new CustomEvent(DIANJI_FIGURES_CHANGED_EVENT)); }catch(e){ /* 没有窗口 */ } };
const setProg = (p)=>{ job.prog = p; emit(); };

export function figurePackProgress(){ return job.prog; }
export function useFigurePackJob(){
	const [, force] = React.useReducer((x)=>x + 1, 0);
	React.useEffect(()=>{ subs.add(force); return ()=>{ subs.delete(force); }; }, []);
	return job.prog;
}

export async function installFigurePackFile(file){
	if(!file){ return null; }
	const mySeq = (job.seq += 1);   // 又选了一个包:前一次的回包不再写
	if(job.ctl){ job.ctl.abort(); }
	const ctl = typeof AbortController === 'function' ? new AbortController() : null;
	job.ctl = ctl;
	setProg({ done: 0, total: 0 });
	let pack;
	try{ pack = await readFigurePack(file); }catch(ex){
		if(mySeq !== job.seq){ return null; }
		job.ctl = null; setProg(null);
		message.error(figurePackError(ex && ex.code));
		return null;
	}
	if(mySeq !== job.seq){ return null; }   // 读包时点了「取消」(cancel 已作废这一次):静默丢掉
	setProg({ done: 0, total: pack.entries.length });
	const r = await installFigurePack(pack, { put: putDianjiFigure, signal: ctl ? ctl.signal : undefined, onProgress: (done, total)=>{ if(mySeq === job.seq){ setProg({ done, total }); } } });
	if(mySeq !== job.seq){ return null; }
	if(job.ctl === ctl){ job.ctl = null; }
	setProg(null);
	changed();
	if(r.cancelled){ message.info(`已取消:装上 ${r.written} 幅(装过的 ${r.skipped} 幅跳过);再选同一个包会接着装`); return r; }
	if(r.offline){ message.warning(`本机计算服务连不上了,已停在第 ${r.stoppedAt} 幅(装上 ${r.written} 幅):服务恢复后再选同一个包会接着装`, 10); return r; }
	if(r.failed.length){
		message.warning(`装上 ${r.written} 幅、跳过已装的 ${r.skipped} 幅;${r.failed.length} 幅没装上:${dianjiErrorText(new Error(r.failed[0].code))}`, 8);
		return r;
	}
	message.success(`图版装好了:新装 ${r.written} 幅${r.skipped ? `,已装过的 ${r.skipped} 幅跳过` : ''}${pack.missing.length ? `;包里缺 ${pack.missing.length} 幅` : ''}`);
	return r;
}

// 取消:装的阶段停在已装完的那几张;读包阶段(解 139 MB 的压缩包不能中途打断)当场复原,读完的结果作废
export function cancelFigurePackInstall(){
	const reading = job.prog && !job.prog.total;
	if(job.ctl){ job.ctl.abort(); }
	if(reading){ job.seq += 1; job.ctl = null; setProg(null); message.info('已取消安装图版'); }
}

// 不在详情面板里(阅读页图的占位处)也能装:临时建一个选文件框
export function pickFigurePack(){
	if(typeof document === 'undefined'){ return; }
	const input = document.createElement('input');
	input.type = 'file';
	input.accept = '.zip,application/zip';
	input.style.display = 'none';
	const drop = ()=>{ if(input.parentNode){ input.parentNode.removeChild(input); } };
	input.addEventListener('change', ()=>{
		const f = input.files && input.files[0];
		drop();
		if(f){ installFigurePackFile(f); }
	}, { once: true });
	// 选文件框里点了「取消」不会有 change:窗口拿回焦点后过一会儿收掉这个临时框
	window.addEventListener('focus', ()=>{ setTimeout(()=>{ if(!(input.files && input.files.length)){ drop(); } }, 1500); }, { once: true });
	document.body.appendChild(input);
	input.click();
}

export function __resetFigurePackJobForTests(){ job.prog = null; job.ctl = null; job.seq = 0; subs.clear(); }
