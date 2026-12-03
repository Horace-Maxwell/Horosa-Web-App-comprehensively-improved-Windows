// 段号只在同一份书库里稳定:整段收藏、引文、跳到某一段都按记下的原文找回;找不回如实报,不乱挂
import { reanchorByHead, reanchorRange, citeBodyOf, citeHeadOf, citeTextDiffers, anchorNorm } from '../dianjiReanchor';
import { citeToAiAnalysis, listChapterCiteRecs, citeKeyOf } from '../dianjiCite';
import { parseCiteKey } from '../dianjiCiteLinks';
import { buildCitationText } from '../dianjiText';
import { toggleDianjiMark, setDianjiMark, relocateDianjiMarks, listDianjiMarks, DIANJI_MARKS_KEY } from '../dianjiState';
import { AI_ANALYSIS_STORES, listStoreRecords, clearStore } from '../aiAnalysisStore';

beforeEach(async ()=>{ window.localStorage.clear(); await clearStore(AI_ANALYSIS_STORES.materials); });

const P = ['卷第三', '凡论命先看日主强弱,次看月令。', '甲木参天,脱胎要火。春不容金,秋不容土。', '乙木虽柔,刲羊解牛。怀丁抱丙,跨凤乘猴。', '丙火猛烈,欺霜侮雪。'];

test('🔴 整段收藏按开头找回:原段对得上 = exact;书库前面插了一段 = moved 到新段号;拆成两段认头一段;哪儿都没有 = lost', ()=>{
	expect(reanchorByHead(P, 2, P[2])).toEqual({ para: 2, status: 'exact' });
	const inserted = [P[0], '(校注:此卷据明刊本)', ...P.slice(1)];
	expect(reanchorByHead(inserted, 2, P[2])).toEqual({ para: 3, status: 'moved' });
	const split = [P[0], P[1], '甲木参天,脱胎要火。', '春不容金,秋不容土。', P[3], P[4]];
	expect(reanchorByHead(split, 2, P[2])).toEqual({ para: 2, status: 'exact' });   // 新的头一段是原文开头
	expect(reanchorByHead([...split.slice(0, 2), '前言', ...split.slice(2)], 2, P[2])).toEqual({ para: 3, status: 'moved' });
	expect(reanchorByHead(['全不相干的一段文字在此'], 0, P[2]).status).toBe('lost');
	expect(reanchorByHead(P, 2, '')).toEqual({ para: 2, status: 'unknown' });   // 旧数据没记原文:只能信段号
	expect(reanchorByHead(['甲木', '甲木'], 5, '甲木').status).toBe('lost');   // 太短不按原文认
	expect(anchorNorm('甲 木\n**参天**')).toBe('甲木参天');
});

test('🔴 引文按正文找回:几段都在正文里 = exact;挪了 = moved(连着的那一串);找不到 = lost;【出处】行与「问到的几个字」不算正文', ()=>{
	const text = buildCitationText({ title: '滴天髓', chapterTitle: '卷第三', paragraphs: [P[2], P[3]], from: 1 });
	expect(citeBodyOf(text)).toBe(`${P[2]}\n\n${P[3]}`);
	expect(citeHeadOf(`${text}\n\n【问到的是这几个字】「甲木」`)).toBe(P[2]);
	expect(reanchorRange(P, 2, 3, text)).toEqual({ from: 2, to: 3, status: 'exact' });
	const shifted = ['序', ...P];
	expect(reanchorRange(shifted, 2, 3, text)).toEqual({ from: 3, to: 4, status: 'moved' });
	expect(reanchorRange(['别的书'], 2, 3, text).status).toBe('lost');
});

