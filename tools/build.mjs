import {readFile,writeFile,mkdir,readdir,lstat,copyFile,mkdtemp,rename,rm} from 'node:fs/promises';
import {dirname,join,resolve,relative} from 'node:path';
import {validateManifest} from '../src/contracts.js';
import {envelopeBytes} from '../src/crypto.js';

const mode=process.argv[2];
const staging=process.argv[3] ? resolve(process.argv[3]) : null;
const template='config/public-manifest.template.json';
const staticFiles=['index.html','style.css','app.js','contracts.js','crypto.js','intro.js','storage.js',
  'assets/moon.svg','assets/bean.svg','assets/rock.svg','assets/mark.svg','assets/return.svg','assets/equipment.svg'];
const json=async path=>JSON.parse(await readFile(path,'utf8'));
async function regular(path) {
  if(!(await lstat(path)).isFile()) throw new Error('Expected a regular release file.');
}
async function fromStage(root,path) {
  const parts=path.replace(/^\.\//,'').split('/');
  let file=root;
  if(!(await lstat(root)).isDirectory()) throw new Error('Invalid staging directory.');
  for(const part of parts.slice(0,-1)) {
    file=join(file,part);
    if(!(await lstat(file)).isDirectory()) throw new Error('Invalid staging subdirectory.');
  }
  file=join(file,parts.at(-1)); await regular(file);
  if((await lstat(file)).size > 4.5*1024**2) throw new Error('Staged file exceeds size limit.');
  return json(file);
}
async function inspect(dir,expectedMode) {
  const m=validateManifest(await fromStage(dir,'data/manifest.json'));
  if(m.mode!==expectedMode) throw new Error('Artifact mode mismatch.');
  const allowed=new Set([...staticFiles,'tokens.css','.nojekyll','data/manifest.json']);
  if(expectedMode==='demo') allowed.add('data/demo-codes.json');
  for(const c of m.chapters.filter(c=>c.released)) {
    const file=c.bundlePath.slice(2);
    allowed.add(file);
    envelopeBytes(await fromStage(dir,file),m.campaignId,c.id,c.contentVersion);
  }
  async function walk(path) {
    for(const entry of await readdir(path,{withFileTypes:true})) {
      const file=join(path,entry.name), name=relative(dir,file).replaceAll('\\','/');
      if(entry.isDirectory() && [...allowed].some(item=>item.startsWith(name+'/'))) await walk(file);
      else if(!entry.isFile() || !allowed.delete(name)) throw new Error('Unexpected artifact entry.');
      else if(expectedMode==='production') {
        const content=await readFile(file,'utf8');
        if (/BEAN1\.[A-Z]+\.[A-Za-z0-9_-]{43}|DEMO \/ NOT OFFICIAL|SYNTHETIC RECOVERY LOG|Operation BEAN public demo fixture|Peer-Reviewed Rock|We Were Mission Control|REPLACE WITH APPROVED/i.test(content)) {
          throw new Error('Private or synthetic release indicator found.');
        }
      }
    }
  }
  await walk(dir);
  if(allowed.size) throw new Error('Incomplete artifact.');
}
async function build() {
  const target=resolve(mode==='demo'?'dist-demo':'dist');
  const make=await mkdtemp(resolve('.bean-build-'));
  const save=async(path,data)=>{
    const dest=join(make,path);await mkdir(dirname(dest),{recursive:true});
    await writeFile(dest,typeof data==='string'?data:JSON.stringify(data));
  };
  try {
    for(const file of staticFiles) {
      await regular(join('src',file));
      await mkdir(dirname(join(make,file)),{recursive:true});
      await copyFile(join('src',file),join(make,file));
    }
    const tokens=await json('config/design-tokens.json');
    await save('tokens.css',':root{'+Object.entries(tokens.colors).map(([name,value])=>'--'+name+':'+value+';').join('')+
      '--body-stack:'+tokens.typography.bodyStack+';--mono-stack:'+tokens.typography.monoStack+';}');
    const m=staging ? validateManifest(await fromStage(staging,'data/manifest.json')) : await json(template);
    if(mode==='demo') {
      if(staging) throw new Error('Demo builds do not accept staging input.');
      const {makeDemo}=await import('./demo.mjs');await makeDemo(m,save);
    } else {
      if(m.mode!=='production') throw new Error('Production requires a production manifest.');
      if(staging) for(const c of m.chapters.filter(c=>c.released)) await save(c.bundlePath,await fromStage(staging,c.bundlePath));
    }
    await save('data/manifest.json',validateManifest(m)); await save('.nojekyll','');
    await inspect(make,mode);
    // Swap only the named, generated output directory after verifying the candidate.
    const backup=await mkdtemp(resolve('.bean-backup-'));
    const previous=join(backup,'previous');
    try {
      try { await rename(target,previous); } catch(error) { if(error.code!=='ENOENT') throw error; }
      try { await rename(make,target); } catch(error) {
        try { await rename(previous,target); } catch(restore) {
          if(restore.code!=='ENOENT') throw new Error('Prior output retained in '+backup,{cause:restore});
        }
        throw error;
      }
    } finally {
      // Preserve a prior artifact if the swap failed and it could not be restored.
      if(await lstat(target).catch(()=>null)) await rm(backup,{recursive:true});
    }
    console.log('Built and audited '+target);
  } finally { await rm(make,{recursive:true,force:true}); }
}
try {
  if(mode==='audit') { await inspect(resolve('dist'),'production'); console.log('Production artifact audit passed.'); }
  else if(['demo','production'].includes(mode)) await build();
  else throw new Error('Choose demo, production or audit.');
} catch(error) { console.error(error.message);process.exitCode=1; }
