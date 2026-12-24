// The ticker: words scrolling in a band along the bottom (or top) of the stream, started from the laptop, a saved
// graphic or the phone, running a set number of times and then going away by itself.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanGraphics,graphicsFor,graphicsMarkup,tickerShowing,tickerEndsAt,tickerBand,tickerFont,liftedLowerThird,GRAPHICS_KINDS} from './dist/graphics.mjs';
import {cleanSavedGraphics,savedIsOn,switchSaved,hasWords,savedGraphicsMarkup} from './dist/saved-graphics.mjs';

const NOW=1_800_000_000_000;

test('a ticker is off by default, needs words, and keeps its settings within limits',()=>{
 const t=cleanGraphics().ticker;
 assert.deepEqual({visible:t.visible,speed:t.speed,passes:t.passes,size:t.size,position:t.position,onObs:t.onObs,onScreen:t.onScreen},{visible:false,speed:120,passes:3,size:100,position:'bottom',onObs:true,onScreen:false},'in OBS only, three times, at the bottom');
 assert.equal(cleanGraphics({ticker:{visible:true,text:'   '}}).ticker.visible,false,'no words, nothing to show');
 const odd=cleanGraphics({ticker:{visible:true,text:'Line one\nline two',speed:9999,passes:-4,size:10,position:'middle',color:'red',startedAt:'soon'}}).ticker;
 assert.deepEqual({text:odd.text,speed:odd.speed,passes:odd.passes,size:odd.size,position:odd.position,color:odd.color,startedAt:odd.startedAt},{text:'Line one line two',speed:400,passes:0,size:50,position:'bottom',color:'#0b1520',startedAt:0},'one line, and every number kept in range');
 assert.throws(()=>cleanGraphics({ticker:{text:'a'.repeat(301)}}),/300 characters/);
 assert.ok(GRAPHICS_KINDS.indexOf('ticker')<GRAPHICS_KINDS.indexOf('card'),'titles and names lie in front of the band');
});

test('it runs its passes and then counts as off; no passes means until switched off',()=>{
 const t=cleanGraphics({ticker:{visible:true,text:'Welcome',startedAt:NOW,passes:2,speed:100}}).ticker;
 // 7 characters at 44 px, about 154 px wide by the rule of thumb: each pass crosses 1920 + 169 px at 100 px a second.
 assert.equal(tickerEndsAt(t),NOW+Math.ceil(2*(1920+7*44*0.5)/100*1000));
 assert.equal(tickerShowing(t,NOW+1000),true);
 assert.equal(tickerShowing(t,tickerEndsAt(t)),false,'finished');
 assert.equal(tickerShowing({...t,passes:0},NOW+864e5),true,'still going a day later');
 assert.equal(tickerShowing({...t,visible:false},NOW+1000),false);
});

test('the band is drawn the width of the screen, with the words ready to scroll from the right',()=>{
 const g=cleanGraphics({ticker:{visible:true,text:'Offering <account>',startedAt:NOW,size:150,color:'#ffffff',position:'top',passes:5,speed:200}});
 const html=graphicsMarkup(g);
 assert.equal(tickerFont(g.ticker),66);assert.equal(tickerBand(g.ticker),125);
 assert.match(html,/<div class="graphics-ticker" data-graphics-kind="ticker" data-from="top" data-ticker-start="1800000000000" data-ticker-speed="200" data-ticker-passes="5" style="top:0;height:125px;font-size:66px;background:#ffffffe0;color:#111827"><span class="graphics-ticker-text">Offering &lt;account&gt;<\/span><\/div>/,'dark words on a light band, and the words escaped');
 assert.equal(graphicsMarkup(cleanGraphics({ticker:{text:'Hidden'}})).includes('graphics-ticker'),false);
});

test('it shows only where it is ticked',()=>{
 const raw={ticker:{visible:true,text:'Hello',startedAt:NOW,onScreen:true,onObs:false}};
 assert.equal(graphicsFor(raw,'obs').ticker.visible,false);
 assert.equal(graphicsFor(raw,'screen').ticker.visible,true);
});

test('the lower third moves up while a ticker runs along the bottom of the stream, and comes back after',()=>{
 const lt={visible:true,bottom:60,height:300};
 const graphics={ticker:{visible:true,text:'Welcome',startedAt:NOW,passes:1}};
 assert.equal(liftedLowerThird(lt,graphics,NOW+500).bottom,84+16,'clear of the 84 px band');
 assert.equal(liftedLowerThird({...lt,bottom:200},graphics,NOW+500).bottom,200,'already clear: left where it is');
 assert.equal(liftedLowerThird(lt,graphics,tickerEndsAt(cleanGraphics(graphics).ticker)+1).bottom,60,'back down once it has finished');
 assert.equal(liftedLowerThird(lt,{ticker:{...graphics.ticker,position:'top'}},NOW+500).bottom,60,'a ticker at the top leaves it alone');
 assert.equal(liftedLowerThird(lt,{ticker:{...graphics.ticker,onScreen:true,onObs:false}},NOW+500).bottom,60,'a ticker only on the projector leaves the stream alone');
});

test('a saved ticker starts afresh each time it is switched on, and counts as off once it has finished',()=>{
 const [item]=cleanSavedGraphics([{id:'welcome',name:'Welcome',kind:'ticker',look:{text:'You are welcome',passes:1,speed:120}}]);
 assert.equal(item.kind,'ticker');assert.equal(hasWords(item),true);
 assert.equal(cleanSavedGraphics([{id:'empty',name:'Notice',kind:'ticker',look:{}}]).length,1,'kept without words: they are typed each time');
 assert.equal(hasWords(cleanSavedGraphics([{id:'empty',name:'Notice',kind:'ticker',look:{}}])[0]),false);
 const live={graphics:cleanGraphics(),timer:{}};
 const on={...live,...switchSaved(item,live,true,NOW)};
 assert.equal(on.graphics.ticker.startedAt,NOW);assert.equal(on.graphics.ticker.savedId,'welcome');
 assert.equal(savedIsOn(item,on,NOW+1000),true);
 const end=tickerEndsAt(on.graphics.ticker);
 assert.equal(savedIsOn(item,on,end+1),false,'finished, so its button says Off');
 const again={...on,...switchSaved(item,on,true,end+5000)};
 assert.equal(again.graphics.ticker.startedAt,end+5000,'pressed again, it runs again from the right');
 assert.equal(switchSaved(item,again,false,end+6000).graphics.ticker.visible,false);
 assert.throws(()=>switchSaved({...item,look:{...item.look,text:''}},live,true,NOW),/Type the words/);
 const tile=savedGraphicsMarkup([item]);
 assert.match(tile,/data-saved-text="text"/,'its words can be typed on its tile');
 assert.match(tile,/<option value="bottom">Bottom<\/option><option value="top">Top<\/option><\/select>/,'and it goes at the bottom or the top only');
 assert.match(tile,/Ticker · once/);
});
