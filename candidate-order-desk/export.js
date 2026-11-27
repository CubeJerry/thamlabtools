// Offline XLSX export fills an embedded, Artifact Tool-authored workbook template.
// ZIP uses STORE (no compression), so no CDN, dependency or network call is needed.
const xml=v=>esc(String(v??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,''));
function colName(i){let s='';for(i++;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;}
function xcell(r,c,v,style){const a=`r="${colName(c)}${r}" s="${style}"`;if(v===null||v===undefined||v==='')return `<c ${a}/>`;if(typeof v==='number'&&Number.isFinite(v))return `<c ${a}><v>${v}</v></c>`;if(typeof v==='boolean')return `<c ${a} t="b"><v>${v?1:0}</v></c>`;const str=typeof v==='object'?JSON.stringify(v):String(v);if(str.length>32767)throw Error('A report value exceeds Excel’s 32,767-character cell limit.');return `<c ${a} t="inlineStr"><is><t xml:space="preserve">${xml(str)}</t></is></c>`;}
function sheetXML(title,note,headers,data,widths,styleFor,rowHeight=38){
 const S=WORKBOOK_STYLES,last=colName(headers.length-1),end=data.length+4;
 const rows=`<row r="1" ht="27" customHeight="1">${xcell(1,0,title,S.title)}</row><row r="2" ht="22" customHeight="1">${xcell(2,0,note,S.note)}</row><row r="4" ht="34" customHeight="1">${headers.map((v,c)=>xcell(4,c,v,S.header)).join('')}</row>`+
 data.map((values,i)=>`<row r="${i+5}" ht="${typeof rowHeight==='function'?rowHeight(values):rowHeight}" customHeight="1">${values.map((v,c)=>xcell(i+5,c,v,styleFor(i,c,v))).join('')}</row>`).join('');
 return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${last}${end}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="2" ySplit="4" topLeftCell="C5" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="C5" sqref="C5"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData><autoFilter ref="A4:${last}${end}"/><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}
function workbookFiles(rows,project){
 validateSelection(rows,project);if(rows.length>1048572)throw Error('Selection exceeds the Excel row limit.');
 const S=WORKBOOK_STYLES,seqData=rows.map(r=>{const p=proteinAnalysis(r.sequence);return ['',r.orderName.trim(),p.length,p.mw,p.pi,p.extinction,r.sequence];});
 const sequenceSheet=sheetXML(project.trim()+' Mastersheet','Full original protein. Extinction: oxidised, mL mg⁻¹ cm⁻¹ (proTham).',['WHT','Name','Length','MW (kDa)','pI','Extinction Coefficient','Sequence'],seqData,[12,34,12,16,12,26,76],(i,c)=>c===0?S.input:c===2?S.integer:c===3||c===4?S.number:c===5?S.ext:c===6?S.sequence:i%2?S.stripe:S.body,v=>Math.max(42,Math.min(400,Math.ceil(v[6].length/70)*16+10)));
 const omitted=new Set(['wht','sourcereport','originalpipelinepick','protenixicsstatus','protenixicsreason']);
 const includeMetric=key=>!omitted.has(key.toLowerCase().replace(/[^a-z0-9]/g,''));
 const keys=[...new Set(rows.flatMap(r=>Object.keys(r.values)))].filter(includeMetric);
 const base=['WHT','Name','Run title','Workflow','Report tier','Report reason'];
 const assessed=[...new Set(rows.flatMap(r=>[...Object.keys(r.states),...Object.keys(r.rules),...r.exceptions]))].filter(includeMetric);
 const headers=[...base,...keys,...assessed.map(k=>k+' assessment')];
 if(headers.length>16384)throw Error('Report metrics exceed the Excel column limit.');
 const data=rows.map(r=>['',r.orderName.trim(),r.reportTitle,r.workflow,TIER_LABELS[r.tier],r.reason,...keys.map(k=>r.values[k]??null),...assessed.map(k=>{const state=stateOf(r,k);const rule=r.rules[k];return (state==='flag'?'Flagged':state==='missing'?'Assessment incomplete':state==='pass'?'Pass':state==='fail'?'Fail':'Not assessed')+(rule&&rule.value!=null?` (${rule.op} ${rule.value})`:'');})]);
 const widths=headers.map((k,i)=>i===0?12:i===1?34:i===2?30:i===5?55:/sequence/i.test(k)?76:/residues/i.test(k)?40:k.endsWith(' assessment')?27:Math.min(34,Math.max(18,k.length*.9)));
 const metricsSheet=sheetXML(project.trim()+' Pipeline Metrics','Source report assessments: green = Pass; amber = Flagged / incomplete; red = Fail. Blank metrics are unavailable.',headers,data,widths,(i,c,v)=>{const r=rows[i];if(c===0)return S.input;if(c===4)return r.tier==='priority'?S.pass:r.tier==='secondary'?S.flag:S.body;const key=c>=base.length&&c<base.length+keys.length?keys[c-base.length]:c>=base.length+keys.length?assessed[c-base.length-keys.length]:null;const state=key?stateOf(r,key):'';if(state)return state==='missing'?S.flag:S[state]||S.body;if(typeof v==='number')return Number.isInteger(v)?S.integer:S.number;return i%2?S.stripe:S.body;},60);
 const files={...WORKBOOK_TEMPLATE};files['xl/worksheets/sheet1.xml']=sequenceSheet;files['xl/worksheets/sheet2.xml']=metricsSheet;
 // Template values are all replaced, including metadata and any example strings.
 delete files['xl/sharedStrings.xml'];
 files['[Content_Types].xml']=files['[Content_Types].xml'].replace(/<Override\b[^>]*PartName="\/xl\/sharedStrings.xml"[^>]*\/>/g,'');
 files['xl/_rels/workbook.xml.rels']=files['xl/_rels/workbook.xml.rels'].replace(/<Relationship\b[^>]*Type="[^"]*\/sharedStrings"[^>]*\/>/g,'');
 if(files['docProps/core.xml'])files['docProps/core.xml']=`<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(project.trim())} Mastersheet</dc:title><dc:creator>Candidate Order Desk</dc:creator></cp:coreProperties>`;
 return files;
}
const CRC_TABLE=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function zipStore(files){const encoder=new TextEncoder(),parts=[],central=[];let offset=0,centralLength=0;
 function record(size){const bytes=new Uint8Array(size),view=new DataView(bytes.buffer);return {bytes,u16:(o,v)=>view.setUint16(o,v,true),u32:(o,v)=>view.setUint32(o,v,true)};}
 for(const [name,content] of Object.entries(files)){const filename=encoder.encode(name),data=encoder.encode(content);let crc=0xffffffff;for(const n of data)crc=CRC_TABLE[(crc^n)&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;
 const h=record(30);h.u32(0,0x04034b50);h.u16(4,20);h.u16(6,0x800);h.u16(12,0x21);h.u32(14,crc);h.u32(18,data.length);h.u32(22,data.length);h.u16(26,filename.length);parts.push(h.bytes,filename,data);
 const c=record(46);c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,0x800);c.u16(14,0x21);c.u32(16,crc);c.u32(20,data.length);c.u32(24,data.length);c.u16(28,filename.length);c.u32(42,offset);central.push(c.bytes,filename);centralLength+=46+filename.length;offset+=30+filename.length+data.length;}
 const e=record(22);e.u32(0,0x06054b50);e.u16(8,central.length/2);e.u16(10,central.length/2);e.u32(12,centralLength);e.u32(16,offset);return new Blob([...parts,...central,e.bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function makeWorkbook(rows,project){return zipStore(workbookFiles(rows,project));}
