import { MathUtils } from 'three';
import { LeonMotion } from './motion.js';
import { Attention } from './behavior/attention.js';
import { HeadPosture } from './behavior/head.js';
import { LeonRig } from './behavior/rig.js';

export class LeonBehavior {
  constructor(root, clips, {auto=true, eyes=true, head=true, contact=true, random=Math.random} = {}) {
    this.rig = new LeonRig(root);
    this.motion = new LeonMotion(root,clips,{auto,idle:head});
    this.attention = new Attention(random);
    this.attention.setContact(contact);
    this.posture = new HeadPosture(random);
    this.eyes = eyes;
    this.head = head;
    this.eyeIntensity = 1;
    this.headIntensity = 1;
  }

  blinkOnce() { this.motion.blinkOnce(); }
  setAutomatic(enabled) { this.motion.setAutomatic(enabled); }
  setEyes(enabled) { this.eyes = enabled; }
  setHead(enabled) { this.head = enabled; this.motion.setIdle(enabled); }
  setContact(enabled) { this.attention.setContact(enabled); }
  setEyeIntensity(value) { this.eyeIntensity = MathUtils.clamp(value,0,1.5); }
  setHeadIntensity(value) { this.headIntensity = MathUtils.clamp(value,0,1.5); }
  lookAt(mode, seconds=4) { this.attention.lookAt(mode,seconds); }
  releaseGaze() { this.attention.release(); }

  update(dt,camera) {
    // Remove last frame's offsets before the mixer evaluates its absolute
    // tracks. Save the resulting animated base before layering new offsets.
    this.rig.restore();
    this.motion.idleWeight = Math.min(1,this.headIntensity);
    const rate = this.motion.rest.getEffectiveTimeScale();
    const targetRate = this.posture.still ? 0 : 1;
    this.motion.rest.setEffectiveTimeScale(MathUtils.damp(rate,targetRate,4,dt));
    this.motion.update(dt);
    this.rig.capture();
    this.attention.update(dt,Boolean(camera));
    const fix = this.rig.fixation(camera,this.attention,this.eyeIntensity);
    this.posture.update(dt,this.attention,fix,this.head ? this.headIntensity : 0);
    const {x,y,z} = this.posture.pose;
    this.rig.rotateHead(x,y,z,fix.frame);
    this.rig.aimEyes(fix.target,fix.separation,this.eyes && this.eyeIntensity > 0 ? 1 : 0,dt);
  }
}
