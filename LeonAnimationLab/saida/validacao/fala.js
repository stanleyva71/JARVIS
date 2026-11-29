import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {LeonBehavior} from '../visualizador/src/behavior.js';
import {LeonSpeech} from '../visualizador/src/speech/player.js';
import {VISEMES} from '../visualizador/src/speech/face.js';
import {sampleTimeline} from '../visualizador/src/speech/alignment.js';

const report={};
function check(ok,message) { if(!ok) throw new Error(message); }
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Track the same patch of skinned lip surface in every pose. The two pairs
// of a/b bones influence the actual commissures and the central lip margins.
function lipLandmark(mesh, bonePattern) {
  const {skinIndex, skinWeight} = mesh.geometry.attributes;
  const indices = [];
  for (let i = 0; i < skinIndex.count; i++) {
    let weight = 0;
    for (let slot = 0; slot < 4; slot++) {
      const bone = mesh.skeleton.bones[skinIndex.getComponent(i, slot)];
      if (bonePattern.test(bone.name)) weight += skinWeight.getComponent(i, slot);
    }
    if (weight > 0) indices.push({i, weight});
  }
  indices.sort((a, b) => b.weight - a.weight);
  const patch = indices.slice(0, 12);
  check(patch.length === 12, 'Região labial ausente');
  return () => {
    const center = new T.Vector3();
    for (const {i} of patch) center.add(mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld));
    return center.multiplyScalar(1000 / patch.length);
  };
}

