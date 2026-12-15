import assert from "node:assert/strict";
import {evolve,channelScore,channelPolicySearch,CHANNELS} from "./optimizer.mjs";
import {loadLabRows,parseCsv,split,toRows} from "./labData.mjs";

// Exact expectations use rows written here, so edits to the sample data in
// industry/ cannot invalidate them.
const customers=parseCsv('customer_id,plan_id,email_optin,sms_optin\r\n1,1,1,\n2,1,0,1\n3,2,1,1\n4,2,0,0\n');
const orders=parseCsv('order_id,customer_id,order_status,order_total\n1,1,shipped,100\n2,2,placed,"300"\n3,2,cancelled,999\n4,3,delivered,50\n');
const plans=parseCsv("plan_id,plan_name\n1,basic\n2,pro\n");
const rows=toRows(customers,orders,plans);
assert.deepEqual(rows[1],{customer:"2",segment:"basic",optIn:{email:false,sms:true},orderValue:300});
assert.equal(rows[0].optIn.sms,false);
assert.throws(()=>toRows([{customer_id:"9",plan_id:"7"}],[],plans),/Unknown plan/);
const cost={email:1,sms:5};
assert.equal(channelScore({basic:"email",pro:"email"},rows,cost),(99+49)/4);
assert.equal(channelScore({basic:"sms",pro:"none"},rows,cost),295/4);
assert.equal(channelScore({basic:"none",pro:"none"},rows,cost),0);
const found=channelPolicySearch({train:rows,holdout:rows},cost);
assert.deepEqual(found.candidate,{basic:"sms",pro:"email"});
assert.ok(found.improved);
assert.ok(found.approvalRequired);

const rejected=evolve({baseline:{x:0},train:[0],holdout:[0],score:p=>p.x,operators:[{name:"invalid",apply:()=>({x:9})}],guard:p=>p.x<=1,iterations:3,budget:2});
assert.equal(rejected.improved,false);
assert.equal(rejected.evaluations,2);
assert.ok(rejected.history.every(x=>x.reason==="constraint"));

// The shipped sample data is checked for invariants only, never for exact results.
const lab=await loadLabRows("telecom"),sets=split(lab);
assert.ok(lab.length>0&&sets.train.length>0&&sets.holdout.length>0);
assert.equal(sets.train.length+sets.holdout.length,lab.length);
assert.deepEqual(split(lab),sets);
const first=channelPolicySearch(sets),second=channelPolicySearch(sets);
assert.deepEqual(first,second);
assert.ok(Object.values(first.candidate).every(c=>CHANNELS.includes(c)));
assert.ok(first.training.candidate>=first.training.baseline);
assert.equal(first.improved,first.training.candidate>first.training.baseline+1e-12&&first.holdout.candidate>first.holdout.baseline+1e-12);
assert.equal(first.history.length,first.evaluations);
console.log("All checks passed");
