// AI 分析页 · 资料库:编辑 / 保存 / 导入资料、文件夹增删改、批量摄入、桌面选文件与文件夹、删除 / 替换 / 去重
// 从 AIAnalysisMain.js 按职责拆出的 AIAnalysisMain 内层函数 / Hook 回调体 / 渲染树片段:原文原样,用到的局部名字经第一个参数显式传入;
// 门面原位置换成调用它的包装 / 箭头 / 表达式,调用那一刻取值传入(与闭包读到的是同一份)。读源码的检查读「子模块 + 门面」全集(scripts/source-sets.json)。
import React from 'react';
import { Modal as AntdModal } from 'antd';
import { message } from 'antd';
import { AI_ANALYSIS_SCHEMA_VERSION, AI_ANALYSIS_STORES, buildMaterialSearchText, deleteStoreRecord, deleteWhere, putStoreRecord, getStoreRecord, mergeStoreRecord } from '../../../utils/aiAnalysisStore';
import { parseMaterialFile, isSupportedMaterialFile, MATERIAL_IMPORT_EXTENSIONS, MATERIAL_BACKEND_MAX_BYTES, oversizeForBackend, describeExtractTruncation } from '../../../utils/aiAnalysisMaterial';
import { pickDesktopFiles, pickDesktopFolder } from '../../../utils/aiAnalysisDesktop';
import { normalizeTags, sortByUpdatedDesc, compareByName } from './providerForm';
import { asyncInput, asyncConfirm } from './chatHelpers';
import { listDianjiNotes } from '../../../utils/dianjiNotes';
import { listDianjiMarks } from '../../../utils/dianjiState';
import { parseCiteKey } from '../../../utils/dianjiCiteLinks';
import { claimSourceMineBooks } from '../../../utils/verify/verifyStore';
import { bookHasBody, withBookBodyFrom } from '../../../utils/dianjiBookTag';

// 换了一份新的正文(覆盖导入 / 替换文件):「正文没随备份」的标记一并撤掉(正文这回带上了)
const withFreshBody = (rec)=>{ const out = { ...rec }; delete out.bodyOmitted; return out; };

export function openMaterialEditor({ setEditingMaterial, materialForm, setMaterialModalOpen }, material){
	setEditingMaterial(material || null);
	materialForm.setFieldsValue({
		name: material ? material.name : '',
		tags: material ? (material.tags || []).join(', ') : '',
		folderId: material ? material.folderId : undefined,
		schools: material && Array.isArray(material.schools) ? material.schools : [],
		extractedText: material ? material.extractedText : '',
	});
	setMaterialModalOpen(true);
}

// 表单这次改到的那几项写进 base(库里现存那份;新建时为空);表单没动正文(与打开编辑时一样)就留 base 的正文字段 ——
// 别的窗口去重时把正文搬到了这本上、这个窗口的列表还是没正文的旧样子时,改个名字、标签不会把搬来的正文写没
function materialFromForm(base, values, editingMaterial){
	const b = base || {};
	const formText = `${values.extractedText || ''}`.trim();
	const openedText = `${(editingMaterial && editingMaterial.extractedText) || ''}`.trim();
	const keepBody = !!editingMaterial && formText === openedText;
	const next = {
		...b,
		updatedAt: new Date().toISOString(),   // 编辑即刷新更新时间
		name: values.name,
		fileName: b.fileName ? b.fileName : values.name,
		kind: b.kind ? b.kind : 'note',
		folderId: values.folderId || null,
		tags: normalizeTags(values.tags),
		// 资料可按流派标记后过滤
		schools: Array.isArray(values.schools) ? values.schools.filter((s)=>`${s||''}`.trim()) : [],
		extractedText: keepBody ? (typeof b.extractedText === 'string' ? b.extractedText : '') : formText,
	};
	return { ...next, searchText: buildMaterialSearchText(next) };
}

