// Verse listening: batches 16 kHz mono samples into 0.25 s Int16 chunks inside the audio thread and transfers each
// buffer zero-copy (4 messages/sec instead of 125/sec), keeping PCM conversion and RMS off the studio main thread.
const CHUNK=4000;
class ListenCapture extends AudioWorkletProcessor{
 constructor(){super();this.pcm=new Int16Array(CHUNK);this.filled=0;this.sum=0;}
 process(inputs){
  const channel=inputs[0]?.[0];
  if(!channel)return true;
  for(let i=0;i<channel.length;i++){
   const s=channel[i]>1?1:channel[i]<-1?-1:channel[i];
   this.pcm[this.filled++]=(s*32767)|0;
   this.sum+=s*s;
   if(this.filled===CHUNK){
    const buf=this.pcm.buffer,level=Math.sqrt(this.sum/CHUNK);
    this.port.postMessage({pcm:buf,level},[buf]);
    this.pcm=new Int16Array(CHUNK);this.filled=0;this.sum=0;
   }
  }
  return true;
 }
}
registerProcessor('listen-capture',ListenCapture);
