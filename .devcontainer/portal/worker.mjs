const devPeople = {
  president: {name:'Devon President', email:'president@example.invalid'},
  secretary: {name:'Sam Secretary', email:'secretary@example.invalid'},
  board: {name:'Blair Director', email:'board@example.invalid'},
  member: {name:'Morgan Member', email:'member@example.invalid'},
  prospect: {name:'Parker Prospect', email:'prospect@example.invalid'}
};
const devRoster = {
  president:devPeople.president, secretary:devPeople.secretary,
  board:[devPeople.president,devPeople.secretary,devPeople.board],
  members:[devPeople.president,devPeople.secretary,devPeople.board,devPeople.member]
};
const docTypes = {pdf:'application/pdf',txt:'text/plain',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
const response = (data, status = 200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const sampleRecord = {
  id:'3baf872f-1123-4512-8adc-431234a0bb82', type:'general', date:'2026-12-01',
  title:'Sample General Meeting Minutes', version:1, status:'draft',
  draft:'Call to order at 6:30 p.m.\nMembers reviewed the volunteer schedule.\nNext meeting to be announced.',
  suggestions:[], history:[], attachment:{name:'sample-minutes.txt',mime:'text/plain',sample:true}
};

function fixture() {
  const year = String(new Date().getUTCFullYear());
  const wh = ['Status','Last Name','First Name','Road Name','Sex','Sponsor','Tenure','Start Year','Start Date','Lifer Clock Start Year','Year Count','Director Position','Sister Patch','Membership Type','Dues Paid','Waiver','Address','City','State','Zip','Phone','Email','Date of Birth','Birthday Sent Year','Test Mode','Age','Code of Conduct Signed','Code of Conduct Date','Code of Conduct Reference','Member Classification','Vetting Raw Row','','','','Renewal Eligibility'];
  const memberRows = Object.entries(devPeople).map(([role,person]) => {
    const row = Array(wh.length).fill('');
    [row[2],row[1]] = person.name.split(' ');
    row[0] = role === 'prospect' ? 'Prospect' : 'Active';
    row[3] = 'DEV ' + row[2]; row[7] = year; row[13] = 'Member';
    row[21] = person.email; row[29] = 'Core';
    return row;
  });
  const membership = Object.fromEntries(Object.entries(DEV_SCHEMAS).map(([title,headers]) => [title,[headers]]));
  membership['Club Records'].push(['dev-archive','DEV Sample Board Meeting','Board meeting minutes',year+'-11-15','Approved','DEV Board','','Focus: Example archive record.','']);
  membership['Club Events'].push(['dev-event','DEV Volunteer Check-in',year+'-12-10','Sample clubhouse','Devon','Planned','','']);
  membership['Officer List'] = [['Position',year+'-Voted'],['President',devPeople.president.name],['Secretary',devPeople.secretary.name],['Director',devPeople.board.name]];
  for (const y of [year,String(Number(year)+1),String(Number(year)-1)]) {
    membership[y] = [wh,...memberRows];
    membership[y+'-Attendance'] = [['Last Name','First Name','Status','General Meeting 12/01/'+y],
      ...memberRows.map(r=>[r[1],r[2],r[0],'Yes'])];
    membership['Dashboard '+y] = [['DEV membership metric','Value'],['Sample active members',4],['Sample prospects',1]];
  }
  return {
    records:{[sampleRecord.id]:structuredClone(sampleRecord)}, outbox:[],
    sheets:{'dev-membership':membership,'dev-finance':{
      'Dashboard':[['DEV finance metric','Amount'],['Test operating balance',1250]],
      'Transactions':[['Date','Description','Amount'],[year+'-12-01','Sample donation',50]]
    }}
  };
}

async function loadWorkspace(db, owner) {
  const existing = await db.prepare('SELECT revision, state FROM dev_workspaces WHERE owner = ?').bind(owner).first();
  return existing ? {revision:existing.revision, state:JSON.parse(existing.state)} : {revision:0,state:fixture()};
}

async function mutate(db, owner, change) {
  for (let attempt=0;attempt<5;attempt++) {
    const {revision,state} = await loadWorkspace(db,owner);
    const result = await change(state);
    const encoded = JSON.stringify(state);
    minutesRequire_(encoded.length <= 1500000,'This DEV workspace has reached its storage limit.');
    const write = revision ?
      await db.prepare('UPDATE dev_workspaces SET revision = ?, state = ? WHERE owner = ? AND revision = ?').bind(revision+1,encoded,owner,revision).run() :
      await db.prepare('INSERT OR IGNORE INTO dev_workspaces (owner,revision,state) VALUES (?,1,?)').bind(owner,encoded).run();
    if (write.meta.changes === 1) return result;
  }
  throw Error('This workspace changed during your request. Try again.');
}

function devActor(role) {
  minutesRequire_(Object.hasOwn(devPeople,role),'Choose a DEV test role.');
  const person = devPeople[role];
  return {email:person.email,president:role==='president', secretary:role==='secretary',
    board:['president','secretary','board'].includes(role),member:role!=='prospect'};
}
function devRead(record,actor) {
  return actor.president || actor.secretary || (record.status==='published' &&
    (record.audience==='members' ? actor.member : actor.board));
}
function devSummary(record) {
  const {id,type,date,title,status,version,publishedAt,audience} = record;
  return {id,type,date,title,status,version,publishedAt,audience};
}
function devView(record,actor) {
  if (actor.president || actor.secretary) {
    return {...record,attachment:{name:record.attachment.name}};
  }
  return {...devSummary(record),publishedText:record.publishedText};
}
function devRecipients(record) {
  return record.audience === 'members' ? devRoster.members : devRoster.board;
}
function devMail(state, record, to, subject) {
  state.outbox.unshift({id:record.id,to,subject,at:new Date().toISOString()});
  state.outbox.length = Math.min(state.outbox.length,150);
}

function unzipDocx(bytes) {
  const dv = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let tail = bytes.length-22;
  for (;tail>=Math.max(0,bytes.length-65557);tail--) {
    if (dv.getUint32(tail,true)===0x06054b50) break;
  }
  minutesRequire_(tail>=0 && dv.getUint32(tail,true)===0x06054b50,'Choose a valid Word document.');
  let index = dv.getUint32(tail+16,true);
  const n = dv.getUint16(tail+10,true);
  for (let i=0;i<n;i++) {
    minutesRequire_(index+46<=bytes.length && dv.getUint32(index,true)===0x02014b50,'Choose a valid Word document.');
    const method = dv.getUint16(index+10,true);
    const packed = dv.getUint32(index+20,true);
    const size = dv.getUint32(index+24,true);
    const length = dv.getUint16(index+28,true);
    const local = dv.getUint32(index+42,true);
    const name = new TextDecoder().decode(bytes.subarray(index+46,index+46+length));
    if (name==='word/document.xml') {
      minutesRequire_(size<=3000000 && local+30<=bytes.length,'Paste the editable text for this Word document.');
      const start = local+30+dv.getUint16(local+26,true)+dv.getUint16(local+28,true);
      const payload = bytes.subarray(start,start+packed);
      if (method===0) return Promise.resolve(new TextDecoder().decode(payload));
      minutesRequire_(method===8,'Paste the editable text for this Word document.');
      return readBounded(new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw')),3000000);
    }
    index+=46+length+dv.getUint16(index+30,true)+dv.getUint16(index+32,true);
  }
  throw Error('This Word file is missing its document body.');
}
async function readBounded(stream,max) {
  const reader=stream.getReader(), decoder=new TextDecoder();
  let result='', size=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    if(size>max){await reader.cancel();throw Error('This document text exceeds the DEV limit.');}
    result+=decoder.decode(value,{stream:true});
  }
  return result+decoder.decode();
}
function xmlText(xml) {
  const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
  return Array.from(xml.matchAll(/<(?:\w+:)?p(?:\s[^>]*)?>[\s\S]*?<\/(?:\w+:)?p>/g),([paragraph]) =>
    Array.from(paragraph.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)<\/(?:\w+:)?t>|<(?:\w+:)?(br|tab)\b[^>]*\/>/g),
      ([,value,special]) => special ? (special==='br'?'\n':'\t') : value.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[a-f\d]+);/gi,(full,entity) =>
        entities[entity] ?? (entity.startsWith('#') ? String.fromCodePoint(Number(entity.startsWith('#x')?'0x'+entity.slice(2):entity.slice(1))) : full))).join('')
  ).join('\n');
}