export async function saveMaterialForm({ materialForm, editingMaterial, setMaterials, setMaterialModalOpen, setEditingMaterial }){
	const values = await materialForm.validateFields();
	const M = AI_ANALYSIS_STORES.materials;
	let prevText = '';
	// 改已有的一份:按库里现存那份读改写(不拿打开编辑时那份快照整条写回 —— 那之后别处改过的正文 / 文件不被盖回);新建的照旧新建
	const saved = await (editingMaterial && editingMaterial.id
		? mergeStoreRecord(M, editingMaterial.id, (cur)=>{
			prevText = `${((cur || editingMaterial).extractedText) || ''}`.trim();
			return materialFromForm(cur || editingMaterial, values, editingMaterial);
		})
		: putStoreRecord(M, materialFromForm(editingMaterial, values, editingMaterial), 'material'));
	// 正文变了就删旧切块与向量(与「替换文件」同式):切块入口只要库里有旧切块即返回 → 检索路径继续用旧文本。
	if(editingMaterial && editingMaterial.id && saved && prevText !== `${saved.extractedText || ''}`.trim()){
		await deleteWhere(AI_ANALYSIS_STORES.materialChunks, (item)=>item.materialId === editingMaterial.id, { index: 'materialId', value: editingMaterial.id });
		await deleteWhere(AI_ANALYSIS_STORES.materialEmbeddings, (item)=>item.materialId === editingMaterial.id, { index: 'materialId', value: editingMaterial.id });
	}
	setMaterials((prev)=>sortByUpdatedDesc(prev.some((item)=>item.id === saved.id) ? prev.map((item)=>item.id === saved.id ? saved : item) : [saved].concat(prev)));
	setMaterialModalOpen(false);
	setEditingMaterial(null);
	message.success('资料已保存');
}

export async function saveImportedMaterial({ setMaterials }, parsed, extra = {}){
	const saved = await putStoreRecord(AI_ANALYSIS_STORES.materials, {
		name: parsed.name,
		fileName: parsed.fileName || parsed.name,
		fileExt: parsed.fileExt || '',
		kind: parsed.kind,
		size: parsed.size || 0,
		mimeType: parsed.mimeType || '',
		fileHash: parsed.fileHash || '',
		textHash: parsed.textHash || '',
		originBlob: parsed.originBlob || '',
		tags: normalizeTags(extra.tags),
		folderId: extra.folderId || null,
		extractedText: parsed.extractedText || '',
		extractMeta: parsed.extractMeta || {},
		searchText: buildMaterialSearchText({
			...parsed,
			tags: normalizeTags(extra.tags),
		}),
		schemaVersion: AI_ANALYSIS_SCHEMA_VERSION,
	}, 'material');
	setMaterials((prev)=>sortByUpdatedDesc([saved].concat(prev.filter((item)=>item.id !== saved.id))));
	return saved;
}

export async function handleImportFileLike({ materials, loadWorkspace, saveImportedMaterial }, fileLike, batch){
	const parsed = await parseMaterialFile(fileLike);
	const batchHit = (batch && parsed.fileHash) ? (batch.seen.get(parsed.fileHash) || null) : null;
	const duplicate = batchHit || materials.find((item)=>item.fileHash && parsed.fileHash && item.fileHash === parsed.fileHash);
	if(duplicate){
		const action = await asyncInput({
			title: '发现重复资料',
			defaultValue: 'skip',
			placeholder: '输入 keep / overwrite / skip',
			multiline: false,
		});
		if(action === 'overwrite'){
			const overwritten = await putStoreRecord(AI_ANALYSIS_STORES.materials, withFreshBody({
				...duplicate,
				...parsed,
				id: duplicate.id,
				name: parsed.name,
				searchText: buildMaterialSearchText(parsed),
				/* 用户编辑路径显式刷新更新时间(putStoreRecord 见入参带 updatedAt 即沿用旧值 → 编辑完排序不动、时间不变) */ updatedAt: new Date().toISOString(),
			}), 'material');
			await loadWorkspace({ keepConversation: true });
			if(batch && parsed.fileHash){ batch.seen.set(parsed.fileHash, overwritten || { ...duplicate, ...parsed, id: duplicate.id }); }
			message.success(`已覆盖资料：${duplicate.name}`);
			return 'overwritten';
		}
		if(action !== 'keep'){
			message.info('已跳过重复资料');
			return 'skipped';
		}
	}
	const saved = await saveImportedMaterial(parsed);
	if(batch && parsed.fileHash){ batch.seen.set(parsed.fileHash, saved); }
	message.success(`资料已导入：${parsed.name}`);
	return 'imported';
}

export async function importFileLikeList({ newImportBatch, handleImportFileLike }, fileList, options = {}){
	const all = Array.from(fileList || []).filter(Boolean);
	// 与 ingestFiles 同一张白名单:浏览器目录选择忽略 accept(整目录所有文件,含 .DS_Store、图片)
	const list = all.filter((f)=>isSupportedMaterialFile(f));
	const rejected = all.length - list.length;
	if(rejected > 0){ message.warning(`已跳过 ${rejected} 个不支持的文件(只收 ${MATERIAL_IMPORT_EXTENSIONS.join(' / ')})`); }
	let count = 0;
	const batch = newImportBatch();   // 批内去重台账
	for(let i=0; i<list.length; i++){
		const result = await handleImportFileLike(list[i], batch);
		if(result === 'imported' || result === 'overwritten'){
			count += 1;
		}
	}
	if(count && options.successMessage){
		message.success(options.successMessage(count));
	}
	return count;
}

