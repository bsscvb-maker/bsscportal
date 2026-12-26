const {test}=require('node:test'),assert=require('node:assert/strict');
const {createPortalSignIn}=require('../staged/portal-signin.mjs');
function fixture(extra={}){
 const calls=[];
 const client=createPortalSignIn({apiKey:'test-key',
  fetcher:async(url,options)=>{calls.push(['provider',url,JSON.parse(options.body)]);return {ok:true,json:async()=>({idToken:'test-token',refreshToken:'never-stored'})}},
  authorize:async(payload)=>{calls.push(['authorize',payload]);return {role:'member',profile:{firstName:'Test'}}},...extra});
 return {client,calls};
}
test('existing password is sent only to Firebase; server receives only ID token',async()=>{
 const {client,calls}=fixture();assert.equal((await client.signIn(' test@example.invalid ','test-password')).role,'member');
 assert.deepEqual(calls,[['provider','https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=test-key',{email:'test@example.invalid',password:'test-password',returnSecureToken:true}],['authorize',{idToken:'test-token'}]]);
 assert.equal((await client.loadSession()).role,'member');assert.deepEqual(calls.at(-1),['authorize',{idToken:'test-token'}]);
});
test('provider rejection cannot reach server, no session kept',async()=>{
 let called=false;const {client}=fixture({fetcher:async()=>({ok:false}),authorize:async()=>{called=true}});
 await assert.rejects(client.signIn('x@y.invalid','wrong'));await assert.rejects(client.loadSession());assert.equal(called,false);
});
test('server error or admin response denies sign in',async()=>{
 for(const output of [{error:'private error'},{role:'admin'},null]){
  const {client}=fixture({authorize:async()=>output});await assert.rejects(client.signIn('x@y.invalid','password'));await assert.rejects(client.loadSession());
 }
});
test('sign out removes token and revalidation denial clears token',async()=>{
 let permitted=true;const {client}=fixture({authorize:async()=>({role:permitted?'member':'denied'})});
 await client.signIn('x@y.invalid','password');permitted=false;await assert.rejects(client.loadSession());permitted=true;await assert.rejects(client.loadSession());
 await client.signIn('x@y.invalid','password');client.signOut();await assert.rejects(client.loadSession());
});
test('late response cannot restore signed-out credentials',async()=>{
 let release;const {client}=fixture({authorize:()=>new Promise(r=>release=r)});
 const pending=client.signIn('x@y.invalid','password');await new Promise(r=>setImmediate(r));client.signOut();release({role:'member'});await assert.rejects(pending);await assert.rejects(client.loadSession());
});

test('identity-only preflight never establishes a member session or retains an ID token',async()=>{
 const {client,calls}=fixture({authorize:async()=>({pilotIdentityVerified:true})});
 assert.deepEqual(await client.signIn('x@y.invalid','password'),{pilotIdentityVerified:true});
 await assert.rejects(client.loadSession());assert.equal(calls.length,1);
});
test('display-name aliases are not credential selectors and do not trigger provider requests',async()=>{
 const {client,calls}=fixture();
 for(const alias of ['T. Example','T.Example','texample','t@example','t@@example.invalid','x'.repeat(250)+'@example.invalid']){
  await assert.rejects(client.signIn(alias,'test-password'));
  await assert.rejects(client.loadSession());
 }
 assert.equal(calls.length,0);
});
