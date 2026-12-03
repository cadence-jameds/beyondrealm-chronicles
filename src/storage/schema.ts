import idb from './assets/idb_schema_manifest_kernel_rc2.json';
import dictionary from './assets/data_dictionary_kernel_rc2.schema.json';
import projection from './assets/semantic_projection_kernel_rc2.json';
import { data, emptySnapshot, int, machineId, object, same, StorageFault, STORE_NAMES, type Data, type DataObject, type Guard, type IndexKey, type Row, type Snapshot, type StoreName } from './types';

type Predicate = { recordKind?: string; equals?: Record<string, unknown>; notEquals?: Record<string, unknown>; in?: Record<string, readonly unknown[]>; exists?: readonly string[] | Record<string, boolean> };
type IndexDef = { name: string; keyPath: string; unique: boolean; multiEntry: boolean; components: readonly string[]; predicate?: Predicate };
type StoreDef = { keyPath: string | string[]; indexes: readonly IndexDef[]; records: readonly RecordDef[] };
type RecordDef = { recordKind: string; identityDataField: string | null };
export const STORE_LAYOUT: Record<StoreName, StoreDef> = idb.stores;
interface Projection {
  includeRow: boolean;
  includeFields: readonly string[];
  integrityOnlyFields: readonly string[];
  normalize?: Record<string, unknown>;
}
const projections: Record<string, Projection> = projection.recordKinds;
const arrayPolicies: Record<string, Record<string, string>> = projection.arrayPolicies;
const defs: Record<string, unknown> = dictionary.$defs;

export interface PrototypeContract {
  /** Return void on an exact registered row shape, reject unknown record kinds or fields. */
  validateRow: (store: StoreName, row: Row) => void;
  /** Must validate domain relationships and approved rules/content availability. */
  validateSnapshot: Guard;
  /** Optional per-row projection; omit only when full row data is authoritative. */
  projectRow?: (store: StoreName, row: Row) => DataObject | undefined;
}
export const field = (v: unknown, path: string): unknown => path.split('.').reduce<unknown>((o, k) => object(o) && Object.hasOwn(o, k) ? o[k] : undefined, v);
const reject = (s: string): never => { throw new StorageFault('INVALID_SCHEMA', s); };

