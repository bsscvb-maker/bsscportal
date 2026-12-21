// Separate in-memory client, never uses or writes Foundations credentials.
export function createPortalSignIn({apiKey,fetcher,authorize,submitProfile}) {
  let token=null, generation=0;
  const denied=()=>Error('Unable to open Members Only. Check your sign-in or contact the club.');
  function signOut(){token=null;generation++;}
  async function signIn(email,password){
    signOut();
    const attempt=generation;
    try {
      const username=typeof email==='string'?email.trim():'';
      // Display names are never credential selectors, even if two members
      // happen to share the same initial and surname.
      if(!apiKey||username.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(username)||username.split('@').length!==2||typeof password!=='string'||!password)throw denied();
      const response=await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(apiKey),{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:username,password,returnSecureToken:true}),redirect:'error',cache:'no-store',credentials:'omit'});
      if(!response.ok)throw denied();
      const data=await response.json();
      if(typeof data.idToken!=='string'||!data.idToken||generation!==attempt)throw denied();
      // Only the ID token goes to the club backend; password never does.
      const session=await authorize({idToken:data.idToken});
      if(session?.pilotIdentityVerified===true && generation===attempt){signOut();return {pilotIdentityVerified:true};}
      if(session?.role!=='member'||generation!==attempt)throw denied();
      token=data.idToken;
      return session;
    } catch (_) {
      if(generation===attempt)signOut();
      throw denied();
    }
  }
  async function loadSession(){
    const attempt=generation, current=token;
    if(!current)throw denied();
    try {
      const session=await authorize({idToken:current});
      if(session?.role!=='member'||attempt!==generation)throw denied();
      return session;
    }catch(_){if(attempt===generation)signOut();throw denied();}
  }
  async function requestProfileChanges(changes){
    const attempt=generation,current=token;
    if(!current||typeof submitProfile!=='function')throw denied();
    const result=await submitProfile({idToken:current,changes});
    if(attempt!==generation||token!==current||result?.status!=='Pending review')throw denied();
    return result;
  }
  return {signIn, signOut, loadSession, requestProfileChanges};
}

