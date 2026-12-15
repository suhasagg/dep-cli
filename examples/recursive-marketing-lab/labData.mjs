import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import yaml from "js-yaml";

const REPO=fileURLToPath(new URL("../../",import.meta.url));

export function parseCsv(text){
  const rows=[];let row=[],field="",quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'&&text[i+1]==='"'){field+='"';i++}else if(c==='"')quoted=false;else field+=c}
    else if(c==='"')quoted=true;
    else if(c===","){row.push(field);field=""}
    else if(c==="\n"||c==="\r"){if(c==="\r"&&text[i+1]==="\n")i++;row.push(field);field="";if(row.length>1||row[0]!=="")rows.push(row);row=[]}
    else field+=c;
  }
  if(field!==""||row.length){row.push(field);rows.push(row)}
  const [header,...body]=rows;
  return body.map(r=>Object.fromEntries(header.map((h,i)=>[h,r[i]??""])));
}

// Joins the relational sample data the AJO pack uploads: customers with their
// plan, opt-in flags and the total of their orders that were not cancelled.
export function toRows(customers,orders,plans){
  const planName=new Map(plans.map(p=>[p.plan_id,p.plan_name]));
  const value=new Map();
  for(const o of orders){
    if(o.order_status==="cancelled")continue;
    const total=Number(o.order_total);
    if(!Number.isFinite(total)||total<0)throw Error("Invalid order total for order "+o.order_id);
    value.set(o.customer_id,(value.get(o.customer_id)??0)+total);
  }
  return customers.map(c=>{
    const segment=planName.get(c.plan_id);
    if(!segment)throw Error("Unknown plan for customer "+c.customer_id);
    // A blank flag means consent is unknown and is treated as not opted in.
    return {customer:c.customer_id,segment,optIn:{email:c.email_optin==="1",sms:c.sms_optin==="1"},orderValue:value.get(c.customer_id)??0};
  });
}

// Stable split by customer ID, so the same customer never moves between sets.
export function split(rows,holdoutShare=0.3){
  const train=[],holdout=[];
  for(const r of rows){
    const bucket=createHash("sha256").update(r.customer).digest().readUInt32BE(0)/2**32;
    (bucket<holdoutShare?holdout:train).push(r);
  }
  return {train,holdout};
}

// File locations come from the vertical's relational data-load.yaml, as in the CLI.
export async function loadLabRows(vertical,root=REPO){
  const config=yaml.load(await readFile(join(root,"industry",vertical,"relational","data-load.yaml"),"utf8"));
  const table=async key=>{
    const entry=config.schemas?.[key]?.[0];
    if(!entry?.localPath)throw Error(`No ${key} sample data for ${vertical}`);
    return parseCsv(await readFile(join(root,entry.localPath),"utf8"));
  };
  const [customers,orders,plans]=await Promise.all(["customer_account","order","plan_lookup"].map(table));
  return toRows(customers,orders,plans);
}
