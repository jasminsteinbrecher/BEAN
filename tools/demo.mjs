import {createHash,randomBytes} from 'node:crypto';
import {deflateSync,crc32} from 'node:zlib';
import {accessories,upgrades,encode} from '../src/contracts.js';
import {seal} from '../src/crypto.js';

const stories = [
  ['The Wobbly Drawer','The computer booted on the third try. Its first recommendation was a smaller drawer.','I have classified the wobble as a feature.'],
  ['The Suspiciously Round Reading','A sensor returned a perfect circle. I put it in a folder named Very Good Shapes.','The circle is still suspiciously round.'],
  ['Postcard to a Crater','The radio picked up our own postcard request. I have decided to send ourselves a reply.','Our pen pal has excellent reception.'],
  ['A Shelf of One’s Own','I organised the tools by the noises they make when I drop them. The quietest shelf is doing very well.','Gravity remains a team player.'],
  ['The Dust Catalogue','I sorted three grains of dust. One has been promoted to Assistant Grain.','My assistant is taking a very small break.'],
  ['Some Assembly Required','I folded the map until the outpost was beside the landing bay. The navigational computer suggests unfolding it.','I am now navigating with the map fully unfolded.'],
  ['The Light in the Window','From the return bay, every window looks like a little beacon. Thank you for keeping yours on, Mission Control.','I saved a quiet moment for both of us.']
];
function chunk(type,data) {
  const body = Buffer.concat([Buffer.from(type),data]);
  const result = Buffer.alloc(body.length+8);
  result.writeUInt32BE(data.length);
  body.copy(result,4);
  result.writeUInt32BE(crc32(body),result.length-4);
  return result;
}
function badge(index) {
  const palette = [[238,177,106],[135,205,216],[218,161,188],[166,196,139],[177,170,231],[242,201,138],[238,177,106]];
  const size=192, data=Buffer.alloc(size*(size*4+1)), header=Buffer.alloc(13);
  header.writeUInt32BE(size,0); header.writeUInt32BE(size,4); header[8]=8; header[9]=6;
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const dx=x-95.5,dy=y-95.5,r=Math.hypot(dx,dy),theta=Math.atan2(dy,dx);
    if(r>87) continue;
    const colour = r>80 || (r>72 && r<74) ? palette[index] :
      r<26+13*Math.cos((index+3)*theta) || (r>53 && r<56 && Math.cos(10*theta)>.27) ? [245,234,203] : [37+Math.round(y/22),56+Math.round(y/20),76+Math.round(y/16)];
    data.set([...colour,255],y*(size*4+1)+1+x*4);
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(data)),chunk('IEND',Buffer.alloc(0))]);
}
export function sample(index,campaignId,id) {
  const [title,line,quip] = stories[index];
  const [accessoryId,name,slot] = accessories[index];
  return {schemaVersion:1,campaignId,chapterId:id,contentVersion:1,title,header:'SYNTHETIC RECOVERY LOG / '+(index+1),
    lines:[line],revealLine:index===6?'Return clearance received.':'Outpost system restored.',
    journalNote:line,dialogue:[quip,'Good to hear from you, Mission Control.'],
    accessory:{id:accessoryId,name,slot},upgradeId:upgrades[index],
    award:index===5?null:{kind:index===6?'mission-keepsake':'phase-insignia',title:'Demo medallion '+(index+1),
      caption:'DEMO / NOT OFFICIAL · Original synthetic artwork.',designer:null,designStatement:null,
      alt:'Circular sample medallion with a geometric star and coloured rim',downloadAllowed:false,
      image:{mime:'image/png',base64:badge(index).toString('base64')}}};
}
export async function makeDemo(manifest,write) {
  manifest.mode='demo';
  manifest.campaignId+='-demo';
  const codes=[];
  for(const [index,c] of manifest.chapters.entries()) {
    const key=createHash('sha256').update('Operation BEAN public demo fixture '+c.id).digest();
    c.released=true; c.contentVersion=1; c.bundlePath='./data/bundles/'+c.id+'-v1.json';
    if(index===5) c.awardSlot='none';
    await write(c.bundlePath,await seal(sample(index,manifest.campaignId,c.id),key,randomBytes(12)));
    codes.push({id:c.id,code:'BEAN1.'+c.id.toUpperCase()+'.'+encode(key,true)});
  }
  await write('./data/demo-codes.json',codes);
}
