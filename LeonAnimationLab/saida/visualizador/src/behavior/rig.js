import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

const {degToRad, radToDeg, clamp} = MathUtils;
export function direction(yaw, pitch) {
  const h = degToRad(yaw), v = degToRad(pitch);
  return new Vector3(Math.sin(h)*Math.cos(v), Math.sin(v), Math.cos(h)*Math.cos(v));
}
function angles(v) {
  return {yaw:radToDeg(Math.atan2(v.x,v.z)), pitch:radToDeg(Math.atan2(v.y,Math.hypot(v.x,v.z)))};
}
const worldRotation = bone => bone.getWorldQuaternion(new Quaternion());
const worldPosition = bone => bone.getWorldPosition(new Vector3());

export class LeonRig {
  constructor(root) {
    const bone = name => {
      const object = root.getObjectByName(name);
      if (!object?.isBone) throw new Error('Osso ausente no Leon: '+name);
      return object;
    };
    this.spine = bone('spine_upper_025');
    this.neck = [bone('head_neck_lower_096'), bone('head_neck_upper_097'), bone('head_098')];
    this.head = this.neck[2];
    this.eyes = [
      [bone('head_eyeball_left_0120'), bone('head_eyeiris_left_0121')],
      [bone('head_eyeball_right_0108'), bone('head_eyeiris_right_0109')],
    ].map(([joint, iris]) => ({
      joint, axis:iris.position.clone().normalize(), rotation:new Quaternion(),
    }));
    const [left,right] = this.eyes.map(e => worldPosition(e.joint));
    const front = this.eyes.reduce((sum,e) => sum.add(e.axis.clone().applyQuaternion(worldRotation(e.joint))),new Vector3()).normalize();
    const x = left.clone().sub(right).normalize();
    const y = front.clone().cross(x).normalize();
    const frame = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,x.clone().cross(y)));
    this.frameInSpine = worldRotation(this.spine).invert().multiply(frame);
    this.frameInHead = worldRotation(this.head).invert().multiply(frame);
    this.centerInSpine = this.spine.worldToLocal(left.clone().lerp(right,.5));
    this.bones = [...this.neck, ...this.eyes.map(e=>e.joint)];
    this.base = this.bones.map(b => b.quaternion.clone());
  }

  restore() { this.bones.forEach((b,i)=>b.quaternion.copy(this.base[i])); }
  capture() { this.bones.forEach((b,i)=>this.base[i].copy(b.quaternion)); }

  fixation(camera, attention, intensity) {
    const frame = worldRotation(this.spine).multiply(this.frameInSpine);
    const center = this.spine.localToWorld(this.centerInSpine.clone());
    const separation = worldPosition(this.eyes[0].joint).distanceTo(worldPosition(this.eyes[1].joint));
    let yaw = attention.yaw, pitch = attention.pitch;
    let distance = separation*attention.depth;
    if (attention.mode === 'camera' && camera) {
      const vector = worldPosition(camera).sub(center);
      distance = vector.length();
      const local = vector.applyQuaternion(frame.clone().invert());
      // Behind the shoulders there is no reachable camera contact. Keep a
      // forward fixation rather than reversing yaw as the camera crosses 180°.
      if (local.z <= 0) { yaw = 0; pitch = 0; }
      else ({yaw,pitch} = angles(local));
    }
    yaw = clamp(yaw,-30,30); pitch = clamp(pitch,-18,17);
    const gain = attention.mode === 'camera' ? 1 : intensity;
    const ray = direction(yaw*gain + attention.microYaw*intensity, pitch*gain + attention.microPitch*intensity);
    const target = center.addScaledVector(ray.applyQuaternion(frame), Math.max(distance, separation*4.7));
    return {yaw,pitch,target,frame,separation};
  }

  rotateHead(yaw, pitch, roll, frame) {
    const shares = [.18, .29, .53];
    this.neck.forEach((bone,i) => {
      const w = shares[i];
      const delta = new Quaternion().setFromEuler(new Euler(-degToRad(pitch*w),degToRad(yaw*w),degToRad(roll*w),'YXZ'));
      const basis = worldRotation(bone.parent).invert().multiply(frame);
      bone.quaternion.premultiply(basis.clone().multiply(delta).multiply(basis.invert())).normalize();
    });
  }

  aimEyes(target, separation, weight, dt) {
    const [left,right] = this.eyes.map(e=>worldPosition(e.joint));
    const mid = left.clone().lerp(right,.5);
    const frame = worldRotation(this.head).multiply(this.frameInHead);
    const relative = target.clone().sub(mid).applyQuaternion(frame.clone().invert());
    const {yaw,pitch} = angles(relative);
    // Limit the common fixation before solving each eye. This keeps both rays
    // convergent even at the edge of the usable socket range.
    const ray = direction(clamp(yaw,-23,23),clamp(pitch,-15,14)).applyQuaternion(frame);
    const point = mid.addScaledVector(ray, Math.max(relative.length(),separation*4.7));
    this.eyes.forEach((eye,i) => {
      const bone = eye.joint;
      const toTarget = point.clone().sub(i===0 ? left : right).normalize().applyQuaternion(worldRotation(bone.parent).invert());
      const axis = eye.axis.clone().applyQuaternion(bone.quaternion);
      const offset = new Quaternion().setFromUnitVectors(axis,toTarget);
      offset.slerp(new Quaternion(),1-weight);
      eye.rotation.slerp(offset,-Math.expm1(-34*dt));
      bone.quaternion.premultiply(eye.rotation).normalize();
    });
  }
}
