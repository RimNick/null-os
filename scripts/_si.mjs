import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
for (const [W,H] of [[1440,900],[3440,1400]]){
const p=await b.newPage();const errors=[];p.on('pageerror',e=>errors.push(String(e)));
await p.evaluateOnNewDocument(()=>{Object.defineProperty(screen,'width',{get:()=>4000});Object.defineProperty(screen,'height',{get:()=>2000});});
await p.setViewport({width:W,height:H});await p.goto('http://localhost:4180/');
await p.evaluate(()=>localStorage.clear());await p.reload();await new Promise(r=>setTimeout(r,6000));
await p.screenshot({path:`/tmp/ds/si-${W}.png`});console.log(W,errors);await p.close();}
await b.close();