function schemaPass(value: unknown, spec: unknown, depth = 0): boolean {
  if (!object(spec) || depth > 128) return false;
  const sub = (v: unknown, s: unknown) => schemaPass(v, s, depth + 1);
  if (typeof spec.$ref === 'string' && (!spec.$ref.startsWith('#/$defs/') || !sub(value, defs[spec.$ref.slice(8)]))) return false;
  if ('const' in spec && !same(value, spec.const)) return false;
  if (Array.isArray(spec.enum) && !spec.enum.some((v: unknown) => same(v, value))) return false;
  if (Array.isArray(spec.oneOf) && spec.oneOf.filter((v: unknown) => sub(value, v)).length !== 1) return false;
  if (Array.isArray(spec.anyOf) && !spec.anyOf.some((v: unknown) => sub(value, v))) return false;
  if (Array.isArray(spec.allOf) && !spec.allOf.every((v: unknown) => sub(value, v))) return false;
  if ('not' in spec && sub(value, spec.not)) return false;
  if ('if' in spec) {
    const branch = sub(value, spec.if) ? spec.then : spec.else;
    if (branch !== undefined && !sub(value, branch)) return false;
  }
  if (typeof spec.type === 'string') {
    const ok = spec.type === 'null' ? value === null : spec.type === 'array' ? Array.isArray(value) : spec.type === 'object' ? object(value) : spec.type === 'integer' ? typeof value === 'number' && Number.isSafeInteger(value) : spec.type === typeof value;
    if (!ok) return false;
  }
  if (typeof value === 'number') {
    if (typeof spec.minimum === 'number' && value < spec.minimum) return false;
    if (typeof spec.maximum === 'number' && value > spec.maximum) return false;
  }
  if (typeof value === 'string' && typeof spec.pattern === 'string' && !new RegExp(spec.pattern, 'u').test(value)) return false;
  if (object(value)) {
    const props = object(spec.properties) ? spec.properties : {};
    if (Array.isArray(spec.required) && !spec.required.every((k: unknown) => typeof k === 'string' && Object.hasOwn(value, k))) return false;
    if (Object.entries(value).some(([k, v]) => Object.hasOwn(props, k) ? !sub(v, props[k]) : spec.additionalProperties === false)) return false;
  }
  if (Array.isArray(value)) {
    if (typeof spec.minItems === 'number' && value.length < spec.minItems || typeof spec.maxItems === 'number' && value.length > spec.maxItems) return false;
    if (spec.uniqueItems === true && value.some((v, i) => value.slice(0, i).some((p) => same(v, p)))) return false;
    const prefix: readonly unknown[] = Array.isArray(spec.prefixItems) ? spec.prefixItems : [];
    for (let i = 0; i < value.length; i++) {
      if (i < prefix.length ? !sub(value[i], prefix[i]) : spec.items === false || object(spec.items) && !sub(value[i], spec.items)) return false;
    }
  }
  return true;
}
function applies(row: Row, p: Predicate = {}): boolean {
  if (p.recordKind !== undefined && row.recordKind !== p.recordKind) return false;
  for (const [k, v] of Object.entries(p.equals ?? {})) if (!same(field(row, k), v)) return false;
  for (const [k, v] of Object.entries(p.notEquals ?? {})) if (field(row, k) === undefined || same(field(row, k), v)) return false;
  for (const [k, vs] of Object.entries(p.in ?? {})) if (!vs.some((v) => same(field(row,k),v))) return false;
  if (Array.isArray(p.exists)) {
    for (const k of p.exists) if (typeof k !== 'string' || field(row,k) === undefined) return false;
  } else if (p.exists) {
    for (const [k, expected] of Object.entries(p.exists)) if ((field(row,k) !== undefined) !== expected) return false;
  }
  return true;
}
// Prototype payloads extend the registry under distinct names. Reuse only the
// certified index predicates whose ordering semantics did not change.
const prototypeIndexAliases: Partial<Record<string,string>>={
  'prototype-event':'event','prototype-command':'command','prototype-audit':'control-audit','prototype-terminal':'event-ledger',
};
function indexedShape(row:Row):Row {
  const alias=prototypeIndexAliases[row.recordKind], value=row.data.value;
  return alias&&object(value)?{...row,recordKind:alias,data:value as DataObject}:row;
}
export function deriveIndexes(store: StoreName, row: Row): Record<string, IndexKey> {
  const indexes: Record<string, IndexKey> = {};
  const source=indexedShape(row);
  for (const i of STORE_LAYOUT[store].indexes) {
    if (!applies(source, i.predicate)) continue;
    const components = i.components.map((p) => p.startsWith('literal:') ? p.slice(8) : field(source, p));
    if (components[0] !== row.saveId || components.some((c) => typeof c !== 'string' && !int(c))) {
      throw new StorageFault('INVALID_INDEX', i.name);
    }
    indexes[i.name] = components as IndexKey;
  }
  return indexes;
}
export function makeRow<D extends DataObject>(store: StoreName, saveId: string, recordKind: string, recordId: string, data: D, recordSchemaVersion = 'record-v1-rc2'): Row<D> {
  const row: Row<D> = { saveId, recordKind, recordId, recordSchemaVersion, data, indexes: {} };
  row.indexes = deriveIndexes(store, row);
  return row;
}
function rowShape(value: unknown): asserts value is Row {
  data(value);
  if (!object(value) || Object.keys(value).length !== 6 || !['saveId','recordKind','recordId','recordSchemaVersion','data','indexes'].every(k=>Object.hasOwn(value,k))) reject('Invalid row envelope');
  const row = value as unknown as Row;
  for (const id of [row.saveId,row.recordKind,row.recordId,row.recordSchemaVersion]) if (typeof id !== 'string' || !machineId.test(id)) reject('Invalid machine ID');
  if (!object(row.data) || !object(row.indexes)) reject('Invalid row data/index object');
}

export function validateShape(snapshot: Snapshot, saveId: string, prototype?: PrototypeContract): void {
  if (!object(snapshot) || !machineId.test(saveId) || Object.keys(snapshot).length !== STORE_NAMES.length) reject('Invalid store map or save ID');
  for (const store of STORE_NAMES) {
    const rows: unknown = snapshot[store];
    if (!Array.isArray(rows)) throw new StorageFault('INVALID_SCHEMA', 'Missing store: ' + store);
    const primary = new Set<string>(), unique = new Map<string, Set<string>>();
    for (const row of rows as unknown[]) {
      rowShape(row);
      if (row.saveId !== saveId) throw new StorageFault('INVALID_CHECKPOINT','Cross-save row');
      if (prototype) {
        if (row.recordKind.startsWith('fixture-') || row.recordSchemaVersion === 'record-v1-rc2') reject('Reference-only record in prototype');
        prototype.validateRow(store,row);
      } else if (!schemaPass(row, defs['Store_' + store])) reject('Unregistered or malformed ' + store + '/' + row.recordKind);
      const identity = STORE_LAYOUT[store].records.find((r) => r.recordKind === row.recordKind)?.identityDataField;
      if (store === 'manifest' && (row.recordKind !== 'manifest' || row.recordId !== saveId || row.data.saveId !== saveId) || identity && row.data[identity] !== row.recordId) reject('Row identity mismatch');
      const key = JSON.stringify([row.recordKind,row.recordId]);
      if (primary.has(key)) throw new StorageFault('PRIMARY_KEY_COLLISION',key);
      primary.add(key);
      if (!same(row.indexes, deriveIndexes(store, row))) throw new StorageFault('INVALID_INDEX', row.recordId);
      for (const i of STORE_LAYOUT[store].indexes) {
        const k = row.indexes[i.name];
        if (!i.unique || k === undefined) continue;
        const set = unique.get(i.name) ?? new Set<string>(), serial = JSON.stringify(k);
        if (set.has(serial)) throw new StorageFault('UNIQUE_INDEX_CONFLICT', i.name);
        set.add(serial);
        unique.set(i.name,set);
      }
    }
  }
  const m=snapshot.manifest[0]?.data;
  if (snapshot.manifest.length !== 1 || !m || !int(m.commitVersion) || !int(m.simCursorMs) || !int(m.admittedTargetSimMs) || m.simCursorMs > m.admittedTargetSimMs) reject('Invalid manifest/time');
  if (prototype && m?.profile !== 'PROTOTYPE' || !prototype && m?.profile !== 'REFERENCE_ONLY') reject('Save profile mismatch');
}

