import assert from 'node:assert/strict';
import fs from 'node:fs';
const script=fs.readFileSync('.devcontainer/output/server/index.mjs','utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(script).toString('base64'));
const records=new Map(), objects=new Map();
const env={
  DB:{prepare(sql){return {bind(...args){return {
    async first(){return records.get(args[0])||null},
    async run(){
      if(sql.startsWith('INSERT')){
        const [name,state]=args;
        if(records.has(name))return {meta:{changes:0}};
        records.set(name,{revision:1,state});
      }else{
        const [revision,state,name,old]=args;
        if(records.get(name)?.revision!==old)return {meta:{changes:0}};
        records.set(name,{revision,state});
      }
      return {meta:{changes:1}};
    }
  }}}}},
  BUCKET:{async put(key,value){if(!objects.has(key))objects.set(key,value)},async get(key){return objects.has(key)?{text:async()=>objects.get(key)}:null}}
};
const issue=(path,method,owner,body)=>worker.fetch(new Request('https://dev.test'+path,{method,
  headers:owner?{'oai-authenticated-user-id':owner}:{},body:body===undefined?undefined:JSON.stringify(body)}),env);
const api=async(action,token,rest={},owner='test-owner')=>
  (await issue('/dev/api/minutes','POST',owner,{action,token,...rest})).json();
assert.equal((await issue('/dev/api/outbox','GET',null)).status,401);
assert.equal((await api('list','prospect')).records.length,0);
const upload=await api('create','president',{id:crypto.randomUUID(),title:'DEV Emergency Test',date:'2026-12-04',
  type:'emergency',name:'draft.txt',data:btoa('First line\nSecond line'),text:''});
assert.equal(upload.ok,true);
let {id,version}=upload.record;
assert.equal((await api('get','president',{id},'other-test-owner')).ok,false);
assert.equal((await api('original','president',{id})).data,btoa('First line\nSecond line'));
assert.equal((await api('submit','secretary',{id,version})).ok,false);
({version}= (await api('submit','president',{id,version})).record);
({version}= (await api('return','secretary',{id,version,note:'Review',suggestions:[{start:2,end:2,replacement:'Edited line',reason:'Typo'}]})).record);
assert.equal((await api('get','board',{id})).ok,false);
({version}= (await api('publish','president',{id,version,note:'',decisions:{1:'accept'},audience:'board'})).record);
assert.equal((await api('get','member',{id})).ok,false);
assert.equal((await api('get','board',{id})).record.publishedText,'First line\nEdited line');
const {fingerprint}=await api('recipients','president',{id});
assert.equal((await api('notify','president',{id,version,fingerprint})).ok,true);
assert.equal((await api('notify','president',{id,version,fingerprint})).ok,true);
const {outbox}=await (await issue('/dev/api/outbox','GET','test-owner')).json();
assert.equal(outbox.length,5);
assert(outbox.every(mail=>mail.to.endsWith('@example.invalid')));
const sheet="/dev/api/sheets/dev-membership/values/"+encodeURIComponent("'Club Records'!A2:I2");
const getSheet=async path=>(await (await issue(path,'GET','test-owner')).json()).values;
assert.equal((await getSheet(sheet))[0][1],'DEV Sample Board Meeting');
await issue(sheet,'PUT','test-owner',{values:[['dev-archive','Updated DEV title']]});
assert.equal((await getSheet(sheet))[0][1],'Updated DEV title');
assert.equal((await issue('/dev/api/sheets/production/values/Any','GET','test-owner')).status,400);
const html=fs.readFileSync('.devcontainer/output/client/index.html','utf8');
assert(html.includes("connect-src 'self'"));
assert(html.includes("/dev/api/minutes"));
assert(!html.includes("accounts.google.com/gsi/client"));
console.log('DEV workflow, upload, test outbox, owner isolation and workbook checks passed.');
