import { VISEMES } from './face.js';

const ipa = {
  Neutral:['sil','sp','pau'], AA:['a','ɐ','ɑ'], E:['e','ɛ'], I:['i','j','ɪ'],
  O:['o','ɔ'], U:['u','w','ʊ'], MBP:['m','b','p'], FV:['f','v'], L:['l','ʎ','ɫ'],
  TD:['t','d','n','ɲ'], KG:['k','g','ɡ'], R:['ɾ','r','ʁ','ʀ','h','x','ɣ','ɹ'],
  CH:['ʃ','ʒ','tʃ','dʒ'], SZ:['s','z'],
};
const phones = new Map(Object.entries(ipa).flatMap(([v,items])=>items.map(p=>[p,v])));

export function readTimeline(items,duration,phonetic=false) {
  if (!Array.isArray(items)) throw new Error('A linha do tempo deve ser uma lista.');
  let previous = 0;
  return items.map(({start,end,value})=>{
    if (phonetic) value = phones.get(String(value).normalize('NFD').replace(/[\u0300-\u036fˈˌː]/gu,''));
    if (!VISEMES.includes(value)) throw new Error('Fonema ou visema desconhecido.');
    if (!Number.isFinite(start) || !Number.isFinite(end) || start<previous || start>=duration || end<=start || end>duration+.002)
      throw new Error('Confira a ordem e os limites dos tempos em segundos.');
    previous=end;
    return {start,end:Math.min(end,duration),value};
  });
}

// Broad visual categories. Ambiguous spellings, stress and regional pronunciation
// can be supplied as timed IPA instead of relying on these reading rules.
function wordShapes(word) {
  const result=[];
  const vowels='aáâãàeéêiíoóôõuúü';
  const soft=c=>Boolean(c) && 'eéiíê'.includes(c);
  for (let i=0;i<word.length;i++) {
    const c=word[i], next=word[i+1], pair=c+(next||'');
    const end=i===word.length-1 || (i===word.length-2 && next==='s');
    let value;
    if (['ch','lh','nh','rr','ss'].includes(pair)) {
      value={ch:'CH',lh:'L',nh:'TD',rr:'R',ss:'SZ'}[pair]; i++;
    } else if ((pair==='qu' || pair==='gu') && soft(word[i+2])) {
      value='KG';i++;
    } else if (vowels.includes(c)) {
      if ('aáâãà'.includes(c)) value='AA';
      else if ('eéê'.includes(c)) value=c==='e' && end && word.length>2?'I':'E';
      else if ('oóôõ'.includes(c)) value=c==='o' && end && word.length>2?'U':'O';
      else value='ií'.includes(c)?'I':'U';
    } else if (c==='m' || c==='n') {
      if (i>0 && vowels.includes(word[i-1]) && (!next || !vowels.includes(next))) continue;
      value=c==='m'?'MBP':'TD';
    } else if ('bp'.includes(c)) value='MBP';
    else if ('fv'.includes(c)) value='FV';
    else if ('td'.includes(c)) value=(next==='i'||next==='í'||(next==='e' && i+2===word.length))?'CH':'TD';
    else if (c==='l') value=end?'U':'L';
    else if (c==='r') value='R';
    else if (c==='c') value=soft(next)?'SZ':'KG';
    else if (c==='g') value=soft(next)?'CH':'KG';
    else if ('kq'.includes(c)) value='KG';
    else if ('szç'.includes(c)) value='SZ';
    else if ('jx'.includes(c)) value='CH';
    else if (c==='y') value='I';
    else if (c==='w') value='U';
    if (value) result.push(value);
  }
  return result;
}

