import { AnimationClip, AnimationMixer, LoopOnce } from 'three';

// Works with the scene and clips returned by any GLTFLoader for this GLB.
export class LeonMotion {
  constructor(root, clips, { auto = true, idle = true } = {}) {
    this.mixer = new AnimationMixer(root);
    const action = name => {
      const clip = AnimationClip.findByName(clips, name);
      if (!clip) throw new Error(`Clipe ausente: ${name}`);
      return this.mixer.clipAction(clip);
    };
    this.blink = action('Blink').setLoop(LoopOnce, 1);
    this.rest = action('IdleHead');
    this.idle = idle;
    this.idleWeight = 1;
    this.rest.setEffectiveWeight(Number(idle));
    if (idle) this.rest.play();
    this.setAutomatic(auto);
  }

  setAutomatic(enabled) {
    this.automatic = enabled;
    this.untilBlink = 2.4 + Math.random() * 4.4;
  }

  blinkOnce() {
    if (this.blink.isRunning()) return;
    this.blink.reset().play();
    this.setAutomatic(this.automatic);
  }

  setIdle(enabled) {
    this.idle = enabled;
    if (enabled) this.rest.play();
  }

  update(seconds) {
    if (this.automatic) {
      this.untilBlink -= seconds;
      if (this.untilBlink <= 0) this.blinkOnce();
    }
    const step = seconds / 0.35;
    const weight = this.rest.getEffectiveWeight();
    const target = this.idle ? this.idleWeight : 0;
    const next = weight + Math.max(-step, Math.min(step, target - weight));
    this.rest.setEffectiveWeight(next);
    if (!this.idle && next === 0 && this.rest.isRunning()) this.rest.stop();
    this.mixer.update(seconds);
  }
}
