// 典籍 → AI 分析:把选中的引文存成资料库里的一条笔记(带出处行),并挂进 AI 分析当前对话的参考。
// 走资料库这条现成的路:AI 分析页、外部 AI 的 run_analysis / start_conversation(materialIds)都认它;长卷自动走资料的切块检索。
// 同一处引文(同一把定位键)只存一条:再点一次是「已在参考里」,不重复建。
import { AI_ANALYSIS_STORES, AI_ANALYSIS_SCHEMA_VERSION, putStoreRecord, listStoreRecords, getStoreRecord, deleteStoreRecord, buildMaterialSearchText, loadUiPrefs, saveUiPrefs } from './aiAnalysisStore';
import { getWorkspaceBridge } from './aiTools/workspaceBridge';
import { readUserDataJson, safeJsonStringifyToStorage } from './safeStorage';

import { notesToMarkdown, listDianjiNotes, saveDianjiNote, DIANJI_NOTE_AI_EXCERPT_MAX } from './dianjiNotes';

// 资料库标签单源在不带依赖的小件里(备份等轻量模块也要认);本文件自己也用,所以先引进来再导出
import { DIANJI_CITE_TAG, DIANJI_AI_NOTE_TAG, DIANJI_CITE_SEQ_KEY } from './dianjiBookTag';
import { reanchorRange, citeTextDiffers } from './dianjiReanchor';
export { DIANJI_CITE_TAG, DIANJI_AI_NOTE_TAG };
export const DIANJI_CITE_MAX_CHARS = 200000;

// 每条引文一个永久编号〔典N〕(只增不回收,之后不变):AI 回答里写「原文」〔典N〕,
// 回答渲染时据编号认出是哪一条引文、点了回到原文、逐字核对 —— 编号不随参考项增减而错位。
// 「用到过的最大号」另记一把键(horosa.dianji.citeSeq.v1):删掉号最大的那条引文后,新引文也不会复用它的号 ——
// 否则旧回答里的〔典N〕会指向另一段原文、核对结果也跟着错。
export { DIANJI_CITE_SEQ_KEY };
// 用到过的最大号:只认 1–999999 的整数(手改 / 坏包写进 1e308、1.5 之类不认 —— 编号要能写进〔典N〕、芯片认得出)
export const DIANJI_CITE_NO_MAX = 999999;
function readCiteHwm(){ const v = readUserDataJson(DIANJI_CITE_SEQ_KEY, null); return v && Number.isInteger(v.hwm) && v.hwm > 0 && v.hwm <= DIANJI_CITE_NO_MAX ? v.hwm : 0; }
function nextCiteNo(all){
	const n = Math.max(readCiteHwm(), (all || []).reduce((m, x)=>Math.max(m, Number.isInteger(x && x.citeNo) ? x.citeNo : 0), 0)) + 1;
	safeJsonStringifyToStorage(DIANJI_CITE_SEQ_KEY, { hwm: n });
	return n;
}

// 定位键:内置书「dianji:书:卷:起-止」;自己的藏书「mine:资料id:卷:起-止」(整卷 = 起止留空);
// 只引一段里的几个字(书上选中后「问 AI」)再带「@段内起-止字位」
export function citeKeyOf({ book, mine, chapter, from, to, span }){
	const range = Number.isInteger(from) ? `${from}-${Number.isInteger(to) ? to : from}` : 'all';
	const at = Array.isArray(span) && Number.isInteger(span[0]) && Number.isInteger(span[1]) ? `@${span[0]}-${span[1]}` : '';
	return `${mine ? 'mine' : 'dianji'}:${book}:${Number.isInteger(chapter) ? chapter : 'all'}:${range}${at}`;
}

