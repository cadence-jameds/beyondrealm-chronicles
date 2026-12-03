import type {GameView,UiIntent,UiReply} from '../ui/model';
export type Request=({op:'boot'|'tick'|'export';id:number}|{op:'command';id:number;intent:UiIntent}|{op:'stage';id:number;bytes:Uint8Array});
export type Result=UiReply|{id:string;summary:string}|{bytes:Uint8Array}|null;
export type Response={view:GameView}|{id:number;result:Result}|{id:number;error:string};
