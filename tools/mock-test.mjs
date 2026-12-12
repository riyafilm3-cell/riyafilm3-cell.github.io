import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const port=9860+Math.floor(Math.random()*60);
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'mock-'));
const chrome=spawn(CHROME,['--headless=new','--disable-gpu','--no-first-run',`--user-data-dir=${profile}`,`--remote-debugging-port=${port}`,'about:blank'],{stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let wsUrl;
for(let i=0;i<60;i++){try{const r=await fetch(`http://127.0.0.1:${port}/json/list`);const t=(await r.json()).find(x=>x.type==='page');if(t){wsUrl=t.webSocketDebuggerUrl;break;}}catch{}await wait(200);}
const ws=new WebSocket(wsUrl);await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
let id=0;const pend=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}};
const cmd=(method,params={})=>new Promise((res,rej)=>{const mid=++id;pend.set(mid,m=>m.error?rej(new Error(JSON.stringify(m.error))):res(m.result));ws.send(JSON.stringify({id:mid,method,params}));});
await cmd('Page.enable');
await cmd('Page.navigate',{url:'http://localhost:4173/'});
await wait(2500);
const r=await cmd('Runtime.evaluate',{expression:`(async()=>{
  const a = await (await fetch('/otp/send',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).json();
  const b = await new Promise(resolve => {
    if (!window.jQuery) return resolve('no jquery');
    jQuery.ajax({url:'/login',type:'POST',data:new FormData(),processData:false,contentType:false,
      success: t => resolve('ajax:' + t), error: () => resolve('ajax-error')});
  });
  return JSON.stringify({otp:a, login:b, auth:localStorage.getItem('clone_auth')});
})()`,awaitPromise:true,returnByValue:true});
console.log(r.result.value);
ws.close();chrome.kill('SIGKILL');await fs.rm(profile,{recursive:true,force:true}).catch(()=>{});process.exit(0);
