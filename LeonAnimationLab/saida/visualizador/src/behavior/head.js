import { MathUtils, Vector3 } from 'three';

// Offsets are yaw, pitch and roll in the anatomical frame calibrated by LeonRig.
export class HeadPosture {
  constructor(random) {
    this.random = random;
    this.pose = new Vector3();
    this.posture = new Vector3();
    this.follow = new Vector3();
    this.untilPosture = 1.1 + random()*1.8;
    this.still = false;
    this.serial = -1;
    this.turn = null;
  }

  idleTurn(dt, enabled) {
    if (!enabled) {
      this.turn = null;
      return 0;
    }
    if (!this.turn) {
      const side = this.random() < .5 ? -1 : 1;
      this.turn = {
        elapsed: -(5 + this.random()*7),
        yaw: side*(2.4 + this.random()*1.2),
        approach: .65 + this.random()*.35,
        hold: .4 + this.random()*.5,
        release: .85 + this.random()*.45,
      };
    }
    const turn = this.turn;
    turn.elapsed += dt;
    const end = turn.approach + turn.hold + turn.release;
    if (turn.elapsed >= end) {
      this.turn = null;
      return 0;
    }
    const enter = MathUtils.smootherstep(turn.elapsed, 0, turn.approach);
    const leave = MathUtils.smootherstep(end - turn.elapsed, 0, turn.release);
    return turn.yaw * enter * leave;
  }

  update(dt, attention, fixation, gain) {
    if ((this.untilPosture -= dt) <= 0) {
      this.still = this.random() < .35;
      if (!this.still) {
        this.posture.set((this.random()-.5)*3.5, (this.random()-.5)*2.4, (this.random()-.5)*2.7);
      }
      this.untilPosture = this.still ? 1.2+this.random()*2.2 : 2.4+this.random()*3.6;
    }
    if (this.serial !== attention.serial) {
      this.serial = attention.serial;
      this.delay = attention.delay;
    }
    if ((this.delay -= dt) <= 0) {
      if (attention.follow) this.follow.set(fixation.yaw*.34,fixation.pitch*.27,-fixation.yaw*.035);
      else this.follow.set(0,0,0);
    }
    const turn = this.idleTurn(dt, gain > 0);
    const goal = this.posture.clone().add(this.follow);
    goal.x += turn;
    goal.y -= Math.abs(turn)*.10;
    goal.multiplyScalar(gain);
    this.pose.lerp(goal,-Math.expm1(-dt*(gain ? 2.9 : 9)));
    if (!gain && this.pose.lengthSq()<1e-9) this.pose.set(0,0,0);
  }
}
