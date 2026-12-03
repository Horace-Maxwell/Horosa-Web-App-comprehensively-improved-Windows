import React from 'react';
import { message } from 'antd';
import { XQButton, XQState, XQModal, XQInput } from '../xq-ui';
import { AI_ANALYSIS_STORES, AI_ANALYSIS_SCHEMA_VERSION, listStoreRecords, putStoreRecord, mergeStoreRecord, buildMaterialSearchText, assertAiStoreDurable, getAiStoreHealth } from '../../utils/aiAnalysisStore';
import { parseMaterialFile, isSupportedMaterialFile, oversizeForBackend, MATERIAL_ACCEPT_ATTR, MATERIAL_BACKEND_MAX_BYTES, describeExtractTruncation, arrayBufferToBase64, sha256Hex, abortError, throwIfAborted } from '../../utils/aiAnalysisMaterial';
import { isEpubFile, parseEpub, epubErrorText } from '../../utils/dianjiEpub';
import { DIANJI_BOOK_TAG, pickSameFileBook, bookRecordFromParsed, refillBookRecord, isBookBodyMaterial } from '../../utils/dianjiBookTag';
import { waitForWorkspaceUi } from '../../utils/aiTools/workspaceBridge';
import { parseCiteKey } from '../../utils/dianjiCiteLinks';
import { citeHeadOf } from '../../utils/dianjiReanchor';
import { splitUserBook, charCountText } from '../../utils/dianjiText';
import { DIANJI_CITE_TAG } from '../../utils/dianjiCite';
import { datePartOf } from '../../utils/dateStrSafe';

// 我的藏书:与 AI 分析「资料库」是同一份数据的两个入口 —— 在这里加的书,在 AI 分析里就是资料(可挂进对话);
// 在资料库里上传的文档,在这里就是藏书(可分卷阅读、划线批注)。改名就在这里改;删除、标签、文件夹到资料库里做
// (删一本书要连带清掉对话里的引用与资料组合,那套清理只在资料库一处,这里给直达入口,不另写一份)。
// 加书:选文件 → 先预演(书名可改,显示分出多少卷、多少字)→ 确认才入库;同一份文件(同指纹)不重复加。

export const BOOK_TAG = DIANJI_BOOK_TAG;
// EPUB 在本页读成带卷名的文字版再入库(资料库里是一份 Markdown;只留文字,不留图片与版式)。
// 指纹用原 EPUB 文件的(同一份文件再加时能认出来);原件不存,存的是转出来的文字。
const readBuffer = (file, signal)=>new Promise((resolve, reject)=>{
	if(signal && signal.aborted){ reject(abortError()); return; }
	const r = new FileReader();
	const onAbort = ()=>{ try{ r.abort(); }catch(e){ /* 已读完 */ } reject(abortError()); };
	if(signal){ signal.addEventListener('abort', onAbort, { once: true }); }
	r.onload = ()=>{ if(signal){ signal.removeEventListener('abort', onAbort); } resolve(r.result); };
	r.onerror = ()=>{ if(signal){ signal.removeEventListener('abort', onAbort); } reject(r.error || new Error('file.read.failed')); };
	r.readAsArrayBuffer(file);
});
// opts.signal(可选):读大文件中途取消(读文件 / 解包 / 编码各步之间都看一眼)
export async function parseEpubAsMaterial(file, opts){
	const signal = opts && opts.signal ? opts.signal : null;
	const buf = await readBuffer(file, signal);
	throwIfAborted(signal);
	const book = await parseEpub(buf);
	throwIfAborted(signal);
	const base = `${file.name || '未命名'}`.replace(/\.epub$/i, '');
	const bytes = new TextEncoder().encode(book.text);
	const fileHash = await sha256Hex(buf);
	throwIfAborted(signal);
	const textHash = await sha256Hex(bytes);
	const originBlob = await arrayBufferToBase64(bytes.buffer);
	throwIfAborted(signal);
	return {
		name: book.title || base, fileName: `${base}.md`, fileExt: '.md', kind: 'md', size: bytes.length, mimeType: 'text/markdown',
		fileHash, textHash, originBlob,
		extractedText: book.text, extractMeta: { extractor: 'epub-local', sourceFormat: 'epub', sourceFileName: `${file.name || ''}`.slice(0, 200), ...(book.author ? { author: book.author.slice(0, 120) } : {}) },
		fromEpub: true,
	};
}
const textChars = (m)=>`${(m && m.extractedText) || ''}`.replace(/\s+/g, '').length;
const isCite = (m)=>Array.isArray(m && m.tags) && m.tags.indexOf(DIANJI_CITE_TAG) >= 0;
export const MINE_CITES_PAGE = 60;
// 补回正文:在库里现存的那一本上补(库内读改写 mergeStoreRecord),不拿打开列表时的旧快照整份盖 —— 那之后在别处改过的书名、
// 标签、文件夹照留。这本书已经不在了(刚在资料库里删掉)回 { rec: null }。回 { rec, textDrift }。
// 库暂时打不开(内存回退期)回 { rec: null, unavailable: true }:那时读到的「没有这本」不是库里的真值,不能当成「刚被删了」另建一本
// (先试开一次库再补;补的那一下才掉进内存回退的,同样按打不开算)
export async function refillBookBody(id, parsed, name, opts){
	let textDrift = false;
	const now = (opts && opts.now) || new Date().toISOString();
	try{ await assertAiStoreDurable(); }catch(e){ return { rec: null, textDrift, unavailable: true }; }
	const rec = await mergeStoreRecord(AI_ANALYSIS_STORES.materials, id, (cur)=>{
		if(!cur){ return null; }
		const r = refillBookRecord(cur, parsed, name, { schemaVersion: AI_ANALYSIS_SCHEMA_VERSION, now });
		textDrift = r.textDrift;
		return { ...r.rec, searchText: buildMaterialSearchText(r.rec) };
	});
	if(!rec && getAiStoreHealth().degraded){ return { rec: null, textDrift, unavailable: true }; }
	return { rec: rec || null, textDrift };
}
export const BOOK_STORE_UNAVAILABLE_TEXT = '藏书所在的数据库暂时打不开,稍后再试 —— 这本书没有改动,也没有另加一本';
// 到 AI 分析的「资料」页签(删除 / 标签 / 文件夹在那里管)
export async function openMaterialLibrary(){
	if(typeof window === 'undefined'){ return false; }
	window.dispatchEvent(new CustomEvent('horosa:navigate', { detail: { key: 'aianalysis' } }));
	const setInner = await waitForWorkspaceUi('setInnerTab', 3000);
	if(typeof setInner !== 'function'){ return false; }
	setInner('materials');
	return true;
}

