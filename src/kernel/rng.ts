import {assertMachineId,concatBytes,fromHex,sha256,uint32,utf8} from './canonical';
export const RNG_VERSION='xoshiro128ss-v1' as const;
export type RngWords=[number,number,number,number];
export interface RngStream { rngVersion:typeof RNG_VERSION; state:RngWords;drawCounter:number }
export function rngSeedBytes(seed:string,scope:string,instanceId:string,domain:string):Uint8Array {
  for(const id of [scope,instanceId,domain])assertMachineId(id);
  const tag=(id:string)=>{const bytes=utf8(id);return concatBytes(Uint8Array.of(0x53),uint32(bytes.length),bytes);};
  if(seed.length!==64)throw Error('INVALID_WORLD_SEED');
  return concatBytes(utf8('ISEKAI-RNG-V1\0'),Uint8Array.of(0x42),uint32(32),fromHex(seed),tag(scope),tag(instanceId),tag(domain));
}
export function deriveRng(seed:string,scope:string,instanceId:string,domain:string):RngStream {
  return rngFromDigestPrefix(sha256(rngSeedBytes(seed,scope,instanceId,domain)));
}
export function rngFromDigestPrefix(digest:Uint8Array):RngStream {
  if(digest.length<16)throw Error('INVALID_RNG_DIGEST');
  const d=new DataView(digest.buffer,digest.byteOffset,digest.byteLength);
  const state:RngWords=[d.getUint32(0,true),d.getUint32(4,true),d.getUint32(8,true),d.getUint32(12,true)];
  return {rngVersion:RNG_VERSION,state:state.some(Boolean)?state:[0x9e3779b9,0x243f6a88,0xb7e15162,0x8aed2a6b],drawCounter:0};
}
export function assertRng(stream:RngStream):void {
  if(stream.rngVersion!==RNG_VERSION||!Array.isArray(stream.state)||stream.state.length!==4||stream.state.some(x=>!Number.isInteger(x)||x<0||x>0xffffffff)||!stream.state.some(Boolean)||!Number.isSafeInteger(stream.drawCounter)||stream.drawCounter<0)throw Error('INVALID_RNG_STATE');
}
const rotl=(n:number,k:number)=>(n<<k|n>>>(32-k))>>>0;
export function nextU32(s:RngStream):number {
  assertRng(s);
  if(s.drawCounter===Number.MAX_SAFE_INTEGER)throw Error('RNG_DRAW_COUNTER_OVERFLOW');
  const [a,b,c,d]=s.state;const result=Math.imul(rotl(Math.imul(b,5),7),9)>>>0;
  const x=c^a,y=d^b;
  s.state=[(a^y)>>>0,(b^x)>>>0,(x^(b<<9))>>>0,rotl(y,11)];s.drawCounter++;
  return result;
}
export function sampleRange(stream:RngStream,n:number):number {
  if(!Number.isSafeInteger(n)||n<1||n>0x100000000)throw Error('INVALID_RNG_RANGE');
  const limit=Math.floor(0x100000000/n)*n;
  let x:number;do{x=nextU32(stream);}while(x>=limit);
  return x%n;
}
