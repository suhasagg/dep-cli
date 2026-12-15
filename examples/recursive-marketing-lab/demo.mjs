import {channelPolicySearch} from "./optimizer.mjs";
import {loadLabRows,split} from "./labData.mjs";
const vertical=process.argv[2]??"telecom";
const rows=await loadLabRows(vertical);
const sets=split(rows);
console.log(JSON.stringify({vertical,customers:{train:sets.train.length,holdout:sets.holdout.length},...channelPolicySearch(sets)},null,2));
