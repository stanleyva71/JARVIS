import { VISEMES } from './face.js';
import { LeonSpeech } from './player.js';

export function speechControls(root,clips) {
  const speech=new LeonSpeech(root,clips);
  const el=id=>document.getElementById(id);
  el('grid-after').href = new URL('../../../validacao/fala.png', import.meta.url).href;
  el('grid-before').href = new URL('../../../validacao/fala-antes.png', import.meta.url).href;
  let serial=0;
  function preview(name,amount=1) {
    ++serial;
    speech.preview(name,amount);
    if(name!=='Jaw') el('jaw').value=0;
    el('speech-status').textContent='';
  }
  for(const name of VISEMES) {
    const button=document.createElement('button');
    button.textContent=name;
    button.onclick=()=>preview(name);
    el('poses').append(button);
  }
  el('jaw').oninput=e=>preview('Jaw',Number(e.target.value)/100);
  el('sync').onchange=e=>speech.setEnabled(e.target.checked);
  el('stop-speech').onclick=()=>preview('Neutral');
  el('play-speech').onclick=async()=>{
    const file=el('speech-audio').files[0], timing=el('speech-timing').files[0];
    if(!file) {el('speech-status').textContent='Selecione um arquivo de áudio.';return;}
    const token=++serial;
    speech.stop();
    el('speech-status').textContent='Preparando áudio…';
    try {
      const data=timing?JSON.parse(await timing.text()):{};
      if(token!==serial) return;
      if(timing && !Array.isArray(data) && !Array.isArray(data?.visemes) && !Array.isArray(data?.phonemes))
        throw new Error('O JSON deve conter visemes ou phonemes.');
      const playing=await speech.playSpeech({sessionId:'local-'+token, audio:file, transcript:el('transcript').value,
        visemes:Array.isArray(data)?data:data.visemes, phonemes:data.phonemes});
      if(playing) {el('jaw').value=0;el('speech-status').textContent=speech.alignment;}
    } catch(err) {
      if(token===serial) el('speech-status').textContent=err.message;
    }
  };
  return ()=>{
    speech.update();
    el('speech-progress').value=speech.progress;
    if(el('viseme').textContent!==speech.activeViseme) el('viseme').textContent=speech.activeViseme;
  };
}
