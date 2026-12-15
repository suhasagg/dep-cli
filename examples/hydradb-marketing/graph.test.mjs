import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeGraph,report} from './application.mjs';
import {HydraClient,indexAndVerify} from './graph.mjs';
import {loadPack} from './pack.mjs';

// Exact expectations use a small pack written here in the repository's YAML formats,
// so catalog edits in industry/ cannot invalidate them.
const root=await mkdtemp(join(tmpdir(),'dep-pack-'));
test.after(()=>rm(root,{recursive:true,force:true}));
const files={
 'standard/schemas.yaml':`
identityNamespaces: [{code: planID}]
classes: [{key: store}]
fieldGroups:
  - {key: plan-details, intendedToExtend: "https://ns.adobe.com/xdm/context/profile"}
  - {key: store-details, intendedToExtend: store}
schemas:
  - key: account
    class: "https://ns.adobe.com/xdm/context/profile"
    fieldGroups: {ootb: ["https://ns.adobe.com/xdm/context/profile-person-details"], custom: [plan-details]}
    identityDescriptors: [{namespace: Email}]
    relationshipDescriptors: [{destinationSchema: plan}]
    referenceIdentityDescriptors: [{namespace: planID}]
  - {key: plan, class: "https://ns.adobe.com/xdm/classes/plan"}
  - {key: store, class: store, fieldGroups: {custom: [store-details]}}
`,
 'standard/audiences.yaml':'mergePolicies: {default: {}}\naudiences: {plan-members: {}}\n',
 'standard/data-load.yaml':'schemas:\n  account: [{id: sample}]\n  plan: [{id: lookup}]\n',
 'relational/schemas.yaml':'schemas:\n  - {key: plan_lookup}\n  - {key: customer, foreignKeys: [{destinationSchema: plan_lookup}]}\n',
 'relational/data-load.yaml':'schemas:\n  customer: [{id: default}]\n',
 'lab-packs/demo/deploy.yaml':`
standard:
  mergePolicies: [default]
  schemas: [account, plan]
  audiences: [plan-members]
  dataLoad: ["account:sample", "plan:lookup"]
relational:
  schemas: [plan_lookup, customer]
  dataLoad: ["customer:default"]
`,
 'lab-packs/broken/deploy.yaml':'standard:\n  schemas: [account, retired]\n  dataLoad: ["plan:removed"]\n',
};
for(const [path,body] of Object.entries(files)){
 const file=join(root,'industry','demo',path);
 await mkdir(join(file,'..'),{recursive:true});await writeFile(file,body);
}
const fixture=await loadPack('demo','demo',root);
const seed='Schema:plan';
test('deterministic snapshot and safe exact identities',()=>{
 const a=makeGraph(fixture), b=makeGraph({...fixture,records:[...fixture.records].reverse(),links:[...fixture.links].reverse()});
 assert.equal(a.snapshot,b.snapshot); assert.deepEqual([...a.owners],[...b.owners]); assert.ok([...a.owners.values()].every(v=>Number.isSafeInteger(v.id)));
});
test('scope changes identities',()=>{const a=makeGraph(fixture),b=makeGraph({...fixture,scope:'other'});assert.notEqual(a.owners.get(seed).id,b.owners.get(seed).id);});
test('duplicate links deduplicated and missing references reported',()=>{const a=makeGraph({...fixture,links:[...fixture.links,fixture.links[0],{...fixture.links[0],to:'Missing:x'}]});assert.equal(a.edges.length,fixture.links.length);assert.equal(a.missing.length,1);});
test('invalid keys and relationship types fail closed',()=>{assert.throws(()=>makeGraph({...fixture,scope:'bad/scope'}));assert.throws(()=>makeGraph({...fixture,links:[{...fixture.links[0],type:'BAD'}]}));});
test('pack manifest and catalogs become dependency links',()=>{
 const r=report(makeGraph(fixture),seed), keys=x=>x.map(y=>y.key).sort();
 assert.deepEqual(keys(r.impacted),['DataLoad:account.sample','DataLoad:plan.lookup','Pack:demo','Schema:account']);
 assert.deepEqual(keys(report(makeGraph(fixture),'Schema:account').dependsOn),['FieldGroup:plan-details','Namespace:planID','Schema:plan']);
 assert.deepEqual(keys(report(makeGraph(fixture),'Class:store').impacted),['FieldGroup:store-details','Schema:store']);
 assert.deepEqual(keys(report(makeGraph(fixture),'RelationalSchema:plan_lookup').impacted),['Pack:demo','RelationalLoad:customer.default','RelationalSchema:customer']);
 assert.deepEqual(r.missing,[]);
});
test('a manifest entry without a catalog definition is reported',async()=>{
 const r=report(makeGraph(await loadPack('demo','broken',root)),seed);
 assert.deepEqual(r.missing.map(x=>x.to).sort(),['DataLoad:plan.removed','Schema:retired']);
});
// The shipped packs are checked for invariants only, never for exact content.
test('every shipped lab pack resolves against its vertical catalogs',async()=>{
 const industry=new URL('../../industry/',import.meta.url);
 let packs=0;
 for(const vertical of await readdir(industry,{withFileTypes:true})){
  if(!vertical.isDirectory()||vertical.name.startsWith('_')||vertical.name==='sources')continue;
  for(const pack of await readdir(new URL(`${vertical.name}/lab-packs/`,industry))){
   const input=await loadPack(vertical.name,pack), graph=makeGraph(input);
   assert.deepEqual(graph.missing,[],`${vertical.name}/${pack}`);
   assert.ok(graph.edges.some(e=>e.from===`Pack:${pack}`&&e.type==='DEPLOYS'));
   packs++;
  }
 }
 assert.ok(packs>0);
});
test('client refuses insecure remote origin',()=>{assert.throws(()=>new HydraClient({HYDRADB_URL:'http://example.com'}));});
test('foreign vertex prevents all writes',async()=>{let calls=0;await assert.rejects(indexAndVerify(makeGraph(fixture),{query:async()=>{calls++;return {columns:['id','owner'],rows:[[{type:'vertex_id',value:1},{type:'string',value:'foreign'}]]};}}),/Foreign/);assert.equal(calls,1);});
test('scripted transport verifies real query result handling and replay',async()=>{
 const g=makeGraph(fixture), nodes=new Map(), edges=new Map();
 const cell=(type,value)=>({type,value});
 const p=(columns,rows)=>({columns,rows});
 const client={query:async(q,v)=>{
  if(q.includes('MERGE')){for(const r of v.rows)nodes.set(r.id,r.owner);return p([],[]);}
  if(q.includes('CREATE')){const t=q.match(/\[:([A-Z_]+)\]/)[1];for(const r of v.rows)edges.set(`${r.src}/${t}/${r.dst}`,{...r,t});return p([],[]);}
  if(q.includes('n.owner'))return p(['id','owner'],nodes.has(v.id)?[[cell('vertex_id',v.id),cell('string',nodes.get(v.id))]]:[]);
  const t=q.match(/\[:([A-Z_]+)\]/)[1];return p(['id','owner'],[...edges.values()].filter(e=>e.src===v.id&&e.t===t).map(e=>[cell('vertex_id',e.dst),cell('string',nodes.get(e.dst))]));
 }};
 const first=await indexAndVerify(g,client), second=await indexAndVerify(g,client);
 assert.deepEqual(report(first,seed),report(second,seed));assert.equal(edges.size,g.edges.length);
});
const live=process.env.HYDRADB_DISPOSABLE==='yes'&&['HYDRADB_URL','HYDRADB_GRAPH','HYDRADB_CELL','HYDRADB_NAMESPACE','HYDRADB_TOKEN'].every(k=>process.env[k]);
test('live HydraDB round trip matches the offline report and replays',{skip:!live&&'set the HydraDB variables and HYDRADB_DISPOSABLE=yes'},async()=>{
 const g=makeGraph({...fixture,scope:'live-test'}), offline=report(g,seed);
 const first=await indexAndVerify(g,new HydraClient()), second=await indexAndVerify(g,new HydraClient());
 assert.equal(first.edges.length,g.edges.length);
 assert.deepEqual(report(first,seed),offline);assert.deepEqual(report(second,seed),offline);
 await assert.rejects(indexAndVerify(g,new HydraClient({...process.env,HYDRADB_TOKEN:'rejected-'+'x'.repeat(32)})),/HydraDB HTTP 401/);
});
