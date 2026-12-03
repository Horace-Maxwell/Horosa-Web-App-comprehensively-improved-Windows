// 从别的页(典籍)打开「验证」页上的某一条断语:先记下,验证页打开时取用;已打开时发事件当场切过去
let pending = null;
export const VERIFY_OPEN_EVENT = 'horosa:verify-open';
export function takePendingVerifyOpen(){ const p = pending; pending = null; return p; }
export function requestOpenClaim(id, navigate){
	if(!id){ return false; }
	pending = id;
	try{ window.dispatchEvent(new CustomEvent(VERIFY_OPEN_EVENT, { detail: id })); }catch(e){ /* 没有窗口:只记 pending */ }
	if(typeof navigate === 'function'){ navigate('verify'); }
	return true;
}