test('🔴 同一定位键下旧引文的原文与现在那一段对不上:旧的退役(编号与原文照留)、这一段另起一条;退役键照样解析、按原文标回它现在的位置', async ()=>{
	const key = citeKeyOf({ book: 'dts', chapter: 3, from: 2, to: 2 });
	const oldText = buildCitationText({ title: '滴天髓', chapterTitle: '卷第三', paragraphs: [P[2]], from: 1 });
	const a = await citeToAiAnalysis({ key, name: '旧', text: oldText });
	// 同一段号上,书库重建后现在是另一段的文字
	const rebuilt = ['卷第三', '(校注)', ...P.slice(1)];
	const newText = buildCitationText({ title: '滴天髓', chapterTitle: '卷第三', paragraphs: [rebuilt[2]], from: 1 });
	expect(citeTextDiffers(oldText, newText)).toBe(true);
	expect(citeTextDiffers(oldText, oldText.replace('第 2 段起', '第 3 段起'))).toBe(false);   // 只是出处行的段号变了:同一条
	const b = await citeToAiAnalysis({ key, name: '新', text: newText });
	expect(b.created).toBe(true);
	expect(b.citeNo).toBe(a.citeNo + 1);
	const all = await listStoreRecords(AI_ANALYSIS_STORES.materials);
	const retired = all.find((m)=>m.id === a.materialId);
	expect(retired.citeKey).toBe(`${key}:r${a.citeNo}`);
	expect(retired.extractedText).toBe(oldText);   // 原文照留:旧回答里的〔典${a.citeNo}〕照样核对得上
	expect(parseCiteKey(retired.citeKey)).toEqual({ mine: false, book: 'dts', chapter: 3, paragraph: 2 });
	const r = await listChapterCiteRecs({ book: 'dts', mine: false, chapter: 3, texts: rebuilt });
	expect(r.byPara[3].map((x)=>x.materialId)).toEqual([a.materialId]);   // 旧引文按原文标在它现在的位置
	expect(r.byPara[3][0].retired).toBe(true);
	expect(r.byPara[2].map((x)=>x.materialId)).toEqual([b.materialId]);
	expect(r.movedKeys[retired.citeKey]).toBe(true);
	// 再引同一段(同样的文字):还是新的那一条,不再退役
	expect((await citeToAiAnalysis({ key, name: '新', text: newText })).materialId).toBe(b.materialId);
});

test('🔴 整段收藏写不进本机存储:不报「已收进」、列表不变', ()=>{
	const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation((k)=>{ if(k === DIANJI_MARKS_KEY){ throw new Error('QuotaExceededError'); } });
	const r = toggleDianjiMark({ book: 'b', chapter: 0, paragraph: 1, title: '书', text: '一段' });
	spy.mockRestore();
	expect(r.ok).toBe(false);
	expect(r.marked).toBe(false);
	expect(listDianjiMarks()).toEqual([]);
	const ok = toggleDianjiMark({ book: 'b', chapter: 0, paragraph: 1, title: '书', text: '一段' });
	expect([ok.ok, ok.marked, ok.list.length]).toEqual([true, true, 1]);
});