export async function handleUploadMaterial({ handleImportFileLike }, file){
	try{
		await handleImportFileLike(file);
		return false;
	}catch(e){
		console.error(e);
		message.error('资料导入失败');
		return false;
	}
}

// 资料 folder CRUD（落 store + 局部刷状态，避免整 workspace 重载）。
export async function handleCreateFolder({ folderDraftName, setMaterialFolders, setFolderDraftName }){
	const name = `${folderDraftName || ''}`.trim();
	if(!name){ message.warning('请填写文件夹名称'); return; }
	try{
		const saved = await putStoreRecord(AI_ANALYSIS_STORES.materialFolders, { name }, 'mfolder');
		setMaterialFolders((prev)=>compareByName(prev.concat(saved)));
		setFolderDraftName('');
		message.success(`已新建文件夹「${saved.name}」`);
	}catch(e){ console.error(e); message.error('新建失败'); }
}

export async function handleRenameFolder({ setMaterialFolders }, folder){
	const nextName = await asyncInput({ title: '重命名文件夹', defaultValue: folder.name || '', placeholder: '输入新文件夹名称', maxLength: 40 });
	if(nextName === null) return;
	const name = `${nextName || ''}`.trim();
	if(!name){ message.warning('名称不能为空'); return; }
	try{
		const saved = await putStoreRecord(AI_ANALYSIS_STORES.materialFolders, { ...folder, name, updatedAt: new Date().toISOString(), }, 'mfolder');
		setMaterialFolders((prev)=>compareByName(prev.map((it)=>it.id === saved.id ? saved : it)));
		message.success('已重命名');
	}catch(e){ console.error(e); message.error('重命名失败'); }
}

export async function handleDeleteFolder({ materials, setMaterialFolders, loadWorkspace, selectedFolderId, setSelectedFolderId }, folder){
	const inside = materials.filter((m)=>m.folderId === folder.id);
	const ok = await asyncConfirm({
		title: `删除文件夹「${folder.name}」？`,
		content: `内含 ${inside.length} 份资料将自动移到「未分类」。`,
		okText: '删除',
		cancelText: '取消',
		danger: true,
	});
	if(!ok) return;
	try{
		// 先把资料移出，避免外键悬空。
		for(const m of inside){
			await putStoreRecord(AI_ANALYSIS_STORES.materials, { ...m, folderId: null, updatedAt: new Date().toISOString(), }, 'material');
		}
		await deleteStoreRecord(AI_ANALYSIS_STORES.materialFolders, folder.id);
		setMaterialFolders((prev)=>prev.filter((it)=>it.id !== folder.id));
		if(inside.length){ await loadWorkspace({ keepConversation: true }); }
		if(selectedFolderId === folder.id) setSelectedFolderId('');
		message.success('已删除');
	}catch(e){ console.error(e); message.error('删除失败'); }
}