// 回 { materialId, citeNo, created, live, total }:created = 这次新建的(否则是已有那条);live = AI 分析页开着、当场挂上了;total = 现在参考里共几项
// noteAnchor(可选)= 书上那几个字的批注锚点:这条引文是从书上「问 AI」来的,AI 的解释可以一键存回那一处的批注
// citeSrc(可选)= 出处字段(书名 / 作者 / 朝代 / 卷 / 篇 / 版本 / 叶码 / 来源),导出时按所选写法生成脚注
export async function citeToAiAnalysis({ key, name, text, noteAnchor, citeSrc }){
	const body = `${text || ''}`.trim();
	if(!key || !body){ throw new Error('dianji.cite.empty'); }
	if(body.length > DIANJI_CITE_MAX_CHARS){ throw new Error('dianji.cite.too_long'); }
	const all = (await listStoreRecords(AI_ANALYSIS_STORES.materials)) || [];
	let hit = all.find((m)=>m && m.citeKey === key) || null;
	// 同一定位键下原来那条引文的正文与现在这几段对不上(书库重建后段号落到了别的文字上):旧的那条退役(键后加「:r编号」,
	// 编号与原文照留 —— 旧回答里的〔典N〕照样核对得上、点开按原文找回那一段),这一段另起一条,不拿旧原文冒充
	if(hit && citeTextDiffers(hit.extractedText, body)){
		await putStoreRecord(AI_ANALYSIS_STORES.materials, { ...hit, citeKey: `${key}:r${Number.isInteger(hit.citeNo) ? hit.citeNo : 0}`, updatedAt: new Date().toISOString() }, 'material');
		hit = null;
	}
	// 这一段的原文就是某条退役引文的原文(书库重建后这段文字挪到了这里):把那条接回来用(编号不变),不另造一条同原文的
	if(!hit){
		const base = `${key}`.replace(/(@\d+-\d+)?$/, '');
		const scope = base.slice(0, base.lastIndexOf(':') + 1);   // 同一本书同一卷
		const back = scope ? all.find((m)=>m && typeof m.citeKey === 'string' && /:r\d+$/.test(m.citeKey) && m.citeKey.indexOf(scope) === 0 && !citeTextDiffers(m.extractedText, body)) : null;
		if(back){ hit = await putStoreRecord(AI_ANALYSIS_STORES.materials, { ...back, citeKey: key, updatedAt: new Date().toISOString() }, 'material'); }
	}
	const created = !hit;
	if(!hit){
		const now = new Date().toISOString();
		const rec = { name: `${name || '典籍引文'}`.slice(0, 120), fileName: `${name || '典籍引文'}`.slice(0, 120), kind: 'note', folderId: null, tags: [DIANJI_CITE_TAG], schools: [],
			extractedText: body, citeKey: key, citeNo: nextCiteNo(all), createdBy: 'dianji', createdAt: now, updatedAt: now, schemaVersion: AI_ANALYSIS_SCHEMA_VERSION };
		if(noteAnchor){ rec.noteAnchor = noteAnchor; }
		if(citeSrc){ rec.citeSrc = citeSrc; }
		rec.searchText = buildMaterialSearchText(rec);
		hit = await putStoreRecord(AI_ANALYSIS_STORES.materials, rec, 'material');
	}else if(!Number.isInteger(hit.citeNo) || (noteAnchor && !hit.noteAnchor)){
		// 早先建的引文补上编号;从书上「问 AI」再引同一处时补上锚点
		hit = await putStoreRecord(AI_ANALYSIS_STORES.materials, { ...hit, ...(Number.isInteger(hit.citeNo) ? {} : { citeNo: nextCiteNo(all) }), ...(noteAnchor && !hit.noteAnchor ? { noteAnchor } : {}), updatedAt: new Date().toISOString() }, 'material');
	}
	const ref = `material:${hit.id}`;
	const ui = (getWorkspaceBridge() || {}).ui || {};
	let live = false;
	if(typeof ui.addChatReference === 'function'){
		try{ await ui.addChatReference(ref); live = true; }catch(e){ live = false; }
	}
	// 同时记进界面偏好:AI 分析页没开过时,首次打开就带着这一项;开着时与页面状态一致
	const prefs = loadUiPrefs() || {};
	const cur = Array.isArray(prefs.referenceIds) ? prefs.referenceIds : [];
	const next = cur.indexOf(ref) >= 0 ? cur : cur.concat(ref);
	if(next !== cur){ saveUiPrefs({ referenceIds: next }); }
	return { materialId: hit.id, citeNo: hit.citeNo, created, live, total: next.length };
}

// 现在挂在 AI 分析参考里的引文:定位键 → 资料 id(阅读器据此把「引」显示成「已引」)
export async function listActiveCites(){
	const prefs = loadUiPrefs() || {};
	const refs = new Set(Array.isArray(prefs.referenceIds) ? prefs.referenceIds : []);
	const all = (await listStoreRecords(AI_ANALYSIS_STORES.materials)) || [];
	const out = {};
	all.forEach((m)=>{ if(m && m.id && m.citeKey && refs.has(`material:${m.id}`)){ out[m.citeKey] = m.id; } });
	return out;
}

