// Everything a release must pass, in order, stopping at the first failure: the type check, the lint check, every test with the studio's
// browser tests required (not skipped), the release build, then the smoke check of the built package.
// The first two are development tools: run npm install once to have them. The app itself needs no packages.
//   npm run release-check
import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const repo=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const tests=JSON.parse(readFileSync(path.join(repo,'package.json'),'utf8')).scripts.test.split(/\s+/).filter(word=>word.endsWith('.mjs'));
// last-choice.test.mjs drives four browsers of its own. Together with other browser tests it held up saves for a second and
// new programs for ten on a laptop, and tests that were right failed. So it runs alone, and the others two at a time.
const alone='last-choice.test.mjs';if(!tests.includes(alone))throw new Error(alone+' is missing from the test script.');
const typescript=path.join(repo,'node_modules','typescript','bin','tsc'),eslint=path.join(repo,'node_modules','eslint','bin','eslint.js');
if(!existsSync(typescript)||!existsSync(eslint)){console.error('Release check stopped: run npm install first.');process.exit(1);}
const steps=[['Types',[typescript,'-p','.']],['Lint',[eslint,'.']],['Tests',['--test','--test-concurrency=2',...tests.filter(file=>file!==alone)]],['Tests of what the operator did last',['--test',alone]],['Build',['tools/build-portable.mjs']],['Package smoke check',['tools/smoke-package.mjs']]];
for(const [name,args] of steps){
 console.log('\n== '+name);
 const run=spawnSync(process.execPath,args,{cwd:repo,stdio:'inherit',env:{...process.env,WORDLIGHT_RELEASE_CHECK:'1'}});
 if(run.status!==0){console.error('\nRelease check stopped: '+name+' failed.');process.exit(1);}
}
console.log('\nRelease check passed.');
