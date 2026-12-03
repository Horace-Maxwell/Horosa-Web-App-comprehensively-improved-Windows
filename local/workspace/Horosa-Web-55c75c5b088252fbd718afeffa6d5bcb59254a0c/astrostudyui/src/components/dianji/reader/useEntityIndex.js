import React from 'react';
import { fetchDianjiCatalog } from '../../../services/dianji';
import { fetchFigures, fetchTechniques, fetchCelestialTerms } from '../../../services/xuanshi';
import { ensureScriptConverter, scriptQueryVariants } from '../../../utils/scriptMode';
import { entitySurfaces, buildEntityMatcher, mutedWords, listUserTerms, subscribeUserTerms } from '../../../utils/dianjiEntities';

// 人名 / 书名 / 术语标注要用的名录:书库书目 + 玄学史人物 / 术数词条 / 天象词条(都走本机计算服务,取一次记住)+ 读者词表。
// 任何一份取不到就当它是空的(标少一些,不影响读书);只有四份都取到了才记住,少了哪份下次打开再取。enabled = false 时什么都不取。
let sourcesPromise = null;
function loadSources(){
	if(!sourcesPromise){
		const soft = (p)=>Promise.resolve().then(()=>p()).catch(()=>null);
		sourcesPromise = Promise.all([
			soft(()=>fetchDianjiCatalog()), soft(()=>fetchFigures({ limit: 500 })), soft(()=>fetchTechniques()), soft(()=>fetchCelestialTerms()), soft(()=>ensureScriptConverter()),
		]).then(([cat, figs, techs, cels])=>{
			const list = (x)=>(Array.isArray(x) ? x : (x && Array.isArray(x.items) ? x.items : []));
			const terms = list(techs).map((t)=>({ name: t.name, slug: t.slug, alt: t.alt_names, group: `术数${t.category ? ` · ${t.category}` : ''}`, note: t.one_liner || '' }))
				.concat(list(cels).map((t)=>({ name: t.name, slug: t.slug, alt: t.alt_names, group: '天象', note: t.one_liner || '' })));
			const out = { books: cat && Array.isArray(cat.books) ? cat.books : [], figures: list(figs), terms };
			// 没取全(服务没起来 / 某一份失败):这次先用取到的,下次再取
			if(!cat || !figs || !techs || !cels){ sourcesPromise = null; }
			return out;
		});
	}
	return sourcesPromise;
}
export function __resetEntitySourcesForTests(){ sourcesPromise = null; }

const variantsOf = (w)=>{ try{ return scriptQueryVariants(w, { anyScript: true }); }catch(e){ return [w]; } };

export default function useEntityIndex(enabled){
	const [sources, setSources] = React.useState(null);
	const [user, setUser] = React.useState(()=>listUserTerms());
	React.useEffect(()=>subscribeUserTerms(()=>setUser(listUserTerms())), []);
	React.useEffect(()=>{
		if(!enabled || sources){ return undefined; }
		let dead = false;
		loadSources().then((s)=>{ if(!dead){ setSources(s); } }).catch(()=>{});
		return ()=>{ dead = true; };
	}, [enabled, sources]);
	return React.useMemo(()=>{
		if(!enabled){ return { matcher: null, books: [], user }; }
		const s = sources || { books: [], figures: [], terms: [] };
		const surfaces = entitySurfaces({ figures: s.figures, terms: s.terms, books: s.books, user, variantsOf });
		return { matcher: buildEntityMatcher(surfaces, mutedWords(user, variantsOf)), books: s.books, user, ready: !!sources };
	}, [enabled, sources, user]);
}
