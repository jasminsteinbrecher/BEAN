export const campaign = 'asvii-operation-bean';
export const ids = ['fundamentals','yamcs','comms','role','science','review','final'];
export const slots = ['head','hand','neck','chest'];
export const upgrades = ['computer','telemetry','comms','operations','science','navigation','home'];
export const accessories = [
  ['checklist','Checklist','hand'], ['tablet','Telemetry tablet','hand'],
  ['headset','Headset','head'], ['snack-cap','Snack cap','head'],
  ['goggles','Lab goggles','head'], ['scarf','Travel scarf','neck'], ['home-star','Star charm','chest']
];
export const discoveries = {
  'first-hello':'Signal Acquired','bean-friend':'Bean Friend','rock-consultant':'Geological Consultant',
  wardrobe:'Uniform Inspection',archivist:'Archivist','save-prepared':'Prepared for Launch','full-story':'The Long Way Home'
};
export const MiB = 1024 ** 2;
export const fields = (value, names) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value,name));
const text = (value, max = 160) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const version = value => Number.isSafeInteger(value) && value > 0;
const lines = (value, max) => Array.isArray(value) && value.length <= max && value.every(line => text(line,800));
const bad = () => { throw new Error('invalid'); };
export const bundlePath = (id, version) => './data/bundles/' + id + '-v' + version + '.json';
export function validateManifest(m) {
  if (!fields(m,['schemaVersion','campaignId','mode','manifestVersion','links','chapters']) || m.schemaVersion !== 1 ||
      !['demo','production'].includes(m.mode) || m.campaignId !== campaign + (m.mode === 'demo' ? '-demo' : '') ||
      !version(m.manifestVersion) || !fields(m.links,['moodle','wiki']) || !Array.isArray(m.chapters) || m.chapters.length !== ids.length) bad();
  for (const link of Object.values(m.links)) {
    if (link === null) continue;
    if (!text(link,2048) || !link.startsWith('https://')) bad();
    const url = new URL(link);
    if (url.protocol !== 'https:' || url.username || url.password) bad();
  }
  m.chapters.forEach((c,i) => {
    if (!fields(c,['id','order','phaseName','systemLabel','awardSlot','released','contentVersion','bundlePath']) ||
        c.id !== ids[i] || c.order !== i + 1 || !text(c.phaseName) || !text(c.systemLabel) ||
        !['planned','none','undisclosed'].includes(c.awardSlot) || typeof c.released !== 'boolean') bad();
    if (c.released ? !version(c.contentVersion) || c.bundlePath !== bundlePath(c.id,c.contentVersion) :
      c.contentVersion !== null || c.bundlePath !== null) bad();
  });
  return m;
}
export function encode(bytes, url = false) {
  const chunks = [];
  for (let i=0;i<bytes.length;i+=16384) chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
  const base64 = btoa(chunks.join(''));
  return url ? base64.replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'') : base64;
}
export function decode(value, url = false) {
  if (typeof value !== 'string' || !(url ? /^[A-Za-z0-9_-]+$/ : /^[A-Za-z0-9+/]+={0,2}$/).test(value)) bad();
  const bytes = Uint8Array.from(atob(url ? value.replaceAll('-','+').replaceAll('_','/') : value), c => c.charCodeAt(0));
  if (encode(bytes,url) !== value) bad();
  return bytes;
}
export function imageBytes(image) {
  if (!fields(image,['mime','base64']) || !['image/png','image/webp'].includes(image.mime) || !text(image.base64,2*MiB)) bad();
  const bytes = decode(image.base64);
  if (bytes.length > 1.5*MiB) bad();
  const chars = (offset,n) => String.fromCharCode(...bytes.slice(offset,offset+n));
  const view = new DataView(bytes.buffer);
  let width, height;
  if (image.mime === 'image/png') {
    if (bytes.length < 45 || chars(0,8) !== '\x89PNG\r\n\x1a\n' || view.getUint32(8) !== 13 ||
        chars(12,4) !== 'IHDR' || chars(bytes.length-8,4) !== 'IEND') bad();
    width = view.getUint32(16); height = view.getUint32(20);
  } else {
    if (bytes.length < 30 || chars(0,4) !== 'RIFF' || view.getUint32(4,true) !== bytes.length-8 || chars(8,4) !== 'WEBP') bad();
    const type = chars(12,4);
    if (type === 'VP8X' && !(bytes[20] & 2)) {
      width = 1 + bytes[24] + 256*bytes[25] + 65536*bytes[26];
      height = 1 + bytes[27] + 256*bytes[28] + 65536*bytes[29];
    } else if (type === 'VP8L' && bytes[20] === 47) {
      const bits = view.getUint32(21,true);
      width = (bits & 16383)+1; height = ((bits >> 14)&16383)+1;
    } else if (type === 'VP8 ' && chars(23,3) === '\x9d\x01\x2a') {
      width = view.getUint16(26,true)&16383; height = view.getUint16(28,true)&16383;
    }
  }
  if (!(width > 0 && height > 0 && width <= 2048 && height <= 2048)) bad();
  return {bytes,width,height};
}
export function validatePayload(p, campaignId, id, expectedVersion = p?.contentVersion) {
  const i = ids.indexOf(id);
  if (i < 0 || !fields(p,['schemaVersion','campaignId','chapterId','contentVersion','title','header','lines',
      'revealLine','journalNote','dialogue','award','accessory','upgradeId']) || p.schemaVersion !== 1 ||
      p.campaignId !== campaignId || p.chapterId !== id || !version(p.contentVersion) || p.contentVersion !== expectedVersion ||
      !text(p.title) || !text(p.header) || !lines(p.lines,25) || !p.lines.length ||
      !text(p.revealLine,800) || !text(p.journalNote,800) || !lines(p.dialogue,20) ||
      p.upgradeId !== upgrades[i] || new TextEncoder().encode(JSON.stringify(p)).length > 3*MiB) bad();
  if (p.accessory !== null) {
    const [accessoryId,,slot] = accessories[i];
    if (!fields(p.accessory,['id','name','slot']) || p.accessory.id !== accessoryId || p.accessory.slot !== slot || !text(p.accessory.name)) bad();
  }
  const a = p.award;
  if (a !== null) {
    if (!fields(a,['kind','title','caption','designer','designStatement','alt','downloadAllowed','image']) ||
      a.kind !== (id === 'final' ? 'mission-keepsake' : 'phase-insignia') ||
      !text(a.title) || !text(a.caption,800) || !text(a.alt) ||
      (a.designer !== null && !text(a.designer)) || (a.designStatement !== null && !text(a.designStatement,1500)) ||
      typeof a.downloadAllowed !== 'boolean') bad();
    imageBytes(a.image);
  }
  return p;
}
export async function verifyArtwork(payload) {
  if (!payload.award) return;
  const {image} = payload.award;
  const {bytes,width,height} = imageBytes(image);
  const bitmap = await createImageBitmap(new Blob([bytes],{type:image.mime}));
  const matches = bitmap.width === width && bitmap.height === height;
  bitmap.close();
  if (!matches) bad();
}
export const emptySave = m => ({
  schemaVersion:1,campaignId:m.campaignId,mode:m.mode,recovered:{},lastRecoveredId:null,
  equipped:Object.fromEntries(slots.map(slot => [slot,null])),achievements:[],settings:{motion:'system',audio:false},introSeen:false
});
export const inventory = s => Object.values(s.recovered).map(r => r.payload.accessory).filter(Boolean);
export const awardCount = s => Object.values(s.recovered).filter(r => r.payload.award).length;
export function validateSave(s,m) {
  if (!fields(s,Object.keys(emptySave(m))) || s.schemaVersion !== 1 || s.mode !== m.mode || s.campaignId !== m.campaignId ||
      typeof s.introSeen !== 'boolean' || !s.recovered || typeof s.recovered !== 'object' || Array.isArray(s.recovered) ||
      !fields(s.equipped,slots) || !fields(s.settings,['motion','audio']) || !['system','reduce'].includes(s.settings.motion) ||
      s.settings.audio !== false || !Array.isArray(s.achievements) ||
      s.achievements.length > Object.keys(discoveries).length ||
      !s.achievements.every(id => typeof id === 'string' && Object.hasOwn(discoveries,id)) ||
      new Set(s.achievements).size !== s.achievements.length) bad();
  for (const [id,r] of Object.entries(s.recovered)) {
    if (!fields(r,['recoveredAt','payload']) || typeof r.recoveredAt !== 'string' ||
      new Date(r.recoveredAt).toISOString() !== r.recoveredAt) bad();
    validatePayload(r.payload,m.campaignId,id);
  }
  if (Object.keys(s.recovered).length ? !Object.hasOwn(s.recovered,s.lastRecoveredId) : s.lastRecoveredId !== null) bad();
  for (const [slot,id] of Object.entries(s.equipped)) {
    if (id !== null && !inventory(s).some(a => a.id === id && a.slot === slot)) bad();
  }
  return s;
}
export function recover(save,payload,date = new Date().toISOString()) {
  const id = payload.chapterId;
  if (save.recovered[id]?.payload.contentVersion >= payload.contentVersion) return save;
  const next = structuredClone(save);
  next.recovered[id] = {recoveredAt:date,payload};
  next.lastRecoveredId = id;
  next.introSeen = true;
  if (next.equipped) {
    for (const slot of slots) if (!inventory(next).some(a => a.slot === slot && a.id === next.equipped[slot])) next.equipped[slot] = null;
  }
  if (Object.keys(next.recovered).length === ids.length && !next.achievements.includes('full-story')) next.achievements.push('full-story');
  return next;
}
