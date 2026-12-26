// Studio Slides tab: rich slide customizer, one-click presets, header styles, layouts, scrims, shadows and
// a safe Markdown formatting toolbar. Pure markup/transform helpers so app.js stays readable and fast.
import {FONTS,THEMES,FIT_PADDING,SLIDE_PRESETS,safeColor} from './core.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const LAYOUT_OPTIONS=[
 ['title','Title'],
 ['content','Heading + text'],
 ['statement','Big statement'],
 ['quote','Quote'],
 ['split','Split layout'],
 ['list','List / steps'],
 ['announce','Announcement'],
 ['image-left','Image left'],
 ['image-right','Image right']
];
export const HEADER_STYLE_OPTIONS=[
 ['plain','Plain'],
 ['banner','Banner'],
 ['pill','Pill'],
 ['bar','Accent bar'],
 ['underline','Underline']
];
export const DISPLAY_OPTIONS=[
 ['standard','Standard'],
 ['display','Display'],
 ['condensed','Condensed'],
 ['caps','All caps']
];
export const VALIGN_OPTIONS=[['top','Top'],['center','Middle'],['bottom','Bottom']];
export const SHADOW_OPTIONS=[['none','None'],['soft','Soft'],['strong','Strong'],['outline','Outline']];
export const SCRIM_OPTIONS=[['none','None'],['card','Solid panel'],['gradient-bottom','Bottom fade'],['gradient-full','Full wash']];

const MD_BUTTONS=[
 ['h1','H1','Heading 1 (# )'],
 ['h2','H2','Heading 2 (## )'],
 ['bold','B','Bold (**text**)'],
 ['italic','I','Italic (*text*)'],
 ['mark','Mark','Highlight (==text==)'],
 ['pill','Pill','Inline badge (`text`)'],
 ['quote','“ ”','Blockquote (> )'],
 ['ul','•','Bullet list (- )'],
 ['ol','1.','Numbered list (1. )'],
 ['hr','—','Divider line (---)'],
 ['break','Split','Start a new slide (blank line)']
];

function fontOptions(value,follow=false){
 return (follow?'<option value="">Follow slide font</option>':'')+Object.entries(FONTS).map(([id,f])=>'<option value="'+id+'" '+(value===id?'selected':'')+'>'+f.name+'</option>').join('');
}
function selectOpts(list,current){
 return list.map(([id,name])=>'<option value="'+id+'" '+(current===id?'selected':'')+'>'+esc(name)+'</option>').join('');
}
function pillGroup(action,attr,list,current,ariaLabel){
 return '<div class="seg-group" role="group" aria-label="'+esc(ariaLabel)+'">'+
  list.map(([id,name])=>'<button type="button" class="seg-btn'+(current===id?' active':'')+'" data-action="'+action+'" data-'+attr+'="'+id+'" aria-pressed="'+(current===id)+'">'+esc(name)+'</button>').join('')+
 '</div>';
}
function typeControls(prefix,s){
 const title=prefix==='heading'?'Heading font':'Subheading font';
 return '<div class="field-row"><div><label class="label" for="'+prefix+'Font">'+title+'</label><select id="'+prefix+'Font">'+fontOptions(s[prefix+'Font'],true)+'</select></div>'+
  '<div class="body-tools"><label><input id="'+prefix+'Bold" type="checkbox" '+(s[prefix+'Bold']?'checked':'')+'> <b>Bold</b></label><label><input id="'+prefix+'Italic" type="checkbox" '+(s[prefix+'Italic']?'checked':'')+'> <i>Italic</i></label></div></div>';
}

