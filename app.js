import {MiB,validateManifest,validateSave,emptySave,inventory,awardCount,recover,
  discoveries,imageBytes,verifyArtwork} from './contracts.js';
import {parseCode,readJson,decrypt} from './crypto.js';
import {openStore} from './storage.js';
import {intro,talkLines,petLines,rockLines} from './intro.js';

const $ = id => document.getElementById(id);
const modal = $('modal'), body = $('modal-content'), scene = $('scene');
const sceneFeedback = $('scene-feedback');
const message = $('message'), code = $('code'), status = $('status'), unlock = $('unlock');
let manifest, save, store, busy = false, focusReturn, lastQuip, idleTimer, reactionTimer, petTime = 0;
let storageLocked = false, writes = Promise.resolve();
const galleryUrls = new Set(), modalUrls = new Set();

function element(tag,text,className) {
  const item=document.createElement(tag);
  if(text!==undefined) item.textContent=text;
  if(className) item.className=className;
  return item;
}
function button(label,action,className) {
  const item=element('button',label,className);
  item.type='button';item.addEventListener('click',action);
  return item;
}
function releaseUrls(urls) {
  for(const url of urls) URL.revokeObjectURL(url);
  urls.clear();
}
function image(award,urls,className) {
  const img=element('img',undefined,className);
  const {bytes}=imageBytes(award.image);
  img.src=URL.createObjectURL(new Blob([bytes],{type:award.image.mime}));
  urls.add(img.src); img.alt=award.alt;
  img.decoding='async';
  if(urls===galleryUrls) img.loading='lazy';
  return img;
}
function notify(text,error=false) {
  status.textContent=text;status.classList.toggle('error',error);
}
function warn(text) {
  $('storage').textContent=text;$('storage').hidden=!text;
}
function show(title,...contents) {
  releaseUrls(modalUrls);
  body.className='';
  $('modal-title').textContent=title;body.replaceChildren(...contents);
  if(!modal.open) {
    focusReturn=document.activeElement;
    modal.showModal();
  }
  $('close').focus();
}
$('close').onclick=()=>modal.close();
modal.addEventListener('close',()=>{
  if (modal.open) return;
  releaseUrls(modalUrls);
  body.replaceChildren();
  if(focusReturn?.isConnected) focusReturn.focus();
  else code.focus();
});
function write(next) {
  save=next;
  // Serialize writes in this tab, including import and reset.
  const snapshot=structuredClone(next);
  writes=writes.then(async()=>{
    try {
      if(!store||storageLocked) throw new Error();
      await store.write(snapshot);
      warn('');
    } catch { warn('Progress could not be saved in this browser. Export a save before leaving.'); }
  });
  return writes;
}
function achieve(id,next=save) {
  if(!next.achievements.includes(id)) next.achievements.push(id);
}
function roster() { return Object.keys(save.recovered).length; }
function named() { return ['yamcs','science','review','final'].some(id=>Object.hasOwn(save.recovered,id)); }
function latest() {return save.recovered[save.lastRecoveredId]?.payload;}
function renderTransmission() {
  const p=latest();
  $('channel').textContent=p?'LATEST TRANSMISSION':intro.header;
  $('recovery-title').textContent=p?.title||intro.title;
  message.textContent=p?.revealLine||intro.lines[1]+' '+intro.lines[2];
}
function telemetry(delighted=false) {
  const r=save.recovered;
  const readings=[
    ['Battery',r.yamcs?'87%':'—'],['Chassis temp.',r.yamcs?'Nominal':'Offline'],
    ['Signal',r.comms?'Restored':r.yamcs?'Text link':'Emergency beacon'],
    ['Morale',r.yamcs?(delighted?'Delighted':'Content'):'—']
  ];
  if(r.yamcs&&r.role) readings.push(['Snack reserve','Classified']);
  $('readings').replaceChildren(...readings.map(([label,value])=>{
    const row=element('div');row.append(element('dt',label),element('dd',value));return row;
  }));
}
function paintScene() {
  const r=save.recovered;
  scene.classList.toggle('active',roster()>0);scene.classList.toggle('computer',!!r.fundamentals);
  scene.classList.toggle('home',!!r.final);
  $('location').textContent=r.final?'EARTHSIDE RETURN BAY':'LUNAR OUTPOST';
  $('rock-name').hidden=!named();
  $('rock').textContent=named()?'Inspect Gregory':'Inspect rock';
  $('rock-target').setAttribute('aria-label',named()?'Inspect Gregory in the scene':'Inspect the rock in the scene');
  scene.setAttribute('aria-label',(r.final?'BEAN at the fictional Earthside return bay':'BEAN at a quiet lunar outpost')+
    (named()?' with Gregory the rock.':' with a small rock.')+' '+roster()+' systems recovered.');
  const installed=new Set(Object.values(r).map(record=>record.payload.upgradeId));
  for(const item of scene.querySelectorAll('[data-upgrade]')) item.classList.toggle('restored',installed.has(item.dataset.upgrade));
  for(const item of scene.querySelectorAll('[data-slot]')) {
    const id=save.equipped[item.dataset.slot];
    if(id) item.dataset.item=id;
    else delete item.dataset.item;
  }
}
function lockArt() {
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 48 52');
  svg.setAttribute('aria-hidden','true');svg.classList.add('badge');
  const path=document.createElementNS(ns,'path');
  path.setAttribute('d','M24 3 43 14v23L24 49 5 37V14z M19 25v-4a5 5 0 0 1 10 0v4 M17 25h14v11H17z');
  path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','2');
  svg.append(path);return svg;
}
function render() {
  document.body.classList.toggle('reduce',save.settings.motion==='reduce');
  $('count').textContent=roster()+' / 7';$('progress').value=roster();
  const count=awardCount(save);
  $('insignia-count').textContent=count+' '+(manifest.mode==='demo'?'demo ':'')+'insignia collected';
  $('contact').hidden=save.introSeen;
  $('final-status').hidden=!save.recovered.final;
  $('final-status').textContent=roster()===7?'All story transmissions recovered.':'Return clearance received. There are still transmissions to discover.';
  paintScene();telemetry();
  const previous=new Set(galleryUrls);galleryUrls.clear();
  $('cards').replaceChildren(...manifest.chapters.map(c=>{
    const p=save.recovered[c.id]?.payload,card=element('article',undefined,'card'),art=element('div',undefined,'art-cell');
    art.append(p?.award ? image(p.award,galleryUrls) : p ? element('span','✦') : lockArt());
    card.append(art,element('h3',c.phaseName),element('p',p?(p.award?'Insignia recovered':'Story chapter recovered'):'Chapter locked'));
    if(p) card.append(button('Open transmission',()=>reveal(p), 'link'));
    return card;
  }));
  releaseUrls(previous);
  renderDiscoveries();
}
function renderDiscoveries() {
  $('discoveries').hidden=!save.achievements.length;
  $('discoveries-list').replaceChildren(...save.achievements.map(id=>element('li',discoveries[id])));
}
function download(data,type,filename) {
  const url=URL.createObjectURL(new Blob([data],{type}));
  const link=element('a');link.href=url;link.download=filename;
  link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function equip(accessory) {
  const equipped=save.equipped[accessory.slot]===accessory.id;
  save.equipped[accessory.slot]=equipped?null:accessory.id;
  if(!equipped) achieve('wardrobe');
  paintScene();renderDiscoveries();write(save);
  return !equipped;
}
function souvenir() {
  const canvas=element('canvas');canvas.width=1120;canvas.height=420;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#162335';ctx.fillRect(0,0,1120,420);
  ctx.strokeStyle='#f1bd7c';ctx.lineWidth=3;ctx.strokeRect(26,26,1068,368);
  ctx.fillStyle='#f1bd7c';ctx.font='24px monospace';ctx.fillText('ASCLEPIOS VII · MCC TRAINING',62,99);
  ctx.fillStyle='#f4eee0';ctx.font='bold 62px system-ui';ctx.fillText('Operation BEAN',60,191);
  ctx.font='30px system-ui';ctx.fillText('All seven transmissions recovered',62,251);
  ctx.font='22px system-ui';ctx.fillText('Fictional mission log, not an official certification',62,348);
  canvas.toBlob(blob=>{if(blob) download(blob,'image/png','operation-bean-fictional-log.png');});
}
function reveal(p,fresh=false) {
  show(p.title);
  const content=element('div',undefined,'modal-body');
  content.append(element('p',p.header,'label'));
  if(p.award) {
    const a=p.award;
    content.append(image(a,modalUrls,'reveal-art'),element('h3',a.title),element('p',a.caption));
    if(a.designer) content.append(element('p','Designed by '+a.designer));
    if(a.designStatement) content.append(element('p',a.designStatement,'small'));
    if(a.downloadAllowed) content.append(button('Save artwork',()=>{
      download(imageBytes(a.image).bytes,a.image.mime,'bean-'+p.chapterId+(a.image.mime==='image/png'?'.png':'.webp'));
    }));
  } else content.append(element('p',p.chapterId==='final'?'▣  Physical keepsake details will be shared by MCC.':'✦  Story chapter recovered.'));
  if(p.chapterId==='final') content.append(element('p','Physical keepsake distribution follows the MCC attendance policy.'));
  content.append(element('p',p.revealLine),...p.lines.map(line=>element('p',line)));
  const controls=element('div',undefined,'row');
  controls.append(button('Continue',()=>modal.close(),'accent'));
  if(p.accessory) {
    const a=p.accessory;
    const label=()=>save.equipped[a.slot]===a.id?'Unequip '+a.name:'Equip '+a.name;
    const toggle=button(label(),()=>{equip(a);toggle.textContent=label();});
    controls.append(toggle);
  }
  if(p.chapterId==='final'&&roster()===7) controls.append(button('Download fictional keepsake',souvenir));
  if(fresh && !document.body.classList.contains('reduce') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    body.classList.add('celebrate');
    const skip=button('Skip animation',()=>{body.classList.remove('celebrate');skip.remove();controls.firstElementChild.focus();},'link');
    controls.append(skip);setTimeout(()=>skip.remove(),700);
  }
  content.append(controls);body.append(content);
}
function showJournal() {
  const items=[{title:intro.title,lines:intro.lines},...manifest.chapters.map(c=>{
    const r=save.recovered[c.id];
    return r?{...r.payload,date:r.recoveredAt,phase:c.phaseName}:{title:c.phaseName};
  })];
  const entries=items.map(item=>{
    if(!item.lines) {
      const row=element('div',undefined,'log-item');
      row.append(element('h3',item.title),element('p','Chapter locked','small'));return row;
    }
    const row=element('details',undefined,'log-item');
    row.append(element('summary',item.title));
    if(item.date) row.append(element('p',item.phase+' · '+new Date(item.date).toLocaleDateString(),'small'),element('p',item.journalNote));
    row.append(...item.lines.map(line=>element('p',line)));
    if(item.date) row.append(button('Replay transmission',()=>{
      achieve('archivist');write(save);renderDiscoveries();reveal(item);
    },'link'));
    return row;
  });
  show('Mission log',...entries);
}
function wardrobe() {
  const items=inventory(save);
  show('Wardrobe',element('p',items.length?'Choose one accessory per slot.':'Accessories arrive with recovered transmissions.'));
  for(const a of items) {
    const row=element('div',undefined,'demo-row');
    const selected=()=>save.equipped[a.slot]===a.id;
    const toggle=button(selected()?'Unequip':'Equip',()=>{
      equip(a);toggle.textContent=selected()?'Unequip':'Equip';toggle.setAttribute('aria-pressed',String(selected()));
    });
    toggle.setAttribute('aria-label','Equip or unequip '+a.name);
    toggle.setAttribute('aria-pressed',String(selected()));
    row.append(element('span',a.name+' · '+a.slot),toggle);body.append(row);
  }
}
function link(label,url) {
  const a=element('a',label);a.href=url;a.rel='noopener noreferrer';return a;
}
function showHelp() {
  const sections=[
    element('p','Moodle provides recovery codes through MCC training. Paste the complete, case-sensitive code into the recovery console. Codes can be used in any order. Keep codes and reveals a surprise for others.'),
    element('p','Progress belongs to this browser and site address. Export a save in Settings before changing devices or clearing browser data.'),
    element('p','An optional fictional companion to MCC training. Official training results are recorded in Moodle. Physical keepsake distribution follows the MCC attendance policy.'),
    element('p','For help, contact your Training Officer through #vii-fc-training.'),
  ];
  if(manifest.links.moodle) sections.push(link('Open Moodle',manifest.links.moodle));
  else sections.push(element('p','Open MCC training in Moodle to find the recovery activity. A direct link is awaiting approval.','small'));
  show('Recovery help',...sections);
}
function exportSave() {
  achieve('save-prepared');write(save);renderDiscoveries();
  download(JSON.stringify(save,null,2),'application/json','operation-bean-save.json');
}
async function importSave(file) {
  try {
    if(!file||file.size>25*MiB) throw new Error();
    const candidate=validateSave(JSON.parse(await file.text()),manifest);
    for(const r of Object.values(candidate.recovered)) await verifyArtwork(r.payload);
    show('Replace local progress?',element('p','This save contains '+Object.keys(candidate.recovered).length+' chapters and '+awardCount(candidate)+
      ' insignia. Importing replaces your current chapters, accessories and settings. Motion preference: '+candidate.settings.motion+'.'),
      button('Replace with this save',async event=>{
        event.currentTarget.disabled=true;
        await write(candidate);render();renderTransmission();modal.close();
      },'accent'),button('Cancel',settings));
  } catch { show('Import unavailable',element('p',"This save couldn't be opened. Your current progress is unchanged."),button('Back to Settings',settings)); }
}
function settings() {
  const motion=element('select');motion.id='motion-pref';
  for(const [value,name] of [['system','Follow device setting'],['reduce','Reduce motion']]) {
    const option=element('option',name);option.value=value;motion.append(option);
  }
  motion.value=save.settings.motion;
  motion.onchange=()=>{save.settings.motion=motion.value;document.body.classList.toggle('reduce',motion.value==='reduce');write(save);};
  const label=element('label','Motion preference');label.htmlFor=motion.id;
  const picker=element('input',undefined,'file');picker.type='file';picker.accept='.json,application/json';picker.hidden=true;
  picker.onchange=()=>{if(picker.files[0]) importSave(picker.files[0]);};
  const row=element('div',undefined,'row');row.append(label,motion);
  const actions=element('div',undefined,'row');
  actions.append(button('Export save',exportSave),button('Import save',()=>picker.click()),button('Reset progress',()=>{
    show('Reset local progress?',element('p','This removes local Operation BEAN progress on this browser. Download a save first if you want to keep it.'),
      button('Export save',exportSave),button('Confirm reset',async event=>{
        event.currentTarget.disabled=true;await writes;
        try {
          if(!store) throw new Error();
          await store.clear();storageLocked=false;warn('');
        } catch {warn('Browser storage could not be cleared. Only this session has been reset.');}
        save=emptySave(manifest);render();renderTransmission();notify('Local session reset.');modal.close();
      },'accent'),button('Cancel',settings));
  }));
  show('Settings',row,element('p','Your save stays in this browser. Exported saves include unlocked story and artwork and may spoil the story for others.'),actions,picker);
}
function reaction(kind,pool,achievement) {
  const choices=pool.filter(line=>line!==lastQuip);
  lastQuip=choices[Math.floor(Math.random()*choices.length)]||pool[0];
  const speaker=kind==='inspect'?'Observation':'BEAN';
  sceneFeedback.replaceChildren(element('strong',speaker+' '),document.createTextNode(lastQuip));
  scene.classList.remove('happy','talk','inspect','sleep');
  scene.classList.add(kind);
  clearTimeout(reactionTimer);
  reactionTimer=setTimeout(()=>{scene.classList.remove(kind);telemetry();},kind==='happy'?1300:600);
  if(achievement&&!save.achievements.includes(achievement)) {
    achieve(achievement);write(save);renderDiscoveries();
  }
}
function wake() {
  scene.classList.remove('sleep');clearTimeout(idleTimer);
  idleTimer=setTimeout(()=>scene.classList.add('sleep'),90000);
}
function demoDialog() {
  show('Demo recovery codes',element('p','Try any phase in any order. These codes unlock synthetic content in this local demo.'));
  readJson('./data/demo-codes.json',8192).then(codes=>{
    if(!modal.open||$('modal-title').textContent!=='Demo recovery codes') return;
    for(const c of manifest.chapters) {
      const fixture=codes.find(item=>item.id===c.id);
      if(!fixture) continue;
      const row=element('div',undefined,'demo-row');
      row.append(element('span',c.phaseName),button('Use code',()=>{
        code.value=fixture.code;focusReturn=code;modal.close();code.focus();
      }));body.append(row);
    }
  }).catch(()=>body.append(element('p','Demo codes are temporarily unavailable.')));
}
const errors={
  blank:'Paste the recovery code shown in Moodle.',
  format:"That doesn't look like a recovery code. Copy the full code from Moodle.",
  rejected:'Signal rejected. Check the code and try again.',
  unreleased:"That transmission hasn't been released here yet. Check the latest MCC training announcement.",
  network:"BEAN can't receive the transmission right now. Please try again later.",
  corrupt:'Transmission could not be verified. Please report this to the Training Team.',
  unsupported:'Code recovery requires a modern browser and HTTPS (or localhost during development).'
};
async function submit(event) {
  event.preventDefault();
  if(busy||!manifest) return;
  busy=true;unlock.disabled=true;
  try {
    if(!code.value.trim()) throw new Error('blank');
    const {id,key}=parseCode(code.value);
    const chapter=manifest.chapters.find(c=>c.id===id);
    if(!chapter.released) throw new Error('unreleased');
    if(!globalThis.crypto?.subtle) throw new Error('unsupported');
    notify('Signal found… Restoring '+chapter.systemLabel.toLowerCase()+'…');
    let envelope;
    try {envelope=await readJson(chapter.bundlePath,4.5*MiB);}
    catch {throw new Error('network');}
    const payload=await decrypt(envelope,manifest.campaignId,chapter,key);
    try {
      if(chapter.awardSlot==='none'&&payload.award) throw new Error();
      await verifyArtwork(payload);
    } catch {throw new Error('corrupt');}
    code.value='';
    const existing=save.recovered[id]?.payload;
    if(existing && existing.contentVersion>=payload.contentVersion) {
      notify('Already recovered. You can replay this transmission.');reveal(existing);
    } else if(existing) {
      notify('An updated transmission is available.');
      show('Replace recovered transmission?',element('p','Keep your saved version or replace it with version '+payload.contentVersion+'.'),
        button('Install update',async event=>{event.currentTarget.disabled=true;await finish(payload);},'accent'),
        button('Keep saved version',()=>reveal(existing)));
    } else await finish(payload);
  } catch(error) {
    notify(errors[error.message]||errors.network,true);code.focus();
  } finally {busy=false;unlock.disabled=false;}
}
async function finish(payload) {
  await write(recover(save,payload));
  render();renderTransmission();
  const index=manifest.chapters.findIndex(c=>c.id===payload.chapterId);
  const earlierMissing=manifest.chapters.slice(0,index).some(c=>!save.recovered[c.id]);
  notify(earlierMissing?"Chapter recovered. You can fill in earlier chapters whenever you're ready.":payload.revealLine);
  reveal(payload,true);
}
$('recovery-form').addEventListener('submit',submit);
async function start() {
  try {manifest=validateManifest(await readJson('./data/manifest.json',32768));}
  catch {message.textContent="The recovery console couldn't load. Refresh the page to retry.";return;}
  save=emptySave(manifest);
  try {
    store=await openStore(manifest);
    const stored=await store.load();
    if(stored!==undefined) {
      try {
        validateSave(stored,manifest);
        for(const r of Object.values(stored.recovered)) await verifyArtwork(r.payload);
        save=stored;
      } catch {
        storageLocked=true;
        warn('Your saved progress could not be opened and has been preserved. Export new session progress or use Settings to reset browser storage.');
      }
    }
  } catch {warn('Browser storage is unavailable. Progress lasts for this session. You can export a save in Settings.');}
  $('demo').hidden=manifest.mode!=='demo';$('demo-codes').hidden=manifest.mode!=='demo';
  $('demo-codes').onclick=demoDialog;
  for(const [name,url] of Object.entries(manifest.links)) if(url) $('official-links').append(link(name==='moodle'?'Moodle':'MCC training Wiki',url));
  $('help').onclick=showHelp;$('settings').onclick=settings;$('wardrobe').onclick=wardrobe;
  $('journal').onclick=$('journal-top').onclick=showJournal;
  $('contact').onclick=()=>{
    save.introSeen=true;write(save);
    render();scene.classList.add('talk');
    show(intro.title,element('p',intro.header,'label'),...intro.lines.map(line=>element('p',line)),
      element('p','Your first recovery code is released through MCC training. You can explore while you wait.'),
      button('Continue',()=>modal.close(),'accent'));
  };
  $('talk').onclick=()=>reaction('talk',latest()?.dialogue.length?latest().dialogue:talkLines,'first-hello');
  $('pet').onclick=$('pet-target').onclick=()=>{
    if(performance.now()-petTime<1500&&petTime) return;
    petTime=performance.now();reaction('happy',petLines,'bean-friend');telemetry(true);
  };
  $('rock').onclick=$('rock-target').onclick=()=>reaction('inspect',named()?rockLines:['A very promising rock.'],named()?'rock-consultant':null);
  document.addEventListener('pointerdown',wake);
  document.addEventListener('keydown',wake);
  document.addEventListener('visibilitychange',()=>document.body.classList.toggle('paused',document.hidden));
  wake();render();renderTransmission();unlock.disabled=false;
}
start();