async function verify() {
  const {scene:root,animations}=await new GLTFLoader().loadAsync('../leon_lipsync.glb');
  const scene=new T.Scene();scene.add(root);root.updateMatrixWorld(true);
  const camera=new T.PerspectiveCamera(10,1.8,.01,3);
  camera.position.set(0,1.614,.43); camera.lookAt(0,1.608,.11);
  scene.add(new T.HemisphereLight(0xf1f7ff,0xd8c3ac,1.7));
  const lamp=new T.DirectionalLight(0xffe9de,2.3);lamp.position.set(-1,2,2);scene.add(lamp);
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(324,180,false);
  const motion=new LeonBehavior(root,animations,{auto:false,eyes:false,head:false,contact:false});
  const speech=new LeonSpeech(root,animations);
  const mouth=root.getObjectByName('Object_680');
  const jaw=root.getObjectByName('head_jaw_0263');
  const jawRest=jaw.quaternion.clone();
  const getVertex=(i)=>mouth.getVertexPosition(i,new T.Vector3()).applyMatrix4(mouth.matrixWorld);
  const samples={head:[],jaw:[]};
  for(let i=0;i<mouth.geometry.attributes.position.count;i++) {
    const key=mouth.skeleton.bones[mouth.geometry.attributes.skinIndex.getX(i)].name;
    if(mouth.geometry.attributes.skinWeight.getX(i)>.999 && ['head_098','head_jaw_0263'].includes(key)) {
      samples[key==='head_098'?'head':'jaw'].push([i,getVertex(i)]);
    }
  }
  check(samples.head.length>100 && samples.jaw.length>100,'Amostra dental insuficiente');
  const skin = root.getObjectByName('Object_678');
  const left = lipLandmark(skin, /^head_mouth_corner_left_[ab]_0/);
  const right = lipLandmark(skin, /^head_mouth_corner_right_[ab]_0/);
  const upper = lipLandmark(skin, /^head_lip_middle_upper_[ab]_0/);
  const lower = lipLandmark(skin, /^head_lip_middle_lower_[ab]_0/);
  const restWidth = left().x - right().x;
  const restHeight = upper().y - lower().y;
  const restDepth = upper().z + lower().z;
  const rounded = v => Number(v.toFixed(2));
  report.largura_comissuras_repouso_mm = rounded(restWidth);
  // Isolate the incisal edge and the central lower-lip surface in bind pose.
  const incisors = samples.head.map(([,p]) => p).filter(p =>
    Math.abs(p.x)<.007 && p.z>.106 && p.y<1.609);
  const lowerLip = new Set();
  const attrs = skin.geometry.attributes;
  for (let i=0; i<attrs.position.count; i++) {
    const p = skin.getVertexPosition(i,new T.Vector3()).applyMatrix4(skin.matrixWorld);
    if (Math.abs(p.x)>.012 || p.z<.102 || p.y<1.600 || p.y>1.615) continue;
    for (let k=0; k<4; k++) {
      const bone = skin.skeleton.bones[attrs.skinIndex.getComponent(i,k)];
      if (bone.name.includes('_lower_') && bone.name.startsWith('head_lip_') && attrs.skinWeight.getComponent(i,k)>.15) lowerLip.add(i);
    }
  }
  const surface=[];
  const triIndices=skin.geometry.index.array;
  for (let i=0;i<triIndices.length;i+=3) {
    const tri=triIndices.slice(i,i+3);
    if (tri.every(v=>lowerLip.has(v))) surface.push(tri);
  }
  check(incisors.length>5 && surface.length>10,'Amostras de FV insuficientes');
  const states=new Set();
  report.poses={};
  for(const name of VISEMES) {
    speech.preview(name);root.updateMatrixWorld(true);
    const top=Math.max(...samples.head.map(([i,p])=>p.distanceTo(getVertex(i))));
    const bottom=samples.jaw.map(([i,p])=>(p.y-getVertex(i).y)*1000);
    check(top<1e-6 && Math.min(...bottom)>-.02,'Arcada deslocada incorretamente em '+name);
    report.poses[name]={
      variacao_largura_mm: rounded(left().x - right().x - restWidth),
      abertura_central_adicional_mm: rounded(upper().y - lower().y - restHeight),
      projecao_labial_media_mm: rounded((upper().z + lower().z - restDepth) / 2),
      queda_maxima_arcada_inferior_mm: rounded(Math.max(...bottom)),
    };
    if (name==='FV') {
      const point = new T.Vector3();
      const moving = surface.map(tri=>new T.Triangle(...Array.from(tri,i=>
        skin.getVertexPosition(i,new T.Vector3()).applyMatrix4(skin.matrixWorld))));
      const distances = incisors.map(tooth=>Math.min(...moving.map(tri=>
        tooth.distanceTo(tri.closestPointToPoint(tooth,point)) * 1000))).sort((a,b)=>a-b);
      report.contato_FV_mediana_mm=rounded(distances[Math.floor(distances.length/2)]);
    }
    renderer.render(scene,camera);
    const copy=document.createElement('canvas');copy.width=324;copy.height=180;
    copy.getContext('2d').drawImage(renderer.domElement,0,0);states.add(copy.toDataURL());
    const figure=document.createElement('figure'),caption=document.createElement('figcaption');
    caption.textContent=name;figure.append(copy,caption);document.querySelector('#frames').append(figure);
  }
  check(states.size===VISEMES.length,'Poses renderizadas idênticas');
  check(report.poses.AA.queda_maxima_arcada_inferior_mm>5,'AA sem abertura');
  check(report.contato_FV_mediana_mm < 1, 'FV distante da borda dos incisivos');
  for (const [name, pose] of Object.entries(report.poses))
    check(pose.variacao_largura_mm<=.5, 'Alongamento lateral em '+name);
  const {AA,E,I,O,U,MBP,L,TD}=report.poses;
  check(AA.abertura_central_adicional_mm>E.abertura_central_adicional_mm &&
    E.abertura_central_adicional_mm>I.abertura_central_adicional_mm &&
    L.abertura_central_adicional_mm<4 && TD.abertura_central_adicional_mm<3 &&
    MBP.abertura_central_adicional_mm<=0,'Abertura central fora da calibração');
  check(U.projecao_labial_media_mm>O.projecao_labial_media_mm && O.projecao_labial_media_mm>1 &&
    U.abertura_central_adicional_mm<O.abertura_central_adicional_mm,'Arredondamento invertido');
  const response=await fetch('./bom-dia.wav');
  const encoded=await response.arrayBuffer();
  let count=0;
  const context=new AudioContext();speech.context=context;
  const create=context.createBufferSource.bind(context);
  context.createBufferSource=()=>{count++;return create();};
  await speech.playSpeech({audio:encoded,sessionId:'gravacao',transcript:'Bom dia'});
  const recorded=speech.source.buffer, names=new Set();
  motion.setEyes(true);motion.setHead(true);motion.lookAt('left',Infinity);
  const head=root.getObjectByName('head_098'),eye=root.getObjectByName('head_eyeball_left_0120');
  const lid=root.getObjectByName('head_eyelid_right_upper_3_a_0235');
  const rest=[head,eye,lid].map(b=>b.quaternion.clone());
  let rotations=[0,0,0], previous=context.currentTime, blink=false;
  const start=context.currentTime;
  while(speech.source && context.currentTime-start<recorded.duration+2) {
    const now=context.currentTime;
    speech.update();
    if(speech.activeViseme!=='Neutral' && !blink) {motion.blinkOnce();blink=true;}
    motion.update(now-previous,camera);previous=now;
    names.add(speech.activeViseme);
    rotations=[head,eye,lid].map((b,i)=>Math.max(rotations[i],b.quaternion.angleTo(rest[i])));
    await sleep(10);
  }
  check(count===1 && names.size>=3 && rotations.every(v=>v>.001),'Sobreposição de fala e comportamento falhou');
  check(!speech.source && speech.activeViseme==='Neutral' && jaw.quaternion.angleTo(jawRest)<.001,'Repouso final incorreto');
  report.gravacao={segundos:recorded.duration,poses:[...names],fontes_de_audio:count,rotacoes_cabeca_olho_palpebra_rad:rotations};
  const pcm=Int16Array.from(recorded.getChannelData(0),v=>Math.round(v*32767));
  await speech.playSpeech({audio:pcm,sampleRate:recorded.sampleRate,sessionId:'pcm',
    phonemes:[{start:0,end:.45,value:'a'},{start:.45,end:.65,value:'f'}]});
  await sleep(100);speech.update();
  check(speech.activeViseme==='AA','Fonemas fornecidos ignorados');
  speech.setEnabled(false);speech.update();check(speech.source && speech.activeViseme==='Neutral','Desativação incorreta');
  speech.setEnabled(true);speech.stop('antiga');check(speech.sessionId==='pcm','Cancelamento de sessão incorreta');
  speech.stop('pcm');check(!speech.source && jaw.quaternion.angleTo(jawRest)<.001,'Interrupção não neutralizou mandíbula');
  const pending=speech.playSpeech({sessionId:'antiga',audio:encoded,transcript:'Bom dia'});
  speech.stop('antiga');check(!await pending && !speech.source,'Áudio cancelado voltou a tocar');
  const pair=sampleTimeline([{start:0,end:.3,value:'MBP'},{start:.3,end:.5,value:'AA'}],.3);
  check(pair.MBP>.3 && pair.AA>.4,'Sem coarticulação');
  await context.close();renderer.dispose();
}
verify().then(()=>{
  document.querySelector('#status').textContent='Fala verificada';
  document.body.dataset.result='ok';
}).catch(e=>{
  document.querySelector('#status').textContent=e.message;
  document.body.dataset.result='erro';console.error(e);
}).finally(()=>document.querySelector('#result').textContent=JSON.stringify(report,null,2));