// 撤回一处引用:只从 AI 分析的参考里移出;引文那条笔记留在资料库(「引用记录」里还看得到,要删去资料库删)。
// 回 { removed, total }:removed = 之前确实在参考里;total = 现在参考里共几项
export async function unciteFromAiAnalysis(key){
	if(!key){ return { removed: false, total: 0 }; }
	const all = (await listStoreRecords(AI_ANALYSIS_STORES.materials)) || [];
	const hit = all.find((m)=>m && m.citeKey === key) || null;
	const prefs = loadUiPrefs() || {};
	const cur = Array.isArray(prefs.referenceIds) ? prefs.referenceIds : [];
	if(!hit){ return { removed: false, total: cur.length }; }
	const ref = `material:${hit.id}`;
	const ui = (getWorkspaceBridge() || {}).ui || {};
	if(typeof ui.removeChatReference === 'function'){ try{ await ui.removeChatReference(ref); }catch(e){ /* 页面那头没撤成:偏好里照撤,下次打开对上 */ } }
	const next = cur.filter((x)=>x !== ref);
	if(next.length !== cur.length){ saveUiPrefs({ referenceIds: next }); }
	return { removed: next.length !== cur.length, total: next.length };
}

// 发给 AI / 引用没成时给人看的话(按原因说清怎么办)
export function citeErrorText(e, what = '这些笔记'){
	const code = e && e.message;
	if(code === 'dianji.cite.too_long'){ return `${what}太长(超过 ${DIANJI_CITE_MAX_CHARS / 10000} 万字):先按书、颜色或标签筛出一部分再发`; }
	if(code === 'dianji.cite.empty'){ return `${what}里没有可发的文字`; }
	return '没能加入参考:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)';
}

// 一组笔记(划线 + 批注 + AI 解释摘要,可含整段收藏)整组发给 AI 分析:存成资料库里的一条笔记、挂进参考。
// 同一组(同样的这些条目、且都没改过)再发是同一条,不重复建;组里条目变了、或批注改过(更新时间变了)算另一组。
export async function sendNotesToAiAnalysis(list, { title = '典籍笔记', marks = [] } = {}){
	const ids = (list || []).map((n)=>`${n.id}@${n.updatedAt || 0}`).concat((marks || []).map((m)=>`${m.mine ? 'm' : 'b'}${m.book}.${m.chapter}.${m.paragraph}`)).sort();
	let h = 2166136261;
	ids.join('|').split('').forEach((c)=>{ h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; });
	const n = (list || []).length + (marks || []).length;
	return citeToAiAnalysis({ key: `notes:${h.toString(36)}:${n}`, name: `${title}(${n} 条)`, text: notesToMarkdown(list, { title, marks }) });
}

// AI 的一条解释存回书上那一处的批注:全文存进资料库(长文不占本机存储),批注里记资料 id、提问与开头一段。
// 那一处已有同一锚点的批注 → 挂到它上面(换掉旧的 AI 解释);没有就新建一条(不划色,只带下划虚线)。
// cite = 带 noteAnchor 的引文资料;回 { ok, note, materialId }
// 回 { ok, note, materialId, duplicate, replaced }:
//   duplicate = 这一处挂着的就是同一份回答(连点两下 / 再存一次):不另建资料;
//   replaced = 这一处原来挂着另一条解释(那条的 ai 链接):已换成这一条,原来那份全文仍在资料库里,调用方给「撤销」(restoreAiAnswerLink)
// noteId(可选)= 明确挂到哪一条笔记(笔记卡上就地问的回答):先按 id 找 —— 书库更新后那条笔记按原文找回到了别处、
// 原来的坐标上又划了别的字时,按坐标会挂错;id 找不到才退回按坐标找;按坐标也没有 = 那条笔记在存的当中被删了:
// 报 dianji.note.gone,不新建(不把读者刚删的笔记「复活」成一条只挂着 AI 解释的)
export async function saveAiAnswerToNote({ answer, question, cite, noteId }){
	const body = `${answer || ''}`.trim();
	const at = cite && cite.noteAnchor;
	if(!body || !at || !at.book || !at.anchor){ throw new Error('dianji.note.no_anchor'); }
	const now = new Date().toISOString();
	const q = `${question || ''}`.trim();
	const fullText = `${q ? `问:${q}\n\n` : ''}${body}`;
	const findSame = ()=>{
		const all = listDianjiNotes();
		return (noteId && all.find((n)=>n.id === noteId)) || all.find((n)=>n.book === at.book && n.mine === !!at.mine && n.chapter === at.chapter && n.anchor && n.anchor.para === at.anchor.para && n.anchor.start === at.anchor.start && n.anchor.end === at.anchor.end);
	};
	const same = findSame();
	if(noteId && !same){ throw new Error('dianji.note.gone'); }
	if(same && same.ai && same.ai.materialId){
		const prev = await getStoreRecord(AI_ANALYSIS_STORES.materials, same.ai.materialId).catch(()=>null);
		if(prev && `${prev.extractedText || ''}` === fullText){ return { ok: true, note: same, materialId: prev.id, duplicate: true, replaced: null }; }
	}
	const rec = { name: `AI 解释 · ${cite.name || at.title || ''}`.slice(0, 120), fileName: `AI 解释 · ${cite.name || at.title || ''}`.slice(0, 120), kind: 'note', folderId: null,
		tags: [DIANJI_AI_NOTE_TAG], schools: [], extractedText: fullText, dianjiNoteFor: cite.citeKey || '', createdBy: 'dianji-ai', createdAt: now, updatedAt: now, schemaVersion: AI_ANALYSIS_SCHEMA_VERSION };
	rec.searchText = buildMaterialSearchText(rec);
	const saved = await putStoreRecord(AI_ANALYSIS_STORES.materials, rec, 'material');
	const ai = { materialId: saved.id, question: q.slice(0, 300), excerpt: body.replace(/\s+/g, ' ').slice(0, DIANJI_NOTE_AI_EXCERPT_MAX), at: Date.now() };
	// 写资料库那一下之后再认一次:这当中笔记被删了 → 不写回(不把它复活),刚建的全文也删掉;
	// 这当中批注被改了 → 以现在这条为底,只换 ai(不拿开头那份旧快照盖掉刚改的批注)
	const latest = findSame();
	if(same && (!latest || latest.id !== same.id)){
		await deleteStoreRecord(AI_ANALYSIS_STORES.materials, saved.id).catch(()=>{});
		throw new Error('dianji.note.gone');
	}
	const r = saveDianjiNote(latest ? { ...latest, ai } : { book: at.book, mine: !!at.mine, chapter: at.chapter, title: at.title, chapterTitle: at.chapterTitle, page: at.page, anchor: at.anchor, color: null, ai });
	if(!r.ok){
		// 批注没存成:刚建的那份全文删掉(不留一条哪儿也挂不上的资料)
		await deleteStoreRecord(AI_ANALYSIS_STORES.materials, saved.id).catch(()=>{});
		throw new Error(r.full ? 'dianji.note.full' : 'dianji.note.write');
	}
	return { ok: true, note: r.note, materialId: saved.id, duplicate: false, replaced: latest && latest.ai ? latest.ai : null };
}
// 撤销「换成这一条解释」:把那一处的批注挂回原来那条(这回存的全文留在资料库,资料里可删)
export function restoreAiAnswerLink(noteId, prevAi){
	const n = listDianjiNotes().find((x)=>x.id === noteId);
	if(!n || !prevAi){ return { ok: false }; }
	return saveDianjiNote({ ...n, ai: prevAi });
}

