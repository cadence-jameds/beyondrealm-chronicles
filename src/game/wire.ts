import type {GameView,UiIntent,UiReply,UiArgs,UiPlanPreview} from '../ui/model';
export type Request=({op:'boot'|'tick'|'export';id:number}|{op:'command';id:number;intent:UiIntent}|{op:'stage';id:number;bytes:Uint8Array}|{op:'preview';id:number;args:UiArgs});
export type Result=UiReply|UiPlanPreview|{id:string;summary:string}|{bytes:Uint8Array}|null;
export type Response={view:GameView}|{id:number;result:Result}|{id:number;error:string};
