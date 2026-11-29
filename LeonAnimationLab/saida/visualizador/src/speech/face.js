import { AnimationClip, AnimationMixer } from 'three';

export const VISEMES = ['Neutral','AA','E','I','O','U','MBP','FV','L','TD','KG','R','CH','SZ'];

export class SpeechFace {
  constructor(root, clips) {
    this.mixer = new AnimationMixer(root);
    this.actions = new Map();
    for (const key of [...VISEMES,'Jaw']) {
      const clip = AnimationClip.findByName(clips,'Speech_'+key);
      if (!clip) throw new Error('Pose facial ausente: '+key);
      const action = this.mixer.clipAction(clip);
      action.setEffectiveWeight(0).play();
      action.paused = true;
      this.actions.set(key,action);
    }
  }
  blend(weights) {
    let total = 0;
    for (const [key,value] of Object.entries(weights)) {
      if (!this.actions.has(key) || !Number.isFinite(value) || value<0) throw new Error('Peso facial inválido: '+key);
      total += value;
    }
    for (const [key,action] of this.actions) action.setEffectiveWeight((weights[key] || 0)/Math.max(1,total));
    this.mixer.update(0);
  }
  pose(key, weight=1) { this.blend({[key]:weight}); }
  neutral() { this.blend({}); }
}