export function slidesPanelMarkup({slide:s,draft,canUndo,companionReady,tip,button}){
 const themeObj=THEMES[s?.theme||draft.theme]||THEMES.midnight;
 const headColor=safeColor(s?.headerColor)||safeColor(s?.accent)||themeObj.accent;
 const headingColor=safeColor(s?.headingColor)||themeObj.fg;
 const subtitleColor=safeColor(s?.subtitleColor)||themeObj.fg;
 const bodyColor=safeColor(s?.bodyColor)||themeObj.fg;
 const bgColor=safeColor(s?.background)||themeObj.bg;
 const scrimColor=safeColor(s?.scrimColor)||bgColor;
 const presets='<div class="preset-strip" role="group" aria-label="Slide presets">'+
  SLIDE_PRESETS.map(p=>'<button type="button" class="preset-chip'+(s?.preset===p.id?' active':'')+'" data-action="slide-preset" data-preset="'+esc(p.id)+'">'+esc(p.name)+'</button>').join('')+
 '</div>';

 // Applying a quick style redraws the panel, so the group stays open while styles are being tried.
 const editing=!!s,keepOpen=!editing||(typeof document!=='undefined'&&!!document.querySelector('.slides-templates[data-editing][open]'));
 const templates='<details class="slide-group slides-templates"'+(editing?' data-editing':'')+(keepOpen?' open':'')+'><summary>+ New slide / Quick styles</summary>'+
  '<p class="mini-label">New slide</p><div class="template-buttons">'+[['title','Title'],['content','Heading + text'],['quote','Quote'],['split','Split layout']].map(([id,name])=>button(name,'template-'+id)).join('')+'</div>'+
  '<p class="mini-label">'+(editing?'Quick styles for this slide':'Quick styles')+'</p>'+presets+'</details>';

 const header='<div class="panel-head"><h3 class="section-title">Slides</h3>'+
  '<label class="inline-check" title="Keep Bible / pasted passage slides in this item"><input id="includePassage" type="checkbox" '+(draft.includePassage!==false?'checked':'')+'>Include passage</label></div>'+
  (canUndo?button('Undo removed slide','undo-slide'):'');

 if(!s){
  return header+templates+'<div class="subtle-card"><strong>Pick a layout or quick style to start.</strong><p class="hint">Turn off “Include passage” for a text-only presentation.</p></div>';
 }

 const pictureBlock=s.image
  ?'<div class="picture-controls"><label class="label" for="textImageFit">Picture'+(s.name?' · '+esc(s.name):'')+'</label><div class="field-row"><select id="textImageFit"><option value="contain" '+(s.imageFit!=='cover'?'selected':'')+'>Show whole picture</option><option value="cover" '+(s.imageFit==='cover'?'selected':'')+'>Fill screen (crop edges)</option></select>'+button('Remove picture','remove-picture')+'</div></div>'
  :'';

 const mdToolbar='<div class="md-toolbar" role="toolbar" aria-label="Markdown formatting">'+
  MD_BUTTONS.map(([kind,label,title])=>'<button type="button" class="md-btn" data-action="md-fmt" data-md="'+kind+'" title="'+esc(title)+'">'+esc(label)+'</button>').join('')+
 '</div>';

 return header+
  '<label class="label" for="textHeading">Heading</label><input class="input" id="textHeading" value="'+esc(s.heading)+'" maxlength="400" placeholder="Add a heading">'+
  '<label class="label" for="textSubtitle">Subheading</label><input class="input" id="textSubtitle" value="'+esc(s.subtitle)+'" maxlength="600" placeholder="Optional subheading">'+
  '<div class="label-row"><label class="label" for="textBody">Body text</label><label class="inline-check"><input id="textMarkdown" type="checkbox" '+(s.markdown?'checked':'')+'>Markdown</label></div>'+
  (s.markdown?mdToolbar:'')+
  '<textarea id="textBody" rows="7" maxlength="30000" placeholder="'+(s.markdown?'Supports ## Heading, **bold**, *italic*, ==highlight==, - bullets, > quote. Blank line = new slide.':'Type or paste any text. Leave a blank line to start a new slide.')+'">'+esc(s.body)+'</textarea>'+
  '<div class="body-tools"><label><input id="textBold" type="checkbox" '+(s.bold?'checked':'')+'> <b>Bold</b></label><label><input id="textItalic" type="checkbox" '+(s.italic?'checked':'')+'> <i>Italic</i></label>'+(!s.markdown?'<label><input id="textBullets" type="checkbox" '+(s.bullets?'checked':'')+'> Bullets</label>':'<input id="textBullets" type="checkbox" '+(s.bullets?'checked':'')+' hidden>')+'</div>'+
  '<div class="slide-inline-row">'+button('Highlight selected phrase','mark-selection')+tip('Select words in any field above, then click to highlight, underline, recolor or outline them.')+'</div>'+
  templates+
  '<div class="slide-edit-toolbar" role="group" aria-label="This slide">'+button('Earlier','slide-earlier')+button('Later','slide-later')+(!s.image&&companionReady?button('Attach picture','slide-attach-picture','upload'):'')+button('Duplicate','duplicate-text')+button('Delete','delete-text','','danger')+'</div>'+
  pictureBlock+
  '<div class="field-row"><div><label class="label" for="textKicker">Line above heading</label><input class="input" id="textKicker" value="'+esc(s.kicker)+'" maxlength="120" placeholder="e.g. ANNOUNCEMENT, POINT 1"></div>'+
  '<div><label class="label" for="textLayout">Layout</label><select id="textLayout">'+selectOpts(LAYOUT_OPTIONS,s.layout)+'</select></div></div>'+
  '<div class="customizer-block"><p class="mini-label">Header style</p>'+pillGroup('slide-header-style','header-style',HEADER_STYLE_OPTIONS,s.headerStyle,'Header style')+
  '<div class="field-row compact-row"><div><label class="label" for="textDisplay">Heading treatment</label><select id="textDisplay">'+selectOpts(DISPLAY_OPTIONS,s.display)+'</select></div>'+
  '<div><label class="label" for="textHeaderColor">Header accent</label><div class="color-inline"><input id="textHeaderColor" type="color" value="'+headColor+'"><button type="button" class="button ghost-sm" data-action="reset-header-color" title="Follow slide theme">Auto</button></div></div></div>'+
  '<div class="field-row compact-row"><div><label class="label" for="textAlign">Align</label><select id="textAlign">'+selectOpts([['left','Left'],['center','Center'],['right','Right']],s.align)+'</select></div>'+
  '<div><label class="label" for="textValign">Vertical position</label><select id="textValign">'+selectOpts(VALIGN_OPTIONS,s.valign)+'</select></div></div></div>'+
  '<details class="slide-group"><summary>Typography &amp; spacing</summary>'+
  typeControls('heading',s)+typeControls('subtitle',s)+
  '<div class="size-fields">'+[['Heading','textHeadingSize',s.headingSize,36,160],['Subheading','textSubtitleSize',s.subtitleSize,24,90],['Body','textBodySize',s.bodySize,28,112]].map(([name,id,value,min,max])=>'<div><label class="label" for="'+id+'">'+name+'</label><input class="input" id="'+id+'" value="'+esc(value)+'" type="number" min="'+min+'" max="'+max+'" step="2"></div>').join('')+'</div>'+
  '<div class="field-row"><div><label class="label" for="textLineHeight">Line height · '+(s.lineHeight??'Auto')+'</label><input id="textLineHeight" type="range" min="1.0" max="2.0" step="0.05" value="'+(s.lineHeight??1.4)+'"></div>'+
  '<div><label class="label" for="textTracking">Letter spacing · '+(s.tracking!==null?s.tracking+'em':'Auto')+'</label><input id="textTracking" type="range" min="-0.02" max="0.18" step="0.01" value="'+(s.tracking??0)+'"></div></div>'+
  '<div class="field-row"><label class="toggle-row"><input id="textFit" type="checkbox" '+(s.fit?'checked':'')+'>Fit to screen</label><div><label class="label" for="textFitPadding">Fit padding (px)</label><input class="input" id="textFitPadding" value="'+esc(s.fitPadding)+'" type="number" min="'+FIT_PADDING.min+'" max="'+FIT_PADDING.max+'" step="4"></div></div>'+
  '<p class="small-note" id="fitNotice">Sizes are in pixels on the 1920 × 1080 canvas.</p></details>'+
  '<details class="slide-group"><summary>Effects, scrim &amp; colors</summary>'+
  '<div class="field-row"><div><label class="label" for="textShadow">Text shadow</label><select id="textShadow">'+selectOpts(SHADOW_OPTIONS,s.shadow)+'</select></div>'+
  '<div><label class="label" for="textScrim">Background scrim</label><select id="textScrim">'+selectOpts(SCRIM_OPTIONS,s.scrim)+'</select></div></div>'+
  (s.scrim!=='none'?'<div class="field-row"><div><label class="label" for="textScrimColor">Scrim color</label><input id="textScrimColor" type="color" value="'+scrimColor+'"></div><div><label class="label" for="textScrimOpacity">Scrim opacity · '+s.scrimOpacity+'%</label><input id="textScrimOpacity" type="range" min="10" max="95" step="5" value="'+s.scrimOpacity+'"></div></div>':'')+
  '<div class="field-row"><div><label class="label" for="textTheme">Slide theme</label><select id="textTheme"><option value="">Follow Design</option>'+Object.entries(THEMES).map(([id,t])=>'<option value="'+id+'" '+(s.theme===id?'selected':'')+'>'+esc(t.name)+'</option>').join('')+'</select></div>'+
  '<div><label class="label" for="textFont">Slide font</label><select id="textFont"><option value="">Follow Design</option>'+fontOptions(s.font)+'</select></div></div>'+
  '<div class="slide-colors">'+[['Heading','textHeadingColor',headingColor],['Subhead','textSubtitleColor',subtitleColor],['Body','textBodyColor',bodyColor],['Background','textBackground',bgColor]].map(([name,id,value])=>'<div><label class="label" for="'+id+'">'+name+'</label><input id="'+id+'" type="color" value="'+value+'"></div>').join('')+'</div>'+
  button('Reset slide colors & spacing','reset-text-colors')+'</details>'+
  '<label class="label" for="textFooter">Footer / credit</label><input class="input" id="textFooter" value="'+esc(s.footer)+'" maxlength="150" placeholder="Optional source, name, or reference">';
}