export default function DianJiMine({ onOpen, onOpenCite }){
	const [list, setList] = React.useState(null);
	const [err, setErr] = React.useState('');
	const [draft, setDraft] = React.useState(null);   // { parsed, name, chapters, chars, duplicate }
	const [busy, setBusy] = React.useState('');
	const fileRef = React.useRef(null);
	const loadSeq = React.useRef(0);
	const workSeq = React.useRef(0);   // 读文件 / 入库:只认最后发起的那一次(中途关了确认卡、又选了别的文件,前一次的结果不再写屏)
	const readCtl = React.useRef(null);   // 读文件这一步的取消器(大文件读 / 抽文字要几秒到几十秒,可中途取消;WCAG 2.2.1 / 可用性启发式「用户控制与自由」)
	const [reading, setReading] = React.useState(false);
	const [renaming, setRenaming] = React.useState(null);   // { id, name, was }
	const [allCites, setAllCites] = React.useState(false);
	const confirming = React.useRef(false);
	const renameSeq = React.useRef(0);   // 收进藏书写库中:连按两下回车 / 确定只收一次
	const cancelRead = ()=>{
		if(readCtl.current){ readCtl.current.abort(); readCtl.current = null; }
		workSeq.current += 1;   // 之后回来的结果一律作废
		setReading(false); setBusy('');
		message.info('已取消读取');
	};
	const load = React.useCallback(()=>{
		const mySeq = (loadSeq.current += 1);
		setErr('');
		listStoreRecords(AI_ANALYSIS_STORES.materials).then((rows)=>{ if(mySeq !== loadSeq.current){ return; } setList((rows || []).filter((m)=>m && m.id).sort((a, b)=>`${b.createdAt || b.updatedAt || ''}`.localeCompare(`${a.createdAt || a.updatedAt || ''}`))); })   // 按加进来的先后(改名不让它跳到最前)
			.catch(()=>{ if(mySeq !== loadSeq.current){ return; } setErr('资料库读不到(本机存储不可用)'); });
	}, []);
	React.useEffect(()=>{ load(); }, [load]);

	const pick = async (e)=>{
		const file = e.target.files && e.target.files[0];
		e.target.value = '';
		if(!file){ return; }
		const epub = isEpubFile(file);
		if(!epub && !isSupportedMaterialFile(file)){ message.error('这种文件加不了:支持 EPUB、PDF、Word(.doc / .docx)、Markdown、纯文本'); return; }
		if(epub ? file.size > MATERIAL_BACKEND_MAX_BYTES : oversizeForBackend(file)){ message.error(`这个文件超过 ${MATERIAL_BACKEND_MAX_BYTES / 1024 / 1024} MB,加不了:可先拆成几册`); return; }
		const mySeq = (workSeq.current += 1);
		if(readCtl.current){ readCtl.current.abort(); }
		const ctl = typeof AbortController === 'function' ? new AbortController() : null;
		readCtl.current = ctl;
		setBusy(`正在读取「${file.name}」…`);
		setReading(true);
		try{
			const parsed = epub ? await parseEpubAsMaterial(file, { signal: ctl && ctl.signal }) : await parseMaterialFile(file, { signal: ctl && ctl.signal });
			if(mySeq !== workSeq.current){ return; }
			if(readCtl.current === ctl){ readCtl.current = null; }
			setReading(false);
			const text = `${parsed.extractedText || ''}`.trim();
			if(!text){ setBusy(''); message.error('这个文件里没有可读的文字(多半是扫描图片):可先用别的软件识别出文字再加'); return; }
			const chapters = splitUserBook(text);
			const duplicate = pickSameFileBook(list, parsed.fileHash);
			setDraft({ parsed, name: duplicate && duplicate.bodyOmitted && duplicate.name ? duplicate.name : `${parsed.name || file.name}`.replace(/\.(pdf|docx?|md|markdown|txt|epub)$/i, ''), chapters: chapters.length, chars: text.replace(/\s+/g, '').length, duplicate, truncated: describeExtractTruncation(parsed.extractMeta) });
		}catch(ex){
			// 只有用户点了「取消读取」才算取消;服务端抽取超时同样抛 AbortError,那要照常报错、复原界面
			if(mySeq !== workSeq.current || (ex && ex.name === 'AbortError' && ctl && ctl.signal.aborted)){ return; }
			setReading(false);
			message.error(epubErrorText(ex) || (epub ? '这本 EPUB 没读出来:文件可能已损坏' : '这个文件没读出来:确认本机计算服务在运行,或换一种格式再试'));
		}
		setBusy('');
	};
	const confirm = async ()=>{
		const d = draft;
		if(!d || confirming.current){ return; }
		const name = `${d.name || ''}`.trim().slice(0, 120);
		if(!name){ message.warning('书名不能为空'); return; }
		const mySeq = (workSeq.current += 1);
		confirming.current = true;
		setBusy('正在收进藏书…');
		try{
			const p = d.parsed;
			// 备份时没带正文的那本(同一文件):补回正文到原条目(库里现存那份),不另加一本(规则见 refillBookBody);
			// 那本刚被删掉了 → 照新书收进来
			let refill = d.duplicate && d.duplicate.bodyOmitted ? d.duplicate : null;
			let saved = null;
			let textDrift = false;
			if(refill){
				const r = await refillBookBody(refill.id, p, name);
				if(r.unavailable){
					if(mySeq !== workSeq.current){ return; }
					setBusy('');
					message.error(BOOK_STORE_UNAVAILABLE_TEXT, 6);
					return;
				}
				saved = r.rec; textDrift = r.textDrift;
				if(!saved){ refill = null; }
			}
			if(!saved){
				const { rec } = bookRecordFromParsed(p, name, { schemaVersion: AI_ANALYSIS_SCHEMA_VERSION });
				rec.searchText = buildMaterialSearchText(rec);
				saved = await putStoreRecord(AI_ANALYSIS_STORES.materials, rec, 'material');
			}
			if(mySeq !== workSeq.current){ return; }
			setDraft(null); setBusy('');
			message.success(refill ? `已补回正文:《${name}》` : `已收进藏书:《${name}》`);
			if(textDrift){ message.warning('这回读出的正文与备份时的略有不同(文件解析规则更新过):个别划线、批注的位置可能对不准', 8); }
			load();
			if(saved && saved.id){ onOpen(saved.id); }
		}catch(ex){
			if(mySeq !== workSeq.current){ return; }
			setBusy('');
			message.error('没收进去:本机存储空间不足或不可用');
		}finally{
			confirming.current = false;
		}
	};
	// 改名:只改书名(与资料库里的名字是同一个);划线、批注、引用按书的 id 挂,不受影响
	const rename = async ()=>{
		const r = renaming;
		if(!r){ return; }
		const name = `${r.name || ''}`.trim().slice(0, 120);
		if(!name){ message.warning('书名不能为空'); return; }
		if(name === r.was){ setRenaming(null); return; }
		const mySeq = (renameSeq.current += 1);   // 回包时已经又改了一次名:这一次的结果不再写屏(与加书各算各的,改名不打断正在读的书)
		try{
			const now = new Date().toISOString();
			const saved = await mergeStoreRecord(AI_ANALYSIS_STORES.materials, r.id, (cur)=>(cur ? { ...cur, name, searchText: buildMaterialSearchText({ ...cur, name }), updatedAt: now } : null));
			if(mySeq !== renameSeq.current){ return; }
			if(!saved){ message.error('这本书已经不在藏书里了(可能刚在资料库里删掉)'); setRenaming(null); load(); return; }
			setRenaming(null);
			message.success(`已改名为《${name}》`);
			load();
		}catch(e){ if(mySeq === renameSeq.current){ message.error('没改成:本机存储写不进(书名照旧;稍后再试一次)'); } }
	};
	const toLibrary = ()=>{ openMaterialLibrary().then((ok)=>{ if(!ok){ message.info('AI 分析页还没就绪:稍后到「AI分析」→「资料」里管理'); } }); };

	const books = (list || []).filter(isBookBodyMaterial);   // 与全量备份「带不带正文」同一条判据:文件读进来的 / 带「藏书」标签的
	const cites = (list || []).filter(isCite);
	const shownCites = allCites ? cites : cites.slice(0, MINE_CITES_PAGE);
	return (
		<div className="dianji-main">
			<header className="dianji-head">
				<div><h1 className="dianji-h1">我的藏书</h1><div className="dianji-sub" role="status">{busy || (list ? `${books.length} 本 · 只存在这台电脑上 · 与 AI 分析的「资料库」是同一份` : '')}</div></div>
				<div>
					<input ref={fileRef} type="file" accept={`${MATERIAL_ACCEPT_ATTR},.epub`} onChange={pick} className="dianji-file" aria-hidden="true" tabIndex={-1} />
					{reading ? <XQButton onClick={cancelRead}>取消读取</XQButton> : null}
					{/* 一本都没有时「添加书籍」放在空状态正中(这里不再重复一个) */}
					{list && !books.length && !err ? null : <XQButton type="primary" disabled={!!busy} onClick={()=>fileRef.current && fileRef.current.click()}>添加书籍</XQButton>}
				</div>
			</header>
			<div className="dianji-scroll">
				{err ? <XQState status="error" title="藏书没读到" error={err} onRetry={load} /> : null}
				{!list && !err ? <XQState status="loading" title="正在读藏书…" /> : null}
				{list && !books.length ? (
					<div className="dianji-empty">
						<p>还没有自己的书</p>
						<ul><li>选一个 EPUB、PDF、Word、Markdown 或纯文本文件加进来。</li><li>加进来的书可以分卷阅读、划线批注,也能在 AI 分析里作为资料引用。</li></ul>
						<div className="dianji-empty-act"><XQButton type="primary" disabled={!!busy} onClick={()=>fileRef.current && fileRef.current.click()}>添加书籍</XQButton></div>
					</div>
				) : null}
				{books.length ? (
					<ul className="dianji-mine">
						{books.map((m)=>{
							const n = textChars(m);
							return (
								<li key={m.id} className="dianji-mine-li">
									<button type="button" data-dianji-book={m.id} className="dianji-mine-item" disabled={!n} onClick={()=>onOpen(m.id)} title={n ? '打开阅读' : (m.bodyOmitted ? '正文没随备份带来:点右上角「添加书籍」重新选这本书的文件即可补回' : '这一条没有可读的文字')}>
										<span className="dianji-mine-slip" aria-hidden="true" />
										<span className="dianji-mine-body"><b className="horosa-script-keep">{m.name || m.fileName || '未命名'}</b><i>{(m.kind || '').toUpperCase() || '笔记'} · {n ? charCountText(n) : (m.bodyOmitted ? '正文没随备份带来(重新添加同一文件即补回)' : '没有可读的文字')}{m.updatedAt ? ` · ${datePartOf(m.updatedAt)}` : ''}</i></span>
									</button>
									<span className="dianji-mine-acts">
										<XQButton size="small" type="text" onClick={()=>setRenaming({ id: m.id, name: m.name || m.fileName || '', was: m.name || '' })} aria-label={`改名:${m.name || m.fileName || '未命名'}`}>改名</XQButton>
										<XQButton size="small" type="text" onClick={toLibrary} aria-label={`在资料库里管理:${m.name || m.fileName || '未命名'}(删除、打标签、放进文件夹)`} title="删除、打标签、放进文件夹:到 AI 分析的「资料」里做(那里会一并清掉对话里的引用)">在资料库里管理 ↗</XQButton>
									</span>
								</li>
							);
						})}
					</ul>
				) : null}
				{cites.length ? (
					<section className="dianji-cites">
						<h2 className="dianji-row-title"><span>引用记录</span><i>{cites.length} 条 · 已存进资料库,可在 AI 分析里取用</i></h2>
						<ul className="dianji-mine">
							{shownCites.map((m)=>(
								<li key={m.id}><button type="button" className="dianji-mine-item is-cite" title="打开原书,落到引的那一段" onClick={()=>{ const at = parseCiteKey(m.citeKey); if(at && onOpenCite){ onOpenCite({ ...at, text: citeHeadOf(m.extractedText) }); }else{ onOpen(m.id); } }}><span className="dianji-mine-body"><b className="horosa-script-keep">{m.name}</b><i>{charCountText(textChars(m))}{m.updatedAt ? ` · ${datePartOf(m.updatedAt)}` : ''}</i></span></button></li>
							))}
						</ul>
						{cites.length > MINE_CITES_PAGE ? <XQButton size="small" onClick={()=>setAllCites((v)=>!v)}>{allCites ? `只看最近 ${MINE_CITES_PAGE} 条` : `显示全部 ${cites.length} 条`}</XQButton> : null}
					</section>
				) : null}
				{books.length ? <p className="dianji-side-hint">删除、打标签、放进文件夹:点书下的「在资料库里管理 ↗」,到 AI 分析的「资料」里做(删一本书会一并清掉对话里引它的地方)。</p> : null}
			</div>
			<XQModal open={!!renaming} title="改书名" okText="改名" cancelText="取消" onOk={rename} onCancel={()=>setRenaming(null)} destroyOnClose>
				{renaming ? (
					<div className="dianji-draft">
						<label htmlFor="dianji-rename">书名</label>
						<XQInput id="dianji-rename" autoFocus value={renaming.name} maxLength={120} onChange={(e)=>setRenaming({ ...renaming, name: e.target.value })} onPressEnter={rename} />
						<p className="dianji-draft-hint">只改名字;这本书上的划线、批注与引用都照旧。</p>
					</div>
				) : null}
			</XQModal>
			<XQModal open={!!draft} title="收进藏书" okText={draft && draft.duplicate ? (draft.duplicate.bodyOmitted ? '补回正文' : '仍然再加一份') : '收进藏书'} cancelText="取消" onOk={confirm} onCancel={()=>setDraft(null)} confirmLoading={!!busy} destroyOnClose>
				{draft ? (
					<div className="dianji-draft">
						<label htmlFor="dianji-draft-name">书名</label>
						<XQInput id="dianji-draft-name" value={draft.name} maxLength={120} onChange={(e)=>setDraft({ ...draft, name: e.target.value })} onPressEnter={confirm} />
						<dl className="dianji-facts">
							<dt>读出</dt><dd>{charCountText(draft.chars)},分成 {draft.chapters} 卷{draft.chapters > 1 ? '' : '(没认出卷名,按篇幅分)'}</dd>
							<dt>格式</dt><dd>{draft.parsed.fromEpub ? 'EPUB(转成文字版保存:只留文字与卷名,不留图片与版式)' : `${draft.parsed.kind || ''}`.toUpperCase()}</dd>
							{draft.truncated ? <React.Fragment><dt>注意</dt><dd>{draft.truncated}</dd></React.Fragment> : null}
						</dl>
						{draft.duplicate ? (draft.duplicate.bodyOmitted
							? <p className="dianji-warn" role="status">藏书里的《{draft.duplicate.name}》是备份时没带正文的那一本:收进去会补回它的正文。{draft.duplicate.textHash && draft.parsed && draft.parsed.textHash && draft.duplicate.textHash !== draft.parsed.textHash
								? '注意:这回读出的正文与备份时的略有不同(文件解析规则更新过),补回后个别划线、批注的位置可能对不准。'
								: '读出的正文与备份时一致,划线与批注照旧对得上。'}</p>
							: <p className="dianji-warn" role="alert">这份文件已经在藏书里了(《{draft.duplicate.name}》)。一般不用再加。</p>) : null}
					</div>
				) : null}
			</XQModal>
		</div>
	);
}
