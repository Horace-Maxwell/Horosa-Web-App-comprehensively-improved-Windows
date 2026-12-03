// 典籍图版包安装:在本页解包(JSZip),逐张交给本机计算服务装(服务端只收库里登记过、内容指纹与文件名一致的图,不信任包里的清单)。
// 包 = manifest.json(format / version / count / files[{ book, img, sha256, bytes }])+ figures/<书>/<图>(astrostudy.dianji.build_figures 生成)。
// 逐张装:单张请求体不超过几 MB(不撞计算服务的请求体上限);并发 4;可取消(AbortSignal,停在已装完的那几张);同一张已装过服务端跳过。
export const DIANJI_FIGURE_PACK_FORMAT = 'horosa-dianji-figures';
export const DIANJI_FIGURE_PACK_VERSION = 1;
const NAME_RE = /^figures\/([a-z0-9][a-z0-9-]{0,80})\/([0-9a-f]{8,64}\.(?:png|jpe?g|gif|webp))$/;

export function figurePackError(code){
	return {
		'pack.not_zip': '这不是图版包(读不开压缩包)',
		'pack.no_manifest': '这不是图版包(包里没有清单 manifest.json)',
		'pack.bad_format': '这不是典籍图版包(清单格式不对)',
		'pack.newer': '这个图版包来自更新版本的软件,先把软件更新到最新再装',
		'pack.empty': '图版包里一幅图都没有',
	}[code] || '图版包没装上';
}

function packError(code){ const e = new Error(code); e.code = code; return e; }

// 读包:校验清单,列出要装的图(包里的条目名必须是 figures/<书>/<指纹文件名>;清单里列了而包里没有的记缺)
export async function readFigurePack(fileOrBlob, opts){
	const JSZip = (opts && opts.JSZip) || (await import('jszip')).default;
	let zip;
	try{ zip = await JSZip.loadAsync(fileOrBlob); }catch(e){ throw packError('pack.not_zip'); }
	const mf = zip.file('manifest.json');
	if(!mf){ throw packError('pack.no_manifest'); }
	let man;
	try{ man = JSON.parse(await mf.async('string')); }catch(e){ throw packError('pack.bad_format'); }
	if(!man || man.format !== DIANJI_FIGURE_PACK_FORMAT || !Array.isArray(man.files)){ throw packError('pack.bad_format'); }
	if(Number(man.version) > DIANJI_FIGURE_PACK_VERSION){ throw packError('pack.newer'); }
	const entries = [];
	const missing = [];
	man.files.forEach((f)=>{
		const name = `figures/${f && f.book}/${f && f.img}`;
		if(!NAME_RE.test(name)){ return; }
		const z = zip.file(name);
		if(z){ entries.push({ book: f.book, img: f.img, entry: z }); }else{ missing.push(name); }
	});
	if(!entries.length){ throw packError('pack.empty'); }
	return { manifest: man, entries, missing };
}

// 装:put(book, img, bytes, signal) → { written };onProgress(done, total)。回 { total, written, skipped, failed: [{ book, img, code }], cancelled }
export async function installFigurePack(pack, { put, signal, onProgress, concurrency = 4 } = {}){
	const list = (pack && pack.entries) || [];
	const out = { total: list.length, written: 0, skipped: 0, failed: [], cancelled: false, offline: false, stoppedAt: 0 };
	let next = 0;
	let done = 0;
	// 连着好几幅都是「连不上」(计算服务停了 / 在重启):停下如实说,不一幅一幅各重试一遍空转几分钟;再选同一个包会接着装
	const OFFLINE_RUN = 6;
	let offlineRun = 0;
	const isOffline = (e)=>{ const m = `${(e && e.message) || e || ''}`; return !/^dianji\./.test(m) || m === 'dianji.fetch.failed'; };
	const worker = async ()=>{
		while(next < list.length){
			if(signal && signal.aborted){ out.cancelled = true; return; }
			if(out.offline){ return; }
			const it = list[next];
			next += 1;
			try{
				// eslint-disable-next-line no-await-in-loop
				const bytes = await it.entry.async('uint8array');
				if(signal && signal.aborted){ out.cancelled = true; return; }
				// eslint-disable-next-line no-await-in-loop
				const r = await put(it.book, it.img, bytes, signal);
				offlineRun = 0;
				if(r && r.written){ out.written += 1; }else{ out.skipped += 1; }
			}catch(e){
				if((e && e.name === 'AbortError') || (signal && signal.aborted)){ out.cancelled = true; return; }
				out.failed.push({ book: it.book, img: it.img, code: `${(e && e.message) || e}` });
				if(isOffline(e)){ offlineRun += 1; if(offlineRun >= OFFLINE_RUN && !out.offline){ out.offline = true; out.stoppedAt = done + 1; } }else{ offlineRun = 0; }
			}
			done += 1;
			if(typeof onProgress === 'function'){ try{ onProgress(done, list.length); }catch(e){ /* 进度回报失败不影响 */ } }
		}
	};
	await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, list.length)) }, worker));
	if(signal && signal.aborted){ out.cancelled = true; }
	return out;
}
