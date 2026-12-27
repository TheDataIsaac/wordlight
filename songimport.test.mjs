// Songs from other programs: SongSelect (.usr and .txt), OpenLyrics, ChordPro and plain text. The lyrics below are made up.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createSongStore} from './song-store.mjs';
import {songToText,arrangementText,newSong,editSong} from './dist/songs.mjs';
import {fromSongSelectUsr,fromSongSelectText,fromOpenLyrics,fromChordPro,fromPlainText,songFromImportedFile,decodeSongFile,rtfToText,fromEasyWorship} from './dist/song-import.mjs';

const sections=song=>song.sections.map(s=>[s.label,s.slides]);
const order=song=>arrangementText(song);

test('A SongSelect .usr file keeps its sections, author, copyright and CCLI number',()=>{
 const usr=['[File]','Type=SongSelect Import File','Version=3.0','[S A1234567]','Title=Morning Light','Author=Ann Writer | Ben Composer','Copyright=2020 Sample Music','Admin=Sample Admin','Keys=G',
  'Fields=Verse 1/tChorus/tVerse 2','Words=First line of the verse/nSecond line of the verse/tChorus line one/nChorus line two/tAnother verse line/nLast line'].join('\r\n');
 const song=fromSongSelectUsr(usr);
 assert.equal(song.title,'Morning Light');
 assert.deepEqual(sections(song),[['Verse 1',['First line of the verse\nSecond line of the verse']],['Chorus',['Chorus line one\nChorus line two']],['Verse 2',['Another verse line\nLast line']]]);
 assert.deepEqual([song.meta.author,song.meta.copyright,song.meta.ccli],['Ann Writer, Ben Composer','2020 Sample Music','1234567']);
 assert.equal(order(song),'Verse 1, Chorus, Verse 2');
});

test('A SongSelect lyrics .txt reads its headings and its footer',()=>{
 const txt=`Morning Light

Verse 1
First line of the verse
Second line of the verse

Chorus
Chorus line one
Chorus line two

Verse 2
Another verse line

CCLI Song # 7654321
Ann Writer
© 2020 Sample Music
For use solely with the SongSelect® Terms of Use. All rights reserved. www.ccli.com
CCLI License # 11111`;
 const song=fromSongSelectText(txt);
 assert.equal(song.title,'Morning Light');
 assert.deepEqual(song.sections.map(s=>s.label),['Verse 1','Chorus','Verse 2']);
 assert.deepEqual([song.meta.ccli,song.meta.author,song.meta.copyright],['7654321','Ann Writer','2020 Sample Music']);
 assert.ok(!songToText(song).includes('CCLI'),'the footer is not part of the lyrics');
});

test('OpenLyrics keeps the verse order, splits slides at <lines>, joins v1a and v1b, and drops chords and tags',()=>{
 const xml=`<?xml version="1.0" encoding="UTF-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.9">
 <properties><titles><title>River &amp; Stone</title></titles><authors><author>Ann Writer</author><author type="music">Ben Composer</author></authors>
  <copyright>2019 Sample</copyright><ccliNo>222333</ccliNo><verseOrder>v1 c v2 c c</verseOrder></properties>
 <lyrics>
  <verse name="v1a"><lines>First <chord name="G"/>line<br/>Second line</lines></verse>
  <verse name="v1b"><lines>Third line<br/><tag name="i">Fourth</tag> line</lines></verse>
  <verse name="c"><lines>Chorus one<br/>Chorus two</lines><lines>Chorus three</lines></verse>
  <verse name="v2"><lines><!-- comment -->Verse two line</lines></verse>
 </lyrics>
</song>`;
 const song=fromOpenLyrics(xml);
 assert.equal(song.title,'River & Stone');
 assert.deepEqual(sections(song),[['Verse 1',['First line\nSecond line','Third line\nFourth line']],['Chorus',['Chorus one\nChorus two','Chorus three']],['Verse 2',['Verse two line']]]);
 assert.equal(order(song),'Verse 1, Chorus, Verse 2, Chorus, Chorus','a chorus written twice is sung twice');
 assert.deepEqual([song.meta.author,song.meta.ccli],['Ann Writer, Ben Composer','222333']);
});

