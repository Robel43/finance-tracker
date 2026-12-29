export const STORES = ['transactions','loans','transfers','accounts','categories','settings','templates','adjustments'];
export const dateKey = d => d.year*10000+d.month*100+d.day;
export const isEthLeap = y => y%4===3;
export const daysInEthMonth = (y,m) => m<=12 ? 30 : (isEthLeap(y)?6:5);

// Record ids are prefix_<base36 milliseconds>_random. Anything else counts as 0 (oldest).
export function createdAt(x){
  const m=/^[a-z]+_([0-9a-z]{8,9})_/.exec(String(x?.id));
  const t=m?parseInt(m[1],36):0;
  return t>=1.5e12 && t<4e12 ? t : 0;
}
const byId=(a,b)=>String(b.id).localeCompare(String(a.id));
export const recentlyAdded=(a,b)=>createdAt(b)-createdAt(a) || byId(a,b);
export const newestFirst=(a,b)=>dateKey(b.date)-dateKey(a.date) || recentlyAdded(a,b);
export const SORTS={
  newest:['Newest date',newestFirst],
  added:['Recently added',recentlyAdded],
  oldest:['Oldest first',(a,b)=>newestFirst(b,a)],
  high:['Highest amount',(a,b)=>b.amount-a.amount || newestFirst(a,b)],
  low:['Lowest amount',(a,b)=>a.amount-b.amount || newestFirst(a,b)]
};

// Reconciliation differences. They move a balance but are neither income nor expense.
export const adjustmentTotal=(list,accountId,cutoff=Infinity)=>
  (list||[]).filter(a=>a.accountId===accountId && dateKey(a.date)<=cutoff).reduce((s,a)=>s+Number(a.amount),0);
export const toCents=n=>Math.round(n*100)/100;

// Accept legacy numeric strings, but reject coercion from booleans, null,
// objects, exponent payloads and values that cannot be represented in cents.
export function validMoney(value,{min=-Infinity,max=Infinity}={}){
  if(typeof value!== 'number' && (typeof value!=='string'||!/^[-+]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value.trim())))return false;
  const n=Number(value);
  return Number.isFinite(n)&&Number.isSafeInteger(Math.round(n*100))&&Math.abs(n*100-Math.round(n*100))<1e-6&&n>=min&&n<=max;
}
const recordId=value=>typeof value==='string'&&/^[\w-]+$/.test(value)&&!Object.hasOwn(Object.prototype,value)&&value!=='prototype';
const requiredText=value=>typeof value==='string'&&!!value.trim();
const optionalText=value=>value===undefined||value===null||typeof value==='string';
// Old backups may lack an emoji; allow ordinary Unicode symbols and reject markup/control characters.
export const validIcon=value=>value===undefined||value===null||(typeof value==='string'&&value.length<=32&&!/[<>\u0000-\u001f\u007f]/u.test(value));
const validDate=x=>x&&[x.year,x.month,x.day].every(Number.isInteger)&&x.year>=1900&&x.year<=2300&&x.month>=1&&x.month<=13&&x.day>=1&&x.day<=daysInEthMonth(x.year,x.month);

