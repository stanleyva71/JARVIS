// This page imports only Three.js and the portable GLB. No viewer or authoring code.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const check = (condition, message) => { if (!condition) throw new Error(message); };
const report = {};
async function verify() {
  const {scene: root, animations} = await new GLTFLoader().loadAsync('../leon_animated.glb');
  const scene = new T.Scene();
  scene.add(root);
  const mixer = new T.AnimationMixer(root);
  function action(name) {
    const clip = T.AnimationClip.findByName(animations, name);
    check(clip && clip.validate(), 'Clipe inválido: ' + name);
    return mixer.clipAction(clip);
  }
  const blink = action('Blink').setLoop(T.LoopOnce, 1);
  blink.clampWhenFinished = true;
  const idle = action('IdleHead');
  report.clipes = Object.fromEntries(animations.map(c => [c.name, {segundos:c.duration, canais:c.tracks.length}]));
  check(blink.getClip().tracks.length === 16 && idle.getClip().tracks.length === 3, 'Canais inesperados');
  const meshes = [];
  root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  const withMaterial = prefix => meshes.find(o => o.material.name.startsWith(prefix));
  const skin = withMaterial('24_head_');
  const globe = withMaterial('24_eyes_');
  const coat = withMaterial('24_jacket_');
  const lashes = withMaterial('5_brows-eyelashes_');
  const eyeShell = withMaterial('27_eyes.env_');
  const mouth = withMaterial('24_mouth_');
  check([skin, globe, coat, lashes, eyeShell, mouth].every(Boolean), 'Malha de controle ausente');
  function pose(time) {
    blink.reset().play();
    mixer.setTime(time);
    root.updateMatrixWorld(true);
  }
  function vertices(mesh) {
    const result = new Float64Array(mesh.geometry.attributes.position.count*3);
    const v = new T.Vector3();
    for (let i = 0; i < result.length/3; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(result, 3*i);
    }
    return result;
  }
  function maxDistance(a,b, predicate = () => true) {
    let max = 0;
    for (let i=0; i<a.length; i+=3) {
      if (predicate(i/3)) max = Math.max(max, Math.hypot(a[i]-b[i],a[i+1]-b[i+1],a[i+2]-b[i+2]));
    }
    return max;
  }
  pose(0);
  const open = [skin, lashes, globe, mouth, coat].map(vertices);
  pose(.108);
  const closed = [skin, lashes, globe, mouth, coat].map(vertices);
  const lidBones = new Set(skin.skeleton.bones.filter(b => /head_eyelid_(left|right)_(upper|lower)_/.test(b.name)));
  const indices = skin.geometry.attributes.skinIndex;
  const weights = skin.geometry.attributes.skinWeight;
  function outsideLids(i) {
    for (let j=0; j<4; j++) {
      if (weights.getComponent(i,j) > 0 && lidBones.has(skin.skeleton.bones[indices.getComponent(i,j)])) return false;
    }
    return true;
  }
  const otherFace = maxDistance(open[0], closed[0], outsideLids);
  check(otherFace < 1e-6, 'Deformação fora dos pesos palpebrais');
  const maxMm = open.map((a,i) => maxDistance(a,closed[i])*1000);
  report.deslocamento_maximo_mm = Object.fromEntries(['pele','cilios_e_sobrancelhas','globos','boca','jaqueta'].map((name,i) => [name,maxMm[i]]));
  report.deslocamento_maximo_face_fora_das_palpebras_mm = otherFace*1000;
  check(maxMm[0]>4 && maxMm[1]>4 && maxMm.slice(2).every(d => d < .001), 'Deformação inesperada na piscada');
  // Four insertion rings on Leon's right upper lid. Compare their motion
  // with fixed barycentric landmarks on the skin, throughout both strokes.
  const attachments = [
    [[10518,10520,10523,10526], [1418,10700,10693], [.16894930,.32583984,.50521086]],
    [[9901,9902,9905,9909], [10691,10692,10699], [.14006615,.48590366,.37403019]],
    [[8588,8590,8593,8597], [10694,10689,10686], [.84975226,.07318354,.07706420]],
    [[5619,5620,5623,5628], [10830,1116,10718], [.66114297,.27525717,.06359986]],
  ];
  const point = (mesh,i) => mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld);
  function rootOffset([ring,tri,bary]) {
    const offset = new T.Vector3();
    ring.forEach(i=>offset.addScaledVector(point(lashes,i),1/ring.length));
    const [a,b,c] = tri.map(i=>point(skin,i));
    [a,b,c].forEach((p,j)=>offset.addScaledVector(p,-bary[j]));
    // The resting gap rotates with the eyelid. Measure slip in its tangent frame.
    const x = b.clone().sub(a).normalize();
    const z = x.clone().cross(c.clone().sub(a)).normalize();
    const y = z.clone().cross(x);
    return new T.Vector3(offset.dot(x),offset.dot(y),offset.dot(z));
  }
  pose(0);
  const restOffsets = attachments.map(rootOffset);
  let drift = 0;
  for (let frame=0; frame<=36; frame++) {
    pose(.296*frame/36);
    attachments.forEach((a,i)=>{ drift=Math.max(drift,rootOffset(a).distanceTo(restOffsets[i])*1000); });
  }
  report.desvio_maximo_quatro_raizes_cilios_direitos_mm = drift;
  check(drift < .5, 'Desvio das raízes dos cílios direitos em mm: '+drift.toFixed(3));
  pose(.31);
  check(maxDistance(open[0],vertices(skin)) < 1e-6, 'Pele não retornou ao repouso');
  blink.stop();

  // Exercise the loop through the boundary and check its largest per-frame rotation.
  idle.play();
  const head = root.getObjectByName('head_098');
  const q = () => head.getWorldQuaternion(new T.Quaternion()).normalize();
  mixer.setTime(0); root.updateMatrixWorld(true);
  const restQ = q();
  let previous = restQ, maxSpeed=0, maxAngle=0;
  for (let frame=1; frame<=720; frame++) {
    mixer.update(1/60);
    const current=q();
    maxSpeed=Math.max(maxSpeed, previous.angleTo(current)*60*180/Math.PI);
    maxAngle=Math.max(maxAngle, restQ.angleTo(current)*180/Math.PI);
    previous=current;
  }
  check(restQ.angleTo(previous)<1e-5 && maxSpeed<4 && maxAngle>.5, 'Loop de cabeça descontínuo ou imóvel');
  report.idle = {giro_maximo_graus:maxAngle, velocidade_maxima_graus_s:maxSpeed};
  check(maxDistance(open[4],vertices(coat))<1e-6, 'A jaqueta mudou na emenda do loop');
  mixer.setTime(2);
  root.updateMatrixWorld(true);
  const movingQ=q();
  blink.reset().play();
  mixer.update(.108); root.updateMatrixWorld(true);
  const combo=q();
  blink.stop();
  idle.reset().play(); mixer.setTime(2.108); root.updateMatrixWorld(true);
  check(movingQ.angleTo(restQ)>.001 && combo.angleTo(q())<1e-5, 'Conflito entre os clipes');
  idle.stop();

  const renderer = new T.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
  const width=980, height=266;
  renderer.setSize(width,height,false);
  const halfWidth=.056, halfHeight=halfWidth*height/width;
  const cam = new T.OrthographicCamera(-halfWidth,halfWidth,halfHeight,-halfHeight,.005,1);
  const aim = new T.Vector3(-.001,1.678,.113);
  function view(yaw=0,pitch=0) {
    const offset = new T.Vector3(0,0,.3).applyEuler(new T.Euler(-pitch*Math.PI/180,yaw*Math.PI/180,0,'YXZ'));
    cam.position.copy(aim).add(offset); cam.lookAt(aim); cam.updateMatrixWorld();
  }
  view();
  scene.background = new T.Color(0xb8c5cc);
  scene.add(new T.HemisphereLight(0xeef5ff,0xe5d3c6,1.9));
  const key=new T.DirectionalLight(0xffe6d5,2.6);
  key.position.set(-1,2,2); scene.add(key);
  for (const [title,time] of [['Aberto · 0 ms',0],['Fechando · 46 ms',.046],['Fechado · 108 ms',.108],['Reaberto · 296 ms',.296]]) {
    pose(time);
    renderer.render(scene,cam);
    const figure=document.createElement('figure'), caption=document.createElement('figcaption');
    const copy=document.createElement('canvas'); copy.width=width; copy.height=height;
    copy.getContext('2d').drawImage(renderer.domElement,0,0);
    caption.textContent=title; figure.append(copy,caption); document.querySelector('#frames').append(figure);
  }

  // Depth test *only* opaque facial skin against both intact eye surfaces.
  // Hair, lashes and the wet line cannot hide a hole in this test.
  scene.background = new T.Color(0,0,0);
  const red = new T.MeshBasicMaterial({color:0xff0000,side:T.DoubleSide});
  const black = new T.MeshBasicMaterial({color:0x000000,side:T.DoubleSide});
  for (const mesh of meshes) {
    mesh.visible = mesh===skin || mesh===globe || mesh===eyeShell;
    if (mesh.visible) mesh.material = mesh===skin ? black : red;
  }
  const target = new T.WebGLRenderTarget(width,height);
  const pixels = new Uint8Array(width*height*4);
  function exposed(time) {
    pose(time); renderer.setRenderTarget(target); renderer.render(scene,cam);
    renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
    const counts=[0,0];
    for(let i=0;i<width*height;i++) if(pixels[4*i]>128) counts[Number(i%width>=width/2)]++;
    return counts;
  }
  const positions=[[0,0],[-35,0],[35,0],[0,-20],[0,20],[-35,-20],[35,-20]];
  report.cobertura = [];
  for (const [yaw,pitch] of positions) {
    view(yaw,pitch);
    const start=exposed(0), peak=exposed(.108);
    report.cobertura.push({horizontal:yaw, vertical:pitch, pixels_abertos:start, pixels_fechados:peak});
    check(start.every(n=>n>1000) && peak.every(n=>n===0), 'Abertura residual: '+JSON.stringify(report.cobertura.at(-1)));
  }
  view();
  const sampleTimes=[0,.046,.092,.125,.20,.296];
  const sampleCounts=sampleTimes.map(exposed);
  for (const idx of [0,1]) {
    const [start, closing, peak, hold, opening, end]=sampleCounts.map(v=>v[idx]);
    check(start>closing && closing>peak && peak===0 && hold===0 && opening>0 && opening<end && end===start,
          'Abertura, pausa ou retorno incorreto');
  }
  report.amostras_frontais=sampleTimes.map((t,i)=>({segundos:t,pixels:sampleCounts[i]}));
  renderer.setRenderTarget(null); target.dispose(); renderer.dispose();
}
verify().then(() => {
  document.getElementById('status').textContent='Verificação aprovada';
  document.body.dataset.result='ok';
}).catch(error => {
  document.getElementById('status').textContent=error.message;
  document.body.dataset.result='erro'; console.error(error);
}).finally(() => {document.getElementById('result').textContent=JSON.stringify(report,null,2);});
