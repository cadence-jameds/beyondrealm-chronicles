export const STORE_NAMES = ['manifest', 'characters', 'worldState', 'activeExpedition', 'pendingEvents', 'rngStreams', 'items', 'wallets', 'townJobs', 'quests', 'receipts', 'chronicleIndex', 'expeditionLogs', 'commands'] as const;
export type StoreName = typeof STORE_NAMES[number];
export type Data = null | boolean | number | string | Data[] | { [key: string]: Data };
export type DataObject = { [key: string]: Data };
export type IndexKey = [string, ...(string | number)[]];
export interface Row<D extends DataObject = DataObject> {
  saveId: string;
  recordKind: string;
  recordId: string;
  recordSchemaVersion: string;
  data: D;
  indexes: Record<string, IndexKey>;
}
export type Snapshot = Record<StoreName, Row[]>;
export type Guard = (candidate: Snapshot, prior: Snapshot | undefined) => void;
export const FIXTURE_PROFILE = 'isekai-e01-fixture-rc2';
export const PROTOTYPE_PROFILE = 'isekai-beyondrealm-prototype-v1';
export type Profile = typeof FIXTURE_PROFILE | typeof PROTOTYPE_PROFILE;
export class StorageFault extends Error {
  constructor(readonly code: string, message = code, options?: ErrorOptions) {
    super(message, options);
    this.name = 'StorageFault';
  }
}
export function emptySnapshot(): Snapshot {
  return Object.fromEntries(STORE_NAMES.map((store) => [store, []])) as unknown as Snapshot;
}
export function object(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}
export function scalar(s: string): string {
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(s)) throw new StorageFault('INVALID_STRING', 'Unpaired Unicode surrogate');
  return s.normalize('NFC');
}
export function data(value: unknown, depth = 0): asserts value is Data {
  if (depth > 128) throw new StorageFault('INVALID_CHECKPOINT', 'Too deeply nested');
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new StorageFault('INVALID_INTEGER');
    return;
  }
  if (typeof value === 'string') {
    if (scalar(value) !== value) throw new StorageFault('INVALID_STRING', 'A persisted string must already be NFC');
    return;
  }
  if (Array.isArray(value)) {
    if (Object.keys(value).length !== value.length) throw new StorageFault('INVALID_CHECKPOINT', 'Sparse or decorated array');
    for (let i = 0; i < value.length; i++) {
      if (!Object.hasOwn(value, i)) throw new StorageFault('INVALID_CHECKPOINT', 'Sparse array');
      data(value[i], depth + 1);
    }
    return;
  }
  if (!object(value)) throw new StorageFault('INVALID_CHECKPOINT', 'Expected registered scalar, array, or plain object');
  const keys = Reflect.ownKeys(value);
  for (const key of keys) {
    if (typeof key !== 'string' || key !== scalar(key)) throw new StorageFault('INVALID_STRING', 'Invalid persisted key');
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) throw new StorageFault('INVALID_CHECKPOINT', 'Non-data property');
    data(value[key], depth + 1);
  }
}
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (object(a) && object(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
  }
  return false;
}
export const machineId = /^[a-z0-9][a-z0-9._:-]{0,127}$/;
export const hexHash = /^[0-9a-f]{64}$/;
export const int = (v: unknown, min = 0): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min;
