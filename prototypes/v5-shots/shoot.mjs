import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=createRequire(require.resolve('@playwright/test'))('playwright');
const path=name=>fileURLToPath(new URL(name,import.meta.url));
const base=new URL('../v5-marginnote-delight/index.html',import.meta.url).href;
const browser=await chromium.launch({headless:true});
let capturing=false;
const failures=[],errors=[],outside=[];
const state=p=>p.evaluate(()=>window.__v5.state());
const settle=async p=>{await p.waitForTimeout(35);await p.evaluate(()=>window.__v5.settle())};
async function page(hash,width=1440,height=900,mobile=false){
 const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:capturing?2:1,isMobile:mobile,hasTouch:mobile,locale:'en-US',timezoneId:'Asia/Shanghai'});
 p.setDefaultTimeout(3500);
 p.on('pageerror',e=>{console.error(hash,e);errors.push(e.message)});
 p.on('console',m=>{if(m.type()==='error'){console.error(m.text());errors.push(m.text())}});
 p.on('request',r=>{if(!/^(file:|data:|about:|blob:)/.test(r.url()))outside.push(r.url())});
 if(hash){await p.goto(base+'#'+hash);await settle(p)}
 return p
}
async function pt(p,sel,fx=.5,fy=.5){
 const r=await p.locator(sel).first().boundingBox();assert(r,sel);
 return [r.x+r.width*fx,r.y+r.height*fy]
}
async function drag(p,start,end,drop=true){
 await p.mouse.move(...start);await p.mouse.down();
 await p.mouse.move(...end,{steps:16});if(drop)await p.mouse.up()
}
async function shots(){
 capturing=true;
 for(const [name,hash] of [['1-bookshelf','shelf'],['2-study-studio','studio?view=map&select=2'],['2b-study-outline','studio?view=outline'],['3-review-sanctuary','review?peek=1'],['3b-review-done','review?done=1']]){
  const p=await page(hash);
  if(name.startsWith('2b')){
   const start=await pt(p,'#node-13',.8),end=await pt(p,'#node-7',.74,.09);
   await drag(p,start,end,false);await p.waitForTimeout(300);
   assert(await p.locator('#insert').count(),'outline insertion indicator');
  }
  const file=name+'.png';await p.screenshot({path:path(file)});console.log('PNG',file,(await stat(path(file))).size);
  await p.close()
 }
 const phones=[];
 for(const hash of ['m-shelf','m-studio?view=map','m-outline','m-review?reveal=1']){
  const p=await page(hash,390,844,true);
  phones.push((await p.screenshot()).toString('base64'));await p.close()
 }
 const p=await page('',1780,956);
 await p.setContent(`<style>*{margin:0}body{background:#e4dac7;height:100vh;display:flex;gap:32px;align-items:center;justify-content:center}img{width:390px;height:844px;border:6px solid #302d28;border-radius:38px;box-shadow:0 2px 2px #fff8,inset 0 0 0 2px #000,0 10px 25px #4c331c30,0 18px 38px #42291315}</style>${phones.map(png=>`<img src="data:image/png;base64,${png}">`).join('')}`);
 await p.screenshot({path:path('4-mobile.png')});console.log('PNG 4-mobile.png',(await stat(path('4-mobile.png'))).size);
 await p.close();capturing=false
}
async function test(name,fn){
 try{await fn();console.log('PASS',name)}
 catch(e){console.error('FAIL',name,e);failures.push(name)}
}
async function tests(){
 const act=a=>'[data-act="'+a+'"]';
 const item=(a,v)=>act(a)+'[data-value="'+v+'"]';
 const nodes=async p=>(await state(p)).boards[0].nodes;
 const byId=async(p,id)=>(await nodes(p)).find(n=>n.id===id);
 const duration=(p,n)=>p.evaluate(n=>window.__v5.animations().some(a=>a.duration===n),n);
 const check=async(name,hash,fn,mobile=false)=>{
  if(process.env.ONLY&&!name.includes(process.env.ONLY))return;
  await test(name,async()=>{
   const p=mobile?await page(hash,390,844,true):await page(hash);
   try{await fn(p)}finally{await p.close()}
  })
 };
 await check('drag article into notebook, count +1, undo, picker and fan','shelf',async p=>{
  const read=()=>p.locator('[data-book="0"] .art-count').textContent();
  assert.equal(await read(),'3');
  await drag(p,await pt(p,'[data-story="1"]'),await pt(p,'[data-book="0"]'),false);
  assert.equal(await p.locator('.book.accept').count(),1);
  await p.mouse.up();assert.equal(await read(),'4');
  assert.match(await p.locator('[data-book="0"] .slip').last().textContent(),/Mathematics/);
  await p.click(act('undo'));assert.equal(await read(),'3');
  await p.click(item('folder',1));await p.click(item('collect',0));assert.equal(await read(),'4');
  await p.click('[data-book="0"]');assert.equal((await state(p)).room,'studio');assert(await duration(p,640));
  await settle(p);assert.equal(await p.locator('.tab').count(),4)
 });
 await check('split clamps, snaps, persists and eases back to 50%','studio',async p=>{
  for(const [x,expect] of [[1400,72],[32,28],[730,50],[950,66]]){
   await drag(p,await pt(p,'#gutter'),[x,440]);
   assert.equal(Math.round((await state(p)).split),expect)
  }
  await p.reload();await settle(p);
  assert.equal(Math.round((await state(p)).split),66);
  await p.dblclick('#gutter');assert.equal((await state(p)).split,50);assert(await duration(p,420));
  await settle(p);assert.equal((await p.locator('#reader').boundingBox()).width,720)
 });
 await check('outline Tab and Shift+Tab, shared map, FLIP and sibling order','studio?view=outline',async p=>{
  await p.focus('#node-6');await p.keyboard.press('Tab');
  assert.equal((await byId(p,6)).parent,5);assert(await duration(p,420));
  await p.click(item('view','map'));await settle(p);
  assert.equal((await state(p)).view,'map');
  assert((await pt(p,'#node-6'))[0]>(await pt(p,'#node-5'))[0]);
  await p.click(item('view','outline'));await settle(p);
  await p.focus('#node-6');await p.keyboard.press('Shift+Tab');assert.equal((await byId(p,6)).parent,4);
  await p.keyboard.press('Alt+ArrowUp');assert.deepEqual((await nodes(p)).filter(n=>n.parent===4).map(n=>n.id),[6,5]);
  await p.keyboard.press('Control+Enter');await p.fill('#pop input','Causal trace');await p.keyboard.press('Enter');
  assert((await nodes(p)).some(n=>n.parent===6&&n.title==='Causal trace'))
 });
 await check('outline real three-zone drag and no cycles','studio?view=outline',async p=>{
  for(const [target,frac,expected] of [[7,.1,2],[7,.9,2],[7,.5,7]]){
   await drag(p,await pt(p,'#node-13',.5),await pt(p,'#node-'+target,.5,frac),false);
   assert.equal(await p.locator(frac===.5?'.nest':'#insert').count(),1);
   await p.mouse.up();await settle(p);assert.equal((await byId(p,13)).parent,expected)
  }
  assert.equal(await p.evaluate(()=>window.__v5.move(2,13)),false)
 });
 await check('merge preserves both source dots and reverse links','studio?view=map&select=2',async p=>{
  await p.click('#batch '+act('merge'));await settle(p);
  const origin='#node-5 '+act('origin');
  assert.equal(await p.locator(origin).count(),2);
  assert.deepEqual((await byId(p,5)).keys,['2:2','0:11']);
  await p.locator(origin).first().click();assert.equal((await state(p)).boards[0].active,2);
  await p.waitForTimeout(640);await p.click('[data-key="2:2"]');
  assert.equal((await state(p)).boards[0].mount,5);
  await p.click(act('undo'));assert(await byId(p,6))
 });
 await check('mounted excerpt sweep, flight, connector draw and review badge','studio',async p=>{
  await p.click('[data-key="0:2"]');await p.click(act('excerpt'));
  const added=(await nodes(p)).find(n=>n.keys.includes('0:2'));assert.equal(added.parent,3);
  assert(await p.locator('[data-key="0:2"].sweep').count());
  await p.waitForSelector('.flight');
  const mask='[data-edge="'+added.id+'"].inking';
  await p.waitForSelector(mask,{state:'attached'});
  assert.equal(await p.locator(mask).evaluate(e=>getComputedStyle(e).animationName),'draw');
  assert(await p.isVisible('path[mask="url(#ink-'+added.id+')"]'));
  await p.click('[data-key="0:1"]');await p.click('#pop '+act('card'));await p.waitForSelector('.flight');
  await p.waitForFunction(()=>document.querySelector('#badge').textContent==='10')
 });
 await check('collapse, focus breadcrumb, grouping and tab reorder','studio',async p=>{
  await p.focus('#node-8');await p.keyboard.press('Space');await settle(p);
  assert(await p.locator('#node-10').count());await p.keyboard.press('f');await settle(p);
  assert.equal((await state(p)).boards[0].focus,8);
  await p.click(item('branch',2));await settle(p);
  await p.click(act('multi'));await p.click('#node-7 h3');await p.click('#node-12 h3');
  await p.keyboard.press('g');await settle(p);
  const parent=(await byId(p,7)).parent;
  assert.equal((await byId(p,12)).parent,parent);assert((await byId(p,parent)).frame);
  await drag(p,await pt(p,item('tab',0)),await pt(p,item('tab',2)));
  assert.deepEqual((await state(p)).boards[0].articles,[2,0,3])
 });
 await check('review reveal, peek/Esc, rating advance, undo and expiry','review',async p=>{
  assert.equal(await p.locator('#rooms').isVisible(),false);
  await p.keyboard.press('Space');await settle(p);
  await p.click(act('peek'));await settle(p);assert(await p.isVisible('#context'));
  await p.keyboard.press('Escape');await settle(p);assert(!await p.isVisible('#context'));assert((await state(p)).revealed);
  const first=(await state(p)).due[0];
  await p.keyboard.press('3');assert.notEqual((await state(p)).due[0],first);
  assert(await duration(p,420));assert(await p.locator('#undo-rate .drain').count());
  await p.click('#undo-rate');assert.equal((await state(p)).due[0],first);
  await p.keyboard.press('4');await p.waitForTimeout(4100);assert(await p.isDisabled('#undo-rate'))
 });
 await check('deck filtering and ink-ring completion from real ratings','review',async p=>{
  await p.click(item('deck',3));assert(await duration(p,420));
  const total=(await state(p)).due.length;assert(total>0&&total<9);
  for(let i=0;i<total;i++){await p.keyboard.press('Space');await p.keyboard.press('3');await settle(p)}
  assert(await p.locator('#ceremony .stroke').count());
  assert.equal((await state(p)).due.length,0)
 });
 await check('map reparent, article grouping and child preservation','studio',async p=>{
  await drag(p,await pt(p,'#node-6 h3'),await pt(p,'#node-7'),false);
  assert.equal(await p.locator('#node-7.nest').count(),1);await p.mouse.up();await settle(p);
  assert.equal((await byId(p,6)).parent,7);
  await p.focus('#node-7');await p.keyboard.press('Delete');await settle(p);
  assert.equal((await byId(p,6)).parent,2);
  await p.click(act('undo'));await settle(p);
  await p.click(act('auto'));await settle(p);
  const parent=(await byId(p,14)).parent;
  assert.equal((await byId(p,parent)).article,0);
  assert.equal((await byId(p,6)).parent,7)
 });
 await check('every selectable sentence has a translation and a gloss','studio',async p=>{
  assert(await p.evaluate(()=>arts.every((a,i)=>a.lines.every((s,j)=>{
   const g=glosses[i+':'+j];return !!(g?.[0]&&s.includes(g[1])&&g[3])
  }))))
 });
 await check('four themes and zero instructional copy','shelf',async p=>{
  for(const theme of ['light','sepia','dark','paper']){
   await p.click(act('type'));await p.click(item('theme',theme));assert.equal(await p.getAttribute('html','data-theme'),theme)
  }
  for(const mode of ['shelf','studio?view=outline','studio?view=map&select=2','review?peek=1','review?done=1']){
   await p.goto(base+'#'+mode);await settle(p);
   const bad=await p.evaluate(()=>{
    const it=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),bad=[];
    for(let n=it.nextNode();n;n=it.nextNode()){
     if(n.parentElement.closest('script,style,[data-content],kbd'))continue;
     if(!/^[\d+%:./·\s]*(?:m|d)?$/.test(n.data.trim()))bad.push(n.data)
    }
    return bad
   });assert.deepEqual(bad,[])
  }
 });
 await check('reduced motion disables travel and ring animation','studio',async p=>{
  await p.emulateMedia({reducedMotion:'reduce'});await p.click(item('view','outline'));
  assert(await p.evaluate(()=>document.getAnimations().every(a=>a.effect.getKeyframes().every(f=>!f.transform))));
  await p.goto(base+'#review?done=1');await settle(p);assert.equal(await p.evaluate(()=>document.getAnimations().length),0)
 });
 await check('mobile touch sheet, hierarchy swipes, long press, rating and notebook drop','m-studio',async p=>{
  const session=await p.context().newCDPSession(p);
  async function swipe(x,y,dx,dy,hold=0){
   const send=(type,i)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+i*dx/8,y:y+i*dy/8}]});
   await send('touchStart',0);if(hold)await p.waitForTimeout(hold);
   for(let i=1;i<=8;i++)await send('touchMove',i);
   await send('touchEnd',8);await settle(p)
  }
  const [x,y]=await pt(p,'#grab');await swipe(x,y,0,-530);
  assert.equal((await state(p)).detent,2);
  await p.tap(item('view','outline'));await settle(p);
  await swipe(...await pt(p,'#node-6 h3'),80,0);assert.equal((await byId(p,6)).parent,5);
  await swipe(...await pt(p,'#node-6 h3'),-80,0);assert.equal((await byId(p,6)).parent,4);
  const start=await pt(p,'#node-6 h3'),target=await pt(p,'#node-7 h3');
  await swipe(...start,target[0]-start[0],target[1]-start[1],410);
  assert.equal((await byId(p,6)).parent,7);
  await p.tap(item('room','review'));await settle(p);await p.tap('.index');await settle(p);
  await swipe(...await pt(p,'.question'),-120,0);assert.equal((await state(p)).graded,4);
  await p.goto(base+'#m-shelf');await settle(p);
  const story=await pt(p,'[data-story="0"] h2'),book=await pt(p,'[data-book="1"]');
  await swipe(...story,book[0]-story[0],book[1]-story[1],410);
  assert((await state(p)).boards[1].articles.includes(0))
 },true);

}
try{
 if(!process.argv.includes('--tests'))await shots();
 if(!process.argv.includes('--shots'))await tests();
 await test('zero console errors and page errors',()=>assert.deepEqual(errors,[]));
 await test('zero external requests',()=>assert.deepEqual(outside,[]))
}finally{await browser.close()}
if(failures.length)process.exitCode=1;
