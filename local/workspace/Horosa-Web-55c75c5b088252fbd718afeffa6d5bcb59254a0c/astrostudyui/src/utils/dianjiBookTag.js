// 典籍在 AI 分析资料库里用的标签(单源;不带任何依赖,备份等轻量模块也能引):
//   藏书 = 在典籍页加的书;典籍引用 = 引到对话里的原文段(带定位键);典籍笔记 = 存回书上那一处的 AI 解释
export const DIANJI_BOOK_TAG = '藏书';
export const DIANJI_CITE_TAG = '典籍引用';
export const DIANJI_AI_NOTE_TAG = '典籍笔记';
// 引文用到过的最大编号(〔典N〕只增不回收);备份恢复取本机与备份里的较大者
export const DIANJI_CITE_SEQ_KEY = 'horosa.dianji.citeSeq.v1';
// 藏书的「正文」= 原文件 + 抽出的文字 + 检索用文字。全量备份选「不带正文」时去掉的就是这几项(unifiedBackup.stripBookBody),
// 恢复时保留本机正文(aiWorkspaceRestore)、补回正文(unifiedBackup / 典籍页重新添加同一文件)也按这一份清单搬
export const BOOK_BODY_FIELDS = Object.freeze(['extractedText', 'originBlob', 'searchText']);

const tagsOf = (rec)=>(rec && Array.isArray(rec.tags) ? rec.tags : []);
// 「我的藏书」里的一本 = 资料库里由文件读进来的条目(有文件指纹;在典籍页加的、在 AI 分析资料库上传的都算 —— 两处是同一份),
// 或带「藏书」标签的;引文段与存回的 AI 解释不算(它们是短文字,不是书)。全量备份「带不带正文」与「我的藏书」列表按同一条认
export function isBookBodyMaterial(rec){
	if(!rec || typeof rec !== 'object'){ return false; }
	const tags = tagsOf(rec);
	if(tags.indexOf(DIANJI_CITE_TAG) >= 0 || tags.indexOf(DIANJI_AI_NOTE_TAG) >= 0){ return false; }
	return !!rec.fileHash || tags.indexOf(DIANJI_BOOK_TAG) >= 0;
}

// 这一份带着正文吗(抽出的文字或原文件有一样就算;检索用文字每次存都会按书名重组,不算正文)
export function bookHasBody(rec){
	if(!rec || typeof rec !== 'object' || rec.bodyOmitted === true){ return false; }
	return (typeof rec.extractedText === 'string' && rec.extractedText !== '') || (typeof rec.originBlob === 'string' && rec.originBlob !== '');
}
// donor 那份的正文能补到 target(没带正文的那本)上吗:target 有文件指纹 → 指纹相同才算同一个文件;target 没有指纹 → 按 id 认
export function bodyDonorMatches(target, donor){
	if(!target || !donor || !bookHasBody(donor)){ return false; }
	if(target.fileHash){ return !!donor.fileHash && donor.fileHash === target.fileHash; }
	return target.id !== undefined && target.id !== null && `${target.id}` === `${donor.id}`;
}
// 把 donor 的正文搬到 target 上:target 其余字段(书名、标签、文件夹、文件指纹之外的一切)原样,去掉 bodyOmitted;
// 正文、文字指纹、抽取信息(截断与否等,extractMeta)成套跟着正文走 —— donor 有就带上,没有就把 target 原来那份去掉
// (正文换成 donor 那份,指纹与「抽出的文字被截断过」的说明也得是那份的,否则「抽出的文字变了」「截断了」的判断对不上)
export function withBookBodyFrom(target, donor){
	const out = { ...(target || {}) };
	BOOK_BODY_FIELDS.forEach((k)=>{ if(donor && typeof donor[k] === 'string'){ out[k] = donor[k]; }else{ delete out[k]; } });
	if(donor && typeof donor.textHash === 'string' && donor.textHash){ out.textHash = donor.textHash; }else{ delete out.textHash; }
	if(donor && donor.extractMeta && typeof donor.extractMeta === 'object'){ out.extractMeta = donor.extractMeta; }else{ delete out.extractMeta; }
	if(!out.fileHash && donor && donor.fileHash){ out.fileHash = donor.fileHash; }
	delete out.bodyOmitted;
	return out;
}

// 同一文件(同指纹)的藏书:先认备份时没带正文的那本(补回),再认已有正文的(提示不必再加)
export function pickSameFileBook(list, fileHash){
	if(!fileHash){ return null; }
	const same = (Array.isArray(list) ? list : []).filter((m)=>m && m.fileHash && m.fileHash === fileHash);
	return same.find((m)=>m.bodyOmitted) || same[0] || null;
}

// 读好的文件 → 补到库里现存的那一本(cur)上:同 id → 划线批注照旧挂在这本上;标签、文件夹与其余字段按库里那份留原样
// (不按打开列表时的旧快照 —— 那之后在别处改过的名字 / 标签不被盖回),去掉 bodyOmitted、更新时间记这一回。
// 返回 { rec, textDrift }:textDrift = 这回抽出的文字与备份时的不一样(解析规则改过),划线可能对不准、要如实提示
export function refillBookRecord(cur, parsed, name, opts){
	const p = parsed || {};
	const o = opts || {};
	const body = { fileName: p.fileName || name, fileExt: p.fileExt || '', kind: p.kind, size: p.size || 0, mimeType: p.mimeType || '', fileHash: p.fileHash || '', textHash: p.textHash || '', originBlob: p.originBlob || '', extractedText: p.extractedText || '', extractMeta: p.extractMeta || {}, schemaVersion: o.schemaVersion };
	const rec = { ...(cur || {}), ...body, name, updatedAt: o.now || new Date().toISOString() };
	delete rec.bodyOmitted;
	return { rec, textDrift: !!(cur && cur.textHash && p.textHash && cur.textHash !== p.textHash) };
}

// 读好的文件 → 要存的藏书条目。refill = 备份时没带正文的那本(同一文件):补回到原条目(规则见 refillBookRecord)
export function bookRecordFromParsed(parsed, name, opts){
	const p = parsed || {};
	const o = opts || {};
	const refill = o.refill && o.refill.bodyOmitted ? o.refill : null;
	if(!refill){
		const body = { fileName: p.fileName || name, fileExt: p.fileExt || '', kind: p.kind, size: p.size || 0, mimeType: p.mimeType || '', fileHash: p.fileHash || '', textHash: p.textHash || '', originBlob: p.originBlob || '', extractedText: p.extractedText || '', extractMeta: p.extractMeta || {}, schemaVersion: o.schemaVersion };
		return { rec: { name, ...body, tags: [DIANJI_BOOK_TAG], folderId: null }, textDrift: false };
	}
	return refillBookRecord(refill, p, name, o);
}
