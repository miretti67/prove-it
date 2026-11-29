const pp=require(process.env.PUPPETEER_PATH||'puppeteer-core');const path=require('path');
const dirs=(process.argv[2]||'a,b,c').split(',');const root=__dirname;
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--allow-file-access-from-files']});
const p=await b.newPage();await p.setViewport({width:430,height:932,deviceScaleFactor:1,isMobile:true,hasTouch:true});
for(const d of dirs)for(const s of ['start','door','typed']){if(!require('fs').existsSync(path.join(root,d,s+'.html')))continue;await p.goto('file://'+path.join(root,d,s+'.html'));await new Promise(r=>setTimeout(r,1800));
const out=path.join(root,'shots',`${d}-${s}.png`);await p.screenshot({path:out});console.log(out);}
await b.close();})();
