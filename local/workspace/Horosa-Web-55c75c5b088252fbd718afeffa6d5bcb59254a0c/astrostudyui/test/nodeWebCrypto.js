// 测试里接上整套 WebCrypto(Node 自带的 webcrypto),与 WebKit 原生一致。
// 为什么单列:全局垫片(jsdomWebPlatformShim.js)只补系统随机源、不补 subtle —— 没有 subtle 时请求层走旧响应信封,
// 每个响应要用纯 JS 大数库做一次 2048 位 RSA,打真后端的重套件(全谱差分闸)九成 CPU 耗在这里;而桌面 APP 的 WebKit 有 subtle,
// 走的是会话钥 AES-GCM 响应(rsahelper.responseCryptoCapability)。打真后端、要和 APP 走同一条加密通道的套件调用本函数。
// 只换 crypto 这一个全局(保留 getRandomValues 的语义:Node webcrypto 自带,取同一个系统随机源)。
const nodeCrypto = require('crypto');

function installNodeWebCrypto(){
	const wc = nodeCrypto.webcrypto;
	const def = (obj)=>{
		if(obj && (!obj.crypto || !obj.crypto.subtle)){
			Object.defineProperty(obj, 'crypto', { value: wc, configurable: true, writable: true });
		}
	};
	def(globalThis);
	if(typeof window !== 'undefined'){ def(window); }
	return wc;
}

module.exports = { installNodeWebCrypto };