async function devMinutes(request, env, owner) {
  const data = JSON.parse(await readBounded(request.body,7200000));
  const actor = devActor(data.token);
  const action = data.action;
  if (action === 'list' || action === 'get' || action === 'original' || action === 'recipients') {
    const {state} = await loadWorkspace(env.DB,owner);
    if (action==='list') {
      return {actor,secretary:devPeople.secretary.name,records:Object.values(state.records).filter(record=>devRead(record,actor)).map(devSummary)};
    }
    const record=state.records[data.id];
    minutesRequire_(record && devRead(record,actor),'Minutes record unavailable.');
    if (action==='get') return {record:devView(record,actor)};
    if (action==='recipients') {
      minutesRequire_(actor.president && record.status==='published','Only the President can distribute published minutes.');
      const recipients=devRecipients(record);
      return {recipients,version:record.version,fingerprint:JSON.stringify(recipients),delivery:record.delivery};
    }
    minutesRequire_(actor.president || actor.secretary,'Only the reviewers can download the original.');
    const attachment=record.attachment;
    const file = attachment.sample ? null : await env.BUCKET.get(owner+'/'+record.id);
    minutesRequire_(attachment.sample || file,'The DEV source document could not be found.');
    return {name:attachment.name,mime:attachment.mime,data:attachment.sample ? btoa(sampleRecord.draft) : await file.text()};
  }

  if (action==='create') {
    minutesRequire_(actor.president,'Only the President can upload minutes.');
    minutesRequire_(Object.hasOwn(MINUTES.sections,data.type),'Choose the meeting type.');
    const id=data.id;
    minutesRequire_(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id),'Reopen the upload form.');
    const date = new Date(data.date+'T12:00:00Z');
    minutesRequire_(/^\d{4}-\d{2}-\d{2}$/.test(data.date) && !isNaN(date) && date.toISOString().slice(0,10)===data.date,'Enter a valid meeting date.');
    const filename=minutesText_(data.name,180,'the source filename');
    const extension=filename.split('.').pop().toLowerCase();
    minutesRequire_(Object.hasOwn(docTypes,extension),'Choose a PDF, Word, or text file.');
    minutesRequire_(typeof data.data==='string' && data.data.length && data.data.length<=6990508,'Choose a file up to 5 MB.');
    const bytes=Uint8Array.from(atob(data.data),char=>char.charCodeAt(0));
    minutesRequire_(bytes.length && bytes.length<=5242880,'Choose a file up to 5 MB.');
    let text=(data.text||'').trim();
    if (!text && extension==='txt') text=new TextDecoder().decode(bytes);
    if (!text && extension==='docx') text=xmlText(await unzipDocx(bytes));
    const draft=minutesText_(text,60000,'the editable minutes');
    const title=minutesText_(data.title,120,'a title');
    await env.BUCKET.put(owner+'/'+id,data.data,{onlyIf:{etagDoesNotMatch:'*'}});
    return mutate(env.DB,owner,state=>{
      if(!state.records[id]) state.records[id]={id,type:data.type,title,date:data.date,version:1,status:'draft',
        draft,suggestions:[],history:[],attachment:{name:filename,mime:docTypes[extension]}};
      return {record:devView(state.records[id],actor)};
    });
  }
  return mutate(env.DB,owner,state=>{
    const record=state.records[data.id];
    minutesRequire_(record && devRead(record,actor),'Minutes record unavailable.');
    minutesRequire_(record.version===data.version,'The record changed. Reopen it to load the latest version.');
    if (action==='notify') {
      minutesRequire_(actor.president && record.status==='published','Only the President can notify recipients.');
      const recipients=devRecipients(record);
      minutesRequire_(data.fingerprint===JSON.stringify(recipients),'Preview the current list before sending.');
      record.delivery ||= {entries:{}};
      for (const person of recipients) {
        if (record.delivery.entries[person.email]) continue;
        devMail(state,record,person.email,'Published · '+record.title);
        record.delivery.entries[person.email]='sent';
      }
    } else {
      minutesTransition_(record,data,actor,devRoster);
      record.version++;
      if(record.reviewNotice?.state==='queued') {
        const target=record.reviewNotice.target;
        devMail(state,record,devPeople[target].email,'Ready for '+target+' review · '+record.title);
        record.reviewNotice.state='sent';
      }
    }
    return {record:devView(record,actor)};
  });
}