// Returns a list of problems, without mutating the input. All supported backup
// versions remain importable if their records satisfy the original ledger invariants.
export function validateBackup(p){
  const errors=[], bad=m=>errors.push(m);
  if(![1,2,3,4,5,6].includes(p?.backupVersion)||p.calendar!=='ethiopian'||!p.data||typeof p.data!=='object'||Array.isArray(p.data))return ['Not a BirrTrack backup.'];
  const d=p.data, ids={};
  Object.keys(d).forEach(k=>{if(!STORES.includes(k))bad(`Unsupported section "${k}".`);});
  for(const s of STORES){
    ids[s]=new Set();
    if(d[s]===undefined)continue;
    if(!Array.isArray(d[s]))return [`"${s}" is not a list.`];
    for(const r of d[s]){
      if(!r||typeof r!=='object'||Array.isArray(r)||!recordId(r.id))bad(`${s}: record with a missing or invalid id.`);
      else if(ids[s].has(r.id))bad(`${s}: duplicate id ${r.id}.`);
      else ids[s].add(r.id);
    }
  }
  if(errors.length)return errors;
  if(!ids.accounts.size)bad('The backup has no accounts.');
  const amount=(r,w)=>{if(!validMoney(r.amount,{min:.01}))bad(`${w}: invalid amount.`);};
  const date=(r,w)=>{if(!validDate(r.date))bad(`${w}: invalid Ethiopian date.`);};
  const ref=(set,v,w)=>{if(!ids[set].has(v))bad(`${w}: refers to a missing record in ${set}.`);};
  const categoryMap=new Map((d.categories||[]).map(c=>[c.id,c]));
  const typeMatches=(r,w)=>{if(!['income','expense'].includes(r.type))bad(`${w}: invalid type.`);const c=categoryMap.get(r.categoryId);if(c&&c.type!==r.type)bad(`${w}: category type does not match.`);};
  const note=(r,w)=>{if(!optionalText(r.note))bad(`${w}: invalid note.`);};
  for(const a of d.accounts||[]){
    const w=`Account ${a.id}`;
    if(!requiredText(a.name))bad(`${w}: missing name.`);
    if(a.type!==undefined&&!['Checking','Savings','Wallet','Cash','Other'].includes(a.type))bad(`${w}: invalid account type.`);
    if(a.openingBalance!==undefined&&!validMoney(a.openingBalance))bad(`${w}: invalid opening balance.`);
    if(!validIcon(a.emoji))bad(`${w}: invalid icon.`);
  }
  for(const c of d.categories||[]){
    const w=`Category ${c.id}`;
    if(!requiredText(c.name)||!['income','expense'].includes(c.type)||!optionalText(c.group))bad(`${w}: invalid category.`);
    if(!validIcon(c.emoji))bad(`${w}: invalid icon.`);
    if(c.parentId){const parent=categoryMap.get(c.parentId);if(!parent||parent.type!==c.type||categoryMatches(c.parentId,c.id,d.categories))bad(`${w}: invalid parent.`);}
  }
  for(const t of d.transactions||[]){
    const w=`Transaction ${t.id}`;amount(t,w);date(t,w);ref('accounts',t.accountId,w);ref('categories',t.categoryId,w);typeMatches(t,w);note(t,w);
    try{validateSplit(t,d.categories||[]);}catch(e){bad(`${w}: ${e.message}`);}
    if(t.tags!==undefined&&(!Array.isArray(t.tags)||t.tags.some(x=>!requiredText(x))))bad(`${w}: invalid tags.`);
  }
  for(const t of d.transfers||[]){
    const w=`Transfer ${t.id}`;amount(t,w);date(t,w);ref('accounts',t.fromAccountId,w);ref('accounts',t.toAccountId,w);note(t,w);
    if(t.fromAccountId===t.toAccountId)bad(`${w}: choose different accounts.`);
  }
  const repaymentIds=new Set();
  for(const l of d.loans||[]){
    const w=`Loan ${l.id}`;amount(l,w);date(l,w);ref('accounts',l.accountId,w);note(l,w);
    if(!requiredText(l.person))bad(`${w}: missing person.`);
    if(l.repayments!==undefined&&!Array.isArray(l.repayments)){bad(`${w}: invalid repayments.`);continue;}
    let repaid=0;
    for(const r of l.repayments||[]){
      if(!r||typeof r!=='object'||!recordId(r.id)){bad(`${w}: invalid repayment record.`);continue;}
      const rw=`${w} repayment ${r.id}`;if(repaymentIds.has(r.id))bad(`${rw}: duplicate repayment id.`);repaymentIds.add(r.id);amount(r,rw);date(r,rw);ref('accounts',r.accountId,rw);note(r,rw);
      if(validMoney(r.amount,{min:.01}))repaid+=Math.round(Number(r.amount)*100);
    }
    if(validMoney(l.amount,{min:.01})&&repaid>Math.round(Number(l.amount)*100))bad(`${w}: repayments exceed principal.`);
  }
  for(const a of d.adjustments||[]){
    const w=`Adjustment ${a.id}`;date(a,w);ref('accounts',a.accountId,w);note(a,w);
    if(![a.amount,a.actual,a.calculated].every(v=>typeof v==='number'&&validMoney(v))||toCents(a.actual-a.calculated)!==a.amount)bad(`${w}: invalid reconciliation difference.`);
  }
  for(const t of d.templates||[]){
    const w=`Template ${t.id}`;ref('accounts',t.accountId,w);ref('categories',t.categoryId,w);typeMatches(t,w);note(t,w);
    if(!requiredText(t.label)|| (t.amount!==null&&t.amount!==undefined&&!validMoney(t.amount,{min:0})))bad(`${w}: invalid template.`);
  }
  for(const g of d.settings||[]){
    if(g.id.startsWith('goal_')){try{validateGoal(g);for(const m of g.movements)if(m.accountId){ref('accounts',m.accountId,`Goal ${g.id}`);if(p.backupVersion<4)bad('Linked savings require backup version 4.');if(m.mode){if(p.backupVersion<6)bad('Savings modes require backup version 6.');if(m.mode==='transfer')ref('accounts',m.savingsAccountId,`Goal ${g.id}`);}}}catch(e){bad(`Goal ${g.id}: ${e.message}`);}}
    else if(g.id.startsWith('rec_')){try{validateRecurring(g,d.accounts||[],d.categories||[]);if(g.paused!==undefined&&typeof g.paused!=='boolean')throw Error('Invalid paused state.');if(p.backupVersion<5)bad('Recurring schedules require backup version 5.');}catch(e){bad(`Schedule ${g.id}: ${e.message}`);}}
    else if(g.id.startsWith('budget_')){
      const match=/^budget_(\d{4})_(\d{1,2})$/.exec(g.id);
      if(!match||+match[1]<1900||+match[1]>2300||+match[2]<1||+match[2]>12|| (g.total!=null&&!validMoney(g.total,{min:0})) || !g.limits||typeof g.limits!=='object'||Array.isArray(g.limits)||Object.entries(g.limits).some(([key,value])=>!recordId(key)||!validMoney(value,{min:0})))bad(`Budget ${g.id}: invalid limits or period.`);
      // A deleted category may have a historical limit. Retain it instead of
      // silently dropping historical budgets.
    }
    else if(g.id==='prefs' && g.lastCategoryId!=null&&(typeof g.lastCategoryId!=='object'||Array.isArray(g.lastCategoryId)))bad('Preferences: invalid last category.');
  }
  return errors;
}