const vowels=new Set(['AA','E','I','O','U']);
const fricatives=new Set(['FV','SZ','CH']);
function audioFrames(buffer) {
  const step=Math.max(1,Math.round(buffer.sampleRate*.010)), frames=[];
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  let peak=0;
  for (let i=0;i<buffer.length;i+=step) {
    const limit=Math.min(buffer.length,i+step);
    let power=0, crossings=0;
    for (const samples of channels) {
      for (let j=i;j<limit;j++) {
        power+=samples[j]*samples[j];
        if (j>i && (samples[j]>0)!==(samples[j-1]>0)) crossings++;
      }
    }
    const count=(limit-i)*channels.length;
    const rms=Math.sqrt(power/count);
    peak=Math.max(peak,rms);
    frames.push({start:i/buffer.sampleRate,end:limit/buffer.sampleRate,rms,noise:crossings/count});
  }
  const floor=Math.max(.00015,peak*.032);
  // Keep short stop closures inside speech, reserve genuine pauses for neutral.
  for (let i=0;i<frames.length;) {
    if (frames[i].rms>floor) {i++;continue;}
    let j=i+1;
    while (j<frames.length && frames[j].rms<=floor) j++;
    if (i===0 || j===frames.length || j-i>=9) for(let n=i;n<j;n++) frames[n].silent=true;
    i=j;
  }
  return frames.filter(f=>!f.silent);
}

export function estimateTimeline(buffer,text) {
  const words=String(text||'').toLocaleLowerCase('pt-BR').normalize('NFC').match(/\p{L}+/gu)||[];
  const seq=words.flatMap(wordShapes);
  if (!seq.length) throw new Error('Informe a transcrição por extenso ou uma linha do tempo.');
  const frames=audioFrames(buffer);
  if (!frames.length) return [];
  const duration=seq.map(v=>vowels.has(v)?1.65:fricatives.has(v)?1.05:.83);
  const total=duration.reduce((a,b)=>a+b,0);
  let accumulated=0;
  const ends=duration.map(d=>Math.round((accumulated+=d)*frames.length/total));
  // Refine the duration prior near each boundary using changes of energy and
  // high-frequency content. Pauses are restored at their original sample times.
  const bounds=[0];
  for(let k=0;k<seq.length-1;k++) {
    const prior=ends[k], radius=Math.min(6,Math.floor(.35*Math.min(prior-bounds[k],ends[k+1]-prior)));
    let best=prior, bestScore=-Infinity;
    for(let i=Math.max(1,prior-radius);i<=Math.min(frames.length-1,prior+radius);i++) {
      const a=frames[i-1], b=frames[i];
      const energy=Math.log((b.rms+.001)/(a.rms+.001));
      const hiss=b.noise-a.noise;
      const score=energy*(Number(vowels.has(seq[k+1]))-Number(vowels.has(seq[k])))+
        4*hiss*(Number(fricatives.has(seq[k+1]))-Number(fricatives.has(seq[k])))-.13*Math.abs(i-prior);
      if (score>bestScore) {best=i;bestScore=score;}
    }
    bounds.push(Math.max(bounds[k],best));
  }
  bounds.push(frames.length);
  const out=[];
  for(let k=0;k<seq.length;k++) {
    for(let i=bounds[k];i<bounds[k+1];i++) {
      const {start,end}=frames[i],last=out.at(-1);
      if(last?.end===start && last.value===seq[k]) last.end=end;
      else out.push({start,end,value:seq[k]});
    }
  }
  return out;
}

// Integrate a raised cosine across each cue. A cue enters and leaves with
// zero slope, with 40 ms anticipation and 30 ms release on the audio clock.
function transitionMass(seconds, from, span) {
  const phase = Math.min(1, Math.max(0, (seconds - from) / span));
  return phase - Math.sin(2 * Math.PI * phase) / (2 * Math.PI);
}

export function sampleTimeline(cues,t) {
  const from=t-.030,to=t+.040,weights={};
  let lo=0,hi=cues.length;
  while(lo<hi) {const mid=(lo+hi)>>>1;if(cues[mid].end<=from) lo=mid+1;else hi=mid;}
  for(let i=lo;i<cues.length && cues[i].start<to;i++) {
    const c=cues[i];
    const portion=transitionMass(c.end,from,to-from)-transitionMass(c.start,from,to-from);
    weights[c.value]=(weights[c.value]||0)+portion*(c.strength??1);
  }
  return weights;
}