// 非阻塞批量导入：用队列驱动进度条 + 对重复文件「全部跳过/全部覆盖/逐条」一次决策（不再 window.prompt 反复弹）。
export async function ingestFiles({ isMountedRef, setMaterialIngestQueue, materials, saveImportedMaterial, loadWorkspace }, fileList, options = {}){
	const all = Array.from(fileList || []).filter((f)=>f && f.name);
	// 按同一张扩展名白名单过滤(与桌面壳层逐字同集)。此前拖拽 / 浏览器目录选择不受 accept
	// 约束,guessKind 把一切未知后缀当 txt、readAsText 直接读二进制 —— 拖一张 PNG 进来就是一份乱码资料。
	const files = all.filter((f)=>isSupportedMaterialFile(f));
	const rejected = all.filter((f)=>!isSupportedMaterialFile(f));
	if(rejected.length){
		// 不静默丢:在队列里留「类型不支持」的痕迹,2 秒后随队列一起清
		const skipQ = rejected.map((f)=>({ id: `${f.name}-skip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: f.name, size: f.size || 0, status: 'skip', err: '类型不支持' }));
		if(isMountedRef.current){ setMaterialIngestQueue((prev)=>prev.concat(skipQ)); }
		message.warning(`已跳过 ${rejected.length} 个不支持的文件(只收 ${MATERIAL_IMPORT_EXTENSIONS.join(' / ')})`);
		// 只清本批自己的行(此前整条队列清空 → 并发的另一批进度/报错行一起消失)
		const skipIds = new Set(skipQ.map((q)=>q.id));
		if(!files.length){ setTimeout(()=>{ if(isMountedRef.current){ setMaterialIngestQueue((prev)=>prev.filter((q)=>!skipIds.has(q.id))); } }, 2400); }
	}
	if(!files.length) return;
	// 走后端抽取的 pdf/doc/docx 直接按后端 30MB 硬上限拦截:此前只有一个 50MB「仍要上传」软提示,
	// 35MB 的 PDF 一路送到后端才被 580103 拒,用户看到的是一句无解释的失败(而且整批就此中断)。
	const overBackend = files.filter((f)=>oversizeForBackend(f));
	if(overBackend.length){
		const names = overBackend.map((f)=>`${f.name} (${(f.size / 1024 / 1024).toFixed(1)} MB)`).join('、');
		message.warning(`以下文件超过 ${MATERIAL_BACKEND_MAX_BYTES / 1024 / 1024} MB 抽取上限,已跳过:${names}`);
	}
	const sized = files.filter((f)=>!oversizeForBackend(f));
	if(!sized.length){ return; }
	// v1.16-BB5: 大文件 OOM 守门 — > 50MB 警告(parseMaterialFile 内部用 base64,大文件可能爆内存/UI 卡死)
	const HUGE = 50 * 1024 * 1024;
	const hugeFiles = sized.filter((f)=>f.size > HUGE);
	if(hugeFiles.length){
		const list = hugeFiles.map((f)=>`${f.name} (${(f.size/1024/1024).toFixed(1)} MB)`).join('\n');
		const proceed = await new Promise((resolve)=>{
			// 用 antd 原件的静态方法(统一件 XQModal 没有 confirm:此前这里抛 TypeError,超大文件那一批导入静默中断)
			AntdModal.confirm({
				title: '检测到超大文件 (> 50MB)',
				content: <div>以下文件可能解析慢或导致 UI 卡顿：<pre style={{maxHeight:120,overflow:'auto',background:'rgba(127,127,127,0.14)',padding:8,fontSize:12}}>{list}</pre>建议先拆分或转 .txt 后再上传。仍要继续吗？</div>,
				okText: '仍要上传',
				cancelText: '取消',
				onOk: ()=>resolve(true),
				onCancel: ()=>resolve(false),
			});
		});
		if(!proceed) return;
	}
	// 初始化队列；统一过 safeSetQ 守门，组件 unmount 后绝不 setState。
	const safeSetQ = (updater)=>{ if(isMountedRef.current){ setMaterialIngestQueue(updater); } };
	const queue = sized.map((f)=>({ id: `${f.name}-${f.size}-${Date.now()}-${Math.random().toString(36).slice(2,6)}`, name: f.name, size: f.size || 0, status: 'parsing' }));
	safeSetQ((prev)=>prev.concat(queue));
	const dupePolicy = options.dupePolicy || 'ask'; // 'ask' | 'skip' | 'overwrite' | 'keep'
	const batchSeen = new Map();   // 批内已入库的 fileHash → 记录(materials 在本循环里不回灌)
	let askedAll = null; // 设置后剩余所有重复都按此处理
	let ok = 0;
	for(let i = 0; i < sized.length; i++){
		if(!isMountedRef.current){ break; } // unmount 后立刻退出循环。
		const f = sized[i];
		const qid = queue[i].id;
		try{
			safeSetQ((prev)=>prev.map((q)=>q.id === qid ? { ...q, status: 'parsing' } : q));
			const parsed = await parseMaterialFile(f);
			if(!isMountedRef.current){ break; }
			const duplicate = (parsed.fileHash ? batchSeen.get(parsed.fileHash) : null)
				|| materials.find((m)=>m.fileHash && parsed.fileHash && m.fileHash === parsed.fileHash);   // 先查批内台账
			let action = askedAll || (duplicate ? (dupePolicy === 'ask' ? null : dupePolicy) : 'import');
			if(duplicate && !action){
				// 异步弹层：覆盖 / 跳过 / 全部覆盖 / 全部跳过（用 asyncConfirm 不行——需要多按钮，改用自定义 Modal）。
				const decision = await new Promise((resolve)=>{
					let resolved = false;
					let modalRef = null;
					const finish = (v)=>{ if(resolved) return; resolved = true; try{ if(modalRef) modalRef.destroy(); }catch(_){} resolve(v); };
					modalRef = AntdModal.confirm({
						title: `发现重复资料「${(duplicate && duplicate.name) || '未命名'}」`,
						icon: null,
						content: '后续操作：',
						centered: true,
						width: 460,
						okText: '覆盖',
						cancelText: '跳过',
						onOk: ()=>finish('overwrite'),
						onCancel: ()=>finish('skip'),
						footer: ()=>(
							<div style={{ display:'flex', gap:8, justifyContent:'flex-end', flexWrap:'wrap' }}>
								<button onClick={()=>finish('skip')} className="ant-btn ant-btn-default">跳过</button>
								<button onClick={()=>{ askedAll = 'skip'; finish('skip'); }} className="ant-btn ant-btn-default">全部跳过</button>
								<button onClick={()=>finish('overwrite')} className="ant-btn ant-btn-primary">覆盖</button>
								<button onClick={()=>{ askedAll = 'overwrite'; finish('overwrite'); }} className="ant-btn ant-btn-primary">全部覆盖</button>
							</div>
						),
					});
				});
				if(!isMountedRef.current){ break; }
				action = decision;
			}
			safeSetQ((prev)=>prev.map((q)=>q.id === qid ? { ...q, status: 'importing' } : q));
			if(action === 'overwrite' && duplicate){
				const overwritten = await putStoreRecord(AI_ANALYSIS_STORES.materials, withFreshBody({ ...duplicate, ...parsed, id: duplicate.id, name: parsed.name, searchText: buildMaterialSearchText(parsed), updatedAt: new Date().toISOString(), }), 'material');
				if(parsed.fileHash){ batchSeen.set(parsed.fileHash, overwritten || { ...duplicate, ...parsed, id: duplicate.id }); }
				ok++;
			}else if(action === 'skip' && duplicate){
				safeSetQ((prev)=>prev.map((q)=>q.id === qid ? { ...q, status: 'skip' } : q));
				continue;
			}else{
				const savedMat = await saveImportedMaterial(parsed);
				if(parsed.fileHash){ batchSeen.set(parsed.fileHash, savedMat); }
				ok++;
			}
			const truncNote = describeExtractTruncation(parsed.extractMeta);
			safeSetQ((prev)=>prev.map((q)=>q.id === qid ? { ...q, status: 'done', truncated: truncNote || '' } : q));
		}catch(e){
			console.error(e);
			safeSetQ((prev)=>prev.map((q)=>q.id === qid ? { ...q, status: 'error', err: (e && e.message) || '导入失败' } : q));
		}
	}
	if(ok && isMountedRef.current){ try{ await loadWorkspace({ keepConversation: true }); message.success(`已导入 ${ok} 份资料`); }catch(_){} }
	// 2 秒后清队列 —— 只清本批的行:两批并发时先完成的一批曾把整条队列清空,另一批进行中的进度与报错行消失。
	const batchIds = new Set(queue.map((q)=>q.id));
	setTimeout(()=>{ if(isMountedRef.current){ setMaterialIngestQueue((prev)=>prev.filter((q)=>!batchIds.has(q.id))); } }, 2400);
}

export async function handleDesktopFilePick({
	clearFileInput, desktopFileInputRef, openFallbackFilePicker, formatImportError, ingestFiles,
	desktopItemsToFiles,
}){
	let picked = null;
	try{
		// 只有**桥调用本身**失败才回退浏览器选择。此前整段(含逐个导入)裹在一个 try 里:
		// 任一文件解析失败(例如超 30MB 的 PDF 被后端拒)就提示「桌面选文件暂时不可用」并弹出第二个选择框,
		// 余下文件全不导入,真实错误只进控制台。
		picked = await pickDesktopFiles();
	}catch(e){
		console.error(e);
		clearFileInput(desktopFileInputRef);
		if(openFallbackFilePicker(desktopFileInputRef)){
			message.warning('桌面选文件暂时不可用，已切换为浏览器文件选择');
			return;
		}
		message.error(formatImportError('桌面导入失败', e));
		return;
	}
	await ingestFiles(desktopItemsToFiles(picked));
}

export async function handleDesktopFolderImport({
	clearFileInput, desktopFolderInputRef, openFallbackFilePicker, formatImportError, ingestFiles,
	desktopItemsToFiles,
}){
	let picked = null;
	try{
		picked = await pickDesktopFolder();   // 同上:catch 只管桥调用本身
	}catch(e){
		console.error(e);
		clearFileInput(desktopFolderInputRef);
		if(openFallbackFilePicker(desktopFolderInputRef)){
			message.warning('目录导入暂时不可用，已切换为浏览器目录选择');
			return;
		}
		message.error(formatImportError('目录导入失败', e));
		return;
	}
	// 成功条数由 ingestFiles 按**真正入库的**数量报(此前按选中文件数报,把跳过的重复也算成功)
	await ingestFiles(desktopItemsToFiles(picked));
}

export async function handleDesktopFileInputChange({ importFileLikeList, formatImportError, clearFileInput, desktopFileInputRef }, e){
	try{
		await importFileLikeList(e && e.target ? e.target.files : [], {
			successMessage: (count)=>`已导入 ${count} 份资料`,
		});
	}catch(error){
		console.error(error);
		message.error(formatImportError('资料导入失败', error));
	}finally{
		clearFileInput(desktopFileInputRef);
	}
}

export async function handleDesktopFolderInputChange({ importFileLikeList, formatImportError, clearFileInput, desktopFolderInputRef }, e){
	try{
		const count = await importFileLikeList(e && e.target ? e.target.files : [], {
			successMessage: (total)=>`已从目录导入 ${total} 份资料`,
		});
		if(!count){
			message.info('当前目录中没有可导入的资料文件');
		}
	}catch(error){
		console.error(error);
		message.error(formatImportError('目录导入失败', error));
	}finally{
		clearFileInput(desktopFolderInputRef);
	}
}

// silent:批量路径(去重 / 批删)逐条调用时不逐条弹 toast —— N 份重复就弹 N+1 条,
// 后面的把前面的挤掉,用户只看见一串闪动。单条删除(缺省)照旧弹。
export async function deleteMaterial({ setMaterials, setReferenceIds, pruneConversationRefs, pruneBundleRefs }, materialId, options){
	await deleteStoreRecord(AI_ANALYSIS_STORES.materials, materialId);
	await deleteWhere(AI_ANALYSIS_STORES.materialChunks, (item)=>item.materialId === materialId, { index: 'materialId', value: materialId });
	await deleteWhere(AI_ANALYSIS_STORES.materialEmbeddings, (item)=>item.materialId === materialId, { index: 'materialId', value: materialId });
	setMaterials((prev)=>prev.filter((item)=>item.id !== materialId));
	setReferenceIds((prev)=>prev.filter((item)=>item !== `material:${materialId}`));
	await pruneConversationRefs(`material:${materialId}`);   // 会话记录里的残留引用同清
	const cleaned = await pruneBundleRefs({ materialId });
	if(!(options && options.silent)){ message.success(cleaned ? `资料已删除（同时从 ${cleaned} 个组合里移除）` : '资料已删除'); }
}

export async function handleReplaceMaterial({ setMaterials }, material, file){
	try{
		const parsed = await parseMaterialFile(file);
		const saved = await putStoreRecord(AI_ANALYSIS_STORES.materials, withFreshBody({
			...material,
			...parsed,
			updatedAt: new Date().toISOString(),
			id: material.id,
			name: material.name || parsed.name,
			folderId: material.folderId || null,
			tags: material.tags || [],
			searchText: buildMaterialSearchText({
				...material,
				...parsed,
			}),
		}), 'material');
		setMaterials((prev)=>sortByUpdatedDesc(prev.map((item)=>item.id === saved.id ? saved : item)));
		await deleteWhere(AI_ANALYSIS_STORES.materialChunks, (item)=>item.materialId === material.id, { index: 'materialId', value: material.id });
		await deleteWhere(AI_ANALYSIS_STORES.materialEmbeddings, (item)=>item.materialId === material.id, { index: 'materialId', value: material.id });
		message.success(`已替换文件：${material.name}`);
	}catch(e){
		console.error(e);
		message.error('替换文件失败');
	}
	return false;
}

// 挂着典籍划线批注 / 摘句 / 断语出处 / 引文的「我的藏书」(资料 id → 挂了几处):去重时优先留这些,删了它们就成了无主的
// (各键用各自模块的现成读法:批注 listDianjiNotes、摘句 listDianjiMarks、断语出处 claimSourceMineBooks、引文按定位键 parseCiteKey)
export function materialReferenceCounts(materials){
	const n = new Map();
	const add = (id)=>{ if(id){ n.set(`${id}`, (n.get(`${id}`) || 0) + 1); } };
	try{ listDianjiNotes().forEach((x)=>{ if(x && x.mine){ add(x.book); } }); }catch(e){ /* 读不出就当没挂 */ }
	try{ listDianjiMarks().forEach((x)=>{ if(x && x.mine){ add(x.book); } }); }catch(e){ /* 同上 */ }
	try{ claimSourceMineBooks().forEach((id)=>add(id)); }catch(e){ /* 同上 */ }
	(Array.isArray(materials) ? materials : []).forEach((m)=>{ const k = m && m.citeKey ? parseCiteKey(m.citeKey) : null; if(k && k.mine){ add(k.book); } });
	return n;
}
// 去重计划:按文件指纹(没有就按文字指纹)分组;每组留一份 —— 挂着批注 / 摘句 / 断语出处 / 引文的优先(挂得多的先),同样挂着或都没挂的留最新保存的;
// 组里别的份只要挂着这些也不删(删了它们就没处挂)。留下的那本没有正文(全量备份选了「不带正文」、恢复回来的)而组里别的份带着正文 →
// 记一笔「正文搬到留下的那本」(bodyMoves),删之前先搬(搬不成那份就不删 —— 它可能是这本书唯一的正文)。
// 回 { duplicates(要删的), keptReferenced(因挂着东西没删的份数), bodyMoves: [{ keeper, donor }] }
const dedupeKeyOf = (m)=>(m && (m.fileHash || m.textHash)) || '';
export function planMaterialDedupe(materials){
	const refs = materialReferenceCounts(materials);
	const refOf = (m)=>refs.get(`${m.id}`) || 0;
	const at = (m)=>`${m.updatedAt || m.createdAt || ''}`;
	const groups = new Map();
	(Array.isArray(materials) ? materials : []).forEach((item)=>{
		const key = dedupeKeyOf(item);
		if(!key){ return; }
		if(!groups.has(key)){ groups.set(key, []); }
		groups.get(key).push(item);
	});
	const duplicates = [];
	const bodyMoves = [];
	let keptReferenced = 0;
	groups.forEach((list)=>{
		if(list.length < 2){ return; }
		const sorted = list.slice().sort((a, b)=>(refOf(b) - refOf(a)) || (at(b) < at(a) ? -1 : (at(b) > at(a) ? 1 : 0)));
		const keeper = sorted[0];
		const donor = bookHasBody(keeper) ? null : sorted.slice(1).find((m)=>bookHasBody(m));
		if(donor){ bodyMoves.push({ keeper, donor }); }
		list.forEach((m)=>{
			if(m === keeper){ return; }
			if(refOf(m) > 0){ keptReferenced += 1; return; }
			duplicates.push(m);
		});
	});
	return { duplicates, keptReferenced, bodyMoves };
}

// 把 donor 的正文搬到 keeper 上(库内读改写:在库里现存的那份上补,名字、标签、文件夹、划线批注挂的 id 都不动)。回 { status, rec }:
//   moved    = 搬成了(rec = 库里新那份;chunkClearFailed = 它的旧切块与向量没清成,单独提示);
//   already  = 库里那本已经有正文、又是同一个文件(别处已补回过 —— AI 页列表过时):不必搬,来源照常可删(rec = 库里现存那份,界面换成它);
//   replaced = 库里那本已换成了别的文件(另一个窗口「替换文件」过):不搬,来源不删;
//   donorChanged = 来源那份已不在 / 读不出正文 / 换成了别的文件:不搬,来源不删;gone = 库里那本已不在:不搬,来源不删。
// 「真的搬了」由合并函数自己记(合并函数回 null 时 mergeStoreRecord 回的是库里现存那份,不能拿它有没有正文当作搬没搬成)
async function moveBookBody(keeper, donor){
	const M = AI_ANALYSIS_STORES.materials;
	const src = await getStoreRecord(M, donor.id);
	if(!src || !bookHasBody(src) || dedupeKeyOf(src) !== dedupeKeyOf(keeper)){ return { status: 'donorChanged', rec: null }; }
	let status = 'gone';
	const rec = await mergeStoreRecord(M, keeper.id, (cur)=>{
		if(!cur){ status = 'gone'; return null; }
		if(dedupeKeyOf(cur) !== dedupeKeyOf(src)){ status = 'replaced'; return null; }
		if(bookHasBody(cur)){ status = 'already'; return null; }
		status = 'moved';
		const filled = { ...withBookBodyFrom(cur, src), updatedAt: new Date().toISOString() };
		return { ...filled, searchText: buildMaterialSearchText(filled) };
	});
	if(status === 'already'){ return { status, rec: rec || null }; }
	if(status !== 'moved' || !rec){ return { status: status === 'moved' ? 'gone' : status, rec: null }; }
	// 正文已经搬过去了:清旧切块与向量失败不改「搬成了」(界面照样换成新那份、来源照常删),单独记下
	let chunkClearFailed = false;
	try{
		await deleteWhere(AI_ANALYSIS_STORES.materialChunks, (item)=>item.materialId === keeper.id, { index: 'materialId', value: keeper.id });
		await deleteWhere(AI_ANALYSIS_STORES.materialEmbeddings, (item)=>item.materialId === keeper.id, { index: 'materialId', value: keeper.id });
	}catch(e){ chunkClearFailed = true; }
	return { status, rec, chunkClearFailed };
}

// 去重一轮一个号:确认框开着时又点了一次去重、或搬正文途中又开了一轮 —— 只认最新那一轮(旧的那轮按它打开时的列表算的计划已过时,
// 再接着删会与新的那一轮删同几份、提示也对不上);旧的那轮停下时已搬的正文都在库里
let dedupeSeq = 0;
// setMaterials:把搬过正文的那本在界面上换成库里的新那份。没交(界面上那本没法跟着换,之后在界面上改它会按旧样子整份写回、
// 把搬来的正文盖掉)= 不搬,带着正文的那份重复留着不删
export async function dedupeMaterials({ materials, deleteMaterial, setMaterials }){
	const plan = planMaterialDedupe(materials);
	const canMove = typeof setMaterials === 'function';
	const donorIds = new Set(plan.bodyMoves.map((x)=>`${x.donor.id}`));
	const moves = canMove ? plan.bodyMoves : [];
	let duplicates = canMove ? plan.duplicates : plan.duplicates.filter((m)=>!donorIds.has(`${m.id}`));
	const keptBody = plan.duplicates.length - duplicates.length;
	const keptText = [plan.keptReferenced ? `${plan.keptReferenced} 份重复挂着典籍批注、摘句或断语出处` : '', keptBody ? `${keptBody} 份重复带着留下的那本没有的正文` : ''].filter(Boolean).join('；');
	if(!duplicates.length){
		message.success(keptText ? `没有可删的重复资料（${keptText}，留着）` : '未发现重复资料');
		return;
	}
	// 搬正文的来源份里,挂着批注等(不在要删之列)的搬完留着:确认框照实写,不一概说「搬过去再删」
	const delIds = new Set(duplicates.map((m)=>`${m.id}`));
	const movesDel = moves.filter((x)=>delIds.has(`${x.donor.id}`)).length;
	const movesKept = moves.length - movesDel;
	const moveText = !moves.length ? '' : `；留下的那本没带正文的 ${moves.length} 本，先把重复份里的正文搬过去${!movesKept ? '再删' : (!movesDel ? '（那几份重复挂着批注等，搬完留着不删）' : `，其中 ${movesDel} 份搬完再删、${movesKept} 份挂着批注等搬完留着`)}`;
	const mySeq = (dedupeSeq += 1);
	const ok = await asyncConfirm({
		title: `检测到 ${duplicates.length} 份重复资料`,
		// 每组留一份:挂着典籍划线批注 / 摘句 / 断语出处的那本优先,其余留最新保存的;挂着这些的重复份不删;留下的那本没带正文的,先把正文搬过去
		content: `是否删除重复项？（每组保留一份：优先留挂着典籍划线批注、摘句或断语出处的那本，其余留最新保存的${moveText}${keptText ? `；另有 ${keptText}，留着不删` : ''}）`,
		okText: '删除重复项',
		cancelText: '取消',
		danger: true,
	});
	if(!ok || mySeq !== dedupeSeq){
		return;
	}
	const movedDonors = new Set();
	const keep = new Set();
	let replaced = 0;
	let chunkFails = 0;
	for(let i=0; i<moves.length; i++){
		let r = null;
		try{ r = await moveBookBody(moves[i].keeper, moves[i].donor); }catch(e){ r = null; }
		if(mySeq !== dedupeSeq){ message.info('又开了一轮去重：这一轮停在这里(已搬的正文都在库里),其余交给新的那一轮'); return; }
		const st = r ? r.status : 'failed';
		if(st === 'moved' || st === 'already'){
			// 搬成了 / 库里那本早有同一文件的正文:界面上那本换成库里的(之后在界面上改它不按旧样子整份写回),来源照常删
			if(r.rec){ const rec = r.rec; setMaterials((prev)=>prev.map((item)=>item.id === rec.id ? rec : item)); }
			if(st === 'moved'){ movedDonors.add(`${moves[i].donor.id}`); if(r.chunkClearFailed){ chunkFails += 1; } }
		}else{
			keep.add(`${moves[i].donor.id}`);   // 没搬成:那份带着正文的不删(它可能是这本书唯一的正文)
			if(st === 'replaced'){ replaced += 1; }
		}
	}
	duplicates = duplicates.filter((m)=>!keep.has(`${m.id}`));
	for(let i=0; i<duplicates.length; i++){
		await deleteMaterial(duplicates[i].id, { silent: true });   // 只弹下面这条汇总
	}
	const unmoved = [
		replaced ? `${replaced} 本留下的那本已在别处换成了别的文件，没搬正文，带着正文的那份留着没删` : '',
		keep.size - replaced ? `${keep.size - replaced} 份带着正文的没能把正文搬到留下的那本上，留着没删` : '',
		chunkFails ? `${chunkFails} 本搬完正文后旧的检索切块没清成（原来没正文的一般没有切块；检索不对时对它替换一次文件即重建）` : '',
	].filter(Boolean).join('；');
	if(!duplicates.length){ message.warning(`没有删重复资料：${unmoved}`); return; }
	// 「其中」数的是删掉的这几份里先把正文搬走了的(搬完留着的来源不在删掉的里面,不算)
	const movedDel = duplicates.filter((m)=>movedDonors.has(`${m.id}`)).length;
	message.success(`已删除 ${duplicates.length} 份重复资料${movedDel ? `（其中 ${movedDel} 份先把正文搬到了留下的那本上）` : ''}${unmoved ? `；${unmoved}` : ''}`);
}