const devCol = value => value ? [...value].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1 : 0;
function devRange(range) {
  const m=range.match(/^(?:'((?:[^']|'')+)'|([^!]+))!(?:([A-Z]+)?(\d+)?(?::([A-Z]+)?(\d+)?)?)$/i);
  if (!m) return {title:range, top:0,left:0,bottom:10000,right:100};
  return {title:(m[1]||m[2]).replaceAll("''","'"),top:m[4]?Number(m[4])-1:0,
    left:devCol(m[3]?.toUpperCase()),bottom:m[6]?Number(m[6]):m[4]&&!range.includes(':')?Number(m[4]):10000,
    right:m[5]?devCol(m[5].toUpperCase())+1:!range.includes(':')&&m[3]?devCol(m[3].toUpperCase())+1:100};
}
function rangeRead(book,range) {
  const r=devRange(range), rows=book[r.title]||[];
  return {range,majorDimension:'ROWS',values:rows.slice(r.top,r.bottom).map(row=>row.slice(r.left,r.right))};
}
function rangeWrite(book,range,values,append=false) {
  const r=devRange(range), sheet=book[r.title]|| (book[r.title]=[]);
  const top=append?sheet.length:r.top;
  minutesRequire_(Array.isArray(values) && top>=0 && values.length+top<=10000 && r.left<=200,'DEV sheet range is too large.');
  for (const [i,row] of values.entries()) {
    const at=top+i;
    while (sheet.length<=at) sheet.push([]);
    minutesRequire_(Array.isArray(row) && row.length<=200,'DEV sheet range is too large.');
    for(const [j,value] of row.entries()) sheet[at][r.left+j]=value;
  }
  return {updatedRange:range,updatedRows:values.length,updatedCells:values.reduce((n,row)=>n+row.length,0)};
}
function colName(n) {
  let value='';
  for(n++;n;n=Math.floor((n-1)/26)) value=String.fromCharCode(65+(n-1)%26)+value;
  return value;
}
async function devSheets(request, env, owner, url) {
  const [, bookName, rootAction, at=''] = url.pathname.match(/^\/dev\/api\/sheets\/([^/:]+)(:batchUpdate)?(?:\/(.*))?$/)||[];
  minutesRequire_(DEV_BOOKS.includes(bookName),'This workbook has no DEV fixture.');
  if(request.method==='GET') {
    const {state}=await loadWorkspace(env.DB,owner);
    const book=state.sheets[bookName]||{};
    if (at==='values:batchGet') return {spreadsheetId:bookName,valueRanges:url.searchParams.getAll('ranges').map(r=>rangeRead(book,r))};
    if (at.startsWith('values/')) return rangeRead(book,decodeURIComponent(at.slice(7)));
    return {spreadsheetId:bookName,properties:{title:'DEV workbook'},sheets:Object.keys(book).map((title,i)=>({properties:{title,sheetId:i+1,gridProperties:{rowCount:10000,columnCount:200}}}))};
  }
  minutesRequire_(['PUT','POST'].includes(request.method),'Unsupported DEV workbook operation.');
  const data=JSON.parse(await readBounded(request.body,800000));
  return mutate(env.DB,owner,state=>{
    const book=state.sheets[bookName]|| (state.sheets[bookName]={});
    if(at==='values:batchUpdate') {
      const responses=data.data.map(item=>rangeWrite(book,item.range,item.values));
      return {responses,totalUpdatedCells:responses.reduce((sum,r)=>sum+r.updatedCells,0)};
    }
    if(rootAction) {
      const replies=data.requests.map(item=>{
        if(item.addSheet){
          const title=item.addSheet.properties.title;
          minutesRequire_(!Object.hasOwn(book,title),'Sheet already exists.');
          book[title]=[];
          return {addSheet:{properties:{title,sheetId:Object.keys(book).length}}};
        }
        if(item.updateCells){
          const cell=item.updateCells;
          const pos=cell.start||cell.range;
          const title=Object.keys(book)[pos.sheetId-1];
          minutesRequire_(title,'DEV sheet not found.');
          const key="'"+title.replaceAll("'","''")+"'!"+colName(pos.columnIndex??pos.startColumnIndex??0)+((pos.rowIndex??pos.startRowIndex??0)+1);
          rangeWrite(book,key,cell.rows.map(row=>(row.values||[]).map(v=>Object.values(v.userEnteredValue||{})[0]??'')));
          return {};
        }
        throw Error('This workbook operation has no DEV simulation.');
      });
      return {replies};
    }
    const raw=at.slice(7);
    const append=raw.endsWith(':append');
    const clear=raw.endsWith(':clear');
    const range=decodeURIComponent(raw.replace(/:(append|clear)$/,''));
    if(clear){
      const r=devRange(range), rows=book[r.title]||[];
      for(const row of rows.slice(r.top,r.bottom)) for(let i=r.left;i<Math.min(row.length,r.right);i++) row[i]='';
      return {clearedRange:range,spreadsheetId:bookName};
    }
    const result=rangeWrite(book,range,data.values,append);
    return append?{updates:result,spreadsheetId:bookName}:result;
  });
}

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if (!url.pathname.startsWith('/dev/api/')) {
      if (!env.ASSETS) return new Response('Portal assets are unavailable.',{status:503});
      return env.ASSETS.fetch(request);
    }
    const owner=request.headers.get('oai-authenticated-user-id');
    if (!owner) return response({ok:false,error:'Sign in to this private DEV portal.'},401);
    try {
      if(url.pathname==='/dev/api/outbox' && request.method==='GET') return response({ok:true,outbox:(await loadWorkspace(env.DB,owner)).state.outbox});
      if(url.pathname==='/dev/api/minutes' && request.method==='POST') return response({ok:true,...await devMinutes(request,env,owner)});
      if(url.pathname.startsWith('/dev/api/sheets/')) return response(await devSheets(request,env,owner,url));
      return response({error:'DEV endpoint not found.'},404);
    } catch(error) {
      const message=String(error.message||error);
      if(url.pathname.startsWith('/dev/api/sheets/')) return response({error:{message}},400);
      return response({ok:false,error:message});
    }
  }
};
