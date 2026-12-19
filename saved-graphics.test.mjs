// Saved graphics: what is kept, how one press switches each on and off, and the page OBS shows.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanSettings} from './dist/songs.mjs';
import {cleanGraphics,graphicsMarkup,graphicsTimerShown} from './dist/graphics.mjs';
import {cleanSavedGraphics,savedIsOn,switchSaved,savedGraphicsMarkup,MAX_SAVED_GRAPHICS} from './dist/saved-graphics.mjs';
import {changeTimer,cleanTimer,timerValue} from './dist/timer.mjs';

const image='0123456789abcdef',now=1_800_000_000_000;
const list=cleanSavedGraphics([
 {id:'logo',name:'Church Logo',kind:'logo',look:{assetId:image,position:'top-right',size:178,margin:8}},
 {id:'title',name:'Sermon Title',kind:'card',look:{title:'',position:'top-right',box:false}},
 {id:'speaker',name:'Speaker',kind:'name',look:{title:'Pastor',subtitle:'Guest',color:'#ffffff'}},
 {id:'corner',name:'Corner countdown',kind:'timer',look:{position:'top-left',minutes:21,hideAtZero:true}},
 {id:'centre',name:'Centre countdown',kind:'timer',look:{position:'center',minutes:20,hideAtZero:true}},
 {id:'prayer',name:'Prayer',kind:'background',look:{kind:'image',assetId:image}},
 {id:'white',name:'White',kind:'background',look:{kind:'color',color:'#ffffff'}}
]);
const saved=id=>list.find(g=>g.id===id),press=(live,id,on=true,at=now)=>({...live,...switchSaved(saved(id),live,on,at)});

test('the saved list keeps what can be shown, empty titles included, and drops the rest',()=>{
 assert.equal(list.length,7);
 assert.deepEqual(cleanSavedGraphics([{name:'No picture',kind:'logo',look:{}},{name:'',kind:'card'},{name:'X',kind:'ticker'},null,{name:'Long',kind:'card',look:{title:'a'.repeat(121)}}]),[]);
 const same=cleanSavedGraphics([{id:'a',name:'One',kind:'card'},{id:'a',name:'Two',kind:'card'}]);
 assert.notEqual(same[0].id,same[1].id);
 assert.equal(cleanSavedGraphics(Array.from({length:40},(_,i)=>({id:'n'+i,name:'N',kind:'card'}))).length,MAX_SAVED_GRAPHICS);
 assert.deepEqual(cleanSettings({savedGraphics:list}).savedGraphics,list,'settings give back exactly what was saved');
 assert.deepEqual(cleanSettings({}).savedGraphics,[]);
});

test('one press switches a graphic on; another of its kind takes its place and the others stay',()=>{
 let live=press({graphics:cleanGraphics(),timer:cleanTimer()},'logo');
 live=press(live,'speaker');live=press(live,'prayer');
 assert.deepEqual(['logo','speaker','prayer','white'].map(id=>savedIsOn(saved(id),live,now)),[true,true,true,false]);
 live=press(live,'white');
 assert.deepEqual(['logo','speaker','prayer','white'].map(id=>savedIsOn(saved(id),live,now)),[true,true,false,true]);
 live=press(live,'logo',false);
 assert.equal(savedIsOn(saved('logo'),live,now),false);assert.equal(savedIsOn(saved('speaker'),live,now),true);
 assert.equal(savedIsOn(saved('white'),press(live,'prayer',false),now),true,'a late press for a picture already replaced leaves the new one alone');
 assert.throws(()=>press(live,'title'),/Type the words for “Sermon Title” first/);
});

test('a saved countdown starts from its own minutes, moves without restarting, and is off once finished',()=>{
 let live=press({graphics:cleanGraphics(),timer:cleanTimer({onObs:false,visible:true})},'centre');
 assert.equal(timerValue(live.timer,now),20*60000);assert.equal(live.timer.running,true);
 assert.equal(live.timer.visible,true);assert.equal(live.timer.onObs,false,'the room timer settings are left alone');
 assert.equal(graphicsTimerShown(live.graphics,live.timer,1000),true,'asked for by name, so it is on the stream');
 assert.equal(graphicsTimerShown({timer:{visible:true}},live.timer,1000),false,'a timer shown by hand still follows the Timer settings');
 live=press(live,'corner',true,now+60000);
 assert.equal(timerValue(live.timer,now+60000),19*60000,'already counting, so it carries on in the corner');
 assert.equal(savedIsOn(saved('corner'),live,now+19*60000),true);
 const done=now+21*60000;
 assert.equal(savedIsOn(saved('corner'),live,done),false);
 assert.equal(timerValue(press(live,'corner',true,done).timer,done),21*60000,'pressing again starts afresh');
 const paused={...live,timer:changeTimer(live.timer,'pause',now+120000)};
 for(const id of ['corner','centre']){
  const edited=press(paused,id,true,now+120000).timer;
  assert.equal(edited.valueMs,18*60000,'paused on the stream: edited or moved, it neither restarts');assert.equal(edited.running,false,'nor runs');
 }
 const off=press(paused,'corner',false,now+120000);
 assert.equal(timerValue(press(off,'corner',true,now+120000).timer,now+120000),21*60000,'taken off while paused, the next press starts afresh');
});

test('words can be plain or boxed, readable on a light box, at their own distance from the edge',()=>{
 const html=graphicsMarkup({card:{visible:true,title:'<i>Faith',box:false,position:'top-right',margin:205,marginY:44},name:{visible:true,title:'Pastor',color:'#ffffff',size:50},logo:{visible:true,assetId:image}});
 assert.match(html,/graphics-card-plain" data-graphics-kind="card" data-from="top" style="top:44px;right:205px;text-align:right;font-size:56px">/);
 assert.match(html,/data-graphics-kind="name"[^>]+font-size:28px;background:#ffffffe0;color:#111827/);
 assert.ok(html.includes('&lt;i&gt;Faith'));
 assert.ok(html.indexOf('"name"')<html.indexOf('"logo"'),'the logo stays in front');
 assert.equal(cleanGraphics({card:{margin:120}}).card.marginY,120,'one margin still sets both, as before');
 const tiles=savedGraphicsMarkup([{...saved('title'),name:'<b>'}],{edit:true});
 assert.ok(tiles.includes('&lt;b&gt;')&&tiles.includes('data-saved-text="title"')&&tiles.includes('graphics-saved-remove'));
});
