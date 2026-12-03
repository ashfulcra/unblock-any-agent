import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers/native-fixture.js';
import {canonicalRecord} from '../src/lib/server/unblock-core.js';

test('owner display retains actual decisions without renewal payloads or question text',async()=>{
 const f=fixture();
 const enrolls=Array.from({length:15000},(_,i)=>canonicalRecord({schema:'unblock/1',kind:'enroll',intent_id:'enroll-'+i,agent_id:'alpha',payload:{grant_id:'g'+i,name:'Home Infra',expires_at:2000,renewal_of:i?'g'+(i-1):null}}));
 f.seedEvents([...enrolls,canonicalRecord({schema:'unblock/1',kind:'request',intent_id:'need',agent_id:'alpha',request_id:'r1',payload:{need:'Private decision text',parents:[]}})]);
 const reply=await f.service.handle('display',{cookieToken:f.token,body:{}});
 assert.equal(reply.source,'checked');assert.equal(reply.annotation,'MomentAnnotation/11111111-1111-4111-a111-111111111111');
 assert.deepEqual(reply.principal,{kind:'owner',id:'owner-account'});
 assert.deepEqual(reply.items,[{request_id:'r1',state:'needs_you',agent_name:'Home Infra',created_at:null,demo:false}]);
 assert.ok(JSON.stringify(reply).length<1000);assert.ok(!JSON.stringify(reply).includes('Private decision text'));
});

test('display rejects anonymous foreign and worker credentials and does not claim failed source is empty',async()=>{
 const f=fixture();
 await assert.rejects(()=>f.service.handle('display',{body:{}}));
 await assert.rejects(()=>f.service.handle('display',{cookieToken:'foreign',body:{}}));
 const e=await f.service.handle('enroll',{cookieToken:f.token,body:{intent_id:'e',agent_id:'alpha',name:'Alpha'}});f.publish();
 await assert.rejects(()=>f.service.handle('display',{token:e.credential,body:{}}),/Owner/);
 f.fail();await assert.rejects(()=>f.service.handle('display',{cookieToken:f.token,body:{}}));
});

test('display derives demos from explicit labels and retains resolved and conflicting states',async()=>{
 const f=fixture();
 f.seedEvents([
 canonicalRecord({schema:'unblock/1',kind:'enroll',intent_id:'e',agent_id:'demo-agent',payload:{grant_id:'g',name:'DEMO helper',expires_at:2000}}),
 canonicalRecord({schema:'unblock/1',kind:'request',intent_id:'q',agent_id:'demo-agent',request_id:'r',payload:{need:'a',parents:[]}}),
 canonicalRecord({schema:'unblock/1',kind:'request',intent_id:'q2',agent_id:'demo-agent',request_id:'r',payload:{need:'b',parents:[]}})
 ]);
 const reply=await f.service.handle('display',{cookieToken:f.token,body:{}});
 assert.equal(reply.items[0].state,'conflict');assert.equal(reply.items[0].demo,true);
 f.corrupt('unverified');await assert.rejects(()=>f.service.handle('display',{cookieToken:f.token,body:{}}));
});

test('a real concurrent revision is never hidden by a demo revision',async()=>{
 const f=fixture();f.seedEvents(['[LIVE DEMO] Example','Actual decision'].map((need,i)=>canonicalRecord({schema:'unblock/1',kind:'request',intent_id:'mixed'+i,request_id:'mixed',agent_id:'alpha',payload:{need,parents:[]}})));
 const r=await f.service.handle('display',{cookieToken:f.token,body:{}});
 assert.equal(r.items[0].state,'conflict');assert.equal(r.items[0].demo,false);
});