// Applies a Markdown toolbar button at the textarea's current selection without losing focus.
export function applyMarkdownFormat(textarea,kind){
 if(!textarea)return null;
 const text=textarea.value,start=textarea.selectionStart??text.length,end=textarea.selectionEnd??text.length;
 const sel=text.slice(start,end);
 const lineStart=text.lastIndexOf('\n',Math.max(0,start-1))+1;
 const prefixLines=prefix=>{
  const blockEnd=text.indexOf('\n',end);
  const stop=blockEnd<0?text.length:blockEnd;
  const chunk=text.slice(lineStart,stop);
  let i=1;
  const next=chunk.split('\n').map(l=>{
   if(prefix==='1. ')return (i++)+'. '+l.replace(/^\d+\.\s+/,'');
   return l.startsWith(prefix)?l.slice(prefix.length):prefix+l;
  }).join('\n');
  return {value:text.slice(0,lineStart)+next+text.slice(stop),selStart:lineStart,selEnd:lineStart+next.length};
 };
 const wrap=(open,close,placeholder)=>{
  const inner=sel||placeholder;
  const wrapped=open+inner+close;
  return {
   value:text.slice(0,start)+wrapped+text.slice(end),
   selStart:start+open.length,
   selEnd:start+open.length+inner.length
  };
 };
 let res=null;
 if(kind==='h1')res=prefixLines('# ');
 else if(kind==='h2')res=prefixLines('## ');
 else if(kind==='quote')res=prefixLines('> ');
 else if(kind==='ul')res=prefixLines('- ');
 else if(kind==='ol')res=prefixLines('1. ');
 else if(kind==='bold')res=wrap('**','**','bold text');
 else if(kind==='italic')res=wrap('*','*','italic text');
 else if(kind==='mark')res=wrap('==','==','key phrase');
 else if(kind==='pill')res=wrap('`','`','tag');
 else if(kind==='hr'){
  const ins=(start>0&&text[start-1]!=='\n'?'\n':'')+'---\n';
  res={value:text.slice(0,start)+ins+text.slice(end),selStart:start+ins.length,selEnd:start+ins.length};
 }else if(kind==='break'){
  const ins='\n\n';
  res={value:text.slice(0,start)+ins+text.slice(end),selStart:start+ins.length,selEnd:start+ins.length};
 }
 if(!res)return null;
 textarea.value=res.value;
 textarea.focus();
 textarea.setSelectionRange(res.selStart,res.selEnd);
 return res.value;
}