// Keep legacy data readable and repairable, but never introduce a new ledger
// inconsistency through an ordinary write. Restore/merge always require a valid backup.
export function assertLedgerChange(before,after){
  const problems=d=>validateBackup({backupVersion:6,calendar:'ethiopian',data:d});
  const old=new Map();for(const error of problems(before))old.set(error,(old.get(error)||0)+1);
  for(const error of problems(after)){const count=old.get(error)||0;if(!count)throw Error(error);old.set(error,count-1);}
}
export function assertSameLedger(expected,current){
  const ordered=d=>Object.fromEntries(STORES.map(k=>[k,[...(d[k]||[])].sort((a,b)=>a.id.localeCompare(b.id))]));
  if(JSON.stringify(ordered(expected))!==JSON.stringify(ordered(current)))throw Error('Records changed in another window. Nothing was replaced. Review the latest ledger and try again.');
}

// Same type, amount, category, account and date as an existing transaction.
export const findDuplicate=(list,t)=>list.find(x=>x.id!==t.id && ['type','categoryId','accountId'].every(k=>x[k]===t[k]) && Number(x.amount)===Number(t.amount) && dateKey(x.date)===dateKey(t.date));

// Budgets are plans only: they never create transactions or change balances.
export function budgetSummary(budget,spent){
  const limits=budget?.limits||{};
  const rows=[...new Set([...Object.keys(limits),...Object.keys(spent)])].map(categoryId=>({categoryId,limit:Number(limits[categoryId])||0,spent:spent[categoryId]||0}));
  const total=Number(budget?.total)||rows.reduce((s,r)=>s+r.limit,0);
  return {rows,total,spent:rows.reduce((s,r)=>s+r.spent,0)};
}

// Optional fields preserve the original transaction as the sole balance movement.
export const allocations=t=>t.splits?.length?t.splits:[{categoryId:t.categoryId,amount:Number(t.amount)}];
export function validateSplit(t,categories){
  if(t.splits===undefined)return;
  if(!Array.isArray(t.splits)||t.splits.length<2)throw Error('Use at least two split allocations.');
  const seen=new Set(); let cents=0,linked=0;
  for(const s of t.splits){
    if(!s||seen.has(s.categoryId)||!categories.some(c=>c.id===s.categoryId&&c.type===t.type)||!validMoney(s.amount,{min:.01})||typeof s.amount!=='number')throw Error('Use distinct matching categories and positive amounts with at most two decimals.');
    seen.add(s.categoryId); cents+=Math.round(s.amount*100);
  }
  if(cents!==Math.round(Number(t.amount)*100)||t.categoryId!==t.splits[0].categoryId)throw Error('Split amounts must equal the transaction total; first allocation is the primary category.');
}
export function categoryPath(id,categories){
  const names=[],seen=new Set();
  while(id&&!seen.has(id)){seen.add(id);const c=categories.find(x=>x.id===id);if(!c)break;names.unshift(c.name);id=c.parentId;}
  return names.join(' / ')||'Unknown';
}
export function categoryMatches(id,target,categories){
  const seen=new Set();while(id&&!seen.has(id)){if(id===target)return true;seen.add(id);id=categories.find(c=>c.id===id)?.parentId;}return false;
}