test('ChordPro loses its chords and keeps its title, chorus block and named verses',()=>{
 const cho=`{title: Open Door}
{artist: Ann Writer}
{ccli: 555}
# a comment line
[G]First line of [C]verse one
Second [D]line

{start_of_chorus}
[G]Chorus words here
Chorus second line
{end_of_chorus}

{comment: Verse 2}
Second verse words`;
 const song=fromChordPro(cho);
 assert.equal(song.title,'Open Door');
 assert.deepEqual(sections(song),[['Verse 1',['First line of verse one\nSecond line']],['Chorus',['Chorus words here\nChorus second line']],['Verse 2',['Second verse words']]]);
 assert.deepEqual([song.meta.author,song.meta.ccli],['Ann Writer','555']);
});

test('Plain text: headings or [markers] make sections, otherwise each paragraph is a slide; the file name is the title',()=>{
 const plain=fromPlainText('Line one\nLine two\n\nLine three\n\nLine four','Simple Song');
 assert.deepEqual(sections(plain),[['Verse 1',['Line one\nLine two','Line three','Line four']]]);
 const marked=fromPlainText('[Verse 1]\nA\n\n[Chorus]\nB\n\n[Verse 1]\nA','Marked');
 assert.deepEqual(sections(marked).map(s=>s[0]),['Verse 1','Chorus'],'the same section twice is one section');
 assert.equal(order(marked),'Verse 1, Chorus, Verse 1');
 const headed=fromPlainText('Verse 1:\nA\n\nchorus\nB','Headed');
 assert.deepEqual(sections(headed).map(s=>s[0]),['Verse 1','Chorus']);
});

test('The reader is chosen from the file name and content, and an empty file says why it failed',()=>{
 assert.equal(songFromImportedFile('song.usr','Title=X\nFields=Verse 1\nWords=a/nb').title,'X');
 assert.equal(songFromImportedFile('export.xml','<song xmlns="http://openlyrics.info/namespace/2009/song"><properties><titles><title>Y</title></titles></properties><lyrics><verse name="v1"><lines>y</lines></verse></lyrics></song>').title,'Y');
 assert.equal(songFromImportedFile('chords.cho','[C]words').title,'chords');
 assert.equal(songFromImportedFile('Morning_Light.txt','some words\nmore words').title,'Morning Light');
 assert.equal(songFromImportedFile('lyrics.txt','Title\n\nVerse 1\nwords\n\nCCLI Song # 9').meta.ccli,'9');
 assert.throws(()=>songFromImportedFile('empty.txt','   \n\n'),/No lyrics/);
});

test('Song files in UTF-16 or an old Windows code page are read; binary files such as ProPresenter 7 .pro are refused',()=>{
 const usr='Title=Wide Text\r\nFields=Verse 1\r\nWords=Line with é accent/nSecond line';
 const utf16=Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(usr,'utf16le')]);
 assert.equal(songFromImportedFile('a.usr',decodeSongFile(utf16)).title,'Wide Text');
 assert.match(decodeSongFile(Buffer.from(usr,'utf16le')),/é accent/,'UTF-16 without a mark');
 assert.match(decodeSongFile(Buffer.from([0x63,0x61,0x66,0xe9])),/café/,'Windows-1252');
 assert.equal(decodeSongFile(Buffer.from('\uFEFFHello','utf8')),'Hello','UTF-8 mark dropped');
 const binary=Buffer.from([0x0a,0x12,0x00,0x08,0x01,0x12,0x0c,0x00,0x8f,0x01,0x00,0x22]);
 assert.throws(()=>decodeSongFile(binary,'Song.pro'),/ProPresenter/);
 assert.throws(()=>decodeSongFile(binary,'thing.txt'),/not a text song file/);
 assert.throws(()=>songFromImportedFile('Song.pro','Just some words'),/not ChordPro/);
 assert.equal(songFromImportedFile('Song.pro','{title: Real ChordPro}\n[C]words').title,'Real ChordPro');
});

test('EasyWorship words (RTF) become sections and slides; accents and Unicode letters survive',()=>{
 const rtf=String.raw`{\rtf1\ansi\deff0{\fonttbl{\f0 Tahoma;}}{\colortbl ;\red0\green0\blue0;}{\*\generator Riched20;}\pard\f0\fs24 Verse 1\par First line caf\'e9\par Second \u7865?line\par\par Chorus\par Chorus words\par}`;
 assert.equal(rtfToText(rtf),'Verse 1\nFirst line café\nSecond ẹline\n\nChorus\nChorus words');
 const song=fromEasyWorship({title:'EW Song',author:'Ann Writer / Ben Composer',copyright:'2020 Sample',ccli:'12 34',words:rtf});
 assert.deepEqual(sections(song),[['Verse 1',['First line café\nSecond ẹline']],['Chorus',['Chorus words']]]);
 assert.deepEqual([song.meta.author,song.meta.ccli],['Ann Writer, Ben Composer','1234']);
});

