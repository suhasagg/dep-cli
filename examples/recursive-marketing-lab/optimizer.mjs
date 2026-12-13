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
  return {schemaVersion:1,baseline:clone(baseline),candidate:best,training:{baseline:initialTrain,candidate:bestScore},holdout:{baseline:baseHoldout,candidate:candidateHoldout},recommended:bestScore>initialTrain+1e-12&&candidateHoldout>baseHoldout+1e-12,approvalRequired:true,evaluations:used,history,operatorStats:stats};
}

export function marketingScore(policy,rows){
  let benefit=0,cost=0;
  for(const r of rows){
    if(!r.consent)continue;
    const channel=policy[r.segment];
    if(channel==="none")continue;
    if(!r.allowed.includes(channel))continue;
    const p=r.response[channel],c=r.cost[channel];
    if(!Number.isFinite(p)||p<0||p>1||!Number.isFinite(c)||c<0)throw Error("Invalid simulation");
    benefit+=p;cost+=c;
  }
  return (benefit-0.25*cost)/rows.length;
}

export function marketingDemo(){
  const baseline={new:"email",renewal:"email",inactive:"email"};
  const channels=["none","email","push"];
  const fixture=(shift)=>Array.from({length:60},(_,i)=>{const segment=Object.keys(baseline)[i%3];return {segment,consent:i%7!==0,allowed:i%5===0?["email"]:["email","push"],response:{email:segment==="inactive"?0.02:0.15+shift,push:segment==="renewal"?0.55+shift:0.09},cost:{email:0.2,push:0.1}}});
  return evolve({baseline,train:fixture(0),holdout:fixture(-0.02),score:marketingScore,operators:Object.keys(baseline).flatMap(k=>channels.map(c=>({name:k+":"+c,apply:p=>({...p,[k]:c})}))),guard:p=>Object.keys(baseline).every(k=>channels.includes(p[k])),iterations:24,budget:24});
}
