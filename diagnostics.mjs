// Support and pre-service checks. Everything here only reads: the data folder, the logs and the backups. The report
// is plain text a church volunteer can paste into WhatsApp or an email, with passwords, tokens and codes taken out
// first, so asking for help never hands out access to the companion.
import {open,readdir,readFile,stat,statfs} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {cleanLibrary,activeShow} from './dist/library.mjs';

const LOG_FILES=['wordlight.log','supervisor.log','server.log','launcher.log'];
const LOG_TAIL_BYTES=64*1024,MAX_BACKUPS=40,MAX_BACKUP_BYTES=50*1024*1024,LOW_DISK_MB=500;
const BACKUP_NAME=/^session-[A-Za-z0-9._-]+\.json$/;
const fail=(status,message)=>Object.assign(new Error(message),{status});
const count=value=>Array.isArray(value)?value.length:Math.max(0,Number(value)||0);
const text=(value,max=200)=>typeof value==='string'?value.slice(0,max):'';

// Masks anything that would let someone else in: Bearer tokens, pairing codes (ABCD-EFGH-JKLM), password, token,
// API key and cookie values, song catalog keys and connection codes, and common API key shapes. Names stay so the log still makes sense.
export function redactSecrets(input){
 return String(input??'')
  .replace(/\b(authorization|cookie|set-cookie)(\s*:\s*)[^\r\n]*/gi,'$1$2[hidden]')
  .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,'Bearer [hidden]')
  .replace(/(["']?\b(?:password|passwd|pwd|api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|token|secret)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&}"']+)/gi,
   (match,label,value)=>label+(value[0]==='"'||value[0]==="'"?value[0]+'[hidden]'+value[0]:'[hidden]'))
  .replace(/([?&](?:key|api-key|token|code)=)[^&\s"']+/gi,'$1[hidden]')
  .replace(/\b[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/g,'[code hidden]')
  .replace(/\bwlc1:[A-Za-z0-9_=-]+/gi,'[code hidden]')
  .replace(/\bwlc_[A-Za-z0-9_-]+/gi,'[key hidden]')
  .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g,'[key hidden]')
  .replace(/\bAIza[0-9A-Za-z_-]{30,}\b/g,'[key hidden]')
  .replace(/\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{20,}\b/g,'[key hidden]')
  // API.Bible keys are 32 hex characters. Git hashes (40) and short builds are left alone.
  .replace(/\b[a-fA-F0-9]{32}\b/g,'[key hidden]');
}

// The end of each log, never more than 64 KB per file so a huge log cannot slow the page down.
async function tailFile(file,maxLines){
 let handle;
 try{
  handle=await open(file,'r');
  const {size}=await handle.stat(),start=Math.max(0,size-LOG_TAIL_BYTES),buffer=Buffer.alloc(size-start);
  await handle.read(buffer,0,buffer.length,start);
  let lines=buffer.toString('utf8').split(/\r?\n/);
  // Reading from the middle of the file cuts the first line in half, so it is dropped.
  if(start>0)lines=lines.slice(1);
  return lines.filter(line=>line.trim()).slice(-maxLines).map(line=>redactSecrets(line.slice(0,500)));
 }catch{return null;}
 finally{await handle?.close().catch(()=>{});}
}
export async function readRecentLogs(dataDir,maxLines=40){
 const limit=Math.min(200,Math.max(1,Math.floor(Number(maxLines))||40)),logs=[];
 for(const name of LOG_FILES){
  const lines=await tailFile(path.join(dataDir,'logs',name),limit);
  if(lines)logs.push({file:name,lines});
 }
 return logs;
}

// Backup names are UTC times (session-2026-11-16T10-23-45-123Z.json); shown in local time like the recovery notice.
function backupTimestamp(name,fallback){
 const m=/^session-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)(?:-(\d{3}))?Z?/.exec(name);
 const time=m?Date.parse(m[1]+'T'+m[2]+':'+m[3]+':'+m[4]+'.'+(m[5]||'000')+'Z'):NaN;
 return Number.isFinite(time)?time:fallback;
}
const timeLabel=ms=>new Date(ms).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});

