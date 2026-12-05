import {createServer} from 'node:http';
import {createReadStream, existsSync, mkdirSync, readFileSync} from 'node:fs';
import {readFile, stat, writeFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import worker from '../output/server/index.mjs';

const state = path.resolve('.devcontainer/state');
const root = path.resolve('.devcontainer/output/client');
mkdirSync(state,{recursive:true});
const db = new DatabaseSync(path.join(state,'sandbox.sqlite'));
db.exec(readFileSync('.devcontainer/portal/storage.sql','utf8'));
const dest = key => {
  if (!/^github-dev\/[a-f0-9-]{36}$/.test(key)) throw Error('Invalid DEV file identifier.');
  return path.join(state,key.slice(key.indexOf('/')+1)+'.base64');
};
const contentTypes = {
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png',
  '.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif',
  '.pdf':'application/pdf','.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg',
  '.vtt':'text/vtt','.woff2':'font/woff2','.ico':'image/x-icon',
  '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};
const env = {
  DB:{prepare(sql){
    const query=db.prepare(sql);
    return {bind(...args){
      return {first:()=>query.get(...args),run:()=>({meta:{changes:Number(query.run(...args).changes)}})};
    }};
  }},
  BUCKET:{
    async put(key,text){
      try {await writeFile(dest(key),text,{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;}
    },
    async get(key){
      const file=dest(key);
      return existsSync(file)?{text:()=>readFile(file,'utf8')}:null;
    }
  },
  ASSETS:{async fetch(request){
    const pathname=decodeURIComponent(new URL(request.url).pathname);
    const filename=path.resolve(root,'.'+(pathname.endsWith('/')? pathname+'index.html':pathname));
    if(!filename.startsWith(root+path.sep)) return new Response('Not found',{status:404});
    let file;
    try {file=await stat(filename);}catch{return new Response('Not found',{status:404});}
    if(!file.isFile())return new Response('Not found',{status:404});
    const headers={'content-type':contentTypes[path.extname(filename)]||'application/octet-stream','x-content-type-options':'nosniff','cache-control':'no-store'};
    const range=request.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/);
    if(range && file.size){
      const start=Number(range[1]),end=range[2]?Math.min(Number(range[2]),file.size-1):file.size-1;
      if(start>end)return new Response(null,{status:416,headers:{'content-range':'bytes */'+file.size}});
      return new Response(Readable.toWeb(createReadStream(filename,{start,end})),{status:206,headers:{...headers,'accept-ranges':'bytes','content-range':`bytes ${start}-${end}/${file.size}`,'content-length':end-start+1}});
    }
    return new Response(request.method==='HEAD'?null:Readable.toWeb(createReadStream(filename)),{headers:{...headers,'accept-ranges':'bytes','content-length':file.size}});
  }}
};
createServer(async (incoming,outgoing)=>{
  try {
    const url=new URL(incoming.url,'http://127.0.0.1:4173');
    if(url.pathname==='/dev/health'){outgoing.writeHead(200,{'content-type':'application/json'});outgoing.end('{"environment":"github-dev"}');return;}
    const headers=new Headers(incoming.headers);
    if (incoming.method!=='GET' && incoming.method!=='HEAD') {
      const origin=headers.get('origin');
      const host=headers.get('host');
      if(origin && ![new URL(origin).host, new URL(origin).hostname].includes(host) &&
         ![new URL(origin).host, new URL(origin).hostname].includes(headers.get('x-forwarded-host'))) {
        outgoing.writeHead(403);outgoing.end('Cross-origin writes are disabled.');return;
      }
    }
    headers.set('oai-authenticated-user-id','github-dev');
    const init={method:incoming.method,headers};
    if(!['GET','HEAD'].includes(incoming.method))Object.assign(init,{body:Readable.toWeb(incoming),duplex:'half'});
    const result=await worker.fetch(new Request(url,init),env);
    outgoing.writeHead(result.status,Object.fromEntries(result.headers));
    if(result.body)Readable.fromWeb(result.body).pipe(outgoing);else outgoing.end();
  } catch {
    if(!outgoing.headersSent)outgoing.writeHead(500);
    outgoing.end('The GitHub DEV server could not complete this request.');
  }
}).listen(4173,'0.0.0.0');
