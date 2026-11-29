import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import modelURL from '../../leon_lipsync.glb?url';
import { speechControls } from './speech/controls.js';
import { LeonBehavior } from './behavior.js';

const $ = id => document.getElementById(id);
const stage = document.querySelector('.stage');
const canvas = document.querySelector('canvas');
const status = $('status');
async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias:true, alpha:true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const studio = new RoomEnvironment();
  const generator = new THREE.PMREMGenerator(renderer);
  scene.environment = generator.fromScene(studio, .04).texture;
  scene.environmentIntensity = .58;
  studio.dispose();
  generator.dispose();
  scene.add(new THREE.HemisphereLight(0xf3f8ff, 0xc3aaa2, 1.05));
  const light = (color, intensity, x, y, z) => {
    const lamp = new THREE.DirectionalLight(color, intensity);
    lamp.position.set(x, y, z);
    scene.add(lamp);
  };
  light(0xffe7d8, 2.05, -.8, 2.5, 2.5);
  light(0xd9eaff, 1.05, 1.6, 2.1, -1);

  const camera = new THREE.PerspectiveCamera(28, 1, .008, 10);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.enablePan = false;
  orbit.minDistance = .11;
  orbit.maxDistance = 1.8;
  orbit.minPolarAngle = Math.PI * .16;
  orbit.maxPolarAngle = Math.PI * .82;
  orbit.listenToKeyEvents(canvas);

  function preset(face) {
    const target = face ? [0,1.674,.088] : [0,1.628,.035];
    const distance = (face ? .35 : .87) / Math.min(1, camera.aspect);
    orbit.target.fromArray(target);
    camera.position.copy(orbit.target).add(new THREE.Vector3(0, .012, distance));
    $('face').setAttribute('aria-pressed', String(face));
    $('bust').setAttribute('aria-pressed', String(!face));
    orbit.update();
  }
  function resize() {
    camera.aspect = stage.clientWidth / stage.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
  }
  resize();
  preset(false);
  new ResizeObserver(resize).observe(stage);
  const gltf = await new GLTFLoader().loadAsync(modelURL, event => {
    if (event.lengthComputable) {
      status.textContent = event.loaded === event.total ? 'Preparando texturas…' :
        `Carregando modelo… ${Math.floor(event.loaded / event.total * 100)}%`;
    }
  });
  scene.add(gltf.scene);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const id of ['auto','idle','eyes','contact']) $(id).checked = !reduced;
  const motion = new LeonBehavior(gltf.scene, gltf.animations, {
    auto: !reduced, head: !reduced, eyes: !reduced, contact: !reduced,
  });
  $('blink').onclick = () => motion.blinkOnce();
  $('auto').onchange = e => motion.setAutomatic(e.target.checked);
  $('idle').onchange = e => motion.setHead(e.target.checked);
  $('eyes').onchange = e => motion.setEyes(e.target.checked);
  $('contact').onchange = e => motion.setContact(e.target.checked);
  for (const target of ['left','camera','right']) {
    $('look-'+target).onclick = () => motion.lookAt(target);
  }
  for (const [id, change] of [['eye',v=>motion.setEyeIntensity(v)],['head',v=>motion.setHeadIntensity(v)]]) {
    $(id+'-gain').oninput = e => {
      $(id+'-value').value = e.target.value+'%';
      change(Number(e.target.value)/100);
    };
  }
  const targets = {environment:'Ambiente', camera:'Câmera', left:'Esquerda', right:'Direita'};
  let displayedTarget;
  $('face').onclick = () => preset(true);
  $('bust').onclick = () => preset(false);
  function zoom(factor) {
    const offset = camera.position.clone().sub(orbit.target);
    offset.setLength(THREE.MathUtils.clamp(offset.length()*factor, orbit.minDistance, orbit.maxDistance));
    camera.position.copy(orbit.target).add(offset);
    orbit.update();
  }
  $('in').onclick = () => zoom(.8);
  $('out').onclick = () => zoom(1.25);
  const updateSpeech = speechControls(gltf.scene,gltf.animations);
  let last;
  renderer.setAnimationLoop(ms => {
    const seconds = last === undefined ? 0 : Math.min((ms-last)/1000, .1);
    last = ms;
    orbit.update();
    motion.update(seconds,camera);
    updateSpeech();
    const mode = motion.attention.mode;
    if (mode !== displayedTarget) {
      $('aim-state').textContent = targets[mode];
      displayedTarget = mode;
    }
    renderer.render(scene, camera);
  });
  status.hidden = true;
  document.querySelectorAll('button,input').forEach(el => { el.disabled = false; });
}
canvas.addEventListener('webglcontextlost', () => {
  status.hidden = false;
  status.textContent = 'O navegador perdeu o contexto 3D. Recarregue a página para abrir o modelo.';
});
start().catch(err => {
  status.hidden = false;
  status.textContent = 'Falha ao abrir o modelo. Confira o arquivo leon_lipsync.glb e a disponibilidade do WebGL 2.';
  console.error(err);
});