describe('🔴 备份恢复:〔典N〕一台机器上一号一条', ()=>{
	const { reconcileRestoredCite, renumberCiteMarks } = require('../dianjiReanchor');
	const { mergeListRaw } = require('../unifiedBackup');
	test('撞号的换新号;同一处同原文的不重复并(编号认本机那条);同一处原文不同的退役', ()=>{
		const local = [{ id: 'L1', citeKey: 'dianji:a:0:1-1', citeNo: 1, extractedText: '甲乙丙丁戊己庚辛' }, { id: 'L2', citeKey: 'dianji:a:0:2-2', citeNo: 2, extractedText: '子丑寅卯辰巳午未' }];
		let n = 9;
		const next = ()=>{ n += 1; return n; };
		expect(reconcileRestoredCite({ id: 'R1', citeKey: 'dianji:b:0:1-1', citeNo: 1, extractedText: '别书一段' }, local, next)).toMatchObject({ action: 'put', citeNo: 10, rec: { citeNo: 10, citeKey: 'dianji:b:0:1-1' } });
		expect(reconcileRestoredCite({ id: 'R2', citeKey: 'dianji:a:0:2-2', citeNo: 5, extractedText: '子丑寅卯辰巳午未' }, local, next)).toEqual({ action: 'skip', rec: null, citeNo: 2 });
		const r3 = reconcileRestoredCite({ id: 'R3', citeKey: 'dianji:a:0:1-1', citeNo: 6, extractedText: '另一段完全不同的文字' }, local, next);
		expect(r3).toMatchObject({ action: 'put', citeNo: 6, rec: { citeKey: 'dianji:a:0:1-1:r6' } });
		expect(renumberCiteMarks('见〔典1〕与〔典5〕,又〔典6〕', { 1: 10, 5: 2, 6: 6 })).toBe('见〔典10〕与〔典2〕,又〔典6〕');
	});
	test('引文计数恢复取较大者', ()=>{
		window.localStorage.setItem('horosa.dianji.citeSeq.v1', JSON.stringify({ hwm: 10 }));
		expect(mergeListRaw('horosa.dianji.citeSeq.v1', JSON.stringify({ hwm: 5 })).status).toBe('ok');
		expect(JSON.parse(window.localStorage.getItem('horosa.dianji.citeSeq.v1')).hwm).toBe(10);
		expect(mergeListRaw('horosa.dianji.citeSeq.v1', JSON.stringify({ hwm: 14 })).status).toBe('ok');
		expect(JSON.parse(window.localStorage.getItem('horosa.dianji.citeSeq.v1')).hwm).toBe(14);
	});
});

test('🔴 引一段时它的原文正是某条退役引文的原文:接回那条(编号不变),不另造同原文的一条', async ()=>{
	const P2 = ['卷第三', '(校注)', ...P.slice(1)];
	const key2 = citeKeyOf({ book: 'dts', chapter: 3, from: 2, to: 2 });
	const t2 = buildCitationText({ title: '滴天髓', chapterTitle: '卷第三', paragraphs: [P[2]], from: 1 });
	const a = await citeToAiAnalysis({ key: key2, name: '旧', text: t2 });
	// 重建后第 2 段换成了别的文字 → 在第 2 段引:旧条退役
	await citeToAiAnalysis({ key: key2, name: '新', text: buildCitationText({ title: '滴天髓', chapterTitle: '卷第三', paragraphs: [P2[2]], from: 1 }) });
	// 旧原文挪到了第 3 段 → 在第 3 段引:接回退役的那条
	const key3 = citeKeyOf({ book: 'dts', chapter: 3, from: 3, to: 3 });
	const c = await citeToAiAnalysis({ key: key3, name: '接回', text: buildCitationText({ title: '滴天髓', chapterTitle: '卷第三', paragraphs: [P2[3]], from: 2 }) });
	expect(c.materialId).toBe(a.materialId);
	expect(c.citeNo).toBe(a.citeNo);
	const all = await listStoreRecords(AI_ANALYSIS_STORES.materials);
	expect(all.filter((m)=>m.extractedText && m.extractedText.indexOf(P[2]) >= 0).length).toBe(1);
	expect(all.find((m)=>m.id === a.materialId).citeKey).toBe(key3);
});


test('🔴 整段收藏明确收 / 移出:书库重建后找回到别段的那条就地改段号,同一段号上新收的不会把它删掉;撤销「移出」= 确保在', ()=>{
	const old = setDianjiMark({ book: 'b', chapter: 0, paragraph: 3, title: '书', text: '旧的那一段原文在此' }, true).list[0];
	// 重建后它的原文挪到了第 4 段:阅读器找回后改写段号
	const moved = relocateDianjiMarks([{ from: old, to: 4 }]);
	expect(moved.map((m)=>m.paragraph)).toEqual([4]);
	// 读者在新的第 3 段收藏:是新加一条,不是把旧的删了
	const r = setDianjiMark({ book: 'b', chapter: 0, paragraph: 3, title: '书', text: '新的第三段' }, true);
	expect([r.ok, r.marked, r.list.length]).toEqual([true, true, 2]);
	// 移出第 3 段 → 又收回来 → 撤销移出(确保在):不会把刚收的删了
	const m3 = r.list.find((m)=>m.paragraph === 3);
	setDianjiMark(m3, false);
	setDianjiMark(m3, true);
	const undo = setDianjiMark(m3, true);
	expect([undo.ok, undo.marked, listDianjiMarks().length]).toEqual([true, true, 2]);
	// 目标段号上已有别的收藏:不挪(两条各留原样)
	expect(relocateDianjiMarks([{ from: listDianjiMarks().find((m)=>m.paragraph === 4), to: 3 }]).map((m)=>m.paragraph).sort()).toEqual([3, 4]);
});