// 这一卷里每一段被引过几次(反向链接):资料库里定位到这一卷的引文(不论现在是否挂在参考里)。
// texts(可选)= 这一卷各段原文:给了就按引文原文找回段落(书库重建后段号变了照样标对地方;原文哪儿都找不到的不标)。
// 回 { byPara: { [段号]: [{ materialId, name, citeNo, active, key, single, retired }] }, movedKeys: { 定位键: true } }
//   single = 引的是一段;retired = 退役的旧引文(正文与那几段已对不上);movedKeys = 按原文找回到了别处的定位键
export async function listChapterCiteRecs({ book, mine, chapter, texts }){
	const prefs = loadUiPrefs() || {};
	const refs = new Set(Array.isArray(prefs.referenceIds) ? prefs.referenceIds : []);
	const all = (await listStoreRecords(AI_ANALYSIS_STORES.materials)) || [];
	const byPara = {};
	const movedKeys = {};
	const re = /^(dianji|mine):([^:]+):(\d+):(\d+)-(\d+)(?:@\d+-\d+)?((?::r\d+)+)?$/;   // 「:r编号」可叠(两台机器各退役过同一处)
	all.forEach((m)=>{
		const key = `${(m && m.citeKey) || ''}`;
		const k = re.exec(key);
		if(!k || k[2] !== book || (k[1] === 'mine') !== !!mine || Number(k[3]) !== chapter){ return; }
		let from = Number(k[4]);
		let to = Number(k[5]);
		if(Array.isArray(texts) && texts.length){
			const at = reanchorRange(texts, from, to, m.extractedText);
			if(at.status === 'lost'){ return; }
			if(at.from !== from || at.to !== to){ movedKeys[key] = true; from = at.from; to = at.to; }
		}
		for(let p = from; p <= to; p += 1){
			(byPara[p] = byPara[p] || []).push({ materialId: m.id, name: m.name || '', citeNo: m.citeNo, active: refs.has(`material:${m.id}`), key, single: Number(k[4]) === Number(k[5]), retired: !!k[6] });
		}
	});
	return { byPara, movedKeys };
}
// 只要每段的那几条(旧调用)
export async function listChapterCites(args){ return (await listChapterCiteRecs(args)).byPara; }
