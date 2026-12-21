import {build} from 'vite';
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const out=path.join(root,'staged','portal-build');
const result=await build({root,configFile:false,define:{'process.env.NODE_ENV':JSON.stringify('production')},esbuild:{jsx:'automatic'},
 build:{write:false,lib:{entry:path.join(root,'staged','portal-main.tsx'),name:'BSSCStandalonePortal',formats:['iife'],fileName:'portal'},cssCodeSplit:false}});
const files=(Array.isArray(result)?result:[result]).flatMap(r=>r.output);
const script=files.find(f=>f.type==='chunk'&&f.isEntry);
const css=files.find(f=>f.type==='asset'&&f.fileName.endsWith('.css'));
if(!script||!css||files.some(f=>f!==script&&f!==css))throw Error('Unexpected standalone bundle artifacts');
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><style>'+String(css.source).replace(/<\/style/gi,'<\\/style')+'</style><script>/*PORTAL_CONFIG*/</script></head><body><div id="root"></div><script>'+script.code.replace(/<\/script/gi,'<\\/script')+'</script></body></html>';
const modules=await Promise.all(['portal-member-access-policy.gs','portal-member-auth.gs','portal-service.gs'].map(f=>fs.readFile(path.join(root,'staged',f),'utf8')));
await fs.mkdir(out,{recursive:true});
await fs.writeFile(path.join(out,'Code.gs'),'const PORTAL_HTML='+JSON.stringify(html)+';\n'+modules.join('\n'));
await fs.writeFile(path.join(out,'appsscript.json'),JSON.stringify({timeZone:'America/New_York',runtimeVersion:'V8',exceptionLogging:'STACKDRIVER'},null,2));
console.log('Prepared separate standalone member service; no deployment.');
