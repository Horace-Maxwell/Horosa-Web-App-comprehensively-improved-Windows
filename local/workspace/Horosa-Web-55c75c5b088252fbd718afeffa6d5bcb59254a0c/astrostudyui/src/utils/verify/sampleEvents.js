// 验证页「我的命盘」样本的「事件·」字段来源:登记了才有(类型表 + 「某张命盘 → 它的事件」的成批查法);
// 没登记时类型表恒空、查法恒回空,判据里不出「事件·」字段。登记方见命主实况模块。
let source = null;

export function registerSampleEventSource(src){
	source = src && typeof src === 'object' ? src : null;
}

export function sampleEventTypes(){
	try{
		const list = source && typeof source.types === 'function' ? source.types() : [];
		return Array.isArray(list) ? list : [];
	}catch(e){ return []; }
}

export function sampleEventIndex(){
	try{
		const index = source && typeof source.index === 'function' ? source.index() : null;
		return typeof index === 'function' ? index : ()=>[];
	}catch(e){ return ()=>[]; }
}