// A backup is a whole session.json; the library inside is checked the same way a restore would check it.
function libraryFrom(saved){
 if(!saved||typeof saved!=='object'||(!saved.library&&!saved.draft))throw new Error('This backup has no shows in it.');
 const library=cleanLibrary(saved.library,saved.draft);
 return {library,showCount:library.shows.length,activeTitle:activeShow(library).draft.title};
}

const backupMetaCache=new Map();
const BACKUP_CACHE_MAX=100;
export async function listBackups(dataDir){
 const dir=path.join(dataDir,'backups');
 let names=[];try{names=(await readdir(dir)).filter(name=>BACKUP_NAME.test(name));}catch{return [];}
 // Names start with the time, so sorting the names sorts by age.
 names=names.sort().reverse().slice(0,MAX_BACKUPS);
 const inspect=async name=>{
  const file=path.join(dir,name);
  const entry={name,timeLabel:'',timestamp:0,bytes:0,showCount:0,activeTitle:'',readable:false};
  try{
   const info=await stat(file),cacheKey=file+'|'+info.size+'|'+info.mtimeMs;
   const cached=backupMetaCache.get(cacheKey);
   if(cached)return {...cached};
   entry.bytes=info.size;entry.timestamp=backupTimestamp(name,info.mtimeMs);
   if(info.size<=MAX_BACKUP_BYTES){
    const {showCount,activeTitle}=libraryFrom(JSON.parse(await readFile(file,'utf8')));
    Object.assign(entry,{showCount,activeTitle,readable:true});
   }
   entry.timeLabel=entry.timestamp?timeLabel(entry.timestamp):name;
   backupMetaCache.set(cacheKey,{...entry});
   while(backupMetaCache.size>BACKUP_CACHE_MAX)backupMetaCache.delete(backupMetaCache.keys().next().value);
   return entry;
  }catch{}
  entry.timeLabel=entry.timestamp?timeLabel(entry.timestamp):name;
  return entry;
 };
 const backups=[];
 for(let i=0;i<names.length;i+=8)backups.push(...await Promise.all(names.slice(i,i+8).map(inspect)));
 return backups;
}

// Only a plain file name inside backups/ is ever read: no folders, no "..", nothing outside the data folder.
export async function readBackupForRestore(dataDir,name){
 if(typeof name!=='string'||name.length>200||!BACKUP_NAME.test(name))throw fail(400,'That is not a Wordlight backup name.');
 const dir=path.resolve(dataDir,'backups'),file=path.resolve(dir,name);
 if(path.dirname(file)!==dir)throw fail(400,'That is not a Wordlight backup name.');
 let raw;
 try{
  const info=await stat(file);
  if(!info.isFile())throw fail(404,'That backup was not found.');
  if(info.size>MAX_BACKUP_BYTES)throw fail(422,'That backup is too large to restore.');
  raw=await readFile(file,'utf8');
 }catch(err){
  if(err.status)throw err;
  if(err.code==='ENOENT')throw fail(404,'That backup was not found.');
  throw fail(500,'That backup could not be read ('+(err.code||'error')+').');
 }
 let saved;try{saved=JSON.parse(raw);}catch{throw fail(422,'That backup is damaged and cannot be restored.');}
 try{return {name,...libraryFrom(saved)};}
 catch(err){throw fail(422,'That backup cannot be restored: '+err.message);}
}

