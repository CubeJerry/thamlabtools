'use strict';
const CODONS={A:'GCT',C:'TGT',D:'GAT',E:'GAA',F:'TTT',G:'GGT',H:'CAT',I:'ATT',K:'AAA',L:'CTG',M:'ATG',N:'AAT',P:'CCT',Q:'CAA',R:'CGT',S:'TCT',T:'ACT',V:'GTT',W:'TGG',Y:'TAT'};
// Independent standard genetic-code table (NCBI table 1), in T,C,A,G order.
const GENETIC_CODE={};let codeIndex=0;
for(const a of 'TCAG')for(const b of 'TCAG')for(const c of 'TCAG')GENETIC_CODE[a+b+c]='FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG'[codeIndex++];
const AA_WEIGHTS={A:89.0932,R:174.201,N:132.1179,D:133.1027,C:121.1582,E:147.1293,Q:146.1445,G:75.0666,H:155.1546,I:131.1729,L:131.1729,K:146.1876,M:149.2113,F:165.1891,P:115.1305,S:105.0926,T:119.1192,W:204.2252,Y:181.1885,V:117.1463};
const SEQUENCE_KEYS=['Sequence','sequence','full_nanobody_sequence','binder_sequence','designed_sequence','sequence_alignment_aa','sequences_alignment_aa','VHH','AA Sequence','Full sequence'];
const NAME_KEYS=['Filename','Candidate','Model','Name','ID','id','candidate_id'];
const LABELS={InteractionEnergy:'FoldX (kcal/mol)',Refold_RMSD_A:'Refold RMSD (Å)',Protenix_Best_iPTM:'Protenix iPTM',Promera_iPTM:'Promera iPTM',Promera_PAE_int:'Promera PAE_int',Protenix_PAE_int:'Protenix PAE_int',NanoMelt_Tm:'NanoMelt (°C)',TEMPRO_Tm_C:'TEMPRO (°C)',AbNatiV_VHH2:'AbNatiV VHH',AbNatiV_VH2:'AbNatiV VH',Tango_AGG:'TANGO'};
const TIER_LABELS={priority:'Priority',secondary:'Secondary',not_shortlisted:'Not shortlisted',unclassified:'Unclassified'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalize=s=>String(s??'').replace(/\s/g,'').toUpperCase();
const empty=v=>v==null||['','—','–','nan','none','null','n/a'].includes(String(v).trim().toLowerCase());
const finite=v=>!empty(v)&&typeof v!=='boolean'&&Number.isFinite(Number(v))?Number(v):null;
function field(values,keys){for(const key of keys){const k=Object.keys(values).find(k=>k.toLowerCase()===key.toLowerCase());if(k&&!empty(values[k]))return values[k];}return '';}
function sequenceIssue(seq){if(!seq)return 'No full protein sequence in this report.';if(!/^[ACDEFGHIKLMNPQRSTVWY]+$/.test(seq))return 'Unsupported residue(s): '+[...new Set(seq.replace(/[ACDEFGHIKLMNPQRSTVWY]/g,''))].join(' ');if(seq.length<=8)return 'Sequence must exceed 8 amino acids for trimming.';return '';}
function translate(dna){if(dna.length%3||!/^[ACGT]+$/.test(dna))throw Error('DNA must contain complete standard codons.');return dna.match(/.{3}/g).map(c=>GENETIC_CODE[c]).join('');}
function orderDNA(full){const error=sequenceIssue(full);if(error)throw Error(error);const trimmed=full.slice(5,-3);const coding=[...trimmed].map(aa=>CODONS[aa]).join('');if(translate(coding)!==trimmed)throw Error('Reverse-translation verification failed.');return coding+'TT';}
// Deliberately matches the supplied proTham analyser, including its terminal D/E
// convention and pH 4–12 search. This is not a replacement ProtParam algorithm.
function proteinAnalysis(seq){
 if(!/^[ACDEFGHIKLMNPQRSTVWY]+$/.test(seq))throw Error('Protein contains unsupported residues.');
 const counts={};for(const aa of seq)counts[aa]=(counts[aa]||0)+1;
 const mass=[...seq].reduce((sum,aa)=>sum+AA_WEIGHTS[aa],0)-(seq.length-1)*18.01528;
 const pk={K:10,R:12,H:5.98,D:4.05,E:4.45,C:9,Y:10},nt={A:7.59,M:7,S:6.93,P:8.36,T:6.82,V:7.44,E:7.7},ct={D:4.55,E:4.75};
 const ion={...counts},last=seq.at(-1);if(last==='D'||last==='E')ion[last]--;
 const charge=pH=>[...'KRH'].reduce((s,a)=>s+(ion[a]||0)/(1+10**(pH-pk[a])),1/(1+10**(pH-(nt[seq[0]]||7.5))))-[...'DECY'].reduce((s,a)=>s+(ion[a]||0)/(1+10**(pk[a]-pH)),1/(1+10**((ct[last]||3.55)-pH)));
 let low=4,high=12;while(high-low>=1e-4){const mid=(low+high)/2;if(charge(mid)>0)low=mid;else high=mid;}
 const ext=((counts.W||0)*5500+(counts.Y||0)*1490+Math.floor((counts.C||0)/2)*125)/mass;
 return {length:seq.length,mw:Number((mass/1000).toFixed(2)),pi:Number(((low+high)/2).toFixed(2)),extinction:Number(ext.toFixed(3))};
}
function normalRow(raw,meta,index){
 const values={...(raw.values||raw)},sequence=normalize(field(values,SEQUENCE_KEYS));
 const id=String(raw.id||field(values,NAME_KEYS)||`candidate_${index+1}`),name=String(field(values,NAME_KEYS)||id);
 const tier=Object.hasOwn(TIER_LABELS,raw.tier)?raw.tier:'unclassified';
 const states=Object.fromEntries(Object.entries(raw.states||{}).filter(([,v])=>['pass','fail','missing','exception'].includes(v)).map(([k,v])=>[k,v==='exception'?'fail':v]));
 return {id,name,orderName:name,sequence,issue:sequenceIssue(sequence),values,states,rules:{...(raw.rules||meta.rules||{})},exceptions:Array.isArray(raw.exceptions)?raw.exceptions.filter(v=>typeof v==='string'):[],tier,reason:String(raw.reason||''),pick:raw.pick??'',...meta};
}
// Read a JSON literal after an exact assignment; never execute report JavaScript.
function assignedJSON(text,identifier){
 const re=new RegExp('\\b(?:const|let|var)\\s+'+identifier+'\\s*=\\s*'),m=re.exec(text);if(!m)return null;
 const start=m.index+m[0].length;if(!'[{' .includes(text[start]))return null;
 let depth=0,quoted=false,escapeNext=false;
 for(let i=start;i<text.length;i++){const c=text[i];if(quoted){if(escapeNext)escapeNext=false;else if(c==='\\')escapeNext=true;else if(c==='"')quoted=false;}else if(c==='"')quoted=true;else if(c==='['||c==='{')depth++;else if(c===']'||c==='}'){if(--depth===0)return JSON.parse(text.slice(start,i+1));}}
 throw Error('Incomplete embedded candidate JSON.');
}
function parseReport(html,filename,makeRoot){
 // template.content is inert: scripts, event handlers and remote assets never run.
 const root=makeRoot?makeRoot(html):(()=>{const t=document.createElement('template');t.innerHTML=html;return t.content;})();
 const title=root.querySelector('title')?.textContent.trim()||filename;
 const node=root.querySelector('script#screening-data');
 if(node){let data;try{data=JSON.parse(node.textContent);}catch{throw Error('The report candidate data is malformed JSON.');}
  if(!Array.isArray(data.rows))throw Error('The report has no candidate row array.');
  const meta={source:filename,reportTitle:title,workflow:data.workflow||'evaluation'};
  return {title,workflow:meta.workflow,format:'embedded',rows:data.rows.map((r,i)=>normalRow({...r,rules:r.rules||data.rules},meta,i))};
 }
 const rows=[],seen=new Map();
 for(const table of root.querySelectorAll('table')){
  const headerRow=table.querySelector('thead tr')||table.querySelector('tr');if(!headerRow)continue;
  const headers=Array.from(headerRow.querySelectorAll('th')).map(e=>e.textContent.trim());
  const seqIndex=headers.findIndex(h=>SEQUENCE_KEYS.some(k=>k.toLowerCase()===h.toLowerCase()));if(seqIndex<0)continue;
  const nameIndex=headers.findIndex(h=>NAME_KEYS.some(k=>k.toLowerCase()===h.toLowerCase()));if(nameIndex<0)continue;
  for(const tr of table.querySelectorAll('tbody tr')){
   const cells=Array.from(tr.querySelectorAll('td'));if(cells.length!==headers.length||tr.hasAttribute('data-empty'))continue;
   const values={},states={},rules={},exceptions=[];
   cells.forEach((cell,i)=>{
    const col=headers[i],title=cell.getAttribute('title')||'';
    if(i===seqIndex)values[col]=(cell.querySelector('.sequence-text, .screening-sequence code, code')||cell).textContent.replace(/^View sequence\s*/i,'').trim();
    else if(cell.hasAttribute('data-sort-value'))values[col]=cell.getAttribute('data-sort-value');
    else{const clone=cell.cloneNode(true);for(const el of clone.querySelectorAll('small,summary,details,button,.tier-capsule,.exception-capsule,.screening-state'))el.remove();values[col]=clone.textContent.trim();}
    const cls=cell.getAttribute('class')||'',m=/(?:downstream|screening)-(pass|fail|missing|exception)\b/.exec(cls);
    if(m)states[col]=m[1]==='exception'?'fail':m[1];
    if(/\bFlagged\b/.test(cell.textContent)||m?.[1]==='exception')exceptions.push(col);
    const rule=/Pass when .*?\s(<=|>=|<|>)\s(-?[\d.]+)/.exec(title);if(rule)rules[col]={op:rule[1],value:Number(rule[2]),label:col};
    if(i!==nameIndex&&i!==seqIndex){const precise=/source value:\s*([^;]+)/i.exec(title);if(precise)values[col]=precise[1].trim();const num=finite(values[col]);if(num!==null&&!/residues|sequence|^CDR[123]$|ID$/i.test(col))values[col]=num;else if(empty(values[col]))values[col]=null;}
   });
   const tier=tr.getAttribute('data-tier')||'unclassified';
   const reason=cells[nameIndex]?.querySelector('details')?.textContent.replace(/^Assessment details\s*/,'').trim()||'';
   const meta={source:filename,reportTitle:title,workflow:/evolvex|optimisation|optimization/i.test(html)?'evolvex':'evaluation'};
   const row=normalRow({id:tr.getAttribute('data-candidate-id')||values[headers[nameIndex]],values,states,rules,tier,exceptions,reason},meta,rows.length);
   // Same candidate appears in shortlist and all-candidate tables. Merge by ID
   // only if sequences agree; preserve conflicting records for user review.
   const key=row.id+'\u0000'+row.sequence,existing=seen.get(key);
   if(existing){Object.assign(existing.values,row.values);Object.assign(existing.states,row.states);Object.assign(existing.rules,row.rules);existing.exceptions=[...new Set([...existing.exceptions,...row.exceptions])];if(row.reason)existing.reason=row.reason;}
   else{seen.set(key,row);rows.push(row);}
  }
 }
 if(rows.length)return {title,workflow:rows[0].workflow,format:'table',rows};
 for(const script of root.querySelectorAll('script')){const data=assignedJSON(script.textContent,'TABLE');if(data&&Array.isArray(data.rows))return {title,workflow:'evaluation',format:'legacy',rows:data.rows.map((r,i)=>normalRow(Array.isArray(r)?Object.fromEntries(data.columns.map((c,j)=>[c,r[j]])):r,{source:filename,reportTitle:title,workflow:'evaluation'},i))};}
 throw Error('No supported candidate sequences found. Use a Targeted, Design from Pose, optimisation or Evolvex report with full sequences.');
}
function matchCandidateList(text,rows){
 const canonical=value=>String(value??'').trim().replace(/\.(?:mmcif|cif|pdb)$/i,'').toLowerCase();
 const index=new Map();for(const row of rows)for(const name of new Set([row.id,row.name,row.orderName].map(canonical).filter(Boolean))){if(!index.has(name))index.set(name,new Set());index.get(name).add(row);}
 const tokens=[...new Set(text.split(/\r?\n/).flatMap(line=>{
  line=line.trim().replace(/^#{1,6}\s*/, '').replace(/^(?:[-*•]|\d+[.)])\s+/, '').replace(/\*\*/g,'');
  if(/^(?:(?:priority|secondary|not shortlisted)(?:\s+candidates?)?|candidates)\s*:?$/i.test(line))return [];
  return line.split(/[\s,;]+/).map(s=>s.replace(/^[`"'\[\(]+|[`"'\]\)]+$/g,'')).filter(s=>s&&!/^(?:etc\.?|\.{3}|…)$/i.test(s));
 }).map(canonical))];
 const result={matches:[],missing:[],ambiguous:[],invalid:[],count:tokens.length};
 for(const token of tokens){const matches=[...(index.get(token)||[])];if(!matches.length)result.missing.push(token);else if(matches.length>1)result.ambiguous.push(token);else if(matches[0].issue)result.invalid.push(token);else result.matches.push(matches[0]);}
 result.matches=[...new Set(result.matches)];return result;
}
function stateOf(row,key){return row.tier==='secondary'&&row.exceptions.includes(key)?'flag':row.states[key]||'';}
function validateSelection(rows,project){
 if(!project.trim())throw Error('Enter a project name before exporting.');if(!rows.length)throw Error('Select at least one candidate.');
 const names=new Set();for(const row of rows){const name=row.orderName.trim();if(!name)throw Error('Every selected candidate needs an order name.');if(/^[=+@-]/.test(name)||/[\x00-\x1f]/.test(name))throw Error('Order names cannot start with =, +, - or @, or contain control characters. Edit the name in candidate details.');if(names.has(name.toLowerCase()))throw Error('Duplicate order name: '+name+'. Edit names in candidate details.');names.add(name.toLowerCase());if(row.issue)throw Error(name+': '+row.issue);orderDNA(row.sequence);}
}
function makeCSV(rows,project){validateSelection(rows,project);const cell=v=>'"'+String(v).replace(/"/g,'""')+'"';return 'name,sequence\r\n'+rows.map(r=>[r.orderName.trim(),orderDNA(r.sequence)].map(cell).join(',')).join('\r\n')+'\r\n';}
if(typeof module!=='undefined')module.exports={CODONS,GENETIC_CODE,normalize,sequenceIssue,translate,orderDNA,proteinAnalysis,parseReport,assignedJSON,validateSelection,makeCSV,stateOf,matchCandidateList};
