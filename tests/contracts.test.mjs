import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {campaign,emptySave,validateSave,validateManifest,recover,awardCount,encode,imageBytes} from '../src/contracts.js';
import {seal,decrypt,parseCode} from '../src/crypto.js';
import {sample} from '../tools/demo.mjs';

const manifest=JSON.parse(await readFile(new URL('../config/public-manifest.template.json',import.meta.url)));
const demo={...manifest,mode:'demo',campaignId:campaign+'-demo'};
const example=(i=0)=>sample(i,demo.campaignId,manifest.chapters[i].id);

test('strict manifest rejects changed order, unsafe paths and unapproved protocols',()=>{
  validateManifest(manifest);
  for(const mutation of [
    m=>m.chapters.reverse(),m=>m.chapters[2].id='yamcs',m=>m.links.moodle='javascript:alert(1)',
    m=>Object.assign(m.chapters[0],{released:true,contentVersion:1,bundlePath:'../fundamentals-v1.json'})
  ]) {
    const m=structuredClone(manifest);mutation(m);assert.throws(()=>validateManifest(m));
  }
});
test('code shape and canonical base64url',()=>{
  const key=Buffer.alloc(32,0);
  const code='BEAN1.FUNDAMENTALS.'+encode(key,true);
  assert.deepEqual(parseCode(' '+code+' ').key,new Uint8Array(key));
  for(const bad of [code.slice(0,-1)+'B',code+'=',code.replace('FUNDAMENTALS','UNKNOWN'),code.replace('BEAN1','bean1')]) {
    assert.throws(()=>parseCode(bad));
  }
});
test('pack and decrypt exact payload, reject wrong keys and tampering',async()=>{
  const payload=example(),key=randomBytes(32);
  const c={id:payload.chapterId,contentVersion:1};
  const e=await seal(payload,key,randomBytes(12));
  assert.deepEqual(await decrypt(e,demo.campaignId,c,key),payload);
  await assert.rejects(decrypt(e,demo.campaignId,c,randomBytes(32)),/rejected/);
  const changed=(e.ciphertext[0]==='A'?'B':'A')+e.ciphertext.slice(1);
  await assert.rejects(decrypt({...e,ciphertext:changed},demo.campaignId,c,key),/rejected/);
  await assert.rejects(decrypt({...e,contentVersion:2},demo.campaignId,{...c,contentVersion:2},key),/rejected/);
  await assert.rejects(decrypt(e,demo.campaignId,{...c,id:'science'},key),/corrupt/);
});
test('final first, duplicate is idempotent and all seven count story-only correctly',()=>{
  let s=recover(emptySave(demo),example(6));
  assert.equal(Object.keys(s.recovered).length,1);
  assert.strictEqual(recover(s,example(6)),s);
  for(let i=0;i<6;i++) s=recover(s,example(i));
  assert.equal(Object.keys(s.recovered).length,7);
  assert.equal(awardCount(s),6);
  assert.deepEqual(s.achievements,['full-story']);
  validateSave(s,demo);
});
test('update retains unrelated payload and validates equipped inventory',()=>{
  const s=recover(recover(emptySave(demo),example(4)),example(6));
  const next=recover(s,{...example(4),contentVersion:2});
  assert.deepEqual(next.recovered.final,s.recovered.final);
  assert.equal(next.recovered.science.payload.contentVersion,2);
  assert.throws(()=>validateSave({...next,equipped:{...next.equipped,head:'headset'}},demo));
});
test('save validation rejects extra key material and invalid assets or versions',()=>{
  const s=recover(emptySave(demo),example());
  assert.throws(()=>validateSave(s,manifest));
  assert.throws(()=>validateSave({...s,key:'never stored'},demo));
  assert.throws(()=>validateSave({...s,schemaVersion:9},demo));
  assert.throws(()=>imageBytes({mime:'image/svg+xml',base64:'AAAA'}));
  const broken=structuredClone(s);
  broken.recovered.fundamentals.payload.award.image.base64='AAAA';
  assert.throws(()=>validateSave(broken,demo));
  assert.equal(imageBytes(example().award.image).width,192);
});
