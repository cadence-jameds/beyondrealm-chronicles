// G06 S10; no platform I/O or nondeterministic dependencies.
export type Canonical = null | boolean | number | string | bigint | readonly Canonical[] | { readonly [key: string]: Canonical };
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
export const utf8 = (s:string) => {
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(s)) throw Error('INVALID_UNICODE');
  return encoder.encode(s.normalize('NFC'));
};
export const compareAscii = (a:string,b:string) => a===b ? 0 : a<b ? -1 : 1;
export function compareBytes(a:Uint8Array,b:Uint8Array):number {
  for(let i=0;i<Math.min(a.length,b.length);i++) if(a[i]!==b[i])return a[i]!-b[i]!;
  return a.length-b.length;
}
export function uint32(n:number):Uint8Array {
  if(!Number.isSafeInteger(n)||n<0||n>0xffffffff)throw Error('INVALID_UINT32');
  return Uint8Array.of(n>>>24,n>>>16,n>>>8,n);
}
export function concatBytes(...b:Uint8Array[]):Uint8Array {
  const out=new Uint8Array(b.reduce((n,p)=>n+p.length,0));
  let i=0;for(const p of b){out.set(p,i);i+=p.length;}return out;
}
export function canonicalBytes(value:unknown):Uint8Array {
  const chunks:Uint8Array[]=[];const path=new WeakSet<object>();
  function add(tag:number,count?:number){chunks.push(Uint8Array.of(tag));if(count!==undefined)chunks.push(uint32(count));}
  function bytes(tag:number,b:Uint8Array){add(tag,b.length);chunks.push(b);}
  function walk(v:unknown):void {
    if(v===null){add(0);return;}
    if(typeof v==='boolean'){add(v?2:1);return;}
    if(typeof v==='number'){if(!Number.isSafeInteger(v))throw Error('INVALID_CANONICAL_INTEGER');bytes(3,utf8(String(v)));return;}
    if(typeof v==='bigint'){bytes(7,utf8(String(v)));return;}
    if(typeof v==='string'){bytes(4,utf8(v));return;}
    if(typeof v!=='object')throw Error('INVALID_CANONICAL_VALUE');
    if(path.has(v))throw Error('CANONICAL_CYCLE');path.add(v);
    if(Reflect.ownKeys(v).some(k=>typeof k!=='string'))throw Error('INVALID_CANONICAL_KEY');
    if(Array.isArray(v)){
      if(Object.keys(v).length!==v.length||Object.getOwnPropertyNames(v).length!==v.length+1)throw Error('NON_CANONICAL_ARRAY');
      add(5,v.length);for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!('value' in d))throw Error('NON_CANONICAL_ARRAY');walk(d.value);}
    }else{
      if(Object.getPrototypeOf(v)!==Object.prototype&&Object.getPrototypeOf(v)!==null)throw Error('INVALID_CANONICAL_OBJECT');
      const keys=Object.getOwnPropertyNames(v).map(key=>({key,b:utf8(key)})).sort((a,b)=>compareBytes(a.b,b.b));
      add(6,keys.length);let last;
      for(const {key,b} of keys){if(last&&compareBytes(last,b)===0)throw Error('CANONICAL_DUPLICATE_NFC_KEY');const d=Object.getOwnPropertyDescriptor(v,key);
        if(!d?.enumerable||!('value' in d))throw Error('INVALID_CANONICAL_PROPERTY');bytes(4,b);walk(d.value);last=b;
      }
    }
    path.delete(v);
  }
  walk(value);const out=new Uint8Array(chunks.reduce((n,p)=>n+p.length,0));let i=0;
  for(const p of chunks){out.set(p,i);i+=p.length;}return out;
}
export function canonicalDecode(source:Uint8Array):Canonical {
  const view=new DataView(source.buffer,source.byteOffset,source.byteLength);let at=0;
  function read(n:number):Uint8Array{if(n>source.length-at)throw Error('TRUNCATED_CANONICAL');const chunk=source.subarray(at,at+n);at+=n;return chunk;}
  function walk(depth:number):Canonical {
    if(depth>1024)throw Error('CANONICAL_DEPTH_LIMIT');
    const tag=read(1)[0];
    if(tag===0)return null;if(tag===1)return false;if(tag===2)return true;
    if(tag!==3&&tag!==4&&tag!==5&&tag!==6&&tag!==7)throw Error('CANONICAL_TAG_UNKNOWN');
    if(at+4>source.length)throw Error('TRUNCATED_CANONICAL');
    const len=view.getUint32(at);at+=4;
    if(tag===3||tag===4||tag===7){
      const s=decoder.decode(read(len));
      if(tag===4){if(s.normalize('NFC')!==s)throw Error('NON_CANONICAL_NFC');return s;}
      if(!/^(0|-?[1-9][0-9]*)$/.test(s))throw Error('NON_CANONICAL_DECIMAL');
      if(tag===7)return BigInt(s);
      const val=Number(s);if(!Number.isSafeInteger(val))throw Error('INVALID_CANONICAL_INTEGER');return val;
    }
    if(len>source.length-at)throw Error('TRUNCATED_CANONICAL');
    if(tag===5){const arr:Canonical[]=[];for(let i=0;i<len;i++)arr.push(walk(depth+1));return arr;}
    const record:Record<string,Canonical>=Object.create(null) as Record<string,Canonical>;let previous;
    for(let i=0;i<len;i++){const k=walk(depth+1);if(typeof k!=='string')throw Error('NON_CANONICAL_KEY');const b=utf8(k);if(previous&&compareBytes(previous,b)>=0)throw Error('NON_CANONICAL_KEY_ORDER');record[k]=walk(depth+1);previous=b;}
    return record;
  }
  const decoded=walk(0);if(at!==source.length)throw Error('TRAILING_CANONICAL_DATA');
  return decoded;
}
const K=Uint32Array.of(
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2);
const rotr=(x:number,n:number)=>x>>>n|x<<(32-n);
export function sha256(input:Uint8Array):Uint8Array {
  const h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const padded=new Uint8Array(Math.ceil((input.length+9)/64)*64);padded.set(input);padded[input.length]=128;
  const v=new DataView(padded.buffer);v.setBigUint64(padded.length-8,8n*BigInt(input.length));
  const w=new Uint32Array(64);
  for(let pos=0;pos<padded.length;pos+=64){
    for(let t=0;t<16;t++)w[t]=v.getUint32(pos+4*t);
    for(let t=16;t<64;t++){const x=w[t-15]!,y=w[t-2]!;w[t]=w[t-16]!+(rotr(x,7)^rotr(x,18)^(x>>>3))+w[t-7]!+(rotr(y,17)^rotr(y,19)^(y>>>10));}
    let [a,b,c,d,e,f,g,j]=h as [number,number,number,number,number,number,number,number];
    for(let t=0;t<64;t++){const x=(j+(rotr(e,6)^rotr(e,11)^rotr(e,25))+((e&f)^(~e&g))+K[t]!+w[t]!)>>>0;const y=((rotr(a,2)^rotr(a,13)^rotr(a,22))+((a&b)^(a&c)^(b&c)))>>>0;
      j=g;g=f;f=e;e=(d+x)>>>0;d=c;c=b;b=a;a=(x+y)>>>0;}
    [a,b,c,d,e,f,g,j].forEach((n,i)=>{h[i]=(h[i]!+n)>>>0;});
  }
  return concatBytes(...h.map(uint32));
}
export function hex(b:Uint8Array):string {return [...b].map(x=>x.toString(16).padStart(2,'0')).join('');}
export function fromHex(s:string):Uint8Array {
  if(!/^(?:[0-9a-f]{2})*$/.test(s))throw Error('INVALID_HEX');
  return Uint8Array.from({length:s.length/2},(_,i)=>parseInt(s.slice(2*i,2*i+2),16));
}
export const hashTagged=(prefix:string,value:unknown)=> {
  if(!/^[\x01-\x7f]+$/.test(prefix))throw Error('INVALID_HASH_DOMAIN');
  return hex(sha256(concatBytes(utf8(prefix),Uint8Array.of(0),canonicalBytes(value))));
};
export const isMachineId=(x:unknown):x is string=>typeof x==='string'&&/^[a-z0-9][a-z0-9._:-]{0,127}$/.test(x);
export function assertMachineId(x:unknown):asserts x is string{if(!isMachineId(x))throw Error('INVALID_MACHINE_ID');}
export function entityId(saveId:string,namespace:string,parts:readonly Canonical[]):string {
  assertMachineId(saveId);assertMachineId(namespace);const id='id:'+namespace+':'+hashTagged('ISEKAI-ENTITY-ID-V1',[saveId,namespace,parts]);assertMachineId(id);return id;
}
export function deriveEventId(saveId:string,sourceId:string,ordinal:number,type:string):string {
  assertMachineId(saveId);assertMachineId(sourceId);assertMachineId(type);if(!Number.isSafeInteger(ordinal)||ordinal<1)throw Error('INVALID_SOURCE_ORDINAL');
  return 'evt:'+hashTagged('ISEKAI-EVENT-ID-V1',[saveId,sourceId,ordinal,type]);
}
export const businessUniqueKey=(saveId:string,parts:readonly Canonical[])=>hashTagged('ISEKAI-BUSINESS-KEY-V1',[saveId,parts]);
export const receiptId=(saveId:string,parts:readonly Canonical[])=>'rcpt:'+hashTagged('ISEKAI-RECEIPT-ID-V1',[saveId,parts]);
export const commandRequestHash=(saveId:string,intentId:string,intentType:string,argsSchemaVersion:string,args:Canonical,preconditionVersion?:number|string)=>hashTagged('ISEKAI-COMMAND-REQUEST-V1',[saveId,intentId,intentType,argsSchemaVersion,args,preconditionVersion??null]);