test('ProPresenter 6 files: groups become sections, RTF or plain text slides are read, and the arrangement is kept',()=>{
 const b64=s=>Buffer.from(s,'utf8').toString('base64');
 const slide=inner=>'<RVDisplaySlide uuid="s"><array rvXMLIvarName="displayElements"><RVTextElement displayName="Text">'+inner+'</RVTextElement></array></RVDisplaySlide>';
 const xml=`<?xml version="1.0" encoding="utf-8"?>
<RVPresentationDocument CCLISongTitle="Bright Morning" CCLIAuthor="Ann Writer" CCLICopyrightYear="2018" CCLIPublisher="Sample Music" CCLISongNumber="987654" versionNumber="600">
 <array rvXMLIvarName="groups">
  <RVSlideGrouping name="Verse 1" uuid="g1"><array rvXMLIvarName="slides">${slide('<NSString rvXMLIvarName="RTFData">'+b64(String.raw`{\rtf1\ansi First line caf\'e9\par Second line}`)+'</NSString>')}${slide('<NSString rvXMLIvarName="PlainText">'+b64('Third line\nFourth line')+'</NSString>')}</array></RVSlideGrouping>
  <RVSlideGrouping name="Chorus" uuid="g2"><array rvXMLIvarName="slides">${slide('<NSString rvXMLIvarName="RTFData">'+b64(String.raw`{\rtf1 Chorus line}`)+'</NSString>')}</array></RVSlideGrouping>
 </array>
 <array rvXMLIvarName="arrangements"><RVSongArrangement name="Main" uuid="a1"><array rvXMLIvarName="groupIDs"><NSString>g1</NSString><NSString>g2</NSString><NSString>g2</NSString></array></RVSongArrangement></array>
</RVPresentationDocument>`;
 const song=songFromImportedFile('Bright Morning.pro6',xml);
 assert.equal(song.title,'Bright Morning');
 assert.deepEqual(sections(song),[['Verse 1',['First line café\nSecond line','Third line\nFourth line']],['Chorus',['Chorus line']]]);
 assert.equal(order(song),'Verse 1, Chorus, Chorus');
 assert.deepEqual([song.meta.author,song.meta.copyright,song.meta.ccli],['Ann Writer','2018 Sample Music','987654']);
});

test('ProPresenter: two groups with the same name keep their own words in the arrangement; a damaged slide stops that song',()=>{
 const b64=s=>Buffer.from(s,'utf8').toString('base64');
 const slide=inner=>'<RVDisplaySlide uuid="s"><array rvXMLIvarName="displayElements"><RVTextElement displayName="Text">'+inner+'</RVTextElement></array></RVDisplaySlide>';
 const plain=text=>slide('<NSString rvXMLIvarName="PlainText">'+text+'</NSString>');
 const doc=groups=>'<RVPresentationDocument CCLISongTitle="Twice"><array rvXMLIvarName="groups">'+groups+'</array><array rvXMLIvarName="arrangements"><RVSongArrangement uuid="a1"><array rvXMLIvarName="groupIDs"><NSString>g1</NSString><NSString>g2</NSString><NSString>g1</NSString></array></RVSongArrangement></array></RVPresentationDocument>';
 const song=songFromImportedFile('Twice.pro6',doc('<RVSlideGrouping name="Chorus" uuid="g1"><array>'+plain(b64('First chorus'))+'</array></RVSlideGrouping><RVSlideGrouping name="Chorus" uuid="g2"><array>'+plain(b64('Second chorus'))+'</array></RVSlideGrouping>'));
 assert.deepEqual(sections(song),[['Chorus',['First chorus']],['Chorus 2',['Second chorus']]]);
 assert.equal(order(song),'Chorus, Chorus 2, Chorus');
 assert.throws(()=>songFromImportedFile('Twice.pro6',doc('<RVSlideGrouping name="Chorus" uuid="g1"><array>'+plain(b64('Fine'))+plain('%%not base64%%')+'</array></RVSlideGrouping>')),/slide 2.*damaged/);
 assert.throws(()=>songFromImportedFile('Bad.pro6',doc('<RVSlideGrouping name="Verse 1" uuid="g1"><array>'+plain('/w==')+'</array></RVSlideGrouping>')),/slide 1.*damaged/,'text that is not UTF-8 is damaged');
});

test('Real-file shapes: ChordPro {c: Chorus} repeats the chorus, OpenLP chord tags stay off the screen, SongSelect authors split on |',()=>{
 const swing=songFromImportedFile('swing.chordpro','{title:Swing Low}\n{start_of_chorus}\nSwing [D]low, sweet [G]chariot\n{end_of_chorus}\n\nI looked over Jordan\n\n{c:Chorus}\n\nIf you get there before I do\n{c:Chorus}\n');
 assert.deepEqual(sections(swing),[['Chorus',['Swing low, sweet chariot']],['Verse 1',['I looked over Jordan']],['Verse 2',['If you get there before I do']]]);
 assert.equal(order(swing),'Chorus, Verse 1, Chorus, Verse 2, Chorus');
 // A heading followed straight away by words heads new words, even when the name was used before.
 const plain=songFromImportedFile('p.chordpro','{title:P}\n{c: Verse}\nFirst verse\n{c: Chorus}\nThe chorus\n{c: Verse}\nSecond verse\n{c: Chorus}\n');
 assert.deepEqual(sections(plain),[['Verse',['First verse']],['Chorus',['The chorus']],['Verse 2',['Second verse']]]);
 assert.equal(order(plain),'Verse, Chorus, Verse 2, Chorus');
 const two=songFromImportedFile('t.chordpro','{title:T}\n{c: Chorus}\nFirst chorus\n\n{c: Verse 1}\nA verse\n{c: Chorus}\nOther chorus words\n');
 assert.deepEqual(sections(two),[['Chorus',['First chorus']],['Verse 1',['A verse']],['Chorus 2',['Other chorus words']]]);
 // A chorus written out again with the same words is the same chorus, sung again.
 const full=songFromImportedFile('f.chordpro','{title:F}\n{c: Chorus}\nThe chorus\n{c: Verse 1}\nA verse\n{c: Chorus}\nThe chorus\n');
 assert.deepEqual(sections(full),[['Chorus',['The chorus']],['Verse 1',['A verse']]]);
 assert.equal(order(full),'Chorus, Verse 1, Chorus');
 // Every place a merged chorus is sung is kept, also when it is named again later.
 const again=songFromImportedFile('h.chordpro','{title:H}\n{c:Chorus}\nA\n{c:Chorus}\nA\n{c:Chorus 2}\n');
 assert.deepEqual(sections(again),[['Chorus',['A']]]);
 assert.equal(order(again),'Chorus, Chorus, Chorus');
 // After a merged one, the next chorus with new words is Chorus 2.
 const gap=songFromImportedFile('g.chordpro','{title:G}\n{c: Chorus}\nThe chorus\n{c: Verse 1}\nA verse\n{c: Chorus}\nThe chorus\n{c: Verse 2}\nB verse\n{c: Chorus}\nNew chorus words\n');
 assert.deepEqual(sections(gap).map(s=>s[0]),['Chorus','Verse 1','Verse 2','Chorus 2']);
 assert.equal(order(gap),'Chorus, Verse 1, Chorus, Verse 2, Chorus 2');
 // A chorus marked again straight after its own words is sung twice.
 const twice=songFromImportedFile('c.chordpro','{title:C}\n{c:Chorus}\nThe chorus\n{c:Chorus}\n\n{c:Verse 1}\nA verse\n');
 assert.equal(order(twice),'Chorus, Chorus, Verse 1');
 const openlp=songFromImportedFile('d.xml','<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8"><properties><titles><title>T</title></titles></properties><lyrics><verse name="v1"><lines><tag name="c">[D]</tag>Holy <tag name="c">[Ami]</tag>Spirit<br/>co<chord name="G"/>me &#99999999;</lines></verse></lyrics></song>');
 assert.deepEqual(sections(openlp),[['Verse 1',['Holy Spirit\ncome']]]);
 assert.equal(songFromImportedFile('s.txt','Test Song\n\nVerse 1\nLine one\n\nCCLI Song # 123\nAuthor One | Author Two\n© 2011 Someone\n').meta.author,'Author One, Author Two');
});

test('RTF: a \\uc setting ends with its group',()=>{
 assert.equal(rtfToText(String.raw`{\rtf1 {\uc0 a\u233 b}c\u7865?d}`),'aébcẹd');
});

test('Damaged or hostile files take time in proportion to their size: unclosed tags, chords, quotes, blank lines, spaces',()=>{
 const openlyrics=b=>'<song xmlns="http://openlyrics.info/namespace/2009/song"><properties><titles><title>T</title></titles></properties><lyrics>'+b+'</lyrics></song>';
 const files=[
  ['a.xml',openlyrics('<verse name="v1"><lines>a'.repeat(40000))],
  ['b.xml',openlyrics('<verse name="v1"><lines>'+'<!--'.repeat(200000)+'</lines></verse>')],
  ['a.pro6','<RVPresentationDocument CCLISongTitle="x">'+'<RVSlideGrouping name="a">'.repeat(40000)+'</RVPresentationDocument>'],
  ['b.pro6','<RVPresentationDocument'+' CCLIAuthor="'.repeat(80000)+'>'],
  ['d.pro6','<RVPresentationDocument CCLISongTitle="x"><RVSlideGrouping name="V"><RVDisplaySlide><RVTextElement><NSString'+' rvXMLIvarName="PlainText"'.repeat(12000)+'</RVTextElement></RVDisplaySlide></RVSlideGrouping></RVPresentationDocument>'],
  ['a.chordpro','{title:x}\n'+'[G'.repeat(300000)],
  ['a.txt','Title\n'+'\n'.repeat(1000000)],
  ['b.txt','Title\n\nVerse'+' '.repeat(1000000)+'x'],
  ['c.pro6','<RVPresentationDocument CCLISongTitle="x"><RVSlideGrouping name="Verse'+' '.repeat(500000)+'x"></RVSlideGrouping></RVPresentationDocument>'],
 ];
 for(const [name,text] of files){
  const start=performance.now();
  try{songFromImportedFile(name,text);}catch{}
  assert.ok(performance.now()-start<1500,name+' took '+Math.round(performance.now()-start)+' ms');
 }
 const start=performance.now();rtfToText('{\rtf1 '+' '.repeat(1000000)+'}');
 assert.ok(performance.now()-start<1500,'RTF spaces');
});
test('A large import lets the rest of Wordlight run in between, and still goes in whole or not at all',async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-bulk-')),songs=Array.from({length:700},(_,i)=>editSong(newSong('Bulk '+i),{lyrics:'[Verse 1]\nLine '+i+' of the river\nMorning '+(i*7),arrangement:'Verse 1'}));
 const store=createSongStore({dataDir});
 try{
  // Counted while the import runs: with 700 songs at 150 a time, each of its stages stops several times.
  let turns=0,running=true;const count=()=>{if(running){turns++;setImmediate(count);}};
  await store.ensureOpen();setImmediate(count);
  const done=await store.importSongs(songs);running=false;
  assert.deepEqual([done.code,done.body.added,done.body.failed],[200,700,0]);assert.ok(turns>=12,'other work ran '+turns+' times');
  assert.equal(await store.count(),700);assert.equal((await store.search({query:'river 699'})).items[0].name,'Bulk 699');
  assert.equal((await store.importSongs(songs)).body.skipped,700);
  // The last song of the next import is refused by the database, long after the first batches were written.
  store.close();const {DatabaseSync}=await import('node:sqlite'),db=new DatabaseSync(path.join(dataDir,'songs','songs.db'));
  try{db.exec("CREATE TRIGGER fail_late BEFORE INSERT ON songs WHEN new.title='Late 399' BEGIN SELECT RAISE(ABORT,'disk full'); END;");}finally{db.close();}
  const late=Array.from({length:400},(_,i)=>editSong(newSong('Late '+i),{lyrics:'[Verse 1]\nEvening '+i,arrangement:'Verse 1'}));
  // A search in the middle must not remember songs that are then taken back.
  const failing=store.importSongs(late),search=(async()=>{for(let i=0;i<20;i++){await new Promise(r=>setImmediate(r));await store.search({query:'evening'}).catch(()=>{});}})();
  await assert.rejects(failing,/nothing was imported/);await search;
  assert.equal(await store.count(),700);assert.equal((await store.search({query:'evening'})).total,0);
 }finally{store.close();await rm(dataDir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
});
