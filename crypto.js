import {decode,encode,fields,ids,MiB,validatePayload} from './contracts.js';

const utf8 = new TextEncoder();
const aad = (campaignId,chapterId,contentVersion) =>
  utf8.encode(['operation-bean','bundle-v1',campaignId,chapterId,contentVersion].join('|'));
export function parseCode(value) {
  const match = /^BEAN1\.([A-Z]+)\.([A-Za-z0-9_-]{43})$/.exec(value.trim());
  if (!match) throw new Error('format');
  const id = match[1].toLowerCase();
  if (!ids.includes(id)) throw new Error('rejected');
  try {
    const key = decode(match[2],true);
    if (key.length === 32) return {id,key};
  } catch { /* Invalid encoding is reported as a format error. */ }
  throw new Error('format');
}
export function envelopeBytes(e,campaignId,id,contentVersion) {
  if (!fields(e,['schemaVersion','campaignId','chapterId','contentVersion','iv','ciphertext']) || e.schemaVersion !== 1 ||
      e.campaignId !== campaignId || e.chapterId !== id || e.contentVersion !== contentVersion ||
      typeof e.iv !== 'string' || e.iv.length !== 16 || typeof e.ciphertext !== 'string' ||
      e.ciphertext.length > 4.5*MiB) throw new Error('corrupt');
  try {
    const iv = decode(e.iv,true), ciphertext = decode(e.ciphertext,true);
    if (iv.length === 12 && ciphertext.length > 16 && ciphertext.length <= 3*MiB+16) return {iv,ciphertext};
  } catch { /* Invalid transport encoding. */ }
  throw new Error('corrupt');
}
export async function decrypt(e, campaignId, chapter, bytes) {
  const {iv,ciphertext} = envelopeBytes(e,campaignId,chapter.id,chapter.contentVersion);
  if (!globalThis.crypto?.subtle) throw new Error('unsupported');
  const key = await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);
  let plaintext;
  try {
    plaintext = await crypto.subtle.decrypt({name:'AES-GCM',iv,tagLength:128,
      additionalData:aad(campaignId,chapter.id,chapter.contentVersion)},key,ciphertext);
  } catch { throw new Error('rejected'); }
  try {
    return validatePayload(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext)),campaignId,chapter.id,chapter.contentVersion);
  } catch { throw new Error('corrupt'); }
}
export async function seal(payload, bytes, iv) {
  const {campaignId,chapterId,contentVersion} = payload;
  const key = await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt']);
  const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM',iv,tagLength:128,
    additionalData:aad(campaignId,chapterId,contentVersion)},key,utf8.encode(JSON.stringify(payload)));
  return {schemaVersion:1,campaignId,chapterId,contentVersion,iv:encode(iv,true),ciphertext:encode(new Uint8Array(ciphertext),true)};
}
export async function readJson(path, limit) {
  const response = await fetch(new URL(path,document.baseURI),{
    mode:'same-origin',redirect:'error',signal:AbortSignal.timeout(12000),cache:'no-cache'
  });
  if (!response.ok || +response.headers.get('Content-Length') > limit || !response.body) throw new Error('network');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let size = 0, json = '';
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) return JSON.parse(json + decoder.decode());
      size += value.length;
      if (size > limit) throw new Error('network');
      json += decoder.decode(value,{stream:true});
    }
  } finally { await reader.cancel().catch(() => {}); }
}
