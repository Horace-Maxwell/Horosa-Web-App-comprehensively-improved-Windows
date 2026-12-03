import React from 'react';
import { message } from 'antd';
import { XQButton, XQModal } from '../xq-ui';
import { removeDianjiFigures, dianjiErrorText, DIANJI_FIGURES_CHANGED_EVENT } from '../../services/dianji';
import { useDianjiFigureStatus } from './reader/DianJiFigure';
import { useFigurePackJob, installFigurePackFile, cancelFigurePackInstall } from './figurePackJob';
import { openExternalUrl } from '../../utils/aiAnalysisDesktop';
import { HOROSA_RELEASES_URL, DIANJI_FIGURE_PACK_ASSET } from '../../utils/horosaLinks';

// 书目详情里的「原书图版」:图版是可选数据(约 139 MB,不随安装包)。选典籍图版包(.zip)安装:在本页解包、逐张交给本机计算服务
// (只收库里登记过、内容指纹与文件名一致的图);可取消、看得到进度;装过的同一幅跳过。卸掉 = 删掉本机装的图版(要确认;可再装)。
// 装的那件事是整页一份(figurePackJob):收起详情、换一本书都不打断,回到这里还看得到进度。
const mb = (n)=>`${Math.max(0.1, Math.round((Number(n) || 0) / 1024 / 1024 * 10) / 10)} MB`;
const changed = ()=>{ try{ window.dispatchEvent(new CustomEvent(DIANJI_FIGURES_CHANGED_EVENT)); }catch(e){ /* 没有窗口 */ } };

export default function DianJiFigurePack({ figureCount }){
	const status = useDianjiFigureStatus();
	const inputRef = React.useRef(null);
	const prog = useFigurePackJob();   // { done, total } | null
	const [confirmRemove, setConfirmRemove] = React.useState(false);
	const pickBtnRef = React.useRef(null);
	const cancelBtnRef = React.useRef(null);
	// 按钮与进度条互换时焦点别掉回页面顶层:开装 → 落到「取消」,装完 / 取消 → 回到「安装图版包…」
	const prevBusy = React.useRef(false);
	const pick = ()=>{ if(inputRef.current){ inputRef.current.value = ''; inputRef.current.click(); } };
	const onFile = (e)=>{ const file = e && e.target && e.target.files ? e.target.files[0] : null; if(file){ installFigurePackFile(file); } };
	const cancel = cancelFigurePackInstall;
	const remove = async ()=>{
		setConfirmRemove(false);
		try{
			const r = await removeDianjiFigures();
			changed();
			message.success(`已卸掉图版(${r.removed || 0} 幅);要看图时再装一次即可`);
		}catch(ex){ message.error(dianjiErrorText(ex)); }
	};
	const st = status || {};
	const busy = !!prog;
	React.useEffect(()=>{
		if(busy && !prevBusy.current && cancelBtnRef.current){ cancelBtnRef.current.focus(); }
		if(!busy && prevBusy.current && pickBtnRef.current){ pickBtnRef.current.focus(); }
		prevBusy.current = busy;
	}, [busy]);
	const line = !status ? '正在看本机装没装图版…'
		: st.offline ? '本机计算服务暂时连不上,看不到图版装没装(稍后自动再查)'
		: st.installed > 0 ? `本机已装图版 ${st.installed} / ${st.total} 幅(${mb(st.bytes)})${st.complete ? '' : ':还有没装上的,可再选图版包补装'}`
		: `本机没装图版:阅读时这本书的 ${figureCount} 幅原书图只显示图名`;
	return (
		<section className="dianji-panel-sec dianji-figpack" aria-label="原书图版">
			<h3>原书图版</h3>
			<p className="dianji-note" role="status" aria-live="polite">{line}</p>
			<p className="dianji-note">图版是可选数据(全库约 139 MB,不随安装包):在星阙发布页随版本附带的「典籍图版包」({DIANJI_FIGURE_PACK_ASSET})下载后,点「安装图版包…」选它,阅读时原书图就画在原处。</p>
			{busy ? (
				<div className="dianji-figpack-prog">
					<progress max={prog.total || 1} value={prog.done} aria-label="图版安装进度" />
					<span>{prog.total ? `${prog.done} / ${prog.total} 幅` : '正在读图版包…'}</span>
					<XQButton size="small" onClick={cancel} ref={cancelBtnRef}>取消</XQButton>
				</div>
			) : (
				<div className="dianji-panel-actions">
					<XQButton size="small" onClick={pick} ref={pickBtnRef}>{st.installed > 0 ? '补装 / 重装图版包…' : '安装图版包…'}</XQButton>
					<XQButton size="small" onClick={()=>openExternalUrl(HOROSA_RELEASES_URL)}>打开发布页</XQButton>
					{st.installed > 0 ? <XQButton size="small" onClick={()=>setConfirmRemove(true)}>卸掉图版</XQButton> : null}
				</div>
			)}
			<input ref={inputRef} type="file" accept=".zip,application/zip" style={{ display: 'none' }} onChange={onFile} aria-hidden="true" tabIndex={-1} />
			<XQModal open={confirmRemove} title="卸掉全部图版" okText="卸掉" cancelText="取消" onOk={remove} onCancel={()=>setConfirmRemove(false)} destroyOnClose>
				<p>会删掉本机装的<b>全部典籍</b>的图版:共 {st.installed || 0} 幅原书图({mb(st.bytes)}),不只这一本。书的文字、划线与批注都不受影响;要看图时再选图版包装一次即可。</p>
			</XQModal>
		</section>
	);
}
