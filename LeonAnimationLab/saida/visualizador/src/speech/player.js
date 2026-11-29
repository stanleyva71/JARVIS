import { SpeechFace } from './face.js';
import { estimateTimeline, readTimeline, sampleTimeline } from './alignment.js';

async function decode(context,{audio,sampleRate,channels=1,format}) {
  if (audio instanceof AudioBuffer) return audio;
  if (audio instanceof Blob) audio=await audio.arrayBuffer();
  if (format==='s16le') {
    const view=audio instanceof ArrayBuffer ? new DataView(audio) :
      new DataView(audio.buffer,audio.byteOffset,audio.byteLength);
    if(view.byteLength%2) throw new Error('PCM s16le incompleto.');
    audio=Int16Array.from({length:view.byteLength/2},(_,i)=>view.getInt16(i*2,true));
  }
  if (audio instanceof ArrayBuffer) return context.decodeAudioData(audio.slice(0));
  if (!(audio instanceof Float32Array || audio instanceof Int16Array)) throw new Error('Formato de áudio inválido.');
  if (!Number.isInteger(channels)||channels<1||channels>32||!audio.length||audio.length%channels||
      !Number.isInteger(sampleRate)||sampleRate<=0) throw new Error('Confira os canais, amostras e a taxa do PCM.');
  const buffer=context.createBuffer(channels,audio.length/channels,sampleRate);
  const scale=audio instanceof Int16Array?1/32768:1;
  for(let c=0;c<channels;c++) {
    const data=buffer.getChannelData(c);
    for(let i=0;i<data.length;i++) {
      const sample=audio[i*channels+c];
      if(!Number.isFinite(sample)) throw new Error('Amostra PCM inválida.');
      data[i]=sample*scale;
    }
  }
  return buffer;
}

function loudness(buffer,t) {
  const start=Math.max(0,Math.floor(t*buffer.sampleRate)), end=Math.min(buffer.length,start+Math.ceil(.016*buffer.sampleRate));
  let sum=0;
  for(let c=0;c<buffer.numberOfChannels;c++) {
    const samples=buffer.getChannelData(c);
    for(let i=start;i<end;i++) sum+=samples[i]**2;
  }
  return Math.sqrt(sum/(Math.max(1,end-start)*buffer.numberOfChannels));
}

export class LeonSpeech {
  constructor(root,clips,{context}={}) {
    this.context=context;
    this.face=new SpeechFace(root,clips);
    this.version=0;
    this.enabled=true;
    this.activeViseme='Neutral';
    this.progress=0;
  }
  stop(sessionId) {
    if(sessionId!==undefined && sessionId!==this.sessionId) return;
    this.version++;
    if(this.source) {
      this.source.onended=null;
      this.source.stop();
      this.source.disconnect();
    }
    this.source=null;
    this.sessionId=null;
    this.progress=0;
    this.neutral();
  }
  neutral() { this.face.neutral(); this.activeViseme='Neutral'; }
  setEnabled(value) {
    this.enabled=Boolean(value);
    if(!this.enabled) this.neutral();
  }
  preview(value,intensity=1) {
    this.stop();
    this.face.pose(value,intensity);
    this.activeViseme=intensity?value:'Neutral';
  }
  async playSpeech(input) {
    if(!input || typeof input.sessionId!=='string' || !input.sessionId.trim()) throw new Error('Informe o identificador da sessão.');
    this.stop();
    const version=this.version;
    this.sessionId=input.sessionId;
    try {
      const context=this.context??=new AudioContext();
      await context.resume();
      const buffer=await decode(context,input);
      if(version!==this.version) return false;
      if(input.visemes!=null && input.phonemes!=null) throw new Error('Escolha uma única linha do tempo.');
      const timed=input.visemes??input.phonemes;
      this.cues=timed!=null ? readTimeline(timed,buffer.duration,input.phonemes!=null) : estimateTimeline(buffer,input.transcript);
      this.alignment=timed!=null?'Tempos fornecidos':'Estimativa local';
      const source=context.createBufferSource();
      source.buffer=buffer;
      source.connect(context.destination);
      this.duration=buffer.duration;
      this.start=context.currentTime;
      source.onended=()=>{
        if(version!==this.version) return;
        source.disconnect();
        this.source=null;
        this.sessionId=null;
        this.progress=1;
        this.neutral();
      };
      source.start(this.start);
      this.source=source;
      return true;
    } catch(err) {
      if(version!==this.version) return false;
      this.stop();
      throw err;
    }
  }
  update() {
    if(!this.source) return;
    const time=Math.max(0,this.context.currentTime-this.start);
    this.progress=Math.min(1,time/this.duration);
    if(!this.enabled || this.context.state!=='running' || time>=this.duration) { this.neutral();return; }
    const weights=sampleTimeline(this.cues,time);
    const strength=.78+.22*Math.min(1,loudness(this.source.buffer,time)*10);
    for(const vowel of ['AA','E','I','O','U']) if(weights[vowel]) weights[vowel]*=strength;
    this.face.blend(weights);
    let best=Math.max(0,1-Object.values(weights).reduce((a,b)=>a+b,0));
    this.activeViseme='Neutral';
    for(const [name,weight] of Object.entries(weights)) if(weight>best) { this.activeViseme=name;best=weight; }
  }
}
