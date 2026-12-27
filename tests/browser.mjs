import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const candidates=[process.env.BEAN_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium','/usr/bin/google-chrome'];
const executable=candidates.find(path=>path&&existsSync(path));
if(!executable) throw new Error('Set BEAN_BROWSER to a Chromium browser executable.');
const profile=await mkdtemp(join(tmpdir(),'bean-browser-'));
const server=spawn(process.execPath,['tools/serve.mjs','dist-demo'],{env:{...process.env,BEAN_PORT:'4176'},stdio:'inherit'});
const browser=spawn(executable,['--headless=new','--disable-gpu','--disable-extensions','--no-first-run',
  '--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
let ws;
async function until(fn,label) {
  for(let attempt=0;attempt<120;attempt++) {
    try {const value=await fn();if(value) return value;} catch { /* Wait for preview or DOM state. */ }
    await delay(100);
  }
  throw new Error('Timed out: '+label);
}
try {
  const port=await until(async()=>(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0],'browser starting');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(pages.find(page=>page.type==='page').webSocketDebuggerUrl);
  const pending=new Map(), failures=[], requests=[];
  let sequence=0;
  ws.addEventListener('message',event=>{
    const value=JSON.parse(event.data);
    if(value.id&&pending.has(value.id)) {
      const {resolve,reject}=pending.get(value.id);pending.delete(value.id);
      if(value.error) reject(new Error(value.error.message)); else resolve(value.result);
    }
    if(value.method==='Runtime.exceptionThrown') failures.push(value.params.exceptionDetails.text);
    if(value.method==='Network.requestWillBeSent') requests.push(value.params.request.url);
  });
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  function send(method,params={}) {
    return new Promise((resolve,reject)=>{
      const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));
    });
  }
  async function evaluate(expression) {
    const answer=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description||'Browser evaluation failed');
    return answer.result.value;
  }
  const url='http://127.0.0.1:4176/operation-bean/';
  await until(async()=>(await fetch(url)).ok,'preview starting');
  await send('Runtime.enable');await send('Page.enable');await send('Network.enable');
  async function size(width,height) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  }
  await size(1440,1000);await send('Page.navigate',{url});
  const ready=()=>until(()=>evaluate('document.querySelector("#unlock")?.disabled === false'),'console ready');
  await ready();
  assert.equal(await evaluate('document.querySelector("#count").textContent'),'0 / 7');
  assert.equal(await evaluate('document.querySelectorAll(".card").length'),7);
  assert.equal(requests.filter(url=>url.includes('/bundles/')).length,0);
  await mkdir('review',{recursive:true});
  async function screenshot(name) {
    const shot=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(resolve('review',name+'.png'),Buffer.from(shot.data,'base64'));
  }
  await screenshot('desktop');
  for(const width of [320,390,768,1024,1280,1920]) {
    await size(width,950);
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'),'no overflow at '+width);
    if(width===390) await screenshot('mobile');
  }
  await size(1280,1000);
  const demo=JSON.parse(await readFile('dist-demo/data/demo-codes.json','utf8'));
  const click=id=>evaluate('document.getElementById('+JSON.stringify(id)+').click()');
  async function submit(value) {
    await evaluate('document.getElementById("code").value='+JSON.stringify(value)+';document.getElementById("recovery-form").requestSubmit();true');
    await ready();
  }
  await submit('invalid');
  assert.match(await evaluate('document.querySelector("#status").textContent'),/look like/);
  await submit(demo[0].code.slice(0,-43)+'A'.repeat(43));
  assert.match(await evaluate('document.querySelector("#status").textContent'),/Signal rejected/);
  await submit(demo[6].code);
  assert.equal(await evaluate('document.querySelector("#count").textContent'),'1 / 7');
  assert.equal(await evaluate('document.querySelector("#scene").classList.contains("home")'),true);
  assert.equal(await evaluate('document.querySelector("#modal").open'),true);
  assert.ok(await evaluate('document.querySelector(".reveal-art").complete'));
  await screenshot('final-reveal');
  await click('close');
  await submit(demo[6].code);
  assert.match(await evaluate('document.querySelector("#status").textContent'),/Already recovered/);
  await click('close');
  for(const c of demo.slice(0,6)) {await submit(c.code);await click('close');}
  assert.equal(await evaluate('document.querySelector("#count").textContent'),'7 / 7');
  assert.match(await evaluate('document.querySelector("#insignia-count").textContent'),/^6 /);
  await click('wardrobe');
  await evaluate('document.querySelector(".demo-row button").click()');
  await click('close');
  await send('Page.reload');await ready();
  assert.equal(await evaluate('document.querySelector("#count").textContent'),'7 / 7');
  assert.equal(await evaluate('document.querySelectorAll("[data-item]").length'),1);
  const snapshot = await evaluate(`new Promise((resolve,reject)=>{
    const db=indexedDB.open('operation-bean-asvii-operation-bean-demo-demo-v1',1);
    db.onerror=reject;db.onsuccess=()=>{
      const store=db.result.transaction('progress').objectStore('progress');
      const request=store.get('save');request.onerror=reject;
      request.onsuccess=()=>{resolve(request.result);db.result.close();};
    };
  })`);
  assert.equal(Object.keys(snapshot.recovered).length,7);
  assert.ok(demo.every(item=>!JSON.stringify(snapshot).includes(item.code)));
  async function chooseSave(data) {
    await evaluate(`(()=>{
      const input=document.querySelector('#modal input[type=file]');
      const transfer=new DataTransfer();
      transfer.items.add(new File([JSON.stringify(${JSON.stringify(data)})],'test-save.json',{type:'application/json'}));
      input.files=transfer.files;input.dispatchEvent(new Event('change'));
    })()`);
  }
  await click('settings');
  await chooseSave({...snapshot,schemaVersion:9});
  await until(()=>evaluate('document.querySelector("#modal-title").textContent==="Import unavailable"'),'invalid save rejection');
  assert.equal(await evaluate('document.querySelector("#count").textContent'),'7 / 7');
  await click('close');
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".robot")).animationName'),'none');
  await click('settings');
  await evaluate('[...document.querySelectorAll("#modal button")].find(b=>b.textContent==="Reset progress").click()');
  await evaluate('[...document.querySelectorAll("#modal button")].find(b=>b.textContent==="Cancel").click()');
  assert.equal(await evaluate('document.querySelector("#count").textContent'),'7 / 7');
  await evaluate('[...document.querySelectorAll("#modal button")].find(b=>b.textContent==="Reset progress").click()');
  await evaluate('[...document.querySelectorAll("#modal button")].find(b=>b.textContent==="Confirm reset").click()');
  await until(()=>evaluate('document.querySelector("#count").textContent==="0 / 7"'),'reset');
  await click('settings');
  await chooseSave(snapshot);
  await until(()=>evaluate('document.querySelector("#modal-title").textContent==="Replace local progress?"'),'import preview');
  assert.equal(await evaluate('document.querySelector("#count").textContent'),'0 / 7');
  await evaluate('[...document.querySelectorAll("#modal button")].find(b=>b.textContent==="Replace with this save").click()');
  await until(()=>evaluate('document.querySelector("#count").textContent==="7 / 7"'),'import restore');
  assert.ok(requests.every(value=>value.startsWith(url)||value.startsWith('blob:')||value.startsWith('data:')));
  assert.deepEqual(failures,[]);
  console.log('Browser smoke passed: 6 widths, final-first, all seven, bad/duplicate codes, wardrobe, reload, reduced motion and confirmed reset.');
} finally {
  ws?.close();browser.kill();server.kill();
  await delay(500);
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
}
