import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const root=resolve(process.argv[2]||'dist-demo');
const port=Number(process.env.BEAN_PORT||4173);
const base='/operation-bean/';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml'};
createServer(async(req,res)=>{
  try {
    const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(path==='/'||path===base.slice(0,-1)) {res.writeHead(302,{Location:base}).end();return;}
    if(!['GET','HEAD'].includes(req.method)||!path.startsWith(base)) throw new Error();
    const file=resolve(root,path.slice(base.length)||'index.html');
    if(!file.startsWith(root+sep)||!types[extname(file)]||!(await stat(file)).isFile()) throw new Error();
    const body=await readFile(file);
    res.writeHead(200,{'Content-Type':types[extname(file)],'Content-Length':body.length,'X-Content-Type-Options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:body);
  } catch {res.writeHead(404).end('Not found');}
}).listen(port,'127.0.0.1',()=>console.log('Operation BEAN at http://127.0.0.1:'+port+base));
