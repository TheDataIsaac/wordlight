// Verse listening: the speech recognition process. listen.mjs starts it with fork() and lowered priority, sends it
// audio (16 kHz mono, 16-bit) and receives the words heard. It runs apart from the companion so that a slow computer
// only delays the words, never the screen, and so a crash here never stops Wordlight.
// Messages in:  {type:'audio', samples:Int16 buffer}  {type:'reset'}
// Messages out: {type:'ready'}  {type:'partial', text}  {type:'phrase', text, seconds}  {type:'error', message}
//               {type:'ack'} after each piece of audio, so listen.mjs knows how far behind recognition is
import {createRequire} from 'node:module';
import path from 'node:path';

const [engineDir,modelDir,threads='1']=process.argv.slice(2);
// Adaptive silence gate: skip neural decoding during quiet periods (saves ~58% of a CPU core on Desk), while letting
// trailing silence run for 2.75 s after speech so sherpa-onnx endpoints phrases naturally.
const SPEECH_RMS=0.004,HANGOVER_CHUNKS=11;
let recognizer,stream,heardSeconds=0;
try{
 const sherpa=createRequire(path.join(engineDir,'package.json'))('sherpa-onnx-node');
 recognizer=new sherpa.OnlineRecognizer({
  featConfig:{sampleRate:16000,featureDim:80},
  modelConfig:{transducer:{encoder:path.join(modelDir,'encoder.int8.onnx'),decoder:path.join(modelDir,'decoder.int8.onnx'),joiner:path.join(modelDir,'joiner.int8.onnx')},
   tokens:path.join(modelDir,'tokens.txt'),numThreads:Number(threads),provider:'cpu',debug:0},
  decodingMethod:'greedy_search',
  // A phrase ends after a short pause (1 s once words were heard) or after 15 s of speech, whichever comes first.
  enableEndpoint:true,rule1MinTrailingSilence:2.4,rule2MinTrailingSilence:1.0,rule3MinUtteranceLength:15,
 });
 stream=recognizer.createStream();
 process.send({type:'ready'});
}catch(err){process.send({type:'error',message:'The speech engine could not start: '+(err?.message||err)});process.exit(1);}

let lastPartial='',active=false,silentChunks=0,reusable=new Float32Array(4000);
process.on('message',message=>{
 if(message?.type==='reset'){stream=recognizer.createStream();lastPartial='';active=false;silentChunks=0;return;}
 if(message?.type!=='audio')return;
 const raw=message.samples;
 const view=raw instanceof Uint8Array?raw:Buffer.from(raw);
 const count=view.byteLength>>1;
 if(count===0){process.send({type:'ack'});return;}
 // Read Int16 samples without copying when aligned, and reuse one Float32Array across chunks.
 const pcm=(view.byteOffset&1)===0?new Int16Array(view.buffer,view.byteOffset,count):new Int16Array(view.slice().buffer);
 if(reusable.length<count)reusable=new Float32Array(count);
 const samples=reusable.length===count?reusable:reusable.subarray(0,count);
 let sumSq=0;
 for(let i=0;i<count;i++){const v=pcm[i]/32768;samples[i]=v;sumSq+=v*v;}
 const rms=Math.sqrt(sumSq/count);
 heardSeconds+=count/16000;
 if(rms>=SPEECH_RMS){active=true;silentChunks=0;}
 else if(!active){process.send({type:'ack'});return;}
 else{silentChunks++;}
 stream.acceptWaveform({samples,sampleRate:16000});
 while(recognizer.isReady(stream))recognizer.decode(stream);
 const text=recognizer.getResult(stream).text.trim();
 if(recognizer.isEndpoint(stream)||silentChunks>HANGOVER_CHUNKS){
  if(text)process.send({type:'phrase',text,seconds:heardSeconds});
  recognizer.reset(stream);lastPartial='';
  if(silentChunks>HANGOVER_CHUNKS){active=false;silentChunks=0;}
 }else if(text!==lastPartial){lastPartial=text;process.send({type:'partial',text});}
 process.send({type:'ack'});
});
process.on('disconnect',()=>process.exit(0));