// Direct amounts remain the accounting source; rollups are display-only.
export function categoryRollup(id,categories,spent){
  return toCents(Object.entries(spent).reduce((sum,[cid,amount])=>sum+(categoryMatches(cid,id,categories)?Number(amount):0),0));
}
export function groupConversion(categories,group,newId){
  const members=categories.filter(c=>c.type==='expense'&&c.group===group);
  const existing=categories.find(c=>c.type==='expense'&&!c.parentId&&c.name.trim().toLowerCase()===group.trim().toLowerCase());
  const parent=existing||{id:newId,name:group,type:'expense',emoji:'📁',parentId:null,group:''};
  const ids=new Set(members.map(c=>c.id));
  return [{...parent,group:''},...members.filter(c=>c.id!==parent.id).map(c=>({...c,group:'',parentId:!c.parentId||!ids.has(c.parentId)?parent.id:c.parentId}))];
}

// Goals earmark money only; no account or transaction writes.
const goalCents=n=>typeof n==='number'&&Number.isFinite(n)&&Number.isSafeInteger(Math.round(n*100))&&Math.abs(n*100-Math.round(n*100))<0.0001;
export function validateGoal(g){
  if(typeof g.name!=='string'||!g.name.trim()||!goalCents(g.target)||g.target<=0)throw new Error('Enter a name and positive target.');
  if(typeof g.archived!=='boolean'||!Array.isArray(g.movements))throw new Error('Invalid goal history.');
  const validDate=d=>d&&[d.year,d.month,d.day].every(Number.isInteger)&&d.year>=1900&&d.year<=2300&&d.month>=1&&d.month<=13&&d.day>=1&&d.day<=daysInEthMonth(d.year,d.month);
  if(g.deadline!==null&&!validDate(g.deadline))throw new Error('Invalid Ethiopian deadline.');
  let cents=0,linked=0;const buckets=new Map();
  for(const m of g.movements){if(!m||!goalCents(m.amount)||!m.amount||!validDate(m.date))throw new Error('Invalid contribution.');if(m.mode!==undefined&&!m.accountId)throw new Error('Savings mode requires account.');if(m.accountId!==undefined){if(typeof m.accountId!=='string'||!m.accountId)throw new Error('Invalid savings account.');if(m.mode!==undefined&&!['reserve','transfer','envelope'].includes(m.mode))throw new Error('Invalid savings mode.');if(m.mode==='transfer'&&(!m.savingsAccountId||m.savingsAccountId===m.accountId))throw new Error('Select a different savings account.');const key=m.mode==='reserve'?'reserve:'+m.accountId:m.mode==='transfer'?'transfer:'+m.savingsAccountId:'envelope';const balance=(buckets.get(key)||0)+Math.round(m.amount*100);if(balance<0)throw new Error('Withdrawal exceeds savings in this location.');buckets.set(key,balance);linked+=Math.round(m.amount*100);if(linked<0)throw new Error('Withdrawal exceeds funded savings.');}cents+=Math.round(m.amount*100);if(!Number.isSafeInteger(cents)||cents<0)throw new Error('Withdrawal exceeds earmarked savings.');}
  return cents/100;
}
export function goalProgress(g){const saved=validateGoal(g);return {saved,remaining:Math.max(0,toCents(g.target-saved)),percent:Math.min(100,saved/g.target*100),complete:saved>=g.target};}

export const SAVINGS_CATEGORY='__goal_savings__';
export function savingsEntries(settings){return settings.filter(g=>g.id.startsWith('goal_')).flatMap(g=>g.movements.flatMap((m,i)=>m.accountId?[{...m,id:g.id+'_'+i,type:'savings',categoryId:SAVINGS_CATEGORY,note:g.name,goalId:g.id}]:[]));}
export function savingsAccountDelta(settings,accountId,cutoff=Infinity){return toCents(savingsEntries(settings).filter(m=>dateKey(m.date)<=cutoff&&m.mode!=='reserve').reduce((n,m)=>n+(m.accountId===accountId?-m.amount:0)+(m.mode==='transfer'&&m.savingsAccountId===accountId?m.amount:0),0))||0;}
export function fundedSavings(g){return toCents(g.movements.filter(m=>m.accountId&&(!m.mode||m.mode==='envelope')).reduce((n,m)=>n+m.amount,0))||0;}
export function reservedSavings(settings,accountId){return toCents(savingsEntries(settings).filter(m=>m.mode==='reserve'||m.mode==='transfer').reduce((n,m)=>n+((m.mode==='reserve'?m.accountId:m.savingsAccountId)===accountId||accountId===undefined?m.amount:0),0))||0;}

