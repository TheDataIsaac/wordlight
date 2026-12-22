// Line search, quick capture, setlist reading and the songbook builder's cleaning rules.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newSong,editSong,cleanSong,foldWords,foldText,captureSong,addCapturedLine,setlistLines,songSlides,matchedSlide,cleanSettings,applySettings,settings,DEFAULT_SETTINGS,LINES_PER_SLIDE} from './dist/songs.mjs';
import {makeDeck,deckFor,DEFAULT,cleanDraft} from './dist/core.mjs';
import {songScreen} from './remote-content.mjs';
import {parseReference} from './dist/reference.mjs';
import {searchEntry,entryForCache,entryFromCache,findInSongbook,vocabulary,createFuzzyIndex,editDistance} from './song-search.mjs';
import {cleanLine,isSiteLine,pageLines,sectionsFromBlocks,buildSongbook} from './tools/build-songbook.mjs';

const song=(id,title,lyrics,arrangement,meta={})=>({...editSong(newSong(title),{meta,lyrics,arrangement}),id});
const library=[
 song('wl-a','Way Maker','[Verse 1]\nYou are here moving in our midst\nI worship you\n\n[Chorus]\nWay maker miracle worker\nPromise keeper light in the darkness','Verse 1, Chorus, Chorus',{artist:'Sinach',status:'checked'}),
 song('wl-b','Ọlọ́run Ọba','[Verse 1]\nKọ ’rin iyin s’orukọ Rẹ\nOluwa l’Ọba','Verse 1',{status:'book'}),
 song('wl-c','Light Of The World','[Verse 1]\nLight in the valley\nOf the shadow','Verse 1',{status:'reserve',aliases:'Shine on'}),
].map(s=>searchEntry(s));
const find=(q,entries=library)=>findInSongbook(entries,q,()=>vocabulary(entries));

