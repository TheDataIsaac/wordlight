// One click puts the audience output on the projector, full screen, with nothing else on it. It runs in its own browser
// window in kiosk mode: no tabs and no taskbar, it stays full screen through a reload, and a hidden studio tab cannot
// slow it down. The browser has its own profile folder in the data folder, so the operator's browser is left alone.
import {spawn,execFile} from 'node:child_process';
import {access,rm} from 'node:fs/promises';
import path from 'node:path';

const PROFILE='projector-browser',COMMAND_MS=8000;
const CHROME_BLOAT_DIRS=['component_crx_cache','optimization_guide_model_store','WasmTtsEngine','OnDeviceHeadSuggestModel','Safe Browsing','extensions_crx_cache','BrowserMetrics','ActorSafetyLists'];
const fail=(status,message)=>Object.assign(new Error(message),{status});
const powershell=(script,run)=>new Promise((resolve,reject)=>run('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{timeout:COMMAND_MS,windowsHide:true},(err,stdout)=>err?reject(err):resolve(String(stdout))));
const LIST_SCREENS="Add-Type -AssemblyName System.Windows.Forms;[System.Windows.Forms.Screen]::AllScreens|ForEach-Object{$b=$_.Bounds;'{0},{1},{2},{3},{4},{5}' -f $_.Primary,$b.X,$b.Y,$b.Width,$b.Height,$_.DeviceName}";
// Only the window using this exact folder: another copy of Wordlight on this laptop keeps its projector. Chrome's own
// helper processes write the folder in quotes (--user-data-dir="C:\..."), so a quote after = is allowed.
const closeScript=folder=>"Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' or Name='msedge.exe'\"|Where-Object{$_.CommandLine -match ('--user-data-dir=\"?'+[regex]::Escape('"+folder.replace(/'/g,"''")+"')+'(\"|\\s|$)')}|ForEach-Object{Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue}";

// One line per screen: primary,x,y,width,height,device name. Lists from older versions, without the device name, still
// work. Windows names screens like \\.\DISPLAY2; the id keeps only letters, digits, - and _ so it is safe to save and
// send back. The label is what the operator sees in the display picker.
export function parseScreens(text){
 return String(text).split(/\r?\n/).map(line=>line.trim().split(',')).filter(cells=>(cells.length===5||cells.length===6)&&cells.slice(1,5).every(n=>n.trim()!==''&&Number.isFinite(Number(n))))
  .map(([primary,x,y,width,height,device=''],i)=>{
   const isPrimary=primary==='True',id=device.replace(/[^A-Za-z0-9_-]/g,'').slice(0,64)||'display-'+(i+1);
   return {id,label:(isPrimary?'Main screen':'Display '+(i+1))+' · '+Number(width)+' × '+Number(height),
    primary:isPrimary,x:Number(x),y:Number(y),width:Number(width),height:Number(height)};
  });
}
// The display the operator picked, while it is still connected; otherwise the first screen that is not the main one.
// With a duplicated display Windows reports one screen, so the operator is told to choose Extend.
export function chooseProjector(screens,preferredId=''){
 const preferred=preferredId?screens.find(s=>s.id===preferredId):null;
 return preferred||screens.find(s=>!s.primary)||null;
}
export function browserPaths(env=process.env){
 const roots=[env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA].filter(Boolean);
 return [...roots.map(root=>path.win32.join(root,'Google','Chrome','Application','chrome.exe')),...roots.map(root=>path.win32.join(root,'Microsoft','Edge','Application','msedge.exe'))];
}
// The position only has to land on the projector: kiosk mode then fills that screen. Background throttling stays off
// so the output runs at full speed when another window has focus, while Chrome background downloads and ML/TTS
// components are disabled so the localhost projector profile stays small (~25 MB instead of 225+ MB).
export function browserArgs(url,screen,profile){
 return ['--user-data-dir='+profile,'--kiosk','--window-position='+(screen.x+50)+','+(screen.y+50),'--no-first-run','--no-default-browser-check','--disable-session-crashed-bubble','--hide-crash-restore-bubble','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--disable-extensions','--disable-sync','--disable-component-update','--disable-default-apps','--disable-background-networking','--no-pings','--disable-features=OptimizationHints,MediaRouter,Translate,AutofillServerCommunication','--disk-cache-size=10485760',url];
}
export function createProjector({url,dataDir,platform=process.platform,env=process.env,exists=access,run=execFile,start=spawn}){
 const profile=path.join(dataDir,PROFILE);
 async function findBrowser(){
  for(const file of browserPaths(env)){try{await exists(file);return file;}catch{}}
  throw fail(404,'Chrome or Edge was not found on this computer.');
 }
 // The connected screens, for the display picker. Other systems have no projector button, so their list is empty.
 async function listScreens(){
  if(platform!=='win32')return [];
  try{return parseScreens(await powershell(LIST_SCREENS,run));}catch{throw fail(500,'Windows did not say which screens are connected.');}
 }
 return {
  listScreens,
  async open(preferredId=''){
   if(platform!=='win32')throw fail(400,'The projector button works on Windows only.');
   const browser=await findBrowser();
   const screen=chooseProjector(await listScreens(),String(preferredId||''));
   if(!screen)throw fail(409,'No projector found. Press Windows+P and choose Extend.');
   // Clear any Chrome background component caches accumulated by older versions without blocking launch.
   for(const dir of CHROME_BLOAT_DIRS)rm(path.join(profile,dir),{recursive:true,force:true}).catch(()=>{});
   const child=start(browser,browserArgs(url,screen,profile),{detached:true,stdio:'ignore',windowsHide:false});
   child.on('error',()=>{});child.unref();
   return {ok:true,screen:{id:screen.id,label:screen.label,width:screen.width,height:screen.height}};
  },
  // Only windows using this profile folder are closed, never the operator's own browser.
  async close(){
   if(platform!=='win32')return {ok:true};
   try{await powershell(closeScript(profile),run);}catch{throw fail(500,'The projector window could not be closed. Click it and press Alt+F4.');}
   return {ok:true};
  }
 };
}
