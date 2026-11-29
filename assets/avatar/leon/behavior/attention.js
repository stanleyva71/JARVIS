// All angles are in degrees, relative to Leon. Positive yaw looks to his left.
export class Attention {
  constructor(random = Math.random) {
    this.random = random;
    this.contact = true;
    this.serial = 0;
    this.nextScan();
    this.untilContact = this.range(3.5, 7);
  }

  range(low, high) { return low + this.random() * (high - low); }

  enter(mode, duration, manual = false) {
    this.mode = mode;
    this.remaining = duration;
    this.manual = manual;
    this.serial++;
    this.follow = manual || this.random() < .56;
    this.delay = this.range(.16, .34);
    this.microYaw = this.microPitch = 0;
    this.untilMicro = this.range(.65, 2.2);
  }

  nextScan() {
    const quiet = this.random() < .32;
    this.yaw = (this.random() < .5 ? -1 : 1) * (quiet ? this.range(1, 4) : this.range(7, 15));
    this.pitch = this.range(-4.5, 6) * (quiet ? .45 : 1);
    this.depth = this.range(14, 27); // Interocular distances.
    this.enter('environment', this.range(1.25, 3.9));
  }

  lookAt(mode, duration = 4) {
    if (!['left', 'right', 'camera'].includes(mode)) throw new RangeError('Direção de olhar desconhecida');
    if (!(duration > 0)) throw new RangeError('A duração precisa ser positiva');
    this.yaw = mode === 'left' ? 15 : mode === 'right' ? -15 : 0;
    this.pitch = mode === 'camera' ? 0 : 1;
    this.depth = 19;
    this.enter(mode, duration, true);
  }

  release() {
    this.nextScan();
    this.untilContact = this.range(4, 9);
  }

  setContact(enabled) {
    this.contact = enabled;
    if (!enabled && this.mode === 'camera' && !this.manual) this.release();
  }

  update(dt, hasCamera) {
    this.remaining -= dt;
    if (this.mode !== 'camera' && !this.manual && this.contact && hasCamera) this.untilContact -= dt;
    if (!this.manual && this.mode !== 'camera' && this.contact && hasCamera && this.untilContact <= 0) {
      this.enter('camera', this.range(2.2, 4.4));
    } else if (this.remaining <= 0) {
      if (this.manual || this.mode === 'camera') this.release();
      else this.nextScan();
    }
    // Between these small, conjugate corrections the fixation point is still.
    if (!this.manual && (this.untilMicro -= dt) <= 0) {
      this.microYaw = this.range(-.42, .42);
      this.microPitch = this.range(-.25, .25);
      this.untilMicro = this.range(.75, 2.8);
    }
  }
}