test('Folding ignores tone marks, case, apostrophes and punctuation',()=>{
 assert.equal(foldWords('Ọlọ́run, Ko’rin-iyin!'),'olorun korin iyin');
 assert.equal(foldText("Ko'rin"),foldText('Ko’rin'));
});
test('Any line finds the song, and says which line and where it is',()=>{
 const [hit]=find('promise keeper');
 assert.equal(hit.id,'wl-a');assert.equal(hit.line,'Promise keeper light in the darkness');assert.equal(hit.section,'Chorus');assert.equal(hit.position,1);assert.equal(hit.artist,'Sinach');
 assert.ok(!('words' in hit)&&!('lines' in hit),'results carry no index data');
});
test('A line in the middle of a slide keeps its slide, and a repeated section uses its first place',()=>{
 const entry=searchEntry(song('wl-d','Pages','[Verse 1]\nFirst slide\n\nSecond slide\nThird line\n\n[Chorus]\nSung twice','Chorus, Verse 1, Chorus'));
 const [slide]=find('third line',[entry]),[chorus]=find('sung twice',[entry]);
 assert.deepEqual([slide.position,slide.page],[1,1]);assert.equal(chorus.position,0);
});
test('A hidden page is skipped, and later pages are numbered as the deck numbers them',()=>{
 const base=song('wl-p','Hidden','[Verse 1]\nShown first\n\nHidden words\n\nShown last','Verse 1');
 const entry=searchEntry({...base,arrangements:[{...base.arrangements[0],hidden:{0:[1]}}]});
 assert.deepEqual(find('hidden words',[entry]).filter(h=>h.line),[]);assert.equal(find('shown last',[entry])[0].page,1);
});
test('Tone marks and spacing differences still match',()=>{
 assert.equal(find('olorun oba')[0].id,'wl-b');
 assert.equal(find('korin iyin')[0].id,'wl-b','words split differently');
 assert.equal(find('oluwa loba')[0].line,'Oluwa l’Ọba');
});
test('Typos are forgiven, only when nothing better matches',()=>{
 assert.equal(find('miracel worker')[0].id,'wl-a','two letters swapped');
 assert.equal(find('promis keeper')[0].id,'wl-a','a partial word still matches');
 assert.equal(find('wrshipped you')[0]?.id,undefined,'too far from any word');
 assert.deepEqual(find('zzzzz'),[]);
});
test('Ranking: a title beats a phrase, a phrase beats scattered words, checked songs beat reserve, and past use counts',()=>{
 assert.deepEqual(find('light in the').map(h=>h.id).slice(0,2),['wl-c','wl-a'],'title first');
 const twoLines=[searchEntry(song('wl-e','One','[Verse 1]\nmy god is good\nand faithful','Verse 1')),searchEntry(song('wl-f','Two','[Verse 1]\ngood is my god','Verse 1')),searchEntry(song('wl-g','Three','[Verse 1]\nis\ngood\nmy\ngod','Verse 1'))];
 assert.deepEqual(find('my god is',twoLines).map(h=>h.id),['wl-e','wl-f','wl-g']);
 const same=meta=>song('wl-'+meta.id,'Same','[Verse 1]\nsame words here','Verse 1',{status:meta.status});
 assert.equal(find('same words',[searchEntry(same({id:'r',status:'reserve'})),searchEntry(same({id:'c',status:'checked'}))])[0].id,'wl-c');
 assert.equal(findInSongbook([searchEntry(same({id:'x',status:'book'})),searchEntry(same({id:'y',status:'book'}),{uses:4})],'same words')[0].id,'wl-y');
});
test('Aliases, artist and hymn numbers are searchable',()=>{
 assert.equal(find('shine on')[0].id,'wl-c');assert.equal(find('sinach')[0].id,'wl-a');
 const hymn=searchEntry(song('wl-h','Hymn','[Verse 1]\nWords','Verse 1',{collection:'Iwe Orin Mimo',number:'123'}));
 assert.equal(find('iwe orin 123',[hymn])[0].id,'wl-h');assert.equal(hymn.category,'Iwe Orin Mimo');
});
test('An empty search lists every song',()=>{assert.equal(find('').length,library.length);});
test('A song with no readable lines stays findable by title',()=>{
 const entry=searchEntry({id:'wl-x',title:'Broken file',meta:{},sections:[],arrangements:[{id:'main',order:[]}]});
 assert.equal(find('broken',[entry])[0].id,'wl-x');
});
test('Quick capture: each line is its own verse, the song is a draft, and it stays a valid song',()=>{
 let song=captureSong('Baba mo dupe\nMo dupe o','2026-11-01');
 assert.equal(song.title,'Baba mo dupe');assert.equal(song.meta.status,'draft');assert.equal(song.meta.origin,'Quick capture 2026-11-01');
 song=addCapturedLine(song,' Second line ');
 assert.deepEqual(song.sections.map(s=>[s.label,s.number,s.slides[0]]),[['Verse 1',1,'Baba mo dupe\nMo dupe o'],['Verse 2',2,'Second line']]);
 assert.deepEqual(song.arrangements[0].order,['s1','s2']);assert.equal(cleanSong(song).sections.length,2);
});
test('Setlist lines lose numbers and bullets, and blank lines are skipped',()=>{
 assert.deepEqual(setlistLines('1. Way maker\n\n 2) Imela\n- Oba mi\n• Ekwueme\r\n3 days'),['Way maker','Imela','Oba mi','Ekwueme','3 days']);
});
test('Songbook cleaning: music marks and site lines go, and long blocks become four-line slides',()=>{
 assert.equal(cleanLine('mf A ba le n’igbagbo'),'A ba le n’igbagbo');assert.equal(cleanLine('cr Ti y’o si'),'Ti y’o si');assert.equal(cleanLine('Pour out'),'Pour out');
 assert.ok(isSiteLine('[Other Songs by Sinach]'));assert.ok(isSiteLine('By Joe Praize'));assert.ok(!isSiteLine('By Your grace we stand today, O Lord of all the earth, we bow before Thee'));
 assert.deepEqual(pageLines(['1','2','3','4','5']),['1\n2\n3\n4','5']);
});
test('Songbook sections: a repeated block is one chorus sung again, and one-line-per-block hymns are read under their labels',()=>{
 const repeated=sectionsFromBlocks(['First verse','We sing\nThe chorus','Second verse','We sing\nThe chorus']);
 assert.deepEqual(repeated.sections.map(s=>s.label),['Verse 1','Chorus','Verse 2']);assert.deepEqual(repeated.order,['s1','s2','s3','s2']);
 const hymn=sectionsFromBlocks(['Ẹsẹ 1','Line one','Line two','Line three','Line four','Line five','Chorus','Refrain words','Refrain more','Ẹsẹ 2','Other words']);
 assert.deepEqual(hymn.sections.map(s=>s.label),['Verse 1','Chorus','Verse 2']);assert.deepEqual(hymn.sections[0].slides,['Line one\nLine two\nLine three\nLine four','Line five']);
});
test('Songbook build: the church\u2019s own songs and named books are kept, a hymn in two books is kept once, and other blog songs are left out',async()=>{
 const show=(name,lines,extra={})=>['id-'+name,{name,slides:{a:{group:'Verse 1',items:[{lines:lines.map(value=>({text:[{value}]}))}]}},layouts:{main:{name:'Default',slides:[{id:'a'}]}},meta:{},timestamps:{},...extra}];
 const shows={
  'Typed By Hand':show('Typed By Hand',['Only our team sings this']),
  'Blog Song':show('Blog Song',['Sung on a Sunday once'],{meta:{originalSource:'GospelMinds'},timestamps:{used:5}}),
  'Unused Blog Song':show('Unused Blog Song',['Never projected at all'],{meta:{originalSource:'GospelMinds'}}),
  'Hymn One':show('Hymn One',['Praise to the Lord the Almighty']),
  'A Sermon':show('A Sermon',['Three points today'],{timestamps:{used:9}}),
 };
 const index={h:{name:'Typed By Hand',category:'c1'},b:{name:'Blog Song',category:'lib'},u:{name:'Unused Blog Song',category:'lib'},y:{name:'Hymn One',category:'vp'},s:{name:'A Sermon',category:'talk'}};
 const categories={c1:{name:'Choir Ministration'},lib:{name:'Curated Gospel Library'},vp:{name:'VideoPsalm - English Hymns - Review'},talk:{name:'Presentation (Sermon)'}};
 const row=(source,title,artist,lyrics,url)=>({original_source:source,source_id:'x:1',title,artist,url,languages:['English'],lyrics_blocks:lyrics});
 const verses=Array.from({length:8},(_,i)=>'Line number '+i+' of this worship song');
 const catalogue=[
  row('Iwe Orin Mimo','Praise to the Lord','',['Praise to the Lord, the Almighty\nThe King of creation'],'u1'),
  row('Iwe Orin Mimo','Another Hymn','',['f A different hymn altogether'],'u2'),
  row('Nigerian Praise','CHORUS 12','',['Jesus you are lifted high'],'u3'),
  row('GospelMinds','Way Maker','Sinach',[verses.join('\n')],'u4'),
  row('GospelMinds','Way Maker','Sinach',[verses.join('\n').replaceAll('Line','Word')],'u5'),
  row('GospelMinds','Some Single','Unknown Singer',[verses.join('\n')+' again'],'u6'),
  row('Catholic Book Online','Left Out','',['Not this source at all today'],'u7'),
 ];
 const {library,counts}=await buildSongbook({catalogue,freeshowIndex:index,categories,readShow:name=>shows[name]});
 const of=title=>library.songs.find(s=>s.title===title);
 assert.deepEqual([of('Typed By Hand').meta.status,of('Blog Song').meta.status],['checked','checked']);
 assert.ok(!of('Unused Blog Song')&&!of('A Sermon')&&!of('Some Single')&&!of('Left Out'));
 assert.equal(counts['Iwe Orin Mimo'],1,'the hymn already in VideoPsalm is not kept twice');
 assert.equal(of('Another Hymn').sections[0].slides[0],'A different hymn altogether');
 const chorus=of('Jesus you are lifted high');assert.equal(chorus.meta.aliases,'CHORUS 12');
 assert.equal(library.songs.filter(s=>s.meta.status==='reserve').length,1,'one reserve copy of a repeated title');assert.equal(of('Way Maker').meta.artist,'Sinach');
 assert.equal(new Set(library.songs.map(s=>s.id)).size,library.songs.length,'every song has its own id');
 assert.ok(library.songs.every(s=>/^wl-[a-z0-9-]{8,60}$/.test(s.id)));
});
test('Settings: anything unknown or out of range falls back to the defaults',()=>{
 assert.deepEqual(cleanSettings(undefined),DEFAULT_SETTINGS);assert.deepEqual(cleanSettings('junk'),DEFAULT_SETTINGS);
 const odd=cleanSettings({linesPerSlide:7,hideRepeatMarks:'yes',resultClick:'explode',phoneTap:null,extra:1,searchReserve:false});
 assert.deepEqual(odd,{...DEFAULT_SETTINGS,searchReserve:false});assert.ok(!('extra' in odd));
 for(const n of LINES_PER_SLIDE)assert.equal(cleanSettings({linesPerSlide:n}).linesPerSlide,n);
 assert.equal(cleanSettings({linesPerSlide:'4'}).linesPerSlide,4);
});
const words=(n,prefix='line')=>Array.from({length:n},(_,i)=>prefix+' '+(i+1)).join('\n');
const shown={...DEFAULT_SETTINGS,hideRepeatMarks:false};
test('Lines per slide: long pages are cut to size, blank lines stay slide breaks, nothing is lost, and the song is unchanged',()=>{
 const base=song('wl-l','Lines','[Verse 1]\n'+words(4)+'\n\n'+words(3,'more')+'\n\n[Chorus]\nC1\nC2','Verse 1, Chorus, Verse 1');
 const before=JSON.stringify(base);
 assert.deepEqual(songSlides(base,'e',shown).map(s=>s.text.split('\n').length),[4,3,2,4,3]);
 const two=songSlides(base,'e',{...shown,linesPerSlide:2});
 assert.deepEqual(two.map(s=>s.text),['line 1\nline 2','line 3\nline 4','more 1\nmore 2','more 3','C1\nC2','line 1\nline 2','line 3\nline 4','more 1\nmore 2','more 3']);
 assert.deepEqual(two.map(s=>[s.position,s.page,s.pages]).slice(0,5),[[0,0,4],[0,1,4],[0,2,4],[0,3,4],[1,0,1]]);
 const six=songSlides(base,'e',{...shown,linesPerSlide:6});assert.deepEqual(six.slice(0,2).map(s=>s.text.split('\n').length),[4,3],'a blank line always starts a new slide');
 assert.equal(JSON.stringify(base),before,'the stored song never changes');
});
test('Lyrics with no section names are numbered by the blocks between blank lines, and the number survives the split',()=>{
 const plain=song('wl-p','Plain',words(4)+'\n\n'+words(3,'more')+'\n\n(blank)\n\n'+words(4,'last'),'Verse 1'),parts=(s,size)=>songSlides(s,'e',{...shown,linesPerSlide:size}).map(x=>x.part);
 assert.deepEqual(parts(plain,2),[1,1,2,2,2,3,3],'a blank cue stays with the part before it');
 assert.deepEqual(parts(plain,0),[1,2,2,3]);
 assert.deepEqual(parts(song('wl-p1','One block',words(6),'Verse 1'),2),[0,0,0],'one block has nothing to number');
 assert.deepEqual(parts(song('wl-p2','Named','[Verse 1]\n'+words(4)+'\n\n'+words(4,'more')+'\n\n[Chorus]\nC1','Verse 1, Chorus'),2),[0,0,0,0,0],'a song with section names keeps them');
 const hidden={...plain,arrangements:[{...plain.arrangements[0],hidden:{0:[0]}}]};
 assert.deepEqual(parts(hidden,2),[1,1,1,2,2],'a hidden block leaves no gap in the numbers');
});
test('Lines per slide: a blank cue stays in place, an all-blank section stays, and a hidden page stays hidden',()=>{
 const blank=song('wl-b2','Blank','[Verse 1]\nA\nB\n\n(blank)\n\nC\nD\n\n[Tag]\n(blank)','Verse 1, Tag');
 assert.deepEqual(songSlides(blank,'e',{...shown,linesPerSlide:1}).map(s=>s.text),['A','B','','C','D','']);
 const base=song('wl-h2','Hidden','[Verse 1]\nShown\n\nSecret\n\nLast','Verse 1');
 const hidden={...base,arrangements:[{...base.arrangements[0],hidden:{0:[1]}}]};
 assert.deepEqual(songSlides(hidden,'e',{...shown,linesPerSlide:4}).map(s=>s.text),['Shown','Last']);
});
test('Repeat marks go only at the end of a line, and a lyric is never emptied or cut',()=>{
 const look=text=>songSlides(song('wl-r','R','[Verse 1]\n'+text,'Verse 1'),'e',DEFAULT_SETTINGS)[0].text;
 assert.equal(look('Holy holy (2x)'),'Holy holy');assert.equal(look('Holy holy x3'),'Holy holy');assert.equal(look('Holy holy 2X'),'Holy holy');assert.equal(look('Holy holy [Repeat]'),'Holy holy');assert.equal(look('Holy (repeat twice)'),'Holy');assert.equal(look('Sing it (twice)'),'Sing it');
 assert.equal(look('We repeat the sounding joy'),'We repeat the sounding joy');assert.equal(look('I will repeat'),'I will repeat','repeat without brackets is a word');
 assert.equal(look('Max 2 lives'),'Max 2 lives');assert.equal(look('Psalm 23'),'Psalm 23');assert.equal(look('Fox2'),'Fox2');assert.equal(look('(2x)'),'(2x)','a line that is only a mark stays rather than vanishing');
});
test('All capitals keeps Yoruba marks, and the matched line is still found after splitting and capitals',()=>{
 const s=song('wl-c','Caps','[Verse 1]\nỌlọ́run mi (2x)\nKọ orin\nThird one\nFourth one','Verse 1');
 const pages=songSlides(s,'e',{...DEFAULT_SETTINGS,allCaps:true,linesPerSlide:2});
 assert.equal(pages[0].text,'ỌLỌ́RUN MI\nKỌ ORIN');
 assert.equal(matchedSlide(pages,'Fourth one').page,1);assert.equal(matchedSlide(pages,'Ọlọ́run mi (2x)').page,0,'a repeat mark in the search line does not stop the match');
 assert.equal(matchedSlide(pages,''),undefined);assert.equal(matchedSlide(pages,'nowhere at all'),undefined);
});
test('The deck follows the settings, only for songs, and the cached deck never goes stale',()=>{
 const entry={entryId:'e1',song:song('wl-d2','Deck','[Verse 1]\n'+words(4),'Verse 1')};
 const draft=cleanDraft({...DEFAULT,songs:[entry],notes:[],passage:'In the beginning God created the heaven and the earth.',includePassage:true});
 try{
  applySettings({linesPerSlide:0});const passage=deckFor(draft).filter(s=>s.type==='passage').map(s=>s.text);
  assert.equal(deckFor(draft).filter(s=>s.song).length,1);
  applySettings({linesPerSlide:1});assert.equal(deckFor(draft).filter(s=>s.song).length,4,'the cache does not hide the change');
  assert.deepEqual(deckFor(draft).filter(s=>s.type==='passage').map(s=>s.text),passage,'Bible slides are untouched');
  applySettings({songFooter:false});assert.equal(makeDeck(draft).find(s=>s.song).reference,'');
  applySettings({songFooter:true});assert.match(makeDeck(draft).find(s=>s.song).reference,/^Deck · Verse 1$/);
 }finally{applySettings({});}
 assert.deepEqual(settings(),DEFAULT_SETTINGS);
});
test('The phone opens a song at the slide holding the matched line',()=>{
 const live={style:{theme:'midnight'},slides:[],index:0};
 const s=song('wl-p2','Phone','[Verse 1]\n'+words(4)+'\n\n[Chorus]\nC1\nC2','Verse 1, Chorus');
 try{
  applySettings({linesPerSlide:2});
  const at=songScreen(live,s,0,'line 4');assert.equal(at.slides[at.index].text,'line 3\nline 4');
  assert.equal(songScreen(live,s,0,'not there').index,0,'no match opens the first slide of that part');
  const chorus=songScreen(live,s,1);assert.equal(chorus.slides[chorus.index].text,'C1\nC2');
  assert.throws(()=>songScreen(live,s,9),/no longer there/);
 }finally{applySettings({});}
});
test('The fast check before reading lines gives the same answers',()=>{
 for(const q of ['promise keeper','miracle','olorun oba','korin iyin','oluwa loba','light in the','sinach','shine on','you here','moving midst worship'])assert.ok(find(q).length>0,q);
 assert.deepEqual(find('here worship').map(h=>h.id),['wl-a'],'words across two lines still match');
});
test('Punctuation or emoji alone finds nothing, and only an empty box lists every song',()=>{
 for(const q of ['???','*','😀','(','%'])assert.deepEqual(find(q),[],q);
 assert.equal(find('   ').length,library.length);
});
test('Marks that look like repeats but are not stay in the words',()=>{
 const look=text=>songSlides(song('wl-r2','R','[Verse 1]\n'+text,'Verse 1'),'e',DEFAULT_SETTINGS)[0].text;
 assert.equal(look('Seventy x 7'),'Seventy x 7');assert.equal(look('Psalm 23 x'),'Psalm 23 x');
 const long=song('wl-r3','R','[Verse 1]\nwords'+' '.repeat(19000)+'more','Verse 1'),started=performance.now();songSlides(long,'e',DEFAULT_SETTINGS);assert.ok(performance.now()-started<50,'a long run of spaces costs nothing');
});
test('A page removed from a song stays out at any split, and no other words go missing',()=>{
 const entry={entryId:'e1',song:song('wl-x','Removed','[Verse 1]\nA1\nA2\n\nB1\nB2\n\nC1\nC2','Verse 1')};
 const draft=cleanDraft({...DEFAULT,songs:[entry],notes:[],passage:'',includePassage:false,excludedSlides:['song-e1-0-1']});
 const words=()=>makeDeck(draft).filter(s=>s.song).map(s=>s.text.replaceAll('\n',' '));
 try{
  assert.deepEqual(words(),['A1 A2','C1 C2']);
  applySettings({linesPerSlide:1});assert.deepEqual(words(),['A1','A2','C1','C2']);
  applySettings({linesPerSlide:4});assert.deepEqual(words(),['A1 A2','C1 C2']);
 }finally{applySettings({});}
});
test('Pages moved at one split do not scramble another',()=>{
 const entry={entryId:'e1',song:song('wl-y','Moved','[Verse 1]\nA1\nA2\n\nB1\nB2\n\nC1\nC2','Verse 1')};
 const draft=cleanDraft({...DEFAULT,songs:[entry],notes:[],passage:'',includePassage:false,slideOrder:['song-e1-0-2','song-e1-0-0','song-e1-0-1']});
 try{
  assert.deepEqual(makeDeck(draft).filter(s=>s.song).map(s=>s.text.slice(0,2)),['C1','A1','B1']);
  applySettings({linesPerSlide:1});assert.deepEqual(makeDeck(draft).filter(s=>s.song).map(s=>s.text),['A1','A2','B1','B2','C1','C2']);
 }finally{applySettings({});}
});
test('One-chapter books read a lone number as a verse',()=>{
 assert.equal(parseReference('Jude 5').reference,'Jude 1:5');assert.equal(parseReference('Jude 3-5').reference,'Jude 1:3-5');assert.equal(parseReference('Philemon 3').reference,'Philemon 1:3');
 assert.equal(parseReference('Jude 1').reference,'Jude 1','the whole book');assert.equal(parseReference('Jude 1:5').reference,'Jude 1:5');
 assert.equal(parseReference('John 3').reference,'John 3','other books keep chapters');
});