// Recurring plans are not financial records until explicitly posted.
export function recurringDate(s,n){
  const d=s.start;
  if(s.frequency==='weekly'){
    let {year,month,day}=d; day+=7*n;
    while(day>daysInEthMonth(year,month)){day-=daysInEthMonth(year,month);if(++month===14){month=1;year++;}}
    return {year,month,day};
  }
  const step={monthly:1,quarterly:3,annually:13}[s.frequency];
  const offset=d.month-1+n*step,year=d.year+Math.floor(offset/13),month=offset%13+1;
  return {year,month,day:Math.min(d.day,daysInEthMonth(year,month))};
}
export const recurringId=(s,n)=>`tx_${s.id}_${n}`;
export function validateRecurring(s,accounts,categories){
  const d=s.start;
  if(!requiredText(s.name)||!['weekly','monthly','quarterly','annually'].includes(s.frequency)||!['income','expense'].includes(s.type)||!validMoney(s.amount,{min:.01})||typeof s.amount!=='number'||!d||![d.year,d.month,d.day].every(Number.isInteger)||d.year<1900||d.year>2300||d.month<1||d.month>13||d.day<1||d.day>daysInEthMonth(d.year,d.month)||!accounts.some(a=>a.id===s.accountId)||!categories.some(c=>c.id===s.categoryId&&c.type===s.type)||!Array.isArray(s.skipped)||s.skipped.some(n=>!Number.isInteger(n)||n<0||n>=25000)||new Set(s.skipped).size!==s.skipped.length)throw Error('Invalid recurring schedule.');
}
export function nextRecurring(s,transactions){
  const ids=new Set(transactions.map(t=>t.id)), skipped=new Set(s.skipped);
  for(let n=0;n<25000;n++)if(!skipped.has(n)&&!ids.has(recurringId(s,n)))return {n,date:recurringDate(s,n)};
  return null;
}

// Merge is deliberately conservative: identical IDs are deduplicated; conflicts abort.
export function mergeBackupData(current,incoming){
  const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
  const result={};
  for(const s of STORES){const rows=new Map((current[s]||[]).map(r=>[r.id,r]));for(const r of incoming[s]||[]){if(rows.has(r.id)&&JSON.stringify(canonical(rows.get(r.id)))!==JSON.stringify(canonical(r)))throw Error(`Conflict in ${s}: ${r.id}`);rows.set(r.id,r);}result[s]=[...rows.values()];}
  const errors=validateBackup({backupVersion:6,calendar:'ethiopian',data:result});if(errors.length)throw Error(errors.join('\n'));return result;
}

// Compare the complete ledger before and after a mutation. Existing shortfalls
// may be repaired but must not be worsened while funds are reserved.
export function assertReservedFunds(before, after){
  const free=(d,id)=>{
    let n=Number(d.accounts.find(a=>a.id===id)?.openingBalance||0);
    for(const t of d.transactions) if(t.accountId===id)n+=(t.type==='income'?1:-1)*Number(t.amount);
    for(const l of d.loans){if(l.accountId===id)n-=Number(l.amount);for(const r of l.repayments||[])if(r.accountId===id)n+=Number(r.amount);}
    for(const t of d.transfers){if(t.fromAccountId===id)n-=Number(t.amount);if(t.toAccountId===id)n+=Number(t.amount);}
    return toCents(n+adjustmentTotal(d.adjustments,id)+savingsAccountDelta(d.settings,id)-reservedSavings(d.settings,id));
  };
  for(const a of after.accounts){
    if(reservedSavings(after.settings,a.id)>0 && free(after,a.id)<Math.min(0,free(before,a.id)))throw Error('This change would consume reserved savings in '+a.name+'. Release savings first.');
  }
}

// Used inside the same IndexedDB transaction as the mutation.
export function assertUnchanged(expected, current){
  if(expected!==JSON.stringify(current)){
    throw Error('This record changed in another window. Nothing was saved. Close the form, review the latest record and try again.');
  }
}

export function csvCell(value){
  const text=String(value);
  const prefix=typeof value==='string' && /^[\s\uFEFF]*[=+@-]/u.test(text)?"'":"";
  return '"'+prefix+text.replaceAll('"','""')+'"';
}
