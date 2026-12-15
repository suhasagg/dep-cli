import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import yaml from 'js-yaml';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const RELATIONSHIPS = ['DEPLOYS','LOADS','LOADS_INTO','USES_FIELD_GROUP','USES_CLASS','EXTENDS','REFERENCES','USES_NAMESPACE'];

const load = async (root, path) => yaml.load(await readFile(join(root, path), 'utf8')) ?? {};
// Out-of-the-box XDM classes and field groups are URIs; only catalog keys become nodes.
const custom = (value) => typeof value === 'string' && !value.includes('://');

// Reads the same YAML the CLI deploys from: the pack manifest and the vertical's catalogs.
export async function loadPack(vertical, pack, root = REPO) {
  const base = join('industry', vertical);
  const [manifest, standard, audiences, loads, relational, relationalLoads] = await Promise.all([
    load(root, join(base, 'lab-packs', pack, 'deploy.yaml')),
    load(root, join(base, 'standard', 'schemas.yaml')),
    load(root, join(base, 'standard', 'audiences.yaml')),
    load(root, join(base, 'standard', 'data-load.yaml')),
    load(root, join(base, 'relational', 'schemas.yaml')),
    load(root, join(base, 'relational', 'data-load.yaml')),
  ]);
  const records = [], links = [];
  const node = (kind, key) => { records.push({kind, key}); return `${kind}:${key}`; };
  const link = (from, type, to) => links.push({from, type, to});

  const namespaces = new Set();
  for (const catalog of [standard, relational]) for (const {code} of catalog.identityNamespaces ?? []) {
    if (!namespaces.has(code)) { namespaces.add(code); node('Namespace', code); }
  }
  for (const {key} of standard.classes ?? []) node('Class', key);
  for (const group of standard.fieldGroups ?? []) {
    const id = node('FieldGroup', group.key);
    if (custom(group.intendedToExtend)) link(id, 'EXTENDS', `Class:${group.intendedToExtend}`);
  }
  for (const schema of standard.schemas ?? []) {
    const id = node('Schema', schema.key);
    if (custom(schema.class)) link(id, 'USES_CLASS', `Class:${schema.class}`);
    for (const group of schema.fieldGroups?.custom ?? []) link(id, 'USES_FIELD_GROUP', `FieldGroup:${group}`);
    for (const {destinationSchema} of schema.relationshipDescriptors ?? []) link(id, 'REFERENCES', `Schema:${destinationSchema}`);
    // Standard namespaces such as Email exist in every sandbox and are not in the catalog.
    for (const {namespace} of [...schema.identityDescriptors ?? [], ...schema.referenceIdentityDescriptors ?? []]) {
      if (namespaces.has(namespace)) link(id, 'USES_NAMESPACE', `Namespace:${namespace}`);
    }
  }
  for (const key of Object.keys(audiences.audiences ?? {})) node('Audience', key);
  for (const key of Object.keys(audiences.mergePolicies ?? {})) node('MergePolicy', key);
  for (const [schema, entries] of Object.entries(loads.schemas ?? {})) for (const {id} of entries) {
    link(node('DataLoad', `${schema}.${id}`), 'LOADS_INTO', `Schema:${schema}`);
  }
  for (const schema of relational.schemas ?? []) {
    const id = node('RelationalSchema', schema.key);
    for (const {destinationSchema} of schema.foreignKeys ?? []) link(id, 'REFERENCES', `RelationalSchema:${destinationSchema}`);
  }
  for (const [schema, entries] of Object.entries(relationalLoads.schemas ?? {})) for (const {id} of entries) {
    link(node('RelationalLoad', `${schema}.${id}`), 'LOADS_INTO', `RelationalSchema:${schema}`);
  }

  const packId = node('Pack', pack);
  const deploys = (kind, keys) => { for (const key of keys ?? []) link(packId, 'DEPLOYS', `${kind}:${key}`); };
  const dataLoads = (kind, refs) => { for (const ref of refs ?? []) link(packId, 'LOADS', `${kind}:${ref.replace(':', '.')}`); };
  deploys('MergePolicy', manifest.standard?.mergePolicies);
  deploys('Schema', manifest.standard?.schemas);
  deploys('Audience', manifest.standard?.audiences);
  dataLoads('DataLoad', manifest.standard?.dataLoad);
  deploys('RelationalSchema', manifest.relational?.schemas);
  dataLoads('RelationalLoad', manifest.relational?.dataLoad);
  return {scope: `${vertical}.${pack}`, records, links};
}