test('A song rebuilt from the search cache finds the same lines as one read from its file',()=>{
 const fresh=library;
 const restored=JSON.parse(JSON.stringify(fresh.map(entryForCache))).map((saved,i)=>entryFromCache(saved,{uses:fresh[i].uses,modified:fresh[i].modified}));
 assert.deepEqual(restored,fresh);
 for(const query of ['way maker','miracle worker','kọ rin iyin','oluwa loba','light in the valley','waymaker'])
  assert.deepEqual(findInSongbook(restored,query,vocabulary(restored)),findInSongbook(fresh,query,vocabulary(fresh)),query);
});

test('Typos in a title, alias or artist are forgiven too',()=>{
 assert.equal(find('olorn')[0]?.id,'wl-b','a word found only in the title');
 assert.equal(find('sinah')[0]?.id,'wl-a','the artist');
 assert.equal(find('shne on')[0]?.id,'wl-c','an alias');
});

test('Type what you hear: multilingual Yoruba, Igbo, Hebrew and English phonetic search',async()=>{
 const {phoneticWord,highlightRanges}=await import('./dist/phonetic.mjs');
 const {highlightText}=await import('./dist/studio-songs.mjs');
 const {createSongStore}=await import('./song-store.mjs');
 const {DatabaseSync}=await import('node:sqlite');
 const {mkdtemp,mkdir,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const path=(await import('node:path')).default;

 // Prototype-property and gibberish safety.
 assert.equal(typeof phoneticWord('constructor'),'string');
 assert.equal(typeof phoneticWord('toString'),'string');
 assert.equal(phoneticWord('zzzzz'),'zzzzz');

 const heardSongs=[
  song('wl-heard-0001','Ẹ ṣe Baba','[Verse 1]\nẸ ṣe Baba, mo dúpẹ́ lọ́wọ́ Rẹ\nÒṣùbà rẹ mà ré o','Verse 1',{status:'checked'}),
  song('wl-heard-0002','Kábíyèsí','[Verse 1]\nKábíyèsí, Ọba àwọn ọba\nKo si eni bi re','Verse 1',{status:'book'}),
  song('wl-heard-0003','Olowogbogboro','[Verse 1]\nOlowogbogboro is turning things around\nAlagbada ina','Verse 1',{status:'book'}),
  song('wl-heard-0004','Ekwueme','[Chorus]\nEkwueme, You are the living God\nChukwu okike, Chineke nna','Chorus',{status:'checked'}),
  song('wl-heard-0005','Nara Ekele Mo','[Chorus]\nNara ekele mo\nOnye oma, O di mma, Odogwu, Ebube dike','Chorus',{status:'book'}),
  song('wl-heard-0006','Imela','[Verse 1]\nImela, Imela, Okaka\nHallelujah Hosanna to Yahweh','Verse 1',{status:'checked'}),
  song('wl-heard-0007','Worthy Is The Lamb','[Verse 1]\nWorthy is the Lamb that was slain\nAlpha and Omega, Mighty God\nEl Shaddai, Jehovah Nissi','Verse 1',{status:'checked'}),
  song('wl-heard-0008','How Great Thou Art','[Verse 1]\nO Lord my God, when I in awesome wonder\nConsider all the works Thy hands have made','Verse 1',{status:'book'}),
  song('wl-heard-0009','Amazing Grace','[Verse 1]\nAmazing grace how sweet the sound\nThat saved a wretch like me','Verse 1',{status:'checked'}),
  song('wl-heard-0010','Way Maker','[Chorus]\nWay maker, miracle worker\nPromise keeper, light in the darkness','Chorus',{status:'checked'}),
  song('wl-heard-0011','You Are Worthy Lord','[Verse 1]\nYou are worthy Lord\nUnto receive nothing false','Verse 1',{status:'book'}),
  song('wl-heard-0012','Great Is Thy Faithfulness','[Verse 1]\nGreat is Thy faithfulness O God my Father','Verse 1',{status:'book'}),
  song('wl-heard-0013','Oluṣọ-Agutan','[Verse 1]\nOluṣọ-agutan tọ wa\nṢàánú fún mi, Ṣẹ́gun fún mi','Verse 1',{status:'book'}),
 ];
 const entries=heardSongs.map(s=>searchEntry(s));
 const heardFind=q=>findInSongbook(entries,q,()=>vocabulary(entries));

 // In-memory findInSongbook checks across all hearing categories.
 assert.equal(heardFind('eshe baba')[0]?.id,'wl-heard-0001','Yoruba sh -> s/ṣ');
 assert.equal(heardFind('oshuba re')[0]?.id,'wl-heard-0001','Yoruba oshuba -> osuba');
 assert.equal(heardFind('olusho agutan')[0]?.id,'wl-heard-0013','Yoruba olusho -> oluso');
 assert.equal(heardFind('shanu fun mi')[0]?.id,'wl-heard-0013','Yoruba shanu -> sanu');
 assert.equal(heardFind('shegun fun mi')[0]?.id,'wl-heard-0013','Yoruba shegun -> segun');
 assert.equal(heardFind('kabiesi o')[0]?.id,'wl-heard-0002','Yoruba kabiesi + filler o');
 assert.equal(heardFind('obawonoba')[0]?.id,'wl-heard-0002','Yoruba merged spacing');
 assert.equal(heardFind('kosi eni bi re')[0]?.id,'wl-heard-0002','Yoruba split/merged spacing');
 assert.equal(heardFind('modupe')[0]?.id,'wl-heard-0001','Yoruba modupe -> mo dupe');
 assert.equal(heardFind('olowo boboro')[0]?.id,'wl-heard-0003','Yoruba gb -> b + spacing');
 assert.equal(heardFind('alabada ina')[0]?.id,'wl-heard-0003','Yoruba gb -> b');
 assert.equal(heardFind('ekueme')[0]?.id,'wl-heard-0004','Igbo kw -> k');
 assert.equal(heardFind('eku eme')[0]?.id,'wl-heard-0004','Igbo spacing + kw -> k');
 assert.equal(heardFind('chuku okike')[0]?.id,'wl-heard-0004','Igbo chuku -> chukwu');
 assert.equal(heardFind('shineke')[0]?.id,'wl-heard-0004','Igbo ch -> sh');
 assert.equal(heardFind('narakele mo')[0]?.id,'wl-heard-0005','Igbo vowel elision across boundary');
 assert.equal(heardFind('onyoma')[0]?.id,'wl-heard-0005','Igbo onyoma -> onye oma');
 assert.equal(heardFind('odima')[0]?.id,'wl-heard-0005','Igbo odima -> o di mma');
 assert.equal(heardFind('odogu')[0]?.id,'wl-heard-0005','Igbo gw -> g');
 assert.equal(heardFind('ehbube dike')[0]?.id,'wl-heard-0005','Igbo silent h');
 assert.equal(heardFind('imeela')[0]?.id,'wl-heard-0006','Held vowel imeela -> imela');
 assert.equal(heardFind('aleluya hosana')[0]?.id,'wl-heard-0006','Hallelujah Hosanna variants');
 assert.equal(heardFind('yawe')[0]?.id,'wl-heard-0006','Yahweh variant');
 assert.equal(heardFind('yaway')[0]?.id,'wl-heard-0006','Yahweh yaway variant');
 assert.equal(heardFind('wothi is the lam')[0]?.id,'wl-heard-0007','Non-rhotic English Worthy is the Lamb');
 assert.equal(heardFind('alfa and omega')[0]?.id,'wl-heard-0007','ph -> f');
 assert.equal(heardFind('mity god')[0]?.id,'wl-heard-0007','Silent gh');
 assert.equal(heardFind('elshadai')[0]?.id,'wl-heard-0007','El Shaddai spacing + double d');
 assert.equal(heardFind('jehova nisi')[0]?.id,'wl-heard-0007','Silent h + double s');
 assert.equal(heardFind('oh lord my god when i in awesome wonder')[0]?.id,'wl-heard-0008','oh -> o');
 assert.equal(heardFind('sweet the sound that saved a wretch')[0]?.id,'wl-heard-0009','Cross-line contiguous phrase');
 assert.equal(heardFind('sweet the sound that saved a wretch')[0]?.line,'Amazing grace how sweet the sound','Cross-line points to first line');
 assert.equal(heardFind('way meka mirakul woka')[0]?.id,'wl-heard-0010','English phonetic Way Maker Miracle Worker');
 assert.equal(heardFind('u r worthy lord')[0]?.id,'wl-heard-0011','Shorthand u r -> you are');
 assert.equal(heardFind('great is your faithfulness')[0]?.id,'wl-heard-0012','Archaic thy -> your');
 assert.equal(heardFind('you are the living god forever')[0]?.id,'wl-heard-0004','Relaxed quorum tolerates one extra/misheard word');
 assert.deepEqual(heardFind('zzzzz'),[],'Consonant spam finds nothing');

 // SQLite store end-to-end (fresh DB + CRUD sync + integrity check + pre-2.0 migration).
 const dir=await mkdtemp(path.join(tmpdir(),'wordlight-heard-'));
 const store=createSongStore({dataDir:dir});
 try{
  const imp=await store.importSongs(heardSongs);
  assert.equal(imp.body.added,heardSongs.length);
  for(const [q,wantId] of [
   ['eshe baba','wl-heard-0001'],['kabiesi o','wl-heard-0002'],['olowo boboro','wl-heard-0003'],['chuku okike','wl-heard-0004'],
   ['narakele mo','wl-heard-0005'],['aleluya hosana','wl-heard-0006'],['wothi is the lam','wl-heard-0007'],
   ['oh lord my god when i in awesome wonder','wl-heard-0008'],['sweet the sound that saved a wretch','wl-heard-0009'],
   ['way meka mirakul woka','wl-heard-0010'],['u r worthy lord','wl-heard-0011'],['olusho agutan','wl-heard-0013']
  ]){
   const r=await store.search({query:q});
   assert.equal(r.items[0]?.id,wantId,'SQLite search for "'+q+'"');
  }
  // Exact spelling ranks above sound-alike when both exist, and edits/deletes update phonetic FTS cleanly.
  const exactCopy=await store.save(editSong(newSong('Eshe Baba'),{meta:{status:'checked'},lyrics:'[Verse 1]\nEshe Baba exact spelling',arrangement:'Verse 1'}));
  const both=await store.search({query:'eshe baba'});
  assert.equal(both.items[0]?.id,exactCopy.body.id,'Exact spelling ranks first');
  assert.equal(both.items[0]?.match,undefined,'Exact hit carries no match badge');
  assert.ok(both.items.some(x=>x.id==='wl-heard-0001'&&x.match==='heard'),'Sound-alike hit surfaces right alongside exact');
  await store.remove(exactCopy.body.id);
  const afterDel=await store.search({query:'eshe baba'});
  assert.equal(afterDel.items[0]?.id,'wl-heard-0001','Phonetic match stays after deleting exact copy');
  store.close();

  const checkDb=new DatabaseSync(path.join(dir,'songs','songs.db'),{readOnly:true});
  try{
   assert.equal(checkDb.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
   assert.equal(checkDb.prepare('PRAGMA user_version').get().user_version,3);
  }finally{checkDb.close();}

  // Highlighting & XSS safety (plus no Safari < iOS 16.4 regex lookbehinds in dist/phonetic.mjs).
  const {readFile}=await import('node:fs/promises');
  const phoneticSrc=await readFile(new URL('./dist/phonetic.mjs',import.meta.url),'utf8');
  assert.ok(!/\(\?<[=!]/.test(phoneticSrc),'dist/phonetic.mjs must not use lookbehind regexes (Safari < 16.4)');
  assert.ok(highlightRanges('Ọlọ́run Ọba','olorun').length===1);
  assert.ok(highlightRanges('Ẹ ṣe Baba','eshe').length>=1);
  assert.ok(highlightRanges('Ọba àwọn ọba','obawonoba').length===1);
  assert.ok(highlightRanges("You're worthy",'you are').length>=1);
  const xssHtml=highlightText('<script>alert(1)</script> Ẹ ṣe Baba','<script> eshe');
  assert.ok(!/<script/i.test(xssHtml),'HTML tags inside lyrics/query must be escaped');
  assert.match(xssHtml,/<mark class="match-hl">Ẹ ṣe<\/mark>/);
 }finally{store.close();await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});}
});

test('Review regressions: phonetic-neighbor decoys, 1-letter final typing, stable paging, and rollback recovery',async()=>{
 const {createSongStore}=await import('./song-store.mjs');
 const {DatabaseSync}=await import('node:sqlite');
 const {mkdtemp,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const path=(await import('node:path')).default;

 // R1 + UI/UX: "way meka" still ranks Way Maker titles at the top even past 35 Igbo "Wee mekwa" lyric-body decoys.
 const decoys=Array.from({length:35},(_,i)=>song('wl-decoy-'+String(i).padStart(4,'0'),'Igbo Decoy '+i,'[Verse 1]\nWee mekwa anyi nke oma '+i,'Verse 1',{status:'book'}));
 const wayMaker=song('wl-waymaker-01','Way Maker','[Chorus]\nWay maker, miracle worker\nPromise keeper','Chorus',{status:'checked'});
 const wayMakerLong=song('wl-waymaker-02','You Are My Way Maker','[Chorus]\nYou are my way maker and light','Chorus',{status:'book'});
 const typingSongs=[
  song('wl-type-00001','I Will Praise','[Verse 1]\nI will praise Your name','Verse 1',{status:'checked'}),
  song('wl-type-00002','Mo Dupe','[Verse 1]\nMo dupe lowo Re Baba','Verse 1',{status:'checked'}),
 ];
 const dir=await mkdtemp(path.join(tmpdir(),'wordlight-reg-'));
 let store=createSongStore({dataDir:dir});
 try{
  await store.importSongs([...decoys,wayMaker,wayMakerLong,...typingSongs]);
  const r1=await store.search({query:'way meka',limit:20});
  assert.equal(r1.items[0]?.id,'wl-waymaker-01','SQLite way meka ranks Way Maker #1 past 35 Wee mekwa decoys');
  assert.equal(r1.items[1]?.id,'wl-waymaker-02','SQLite way meka ranks You Are My Way Maker #2 above body decoys');
  const memEntries=[...decoys,wayMaker,wayMakerLong].map(s=>searchEntry(s));
  const memHits=findInSongbook(memEntries,'way meka',()=>vocabulary(memEntries));
  assert.equal(memHits[0]?.id,'wl-waymaker-01','in-memory way meka ranks Way Maker #1 past 35 decoys');
  assert.equal(memHits[1]?.id,'wl-waymaker-02','in-memory way meka ranks You Are My Way Maker #2');

  // R2: 1-letter final word still prefix-matches while typing ("i w", "way m", "mo d").
  assert.equal((await store.search({query:'i w'})).items[0]?.id,'wl-type-00001');
  assert.equal((await store.search({query:'way m'})).items[0]?.id,'wl-waymaker-01');
  assert.equal((await store.search({query:'mo d'})).items[0]?.id,'wl-type-00002');

  // R3: multi-page "Show more" never repeats or skips songs even on a deep plateau (700+ deferred rows).
  const bulk=Array.from({length:700},(_,i)=>song(
   'wl-page-'+String(i).padStart(5,'0'),
   'Lord Song '+String(i).padStart(3,'0'),
   i%25===0?'[Verse 1]\nLord you are good '+i:'[Verse 1]\nLord of all '+i+'\n\n[Verse 2]\nYou reign forever '+i,
   i%25===0?'Verse 1':'Verse 1, Verse 2',
   {status:i%10===0?'checked':'book'}
  ));
  await store.importSongs(bulk);
  const pagedIds=[];
  let totalPages=0;
  for(let offset=0;;offset+=50){
   const page=await store.search({query:'lord you',offset,limit:50});
   totalPages=page.total;
   assert.ok(page.items.every(x=>x.line),'every paged lyric hit is fully refined with its matched line');
   pagedIds.push(...page.items.map(x=>x.id));
   if(pagedIds.length>=page.total||!page.items.length)break;
  }
  assert.equal(pagedIds.length,totalPages,'every matching song is returned across all pages');
  assert.equal(new Set(pagedIds).size,pagedIds.length,'zero repeated songs across all 14+ pages');
  // Uncached fresh store opening directly at page 7 returns the exact same slice as cached paging.
  const freshStore=createSongStore({dataDir:dir});
  try{
   const uncachedP7=await freshStore.search({query:'lord you',offset:300,limit:50});
   assert.deepEqual(uncachedP7.items.map(x=>x.id),pagedIds.slice(300,350),'uncached page 7 matches full paged order');
  }finally{freshStore.close();}

  // R5: rollback simulation — an older Wordlight writes & edits rows without touching phonetic_* or phonetic_stamp.
  store.close();
  const dbPath=path.join(dir,'songs','songs.db');
  const rawDb=new DatabaseSync(dbPath);
  try{
   const rolledNew=song('wl-rollback-new1','Rollback Hallelujah','[Verse 1]\nHallelujah worthy worker','Verse 1',{status:'checked'});
   const eNew=searchEntry(rolledNew,{modified:5000});
   rawDb.prepare(`INSERT INTO songs
    (id,title,author,artist,ccli,collection,category,status,modified,uses,base_rank,head,all_lyrics,squeezed,dedupe_key,lines_json,preview,song_json)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(eNew.id,eNew.name,'','','','',eNew.category,eNew.status,5000,0,30,eNew.head,eNew.all,eNew.squeezed,'rollback|hal',
     JSON.stringify(eNew.lines.map(l=>[l.text,l.words,l.section,l.position,l.page])),'',JSON.stringify(rolledNew));
   // Also simulate older Wordlight editing wl-type-00001 lyrics without updating phonetic_* columns.
   const editedSong=song('wl-type-00001','Chukwu Okike Edited','[Verse 1]\nChukwu okike reigns forever','Verse 1',{status:'checked'});
   const eEd=searchEntry(editedSong,{modified:9000});
   rawDb.prepare(`UPDATE songs SET title=?,modified=?,head=?,all_lyrics=?,squeezed=?,lines_json=?,song_json=? WHERE id=?`)
    .run(eEd.name,9000,eEd.head,eEd.all,eEd.squeezed,
     JSON.stringify(eEd.lines.map(l=>[l.text,l.words,l.section,l.position,l.page])),JSON.stringify(editedSong),'wl-type-00001');
  }finally{rawDb.close();}

  // Reopen with new song-store: stale/missing rows must self-heal on open.
  store=createSongStore({dataDir:dir});
  assert.equal((await store.search({query:'aleluya wothi woka'})).items[0]?.id,'wl-rollback-new1','song inserted after rollback is phonetically indexed on reopen');
  assert.equal((await store.search({query:'chuku okike'})).items[0]?.id,'wl-type-00001','song edited after rollback gets refreshed phonetics');
  assert.ok(!(await store.search({query:'i will praise'})).items.some(x=>x.id==='wl-type-00001'),'stale pre-edit phonetics are gone');
  store.close();
  const verifyDb=new DatabaseSync(dbPath,{readOnly:true});
  try{assert.equal(verifyDb.prepare('PRAGMA integrity_check').get().integrity_check,'ok');}finally{verifyDb.close();}
 }finally{store.close();await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});}
});
test('Skipping words by their letters never loses a close word',()=>{
 let seed=7;const next=n=>(seed=(seed*48271)%2147483647)%n,word=()=>Array.from({length:3+next(9)},()=>'aeiourstnlmky'[next(13)]).join('');
 const words=[...new Set(Array.from({length:3000},word))],index=createFuzzyIndex({minLen:3});for(const w of words)index.addWord(w);
 for(let i=0;i<150;i++){
  const typed=word(),limit=typed.length>=8?2:1,close=words.filter(w=>w!==typed&&editDistance(typed,w,limit)<=limit);
  assert.deepEqual(new Set(index.neighbors(typed,1000).slice(1)),new Set(close),typed);
 }
});
