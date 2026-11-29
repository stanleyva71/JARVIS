import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LeonBehavior } from '../visualizador/src/behavior.js';

const report = {};
const check = (v,msg) => { if (!v) throw new Error(msg); };
const degrees = T.MathUtils.radToDeg;
const pos = bone => bone.getWorldPosition(new T.Vector3());
const rot = bone => bone.getWorldQuaternion(new T.Quaternion()).normalize();

async function verify() {
  let seed=86421;
  const random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  const {scene:root,animations}=await new GLTFLoader().loadAsync('../leon_animated.glb');
  const scene=new T.Scene();
  scene.add(root);
  const behavior=new LeonBehavior(root,animations,{auto:false,head:false,contact:false,random});
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(790,260,false);
  const cam=new T.PerspectiveCamera(7,790/260,.005,3);
  cam.position.set(0,1.679,.445); cam.lookAt(0,1.678,.11); cam.updateMatrixWorld();
  scene.add(new T.HemisphereLight(0xf1f7ff,0xd8c3ac,1.8));
  const lamp=new T.DirectionalLight(0xffe9de,2.6);
  lamp.position.set(-1,2,2); scene.add(lamp);
  const meshes=[];
  root.traverse(o=>{if(o.isSkinnedMesh) meshes.push(o);});
  const meshWith = prefix=>meshes.find(m=>m.material.name.startsWith(prefix));
  const globe=meshWith('24_eyes_'), shell=meshWith('27_eyes.env_'), skin=meshWith('24_head_');
  const eyes=['head_eyeball_left_0120','head_eyeball_right_0108'].map(n=>root.getObjectByName(n));
  const head=root.getObjectByName('head_098');
  const rest=rot(head);
  function tick(seconds) {
    const n=Math.max(1,Math.round(seconds*120));
    for(let i=0;i<n;i++) behavior.update(seconds/n,cam);
    root.updateMatrixWorld(true);
  }
  function photo(caption) {
    renderer.setRenderTarget(null); renderer.render(scene,cam);
    const canvas=document.createElement('canvas');
    canvas.width=renderer.domElement.width; canvas.height=renderer.domElement.height;
    canvas.getContext('2d').drawImage(renderer.domElement,0,0);
    const figure=document.createElement('figure'), text=document.createElement('figcaption');
    text.textContent=caption; figure.append(canvas,text); document.querySelector('#frames').append(figure);
  }
  const vertex=(m,i)=>m.getVertexPosition(i,new T.Vector3()).applyMatrix4(m.matrixWorld);
  // Locate the two actual pupil texture centres by UV, independently of the
  // procedural aim code. Keep all eye vertices in bone space to check rigidity.
  const uv=globe.geometry.attributes.uv;
  const pupils=eyes.map(eye=>{
    let nearest=Infinity,index;
    for(let i=0;i<uv.count;i++) {
      if (Math.sign(vertex(globe,i).x)!==Math.sign(pos(eye).x)) continue;
      const d=(uv.getX(i)-.5)**2+(uv.getY(i)-.5)**2;
      if(d<nearest) {nearest=d;index=i;}
    }
    return index;
  });
  function shape(mesh) {
    const points=[];
    for(let i=0;i<mesh.geometry.attributes.position.count;i++) {
      const v=vertex(mesh,i),eye=eyes[v.x>0?0:1];
      points.push(eye.worldToLocal(v));
    }
    return points;
  }
  tick(0);
  const original=[shape(globe),shape(shell)];
  const restEyes=eyes.map(rot);
  const cameraErrors=()=>eyes.map((eye,i)=>degrees(vertex(globe,pupils[i]).sub(pos(eye)).angleTo(pos(cam).sub(pos(eye)))));
  behavior.lookAt('camera',Infinity);tick(.7);
  report.erro_pupila_camera_frontal_graus=cameraErrors();
  photo('Contato com a câmera');
  behavior.lookAt('left',Infinity);tick(.45);
  const left=eyes.map(rot);
  photo('Esquerda do Leon');
  behavior.lookAt('right',Infinity);tick(.45);
  const right=eyes.map(rot);
  photo('Direita do Leon');
  const shapeError=[globe,shell].map((m,j)=>Math.max(...shape(m).map((v,i)=>v.distanceTo(original[j][i]))));
  report.variacao_forma_mm=shapeError.map(d=>d*.01*1000);
  report.excursao_entre_lados_graus=left.map((q,i)=>degrees(q.angleTo(right[i])));
  check(Math.max(...shapeError)<1e-3 && right.every((q,i)=>degrees(q.angleTo(left[i]))>25), 'Rotação ou rigidez ocular incorreta');
  check(degrees(rest.angleTo(rot(head)))<.002,'Cabeça moveu com controle desligado');
  behavior.setEyes(false); tick(.7);
  check(eyes.every((e,i)=>degrees(rot(e).angleTo(restEyes[i]))<.002),'Os olhos não voltaram ao repouso');
  behavior.setEyes(true); behavior.setHead(true);
  behavior.lookAt('right',Infinity); tick(1.8);
  const headBefore=rot(head), eyesBefore=eyes.map(rot);
  behavior.lookAt('left',Infinity);tick(.10);
  const early=degrees(headBefore.angleTo(rot(head)));
  const earlyEyes=eyes.map((e,i)=>degrees(eyesBefore[i].angleTo(rot(e))));
  tick(.95);
  const late=degrees(headBefore.angleTo(rot(head)));
  report.seguimento={olhos_100ms:earlyEyes,cabeca_100ms:early,cabeca_1050ms:late};
  check(early<1 && Math.min(...earlyEyes)>16 && late>4,'Sequência olhos e cabeça fora do esperado');
  photo('Cabeça acompanha o olhar');
  behavior.blinkOnce(); tick(.108);
  photo('Piscada durante o olhar lateral');

  // Depth coverage with the eye shell and globe still rotated under the lids.
  const target=new T.WebGLRenderTarget(790,260);
  const materials=meshes.map(m=>m.material);
  const red=new T.MeshBasicMaterial({color:0xff0000,side:T.DoubleSide});
  const black=new T.MeshBasicMaterial({color:0x000000,side:T.DoubleSide});
  function eyePixels() {
    for(const mesh of meshes) {
      mesh.visible=[skin,globe,shell].includes(mesh);
      if(mesh.visible) mesh.material=mesh===skin?black:red;
    }
    renderer.setRenderTarget(target);renderer.render(scene,cam);
    const px=new Uint8Array(790*260*4);
    renderer.readRenderTargetPixels(target,0,0,790,260,px);
    renderer.setRenderTarget(null);
    meshes.forEach((m,i)=>{m.visible=true;m.material=materials[i];});
    let count=0;
    for(let i=0;i<px.length;i+=4) if(px[i]>128) count++;
    return count;
  }
  report.pixels_globos_fechados=eyePixels();
  tick(.4);
  report.pixels_globos_reabertos=eyePixels();
  check(report.pixels_globos_fechados===0 && report.pixels_globos_reabertos>1000,'Piscada lateral com abertura residual');
  cam.position.set(.091,1.706,.436); cam.lookAt(0,1.678,.11); cam.updateMatrixWorld();
  behavior.lookAt('camera',Infinity);tick(1.9);
  report.erro_pupila_camera_obliqua_graus=cameraErrors();
  photo('Contato após deslocar a câmera');
  check([...report.erro_pupila_camera_frontal_graus,...report.erro_pupila_camera_obliqua_graus].every(v=>v<1),'Alvo óptico desalinhado');
  // Ensure a transformed avatar and a parented camera agree in world space.
  const mount=new T.Group(); scene.add(mount); mount.add(root,cam);
  mount.position.set(-2,.6,3); mount.rotation.y=.73; mount.scale.setScalar(1.2);
  scene.updateMatrixWorld(true);tick(1.5);
  check(Math.max(...cameraErrors())<1,'Contato incorreto sob transformação do avatar');
  behavior.releaseGaze();behavior.setContact(true);
  const intervals=[]; let start=null;
  for(let i=0;i<60*60;i++) {
    behavior.update(1/60,cam);
    if(behavior.attention.mode==='camera' && start===null) start=i/60;
    if(behavior.attention.mode!=='camera' && start!==null) {intervals.push([start,i/60-start]);start=null;}
  }
  report.contatos_automaticos_60s=intervals;
  check(intervals.length>=4 && intervals.every(([,hold])=>hold>=2.15 && hold<4.5),'Duração ou frequência de contato incorreta');
  behavior.setContact(false);
  for(let i=0;i<1200;i++) {behavior.update(1/60,cam);check(behavior.attention.mode!=='camera','Contato automático desativado');}
  behavior.setHead(false);behavior.setEyes(false);tick(3);
  check(root.getObjectByName('head_098').quaternion.angleTo(behavior.rig.base[2])<1e-4,'Acúmulo de movimento ao parar');
  scene.add(root,cam);
  renderer.setSize(540,360,false);
  cam.aspect=1.5; cam.fov=27; cam.updateProjectionMatrix();
  cam.position.set(0,1.65,.70); cam.lookAt(0,1.65,.08);
  behavior.setHead(true); behavior.setEyes(true); behavior.lookAt('camera',Infinity);
  const chin=root.getObjectByName('head_chin_middle_lower_0296');
  const jaw=root.getObjectByName('head_jaw_0263');
  const jawRest=jaw.quaternion.clone().normalize();
  const turns={};
  for (let frame=0; frame<60*180 && Object.keys(turns).length<2; frame++) {
    behavior.update(1/60,cam);
    const turn=behavior.posture.turn;
    if (!turn || turn.elapsed<turn.approach+turn.hold*.8) continue;
    const side=turn.yaw>0?'esquerda':'direita';
    if (turns[side]) continue;
    root.updateMatrixWorld(true);
    turns[side]=pos(chin).x*1000;
    check(degrees(jawRest.angleTo(jaw.quaternion.clone().normalize()))<.001 && Math.max(...cameraErrors())<1,
          'Mandíbula ou fixação alterada durante o giro');
    photo('Giro em repouso para a '+side);
  }
  report.excursao_lateral_queixo_mm=turns.esquerda-turns.direita;
  check(report.excursao_lateral_queixo_mm>2,'Giro lateral do queixo imperceptível');
  target.dispose();renderer.dispose();
}
verify().then(()=>{
  document.querySelector('#status').textContent='Comportamento verificado';
  document.body.dataset.result='ok';
}).catch(e=>{
  document.querySelector('#status').textContent=e.message;
  document.body.dataset.result='erro';console.error(e);
}).finally(()=>document.querySelector('#result').textContent=JSON.stringify(report,null,2));
