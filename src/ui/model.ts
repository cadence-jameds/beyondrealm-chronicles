/** All game data is read-only presentation of the last committed snapshot. */
export type UiValue = null | boolean | number | string | readonly UiValue[] | { readonly [key: string]: UiValue };
export type UiArgs = Readonly<Record<string, UiValue>>;
export interface UiIntent { readonly intentId: string; readonly type: string; readonly args: UiArgs }
export interface UiReply { readonly status: 'committed' | 'pending' | 'rejected'; readonly message: string }
export interface UiChoice { readonly value: string; readonly label: string }
export type UiField =
 | { readonly key: string; readonly label: string; readonly kind: 'select'; readonly options: readonly UiChoice[]; readonly value?: string }
 | { readonly key: string; readonly label: string; readonly kind: 'number'; readonly value?: number; readonly min?: number; readonly max?: number }
 | { readonly key: string; readonly label: string; readonly kind: 'text'; readonly value?: string; readonly maxLength?: number; readonly required?: boolean }
 | { readonly key: string; readonly label: string; readonly kind: 'boolean'; readonly value?: boolean };
export interface UiAction {
 readonly type: string; readonly label: string; readonly args?: UiArgs;
 readonly detail?: string; readonly disabledReason?: string; readonly confirm?: string; readonly danger?: boolean; readonly fields?: readonly UiField[];
}
export interface UiFact { readonly label: string; readonly value: string | number }
export interface UiCard {
 readonly id: string; readonly title: string; readonly subtitle?: string; readonly description?: string; readonly image?: string;
 readonly facts?: readonly UiFact[]; readonly actions?: readonly UiAction[]; readonly tone?: 'safe' | 'warn' | 'danger' | 'neutral';
}
export interface UiPerson extends UiCard {
 readonly hp: number; readonly maxHp: number; readonly mp: number; readonly maxMp: number;
 readonly level: number; readonly exp?: number; readonly nextExp?: number; readonly condition: string; readonly principal?: boolean;
 readonly stats?: readonly UiFact[]; readonly talents?: readonly UiCard[]; readonly equipment?: readonly UiCard[];
 readonly proficiencies?: readonly UiCard[]; readonly memories?: readonly string[];
}
export interface UiFormation {
 /** Left to right, front to rear. Exactly nine slots. Empty slots are null. */
 readonly slots: readonly (string | null)[];
 readonly swap?: UiAction;
}
export interface UiNode extends UiCard {
 readonly x: number; readonly y: number;
 readonly status: 'known' | 'unknown' | 'discovered' | 'clue' | 'surveyed' | 'completed';
 readonly current?: boolean;
}
export interface UiGraph {
 readonly nodes: readonly UiNode[];
 readonly edges: readonly { readonly from: string; readonly to: string; readonly shortcut?: boolean }[];
 readonly width?: number; readonly height?: number; readonly image?: string;
}
export interface UiLogEntry {
 readonly id: string; readonly time: string; readonly text: string; readonly kind: 'explore' | 'battle' | 'return' | 'world' | 'loot';
 readonly detail?: readonly string[]; readonly tactics?: readonly string[];
}
export interface UiArchive extends UiCard { readonly entries: readonly UiLogEntry[] }
export interface UiTrip {
 readonly title: string; readonly status: string; readonly elapsed: string; readonly location: string;
 readonly art?: string; readonly progress?: number; readonly progressLabel?: string; readonly returnReason?: string;
 readonly supply?: readonly UiFact[]; readonly partyIds: readonly string[]; readonly formation?: UiFormation;
 readonly recent: readonly UiLogEntry[]; readonly safeReturn?: UiAction;
}
export type Service = 'recruit' | 'shop' | 'heal' | 'learn' | 'quests' | 'bag' | 'tactics';
export type UiRoute = 'town' | 'party' | 'map' | 'expedition' | 'journal' | 'more' | 'settings' | Service;
export interface UiService { readonly title: string; readonly lead?: string; readonly cards: readonly UiCard[]; readonly image?: string }
export interface GameView {
 readonly version: string; readonly phase: 'loading' | 'title' | 'play' | 'error';
 readonly phaseMessage?: string; readonly titleArt?: string; readonly titleActions?: readonly UiAction[];
 readonly worldDay?: string; readonly currency?: string; readonly saveStatus?: string; readonly offlineStatus?: string;
 readonly commandResults?: readonly (UiReply & { readonly intentId: string })[];
 readonly town?: { readonly name: string; readonly lead?: string; readonly art?: string; readonly summary?: readonly UiFact[]; readonly jobs?: readonly UiCard[] };
 readonly services?: Partial<Record<Service, UiService>>;
 readonly people?: readonly UiPerson[];
 readonly formation?: UiFormation;
 readonly worldMap?: UiGraph;
 readonly dungeonMap?: UiGraph;
 readonly prep?: { readonly description?: string; readonly facts?: readonly UiFact[]; readonly actions: readonly UiAction[] };
 readonly trip?: UiTrip;
 readonly settlement?: UiCard;
 readonly archive?: readonly UiArchive[];
 readonly chronicle?: readonly UiCard[];
 readonly recovery?: { readonly title: string; readonly description: string; readonly facts?: readonly UiFact[]; readonly actions?: readonly UiAction[]; readonly busy?: boolean };
}
export interface UiPort {
 subscribe(listener: (model: GameView) => void): () => void;
 command(intent: UiIntent): Promise<UiReply>;
 exportSave?(): Promise<Blob>;
 stageImport?(bytes: Uint8Array): Promise<{ readonly id: string; readonly summary: string }>;
}
