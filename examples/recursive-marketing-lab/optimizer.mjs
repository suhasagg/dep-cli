export function evolve({baseline,train,holdout,score,operators,iterations=12,budget=60,guard=()=>true,seed=1}) {
  if (!Number.isInteger(iterations)||iterations<1||!Number.isInteger(budget)||budget<1||!Number.isInteger(seed)||!train.length||!holdout.length||!operators.length) throw new Error("Invalid evaluation configuration");
  const clone=x=>JSON.parse(JSON.stringify(x));
  const measure=(p,rows)=>{const v=score(p,rows);if(!Number.isFinite(v))throw new Error("Invalid score");return v};
  if(!guard(baseline))throw new Error("Invalid baseline");
  let state=seed>>>0;
  const random=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296};
  const stats=operators.map(o=>({name:o.name,trials:0,reward:0}));
  let best=clone(baseline),bestScore=measure(best,train),used=0;
  const initialTrain=bestScore, history=[];
  for(let i=0;i<iterations&&used<budget;i++){
    const index=stats.findIndex(s=>s.trials===0);
    const chosen=index>=0?index:random()<0.2?Math.floor(random()*operators.length):stats.reduce((a,s,j)=>s.reward/Math.max(1,s.trials)>stats[a].reward/Math.max(1,stats[a].trials)?j:a,0);
    const s=stats[chosen],candidate=operators[chosen].apply(clone(best),random);s.trials++;used++;
    if(!guard(candidate)){history.push({iteration:i+1,operator:s.name,accepted:false,reason:"constraint"});continue}
    const value=measure(candidate,train),reward=Math.max(0,value-bestScore);
    s.reward+=reward;
    const accepted=value>bestScore+1e-12;
    if(accepted){best=clone(candidate);bestScore=value}
    history.push({iteration:i+1,operator:s.name,accepted,score:value});
  }
  const baseHoldout=measure(baseline,holdout),candidateHoldout=measure(best,holdout);
  return {schemaVersion:1,baseline:clone(baseline),candidate:best,training:{baseline:initialTrain,candidate:bestScore},holdout:{baseline:baseHoldout,candidate:candidateHoldout},improved:bestScore>initialTrain+1e-12&&candidateHoldout>baseHoldout+1e-12,approvalRequired:true,evaluations:used,history,operatorStats:stats};
}

// Mean reachable order value per customer, less an assumed cost per contact.
// A customer is contacted only on a channel their record opts in to.
export function channelScore(policy,rows,cost=CONTACT_COST){
  let total=0;
  for(const r of rows){
    const channel=policy[r.segment];
    if(channel===undefined||channel==="none"||r.optIn[channel]!==true)continue;
    if(!Number.isFinite(cost[channel])||cost[channel]<0||!Number.isFinite(r.orderValue)||r.orderValue<0)throw Error("Invalid row or cost");
    total+=r.orderValue-cost[channel];
  }
  return total/rows.length;
}

export const CHANNELS=["none","email","sms"];
// Assumed cost of one contact in the order currency; not taken from the lab data.
export const CONTACT_COST={email:1,sms:5};

export function channelPolicySearch({train,holdout},cost=CONTACT_COST){
  const segments=[...new Set([...train,...holdout].map(r=>r.segment))].sort();
  const baseline=Object.fromEntries(segments.map(s=>[s,"email"]));
  const operators=segments.flatMap(s=>CHANNELS.map(c=>({name:s+":"+c,apply:p=>({...p,[s]:c})})));
  return evolve({baseline,train,holdout,score:(p,rows)=>channelScore(p,rows,cost),operators,guard:p=>segments.every(s=>CHANNELS.includes(p[s])),iterations:operators.length*2,budget:operators.length*2});
}
