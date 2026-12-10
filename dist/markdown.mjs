// Lightweight, XSS-safe slide Markdown parser and renderer (no DOM, runs in Node and browsers).
// Supports: # / ## / ### headings, > blockquotes, - / * unordered lists, 1. ordered lists,
// --- horizontal dividers, and inline **bold**, *italic*, ==highlight==, and `pill` spans.
// Blank lines remain slide breaks (handled upstream by paginateSections).

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Parse inline formatting into plain runs: {text, b, i, mark, code}.
export function parseInline(line){
 const src=String(line??''),runs=[];
 const re=/\*\*([^*]+?)\*\*|==([^=]+?)==|`([^`]+?)`|\*([^*]+?)\*/g;
 let cursor=0,m;
 while((m=re.exec(src))!==null){
  if(m.index>cursor)runs.push({text:src.slice(cursor,m.index)});
  if(m[1]!==undefined)runs.push({text:m[1],b:true});
  else if(m[2]!==undefined)runs.push({text:m[2],mark:true});
  else if(m[3]!==undefined)runs.push({text:m[3],code:true});
  else if(m[4]!==undefined)runs.push({text:m[4],i:true});
  cursor=re.lastIndex;
 }
 if(cursor<src.length)runs.push({text:src.slice(cursor)});
 return runs.length?runs:[{text:''}];
}

// Parse slide body text into structured blocks: {type:'h1'|'h2'|'h3'|'quote'|'ul'|'ol'|'hr'|'p', ...}.
export function parseSlideMarkdown(src){
 const lines=String(src??'').replace(/\r\n?/g,'\n').split('\n');
 const blocks=[];
 let list=null;
 const flushList=()=>{if(list){blocks.push(list);list=null;}};
 for(const raw of lines){
  const trimmed=raw.trim();
  if(!trimmed){flushList();continue;}
  if(/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)){flushList();blocks.push({type:'hr'});continue;}
  const h=trimmed.match(/^(#{1,3})\s+(.+)$/);
  if(h){flushList();blocks.push({type:'h'+h[1].length,runs:parseInline(h[2].trim())});continue;}
  const q=trimmed.match(/^>\s?(.*)$/);
  if(q){flushList();blocks.push({type:'quote',runs:parseInline(q[1].trim())});continue;}
  const ul=trimmed.match(/^[-*•]\s+(.+)$/);
  if(ul){
   if(!list||list.type!=='ul'){flushList();list={type:'ul',items:[]};}
   list.items.push(parseInline(ul[1].trim()));continue;
  }
  const ol=trimmed.match(/^\d+[.)]\s+(.+)$/);
  if(ol){
   if(!list||list.type!=='ol'){flushList();list={type:'ol',items:[]};}
   list.items.push(parseInline(ol[1].trim()));continue;
  }
  flushList();
  blocks.push({type:'p',runs:parseInline(trimmed)});
 }
 flushList();
 return blocks;
}

const runsPlain=runs=>runs.map(r=>r.text).join('');

// Strips Markdown markers into clean readable plain text (for lower third, stage display, phone, slide titles, word study).
export function stripMarkdown(src,{bullet='• ',join='\n'}={}){
 const blocks=parseSlideMarkdown(src);
 if(!blocks.length)return '';
 const out=[];
 for(const b of blocks){
  if(b.type==='hr')continue;
  if(b.type==='ul'){for(const item of b.items)out.push(bullet+runsPlain(item));continue;}
  if(b.type==='ol'){b.items.forEach((item,i)=>out.push((i+1)+'. '+runsPlain(item)));continue;}
  out.push(runsPlain(b.runs));
 }
 return out.join(join);
}

// Compact plain-text blocks for Phone Remote (no raw HTML, CSP-safe).
export function markdownBlocksPlain(src,maxBlocks=12,maxChars=240){
 const blocks=parseSlideMarkdown(src),out=[];
 for(const b of blocks){
  if(out.length>=maxBlocks)break;
  if(b.type==='hr'){out.push({t:'hr',text:''});continue;}
  if(b.type==='ul'||b.type==='ol'){
   b.items.forEach((item,idx)=>{
    if(out.length<maxBlocks)out.push({t:b.type==='ol'?'oli':'li',n:idx+1,text:runsPlain(item).slice(0,maxChars)});
   });
   continue;
  }
  out.push({t:b.type,text:runsPlain(b.runs).slice(0,maxChars)});
 }
 return out;
}

// Render inline runs to safe HTML, applying Wordlight's per-word highlight function inside each text run.
function renderRunsHtml(runs,highlightFn){
 return runs.map(r=>{
  const inner=highlightFn?highlightFn(r.text):esc(r.text);
  if(r.b)return '<strong>'+inner+'</strong>';
  if(r.i)return '<em>'+inner+'</em>';
  if(r.mark)return '<mark class="md-mark">'+inner+'</mark>';
  if(r.code)return '<code class="md-pill">'+inner+'</code>';
  return inner;
 }).join('');
}

// Render Markdown slide body to safe HTML with data-base-size on every scalable block so fitStage scales proportionally.
export function renderMarkdownHtml(src,{bodySize=56,bodyColor='',bold=false,italic=false,lineHeight=null,tracking=null,highlightFn=null}={}){
 const blocks=parseSlideMarkdown(src);
 if(!blocks.length)return '';
 const size=Number(bodySize)||56;
 const baseStyle=(px,extra='')=>'font-size:'+px+'px'+(bodyColor?';color:'+bodyColor:'')+(lineHeight?';line-height:'+lineHeight:'')+(tracking!==null&&tracking!==''?';letter-spacing:'+tracking+'em':'')+extra;
 const bodyWeight=bold?'700':'400',bodySlant=italic?'italic':'normal';
 const html=blocks.map(b=>{
  if(b.type==='hr')return '<hr class="md-rule">';
  if(b.type==='h1'){const px=Math.round(size*1.45);return '<h2 class="md-h1" data-base-size="'+px+'" style="'+baseStyle(px)+'">'+renderRunsHtml(b.runs,highlightFn)+'</h2>';}
  if(b.type==='h2'){const px=Math.round(size*1.22);return '<h3 class="md-h2" data-base-size="'+px+'" style="'+baseStyle(px)+'">'+renderRunsHtml(b.runs,highlightFn)+'</h3>';}
  if(b.type==='h3'){const px=Math.round(size*1.06);return '<h4 class="md-h3" data-base-size="'+px+'" style="'+baseStyle(px)+'">'+renderRunsHtml(b.runs,highlightFn)+'</h4>';}
  if(b.type==='quote'){const px=Math.round(size*1.04);return '<blockquote class="md-quote" data-base-size="'+px+'" style="'+baseStyle(px,';font-style:italic')+'">'+renderRunsHtml(b.runs,highlightFn)+'</blockquote>';}
  if(b.type==='ul')return '<ul class="text-body text-bullets md-list" data-base-size="'+size+'" style="'+baseStyle(size,';font-weight:'+bodyWeight+';font-style:'+bodySlant)+'">'+b.items.map(it=>'<li>'+renderRunsHtml(it,highlightFn)+'</li>').join('')+'</ul>';
  if(b.type==='ol')return '<ol class="text-body text-numbered md-list" data-base-size="'+size+'" style="'+baseStyle(size,';font-weight:'+bodyWeight+';font-style:'+bodySlant)+'">'+b.items.map(it=>'<li>'+renderRunsHtml(it,highlightFn)+'</li>').join('')+'</ol>';
  return '<p class="text-body md-p" data-base-size="'+size+'" style="'+baseStyle(size,';font-weight:'+bodyWeight+';font-style:'+bodySlant)+'">'+renderRunsHtml(b.runs,highlightFn)+'</p>';
 }).join('');
 return '<div class="md-body">'+html+'</div>';
}