async function diskSpace(dataDir){
 try{const s=await statfs(dataDir);return {freeMB:Math.round(Number(s.bavail)*Number(s.bsize)/1048576),totalMB:Math.round(Number(s.blocks)*Number(s.bsize)/1048576)};}
 catch{return null;}
}
function duration(seconds){
 const s=Math.max(0,Math.round(Number(seconds)||0)),h=Math.floor(s/3600),m=Math.floor(s%3600/60);
 return h?h+' h '+m+' min':m?m+' min':s+' s';
}
// Detects when both Wi-Fi and Ethernet have active private IPv4 addresses (which often breaks NDI discovery).
function networkSummary(interfaces=os.networkInterfaces()){
 const virtual=/tailscale|zerotier|hamachi|wireguard|openvpn|vpn|\bwg\d|\btun|\btap|utun|virtual|vmware|vbox|hyper-v|vethernet|docker|wsl|loopback|pseudo|bluetooth|npcap/i;
 let wifi=false,ethernet=false;
 for(const [name,addrs] of Object.entries(interfaces||{})){
  if(virtual.test(name))continue;
  const active=(addrs||[]).some(a=>!a.internal&&(a.family==='IPv4'||a.family===4));
  if(!active)continue;
  if(/wi-?fi|wlan|wireless/i.test(name))wifi=true;
  else if(/ethernet|^en\d|^eth\d/i.test(name))ethernet=true;
 }
 return {wifi,ethernet,dualWarning:wifi&&ethernet};
}
function liveSummary(live){
 if(!live||live.blank)return 'blank';
 const slide=Array.isArray(live.slides)?live.slides[live.index]:null;
 if(!slide)return 'blank';
 if(live.clearText)return 'words cleared';
 return slide.song?'song':slide.type==='passage'||slide.type==='study'?'scripture':slide.type==='text'?'text':'other';
}

// Each check is ok, warn (fix before the service) or info (fine, just not set up).
function readinessChecks({app,system,screens,content,services,disk,backups}){
 const checks=[];
 const add=(id,label,status,detail)=>checks.push({id,label,status,detail});
 add('companion','Wordlight companion','ok','Version '+(app.version||'unknown')+', running for '+duration(app.uptimeSeconds)+', using '+system.memoryMB+' MB.');
 add('bibles','Bibles',content.bibles>0?'ok':'warn',content.bibles>0?content.bibles+' installed.':'No Bible is installed. Install one before the service.');
 // The projector window and fallback window are also output views, so count OBS output views separately.
 const {output,lower,graphics,projector,window:win}=screens.viewers;
 const obsViews=Math.max(0,output-projector-win)+lower+graphics,outputs=projector+win+obsViews+screens.stageScreens;
 add('outputs','Screens and OBS',outputs>0||services.obsWs.connected?'ok':'info',
  outputs>0||services.obsWs.connected?[projector?'projector open':'',win?win+' presentation window(s)':'',obsViews?obsViews+' output view(s)':'',screens.stageScreens?screens.stageScreens+' stage screen(s)':'',services.obsWs.connected?'OBS connected':''].filter(Boolean).join(', ')+'.'
   :'No projector, output view or stage screen is open yet.');
 if(!disk)add('disk','Disk space','info','Free space could not be read on this computer.');
 else add('disk','Disk space',disk.freeMB>=LOW_DISK_MB?'ok':'warn',disk.freeMB>=LOW_DISK_MB?disk.freeMB+' MB free.':'Only '+disk.freeMB+' MB free. Free some space so shows can still be saved.');
 add('backups','Backups',backups.count?'ok':'info',backups.count?backups.count+' kept, newest '+backups.newest+'.':'No backups yet. One is made after the first change to your shows.');
 const remote=services.remote;
 add('remote','Phone remote',remote.running?'ok':remote.enabled&&remote.error?'warn':'info',
  remote.running?'Running'+(remote.phones?', '+remote.phones+' phone(s) connected':'')+'.':remote.enabled&&remote.error?remote.error:remote.enabled?'Starting.':'Off.');
 const obs=services.obsWs;
 add('obsWs','OBS scene sync',obs.connected?'ok':obs.enabled?'warn':'info',
  obs.connected?'Connected'+(obs.currentScene?', showing "'+obs.currentScene+'"':'')+'.':obs.enabled?(obs.lastError||'Not connected to OBS.'):'Off.');
 return checks;
}