const ascii = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
function tuple(a: readonly (string|number)[], b: readonly (string|number)[]): number {
  for (let i=0; i<Math.min(a.length,b.length); i++) {
    const x=a[i]!, y=b[i]!;
    if (x !== y) return x < y ? -1 : 1;
  }
  return a.length-b.length;
}
export function orderedRows(rows: Row[]): Row[] {
  return [...rows].sort((a,b) => {
    const kind = ascii(a.recordKind,b.recordKind);
    if (kind) return kind;
    if (a.indexes.eventOrder && b.indexes.eventOrder) return tuple(a.indexes.eventOrder,b.indexes.eventOrder);
    if (a.indexes.sequence && b.indexes.sequence) return tuple(a.indexes.sequence,b.indexes.sequence);
    return ascii(a.recordId,b.recordId);
  });
}
function normalizeField(parent: DataObject, path: string, policy: string): void {
  const pieces=path.split('.'), name=pieces.pop()!;
  const base=pieces.length ? field(parent,pieces.join('.')) : parent;
  if (!object(base)) return;
  const arr=base[name];
  if (!Array.isArray(arr)) return;
  if (policy==='ASCII_SET') {
    if (!arr.every(x=>typeof x==='string') || arr.length!==new Set(arr).size) reject('Invalid semantic set: '+path);
    base[name]=[...arr].sort(ascii);
  } else if (policy==='OBJECTIVE_ID_SORT') {
    const ids=arr.map(x=>field(x,'objectiveId'));
    if (!ids.every(x=>typeof x==='string') || ids.length!==new Set(ids).size) reject('Invalid semantic objective list');
    base[name]=[...arr].sort((a: unknown,b: unknown)=>ascii(String(field(a,'objectiveId')),String(field(b,'objectiveId'))));
  }
}
export function projectionData(snapshot: Snapshot, prototype?: PrototypeContract): DataObject {
  const stores: DataObject = {};
  for (const store of STORE_NAMES) {
    const output: Data[] = [];
    for (const row of orderedRows(snapshot[store])) {
      let result:DataObject|undefined;
      if (prototype) {
        result = prototype.projectRow ? prototype.projectRow(store,row) : store==='expeditionLogs' ? undefined : structuredClone(row.data);
        if(result)result=structuredClone(result);
        if (result && store==='manifest') for (const k of ['commitVersion','trustedWallUtcMs','lastObservedWallUtcMs','checkpointIntegrityHash','canonicalStateHash']) delete result[k];
      } else {
        const p: Projection | undefined = projections[row.recordKind];
        if (!p) throw new StorageFault('SCHEMA_NOT_REGISTERED',row.recordKind);
        if (!p.includeRow) continue;
        const allowed = new Set([...p.includeFields, ...p.integrityOnlyFields]);
        if (Object.keys(row.data).some(k=>!allowed.has(k))) reject('Semantic projection missing field in '+row.recordKind);
        result = Object.fromEntries(p.includeFields.filter(k=>Object.hasOwn(row.data,k)).map(k=>[k,structuredClone(row.data[k]!)]));
        if (row.recordKind==='command' && result.status==='PROCESSING') result.status='DURABLE_PENDING';
        for (const [key,mode] of Object.entries(arrayPolicies[row.recordKind] ?? {})) normalizeField(result,key,mode);
      }
      if (result) output.push({saveId:row.saveId,recordKind:row.recordKind,recordId:row.recordId,recordSchemaVersion:row.recordSchemaVersion,data:result});
    }
    stores[store]=output;
  }
  return stores;
}
export function unpackRows(value: unknown, saveId: string): Snapshot {
  if (!object(value) || Object.keys(value).length!==STORE_NAMES.length) throw new StorageFault('INVALID_CHECKPOINT','Invalid backup stores');
  const snapshot=emptySnapshot();
  for (const store of STORE_NAMES) {
    const list=value[store];
    if (!Array.isArray(list)) throw new StorageFault('INVALID_CHECKPOINT','Missing store '+store);
    for (const raw of list as unknown[]) {
      if (!object(raw) || Object.keys(raw).length!==5 || raw.saveId!==saveId || typeof raw.recordKind!=='string'||typeof raw.recordId!=='string'||typeof raw.recordSchemaVersion!=='string'||!object(raw.data)) throw new StorageFault('INVALID_CHECKPOINT','Malformed backup row');
      data(raw.data);
      snapshot[store].push(makeRow(store,saveId,raw.recordKind,raw.recordId,raw.data as DataObject,raw.recordSchemaVersion));
    }
  }
  return snapshot;
}
