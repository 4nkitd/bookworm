import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {Miniflare,Response} from 'miniflare';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';

test('Google web sign-in, returning reader and explicit account linking',async t=>{
 const {privateKey,publicKey}=await generateKeyPair('RS256');
 const publicJwk=await exportJWK(publicKey);
 const client='bookworm-test.apps.googleusercontent.com';
 const bundle=await build({entryPoints:['worker.js'],bundle:true,format:'esm',write:false});
 const mf=new Miniflare({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-09-01',d1Databases:['DB'],bindings:{GOOGLE_CLIENT_ID:client},
  outboundService:async request=>{
   assert.equal(request.url,'https://www.googleapis.com/oauth2/v3/certs');
   return Response.json({keys:[{...publicJwk,kid:'example',alg:'RS256'}]});
  }});
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB');
 await db.exec(readFileSync('schema.sql','utf8').replace(/\s+/g,' ').replaceAll(';',';\n'));
 async function post(route,data,cookie=''){
   const response=await mf.dispatchFetch('https://bookworm.test/api/'+route,{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(data)});
   const result=await response.json();
   assert.equal(response.status,200,JSON.stringify(result));
   return {result,cookie:response.headers.get('set-cookie')?.split(';')[0]};
 }
 async function google(email,session=''){
   const start=await post('google/start',{},session);
   assert.equal(start.result.clientId,client);
   const credential=await new SignJWT({email,email_verified:true,nonce:start.result.nonce})
     .setSubject('example-'+email).setProtectedHeader({alg:'RS256',kid:'example'}).setIssuer('https://accounts.google.com').setAudience(client).setIssuedAt().setExpirationTime('5m').sign(privateKey);
   return post('google',{credential,link:!!session},[session,start.cookie].filter(Boolean).join('; '));
 }
 const email='new@example.test';
 const first=await google(email);
 assert.equal(first.result.email,email);
 assert.ok(Number.isInteger(first.result.expiresAt) && first.result.expiresAt > Date.now()/1000);
 const me=await mf.dispatchFetch('https://bookworm.test/api/me',{headers:{cookie:first.cookie}});
 assert.deepEqual(await me.json(),first.result);
 await post('logout',{},first.cookie);
 const again=await google(email);
 assert.equal(again.result.email,email);
 assert.equal((await post('google/start',{},again.cookie)).result.connected,true);
 const existing='existing@example.test';
 const account=await post('register',{email:existing,password:'Testing-1234'});
 const added=await google(existing,account.cookie);
 assert.equal(added.result.connected,true);
 await post('logout',{},account.cookie);
 assert.equal((await google(existing)).result.email,existing);
 assert.equal(await db.prepare('SELECT count(*) AS total FROM accounts').first('total'),2);
});
