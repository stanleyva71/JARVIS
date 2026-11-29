import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LeonBehavior } from './behavior.js';
import { SpeechFace } from './speech/face.js';
import { sampleTimeline } from './speech/alignment.js';

export async function start(bridge) {
  const canvas = document.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const studio = new RoomEnvironment();
  const generator = new THREE.PMREMGenerator(renderer);
  scene.environment = generator.fromScene(studio, .04).texture;
  scene.environmentIntensity = .58;
  generator.dispose();
  studio.dispose();
  scene.add(new THREE.HemisphereLight(0xf3f8ff, 0xc3aaa2, 1.05));
  for (const [color, intensity, x, y, z] of [
    [0xffe7d8, 2.05, -.8, 2.5, 2.5], [0xd9eaff, 1.05, 1.6, 2.1, -1],
  ]) {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(x, y, z);
    scene.add(light);
  }
  const camera = new THREE.PerspectiveCamera(28, 1, .008, 10);
  function resize() {
    const width = Math.max(1, innerWidth), height = Math.max(1, innerHeight);
    camera.aspect = width / height;
    camera.position.set(0, 1.55, .085 + .83 / Math.min(1, camera.aspect));
    camera.lookAt(0, 1.54, .085);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  resize();
  window.addEventListener('resize', resize);

  let cues = [], face, wasSpeaking = false;
  bridge.schedule.connect((frames, start, hop, duration) => {
    const now = Date.now() / 1000;
    cues = cues.filter(c => c.end > now - .04 && c.start < start);
    const last = cues.at(-1);
    if (last) last.end = Math.min(last.end, start);
    frames.forEach(([level, openness, width, value], i) => {
      const end = start + Math.min(duration, (i + 1) * hop);
      if (end <= now - .04 || end <= start + i * hop) return;
      const strength = ['AA','E','I','O','U'].includes(value) ? .78 + .22 * level : 1;
      cues.push({start: start + i * hop, end, value, strength});
    });
  });
  bridge.neutral.connect(() => {
    cues = [];
    face?.neutral();
    wasSpeaking = false;
  });
  canvas.addEventListener('webglcontextlost', () => {
    renderer.setAnimationLoop(null);
    bridge.failed('O contexto WebGL foi perdido');
  });

  const {scene: model, animations} = await new GLTFLoader().loadAsync('./leon_lipsync.glb');
  scene.add(model);
  const behavior = new LeonBehavior(model, animations);
  face = new SpeechFace(model, animations);
  bridge.glance.connect((dx, dy, hold) => {
    const attention = behavior.attention;
    attention.yaw = THREE.MathUtils.clamp(dx, -1, 1) * 15;
    attention.pitch = THREE.MathUtils.clamp(dy, -1, 1) * 10;
    attention.depth = 19;
    attention.enter('environment', Math.max(.1, hold), true);
  });

  resize();
  renderer.render(scene, camera);
  bridge.ready();
  let previous = performance.now();
  renderer.setAnimationLoop(ms => {
    behavior.update(Math.max(0, Math.min(.1, (ms - previous) / 1000)), camera);
    previous = ms;
    const time = Date.now() / 1000;
    if (cues.length && cues.at(-1).end + .030 > time) {
      face.blend(sampleTimeline(cues, time));
      wasSpeaking = true;
    } else if (wasSpeaking) {
      face.neutral();
      cues = [];
      wasSpeaking = false;
    }
    renderer.render(scene, camera);
  });
}
