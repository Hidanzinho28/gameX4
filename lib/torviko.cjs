'use strict';
const crypto = require('node:crypto');
const catalog = require('./catalog.cjs');
const states = Object.freeze({CREATED:'PENDING',PENDING_PAYMENT:'PENDING',PROCESSING:'PENDING',CONFIRMED:'COMPLETED',FAILED:'CANCELED',CANCELED:'CANCELED',EXPIRED:'CANCELED',REFUNDED:'REVERSED',PARTIALLY_REFUNDED:'REVERSED',DISPUTED:'REVERSED'});
class PaymentError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const invalid = () => new PaymentError(502, 'A Torviko retornou dados de pagamento inconsistentes. Consulte o suporte antes de tentar novamente.');

function createService({env=process.env, fetcher=globalThis.fetch, clock=Date.now}={}) {
  function key() {
    const value = env.TORVIKO_API_KEY?.trim();
    if (!value) throw new PaymentError(503, 'Pagamento ainda não configurado. Cadastre TORVIKO_API_KEY na Vercel.');
    if(!/^tvk_(live|test)_[A-Za-z0-9_-]+$/.test(value)) throw new PaymentError(503,'A chave Torviko deve começar com tvk_live_ ou tvk_test_, sem aspas nem Bearer.');
    return value;
  }
  const secret = () => crypto.createHmac('sha256',key()).update('GameX Torviko orders v1').digest();
  function seal(order) {
    const iv=crypto.randomBytes(12), cipher=crypto.createCipheriv('aes-256-gcm',secret(),iv);
    const bytes=Buffer.concat([cipher.update(JSON.stringify(order),'utf8'),cipher.final()]);
    return 'gxt1_'+Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64url');
  }
  function open(token) {
    key();
    try {
      if(typeof token!=='string'||!/^gxt1_[A-Za-z0-9_-]{80,5000}$/.test(token)) throw Error();
      const bytes=Buffer.from(token.slice(5),'base64url');
      if(bytes.toString('base64url')!==token.slice(5)) throw Error();
      const cipher=crypto.createDecipheriv('aes-256-gcm',secret(),bytes.subarray(0,12));
      cipher.setAuthTag(bytes.subarray(12,28));
      const order=JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8'));
      if(order.v!==1||!Number.isSafeInteger(order.until)||order.until<=clock()||!validId(order.id)) throw Error();
      return order;
    } catch { throw new PaymentError(401,'O acesso a este pedido expirou ou a chave da loja foi alterada. Se já pagou, fale com o suporte e informe o número do pedido.'); }
  }
  function purchase(body) {
    key();
    if(!body || !Array.isArray(body.items)||!body.items.length||body.items.length>Object.keys(catalog).length) throw new PaymentError(400,'Carrinho vazio ou inválido.');
    if(typeof body.requestKey!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.requestKey)) throw new PaymentError(400,'Recarregue a página para iniciar o pagamento.');
    const email=typeof body.customer?.email==='string'?body.customer.email.trim().toLowerCase():'';
    const username = typeof body.customer?.username === 'string' ? body.customer.username.trim().toLowerCase() : '';
    const phone = body.recoverOnly === true && typeof body.customer?.phone === 'string' ? body.customer.phone.replace(/\D/g, '') : '';
    const validAccount = /^[a-z0-9_]{2,20}$/i.test(username) || (!username && /^[0-9]{10,13}$/.test(phone));
    if(!/^[^\s|]+@[^\s|]+\.[^\s|]+$/.test(email)||email.length>254||!validAccount) throw new PaymentError(400,'Informe e-mail e usuário do Roblox válidos.');
    const name = typeof body.customer?.name === 'string' ? body.customer.name.trim() : '';
    if (name.length < 2 || name.length > 120) throw new PaymentError(400, 'Informe o nome do comprador.');
    const quantities=new Map();
    for(const item of body.items) {
      if(!item||!Object.hasOwn(catalog,item.id)||!Number.isInteger(item.qty)||item.qty<1||item.qty>10) throw new PaymentError(400,'Produto ou quantidade inválida.');
      const qty=(quantities.get(item.id)||0)+item.qty;
      if(qty>10) throw new PaymentError(400,'Limite de 10 unidades por produto.');
      quantities.set(item.id,qty);
    }
    const items=[...quantities].sort(([a],[b])=>a.localeCompare(b));
    const subtotal=items.reduce((total,[id,qty])=>total+Math.round(catalog[id].price*100)*qty,0);
    const coupon=['GAMEX','F0RCE','NASA'].includes(String(body.coupon||'').toUpperCase())?String(body.coupon).toUpperCase():'';
    const amount=Math.round(subtotal*(coupon?0.9:1));
    if (amount < 100 || amount > 50000) throw new PaymentError(400, 'O valor do pedido deve ficar entre R$ 1 e R$ 500. Divida o carrinho em compras menores.');
    const digest=crypto.createHmac('sha256',secret()).update(JSON.stringify([body.requestKey,items,email,username ? { username: username.toLowerCase() } : phone,coupon,amount])).digest();
    digest[6]=(digest[6]&15)|64;digest[8]=(digest[8]&63)|128;
    const hex=digest.subarray(0,16).toString('hex');
    const idempotencyKey=`${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
    const orderId='GX-'+idempotencyKey;
    const description=`GameX ${orderId}`;
    const metadata=JSON.stringify({orderId,items:items.map(([id,qty])=>({id,qty})),coupon,email,...(username ? { username } : { phone }),amountCents:amount});
    if(Buffer.byteLength(metadata,'utf8')>2048) throw new PaymentError(400,'Pedido muito grande. Divida os produtos em duas compras.');
    return {amount,description,metadata,email,name,orderId};
  }

  const sandbox=()=>key().startsWith('tvk_test_');
  async function request(route,body,idempotencyKey) {
    const apiKey=key();let response,data;
    try {
      response=await fetcher('https://api.torviko.com.br/v1'+route,{
        method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{...(idempotencyKey ? {'Idempotency-Key':idempotencyKey} : {}),Authorization:'Bearer '+apiKey,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},
        ...(body?{body:JSON.stringify(body)}:{})
      });
    } catch { throw new PaymentError(502,'A conexão com a Torviko falhou. Consulte a tentativa novamente; se já pagou, não pague outra vez.'); }
    try { data=await response.json(); } catch { throw new PaymentError(502,'A Torviko não retornou uma resposta válida. Consulte esta tentativa antes de gerar outro Pix.'); }
    if(!response.ok||!data||typeof data!=='object'||Array.isArray(data)||data.error) {
      const hints={400:'Confira os dados do pedido e o valor mínimo configurado na Torviko.',401:'A chave Torviko não foi aceita. Confira a variável na Vercel.',403:'Confira a liberação da conta no painel Torviko.',429:'Muitas consultas. Aguarde um pouco para tentar novamente.'};
      const error=new PaymentError(response.status===429?429:502,'Torviko (HTTP '+response.status+'): '+(hints[response.status]||'Falha no provedor. Consulte o suporte antes de gerar outro Pix.'));
      // Somente rejeições explícitas permitem repetir uma criação. Timeout/5xx nunca são repetidos automaticamente.
      error.retrySafe=Boolean(body&&[400,401,403,429].includes(response.status));
      throw error;
    }
    return data;
  }

  function verify(data, order) {
    if (!validId(data.id) || (order.id && data.id !== order.id) ||
        data.amount_cents !== order.amount || data.currency !== 'BRL' ||
        data.kind !== 'charge' || data.method !== 'PIX' ||
        data.livemode !== !sandbox() || !Object.hasOwn(states, data.status) ||
        data.metadata?.order_id !== order.orderId ||
        data.metadata?.cart !== order.metadata) throw invalid();
  }
  async function create(body) {
    const order = purchase(body);
    const unavailable = body.items.find(item => catalog[item.id].soldOut);
    if (unavailable) throw new PaymentError(409, catalog[unavailable.id].name + ' está esgotado. Remova o pacote do carrinho para continuar.');
    const metadata = {
      order_id: order.orderId,
      cart: order.metadata
    };
    if (metadata.cart.length > 500) throw new PaymentError(400, 'Pedido muito grande. Divida o carrinho em compras menores.');
    const data = await request('/payments', {
      amount_cents: order.amount,
      method: 'PIX',
      description: order.description,
      customer: {name: order.name, email: order.email},
      metadata
    }, order.orderId);
    verify(data, order);
    const stored = {...order, v:1, id:data.id, until:clock()+30*86400000};
    if (data.status === 'CONFIRMED') {
      const confirmed = await current(seal(stored));
      return {...clientOrder(stored, data), status:confirmed.status};
    }
    return clientOrder(stored, data);
  }
  function clientOrder(order, data) {
    const pix = typeof data.pix?.copy_paste === 'string' ? data.pix.copy_paste.trim() : '';
    if (states[data.status] === 'PENDING' && !/^000201[\x20-\x7e]{20,4090}$/.test(pix)) throw invalid();
    const total = pixTotal(pix);
    if (total !== null && total !== order.amount) throw invalid();
    return {provider:'torviko', sandbox:sandbox(), orderId:order.orderId,
      total:order.amount/100, subtotal:order.amount/100, fee:0,
      accessToken:seal(order), status:states[data.status],
      payment:{id:order.id, copyPaste:pix, expiresAt:data.expires_at || null}};
  }
  async function current(token) {
    const order = open(token);
    const data = await request('/payments/'+encodeURIComponent(order.id));
    verify(data, order);
    return {status:states[data.status],id:order.id,orderId:order.orderId,sandbox:sandbox()};
  }
  return {create,current};
}
function validId(value) {return typeof value==='string'&&/^txn_[A-Za-z0-9_-]{1,156}$/.test(value);}
function pixTotal(code) {
  for(let offset=0;offset+4<=code.length;) {
    const tag=code.slice(offset,offset+2),length=code.slice(offset+2,offset+4);
    if(!/^\d{2}$/.test(tag)||!/^\d{2}$/.test(length)) return null;
    const end=offset+4+Number(length);if(end>code.length)return null;
    const value=code.slice(offset+4,end);
    if(tag==='54') return /^\d{1,7}\.\d{2}$/.test(value)?Math.round(Number(value)*100):null;
    offset=end;
  }
  return null;
}
module.exports={createService,PaymentError};
