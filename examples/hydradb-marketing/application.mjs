import {build,traverse} from './graph.mjs';
import {RELATIONSHIPS} from './pack.mjs';
export function makeGraph(input){
  return build(input.scope,input.records,input.links,RELATIONSHIPS);
}
// `impacted` is everything that depends on the seed; `dependsOn` is what the seed needs.
// `missing` lists references to keys that no catalog in the vertical defines.
export function report(graph,seed){
  return {seed,snapshot:graph.snapshot,impacted:traverse(graph,seed,{reverse:true}),dependsOn:traverse(graph,seed),missing:graph.missing};
}
