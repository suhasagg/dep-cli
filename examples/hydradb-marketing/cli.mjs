import {HydraClient,indexAndVerify} from './graph.mjs';
import {makeGraph,report} from './application.mjs';
import {loadPack} from './pack.mjs';
try {
  const [vertical,pack,seed,mode,...extra]=process.argv.slice(2);
  if(!vertical||!pack||!seed||extra.length||(mode&&mode!=='--live'))throw Error('Usage: node cli.mjs <vertical> <pack> <Kind:key> [--live]');
  let graph=makeGraph(await loadPack(vertical,pack));
  // Validate report seed before mutations.
  report(graph,seed);
  if(mode==='--live'){
    if(process.env.HYDRADB_DISPOSABLE!=='yes')throw Error('Dedicated disposable graph opt-in required');
    graph=await indexAndVerify(graph,new HydraClient());
  }
  console.log(JSON.stringify({mode:mode?'live-verified-adjacency':'offline',...report(graph,seed)},null,2));
}catch(e){console.error(e.message);process.exitCode=1;}