function reportText(d){
 const mark={ok:'[OK]  ',warn:'[WARN]',info:'[INFO]'};
 const lines=[
  'Wordlight diagnostics',
  'Made: '+new Date(d.generatedAt).toLocaleString('en-GB'),
  'Version: '+(d.app.version||'unknown')+' (build '+(d.app.build||'dev')+')'+(d.app.preview?' preview':''),
  'System: '+d.system.platform+' '+d.system.osRelease+', Node '+d.system.node+', '+d.system.memoryMB+' MB used, '+d.system.freeMemoryMB+' MB of '+d.system.totalMemoryMB+' MB free',
  'Port: '+(d.app.port||'unknown')+', up '+duration(d.app.uptimeSeconds),
  'Content: '+d.content.bibles+' Bible(s), '+d.content.songCount+' song(s), '+d.content.showCount+' show(s), live screen is '+d.content.live,
  'Updates: '+(d.services.updates.newer?'version '+d.services.updates.latest+' is available':d.services.updates.checkError||'up to date or not checked'),
  'Listening: '+(d.services.listen.installed?d.services.listen.listening?'on':'installed, off':'not installed')+(d.services.listen.error?' ('+d.services.listen.error+')':''),
  ...(d.network?.dualWarning?['Network: Wi-Fi and Ethernet are both active (if you use NDI, turn Wi-Fi off so NDI stays steady).']:[]),
  ...(d.serviceLog?.todayEvents?['Service log: '+d.serviceLog.todayEvents+' event(s) logged today.']:[]),
  '',
  'Readiness:',
  ...d.readiness.map(c=>mark[c.status]+' '+c.label+': '+c.detail)
 ];
 for(const log of d.logs){lines.push('','Last lines of '+log.file+':',...(log.lines.length?log.lines:['(empty)']));}
 return redactSecrets(lines.join('\n'));
}

export async function buildDiagnostics({version,build,preview,dataDir,port,viewers,stageScreens,remoteStatus,obsStatus,bibles,songCount,listenState,updateStatus,live,library,uptimeSeconds,serviceLogToday=0,interfaces}=/** @type {any} */({})){
 const memory=process.memoryUsage();
 const [disk,backupList,logs]=await Promise.all([diskSpace(dataDir),listBackups(dataDir),readRecentLogs(dataDir)]);
 const app={version:text(version,40),build:text(build,80),preview:!!preview,port:Number(port)||0,uptimeSeconds:Math.round(Number(uptimeSeconds)||0)};
 const system={platform:process.platform,arch:process.arch,osRelease:os.release(),node:process.version,memoryMB:Math.round(memory.rss/1048576),
  freeMemoryMB:Math.round(os.freemem()/1048576),totalMemoryMB:Math.round(os.totalmem()/1048576)};
 const network=networkSummary(interfaces);
 const serviceLog={todayEvents:count(serviceLogToday)};
 const views=viewers&&typeof viewers==='object'?viewers:{};
 const screens={viewers:{output:count(views.output),lower:count(views.lower),graphics:count(views.graphics),studio:count(views.studio),projector:count(views.projector),window:count(views.window)},stageScreens:count(stageScreens)};
 let showCount=0,activeTitle='';
 try{showCount=library.shows.length;activeTitle=text(activeShow(library).draft.title,100);}catch{}
 const content={bibles:count(bibles),songCount:count(songCount),showCount,activeTitle,live:liveSummary(live)};
 // Only the parts that help support: no phone addresses, sign-in details, transcribed speech or passwords.
 const remote=remoteStatus||{},obs=obsStatus||{},listen=listenState||{},updates=updateStatus||{};
 const services={
  remote:{enabled:!!remote.enabled,running:!!remote.running,phones:count(remote.phones),error:text(remote.error,300)},
  obsWs:{enabled:!!obs.enabled,connected:!!obs.connected,currentScene:text(obs.currentScene,200),sceneCount:count(obs.scenes),lastError:text(obs.lastError,300)},
  listen:{installed:!!listen.installed,listening:!!listen.listening,error:text(listen.error,300)},
  updates:{newer:!!updates.newer,latest:text(updates.latest?.version,40),checkError:text(updates.checkError,300),ready:text(updates.ready?.version,40)}
 };
 const backups={count:backupList.length,newest:backupList[0]?.timeLabel||'',newestName:backupList[0]?.name||'',unreadable:backupList.filter(b=>!b.readable).length};
 const result={generatedAt:new Date().toISOString(),app,system,network,serviceLog,screens,content,services,disk,backups,logs};
 result.readiness=readinessChecks(result);
 result.report=reportText(result);
 return result;
}
