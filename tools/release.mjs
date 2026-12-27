import {readFile,writeFile,mkdir,lstat,realpath,rename} from 'node:fs/promises';
import {dirname,resolve,join,extname,relative,isAbsolute} from 'node:path';
import {randomBytes} from 'node:crypto';
import {campaign,ids,accessories,validateManifest,validatePayload,bundlePath,encode,fields,MiB} from '../src/contracts.js';
import {seal,decrypt} from '../src/crypto.js';

const json=async path=>JSON.parse(await readFile(path,'utf8'));
const [action,...args]=process.argv.slice(2);
const flags=new Map();
for(let i=0;i<args.length;i+=2) flags.set(args[i],args[i+1]);
const inside=(root,file)=>{
  const path=relative(root,file);
  return path!=='' && !path.startsWith('..') && !isAbsolute(path);
};
async function privateFile(root,name,limit) {
  if(typeof name!=='string' || isAbsolute(name) || name.split(/[\\/]/).includes('..')) throw new Error('Invalid private input path.');
  const file=resolve(root,name);
  const info=await lstat(file);
  if(!inside(root,file)||await realpath(file)!==file||!info.isFile()||info.size>limit) throw new Error('Invalid private file.');
  return file;
}
function containsPlaceholder(value) {
  return typeof value==='string' && /\b(demo|placeholder|sample artwork|synthetic)\b|REPLACE WITH APPROVED/i.test(value);
}
async function payloadFromInput(id) {
  const input=await realpath(resolve(flags.get('--input')));
  const root=dirname(input), config=await json(await privateFile(root,relative(root,input),MiB));
  if(config.schemaVersion!==1||config.campaignId!==campaign||config.private!==true||config.approvedForProduction!==true||
    Object.hasOwn(config,'awardExample')||!Array.isArray(config.chapters)||config.chapters.filter(c=>c.id===id).length!==1) {
    throw new Error('Production configuration is incomplete or unapproved.');
  }
  const c=config.chapters.find(c=>c.id===id);
  if(c.approved!==true || !['none','approved'].includes(c.awardDecision)) throw new Error('Approve the selected chapter and its award decision.');
  const script=await json(await privateFile(root,config.chapterScriptPath,MiB));
  if(script.schemaVersion!==1||script.private!==true||!Array.isArray(script.chapters)||script.chapters.filter(c=>c.id===id).length!==1) {
    throw new Error('Invalid private narrative input.');
  }
  const entry=script.chapters.find(c=>c.id===id);
  const [accessoryId,name,slot]=accessories[ids.indexOf(id)];
  if(c.accessoryId!==null&&c.accessoryId!==accessoryId) throw new Error('Invalid chapter accessory.');
  let award=null;
  if(c.awardDecision==='none') {
    if(c.award!==null) throw new Error('Story-only chapter requires a null award.');
  } else {
    if(!fields(c.award,['kind','title','caption','designer','designStatement','alt','downloadAllowed','imagePath']) ||
      Object.values(c.award).some(containsPlaceholder)) throw new Error('Use approved artwork and credit metadata.');
    const {imagePath,...metadata}=c.award;
    const file=await privateFile(root,imagePath,1.5*MiB);
    const mime={'.png':'image/png','.webp':'image/webp'}[extname(file).toLowerCase()];
    award={...metadata,image:{mime,base64:(await readFile(file)).toString('base64')}};
  }
  const {title,header,lines,revealLine,journalNote,dialogue}=entry;
  const p={schemaVersion:1,campaignId:campaign,chapterId:id,contentVersion:c.contentVersion,
    title,header,lines,revealLine,journalNote,dialogue,award,accessory:c.accessoryId?{id:accessoryId,name,slot}:null,upgradeId:c.upgradeId};
  if([title,header,revealLine,journalNote,...(lines||[]),...(dialogue||[])].some(containsPlaceholder)) throw new Error('Synthetic or placeholder narrative found.');
  return validatePayload(p,campaign,id);
}
async function release(payload) {
  if(flags.get('--authorised')!=='yes') throw new Error('Production code generation requires separate approval and --authorised yes.');
  const out=resolve(flags.get('--out')), reportDir=resolve(flags.get('--reports'));
  if(out===reportDir||inside(out,reportDir)||inside(reportDir,out)) throw new Error('Use separate private staging and code report directories.');
  for(const dir of [out,reportDir]) {
    const rel=relative(resolve('.'),dir);
    if(!isAbsolute(rel)&&!rel.startsWith('..')&&rel.split(/[\\/]/)[0]!=='private') throw new Error('Use the ignored private directory or a private location outside the project.');
  }
  await mkdir(join(out,'data','bundles'),{recursive:true,mode:0o700});
  await mkdir(reportDir,{recursive:true,mode:0o700});
  if(await realpath(out)!==out||await realpath(join(out,'data','bundles'))!==join(out,'data','bundles')||
    await realpath(reportDir)!==reportDir) throw new Error('Release paths must be local directories without redirects.');
  const manifestPath=join(out,'data','manifest.json');
  let manifest;
  try {manifest=await json(manifestPath);}
  catch(error) {
    if(error.code!=='ENOENT') throw error;
    manifest=await json('config/public-manifest.template.json');
  }
  validateManifest(manifest);
  if(manifest.mode!=='production') throw new Error('Production staging required.');
  const chapter=manifest.chapters.find(c=>c.id===payload.chapterId);
  if(chapter.contentVersion>=payload.contentVersion) throw new Error('Increase the content version for an existing release.');
  Object.assign(chapter,{released:true,contentVersion:payload.contentVersion,
    bundlePath:bundlePath(chapter.id,payload.contentVersion),awardSlot:payload.award?'planned':'none'});
  manifest.manifestVersion++;
  const key=randomBytes(32), envelope=await seal(payload,key,randomBytes(12));
  if(JSON.stringify(payload)!==JSON.stringify(await decrypt(envelope,campaign,chapter,key))) throw new Error('Bundle verification failed.');
  const versionName=chapter.id+'-v'+chapter.contentVersion;
  const reportPath=join(reportDir,versionName+'.json');
  const bundle=join(out,chapter.bundlePath);
  const temp=manifestPath+'.'+randomBytes(6).toString('hex')+'.tmp';
  await writeFile(reportPath,JSON.stringify({chapterId:chapter.id,contentVersion:chapter.contentVersion,
    issuedAt:new Date().toISOString(),code:'BEAN1.'+chapter.id.toUpperCase()+'.'+encode(key,true)},null,2),{flag:'wx',mode:0o600});
  await writeFile(bundle,JSON.stringify(envelope),{flag:'wx'});
  await writeFile(temp,JSON.stringify(manifest,null,2),{flag:'wx'});
  await rename(temp,manifestPath);
  console.log('Chapter staged. Private code report: '+reportPath);
}
try {
  const id=flags.get('--chapter');
  if(!ids.includes(id)||!flags.get('--input')||!['pack','validate'].includes(action)) throw new Error('Specify --input and --chapter.');
  const payload=await payloadFromInput(id);
  if(action==='pack') await release(payload); else console.log('Approved chapter input validated.');
} catch(error) {console.error(error.message==='invalid'?'Invalid chapter payload.':error.message);process.exitCode=1;}