test('🔴 挪过段号的摘句恢复备份后不出两条:同书同卷同一句只留最近收的那条;移出后那句不会从存储里再冒出来', ()=>{
	const old = setDianjiMark({ book: 'b', chapter: 0, paragraph: 3, title: '书', text: '欲识三元万法宗' }, true).list[0];
	const backup = JSON.stringify([old]);   // 备份里那份还是旧段号
	relocateDianjiMarks([{ from: old, to: 4 }]);
	const { mergeListRaw } = require('../unifiedBackup');
	expect(mergeListRaw(DIANJI_MARKS_KEY, backup).status).toBe('ok');
	expect(JSON.parse(window.localStorage.getItem(DIANJI_MARKS_KEY))).toHaveLength(2);   // 恢复合并按含段号的身份认不出
	const shown = listDianjiMarks().filter((m)=>m.text === '欲识三元万法宗');
	expect(shown).toHaveLength(1);
	expect(shown[0].paragraph).toBe(4);
	// 挪过段号的那条与备份里旧段号那条收的时刻相同(挪段号不改时刻)才是同一句;别的卷里同样的字不算
	setDianjiMark({ book: 'b', chapter: 1, paragraph: 3, title: '书', text: '欲识三元万法宗' }, true);
	expect(listDianjiMarks().filter((m)=>m.text === '欲识三元万法宗')).toHaveLength(2);
	expect(setDianjiMark(shown[0], false).ok).toBe(true);
	expect(listDianjiMarks().filter((m)=>m.chapter === 0)).toHaveLength(0);
	expect(JSON.parse(window.localStorage.getItem(DIANJI_MARKS_KEY)).filter((m)=>m.chapter === 0)).toHaveLength(0);
});

test('🔴 同一卷里原文相同、分开收的两段(收的时刻不同)各是一条:读出与之后的写都不误删', ()=>{
	const now = jest.spyOn(Date, 'now');
	try{
		now.mockReturnValue(1700000000000);
		setDianjiMark({ book: 'b', chapter: 0, paragraph: 3, title: '书', text: '甲木参天' }, true);
		now.mockReturnValue(1700000005000);
		setDianjiMark({ book: 'b', chapter: 0, paragraph: 9, title: '书', text: '甲木参天' }, true);
		expect(listDianjiMarks().map((m)=>m.paragraph).sort()).toEqual([3, 9]);
		// 再收别的一段(整份清单按读出的写回):两段都还在
		setDianjiMark({ book: 'b', chapter: 0, paragraph: 12, title: '书', text: '别的一句' }, true);
		expect(JSON.parse(window.localStorage.getItem(DIANJI_MARKS_KEY)).filter((m)=>m.text === '甲木参天').map((m)=>m.paragraph).sort()).toEqual([3, 9]);
		// 没记时刻的旧条目分不清是不是挪过的那条:不去重
		window.localStorage.setItem(DIANJI_MARKS_KEY, JSON.stringify([{ book: 'b', chapter: 0, paragraph: 1, title: '书', text: '旧句' }, { book: 'b', chapter: 0, paragraph: 2, title: '书', text: '旧句' }]));
		expect(listDianjiMarks()).toHaveLength(2);
	}finally{ now.mockRestore(); }
});
