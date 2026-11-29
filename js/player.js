// プレイヤー（しろ）。数値はゲームの scripts/game/player_avatar_3d.gd と同じ
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/addons/loaders/GLTFLoader.js';
import { ProceduralGait } from './gait.js';

export const SPEED = 7.0;
export const SPRINT_SPEED_MUL = 2.0;
export const MOVE_ACCEL = 14.0;
export const MOVE_REVERSE_ACCEL = 52.0;
export const MOVE_DECEL = 20.0;
export const RUN_SPEED_THRESHOLD = 5.0;
export const GRAVITY = 20.0;
export const JUMP_VELOCITY = 7.0;
export const RADIUS = 0.3;
export const STEP = 0.45;
export const BODY_H = 1.6;

export class PlayerView {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.name = 'Player';
    scene.add(this.root);
    this.mixer = null;
    this.actions = {};
    this.current = '';
    this.model = null;
  }

  async load(url) {
    const gltf = await new GLTFLoader().loadAsync(url);
    const model = gltf.scene;
    model.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
    });
    // 背の高さを 1.6m 前後にそろえる（ゲームと同じ大きさならそのまま）
    const box = new THREE.Box3().setFromObject(model);
    const h = box.max.y - box.min.y;
    if (h > 0.01 && (h < 1.0 || h > 2.6)) model.scale.multiplyScalar(1.6 / h);
    const box2 = new THREE.Box3().setFromObject(model);
    model.position.y -= box2.min.y;
    this.root.add(model);
    this.model = model;
    this.modelBase = model.position.clone();
    this.fly = 0;
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      const name = clip.name.toLowerCase();
      const key = ['walk', 'idle', 'run', 'jump', 'hanging'].find((k) => name.endsWith(k) || name.includes('_' + k));
      if (key && !this.actions[key]) this.actions[key] = this.mixer.clipAction(clip);
    }
    this.play('idle');
    model.traverse((o) => { if (!this.rightHand && o.isBone && o.name === 'R_Hand') this.rightHand = o; });
    if (this.floorAt) this.gait = new ProceduralGait(model, this.floorAt);
    await this._loadUal(model);
  }

  // ゲームの空中・着地のアニメ（Quaternius の Universal Animation Library。ゲームが player の骨へ焼き直したもの）
  async _loadUal(model) {
    try {
      const data = await (await fetch('assets/anims/ual_jump.json')).json();
      const names = new Set();
      model.traverse((o) => { if (o.isBone || o.type === 'Bone' || o.name) names.add(o.name); });
      const make = (name, key) => {
        const a = data[name];
        if (!a) return;
        const tracks = [];
        for (const t of a.tracks) {
          if (!names.has(t.bone)) continue;
          if (t.type === 'quaternion') tracks.push(new THREE.QuaternionKeyframeTrack(`${t.bone}.quaternion`, t.times, t.values));
          else if (t.type === 'position') tracks.push(new THREE.VectorKeyframeTrack(`${t.bone}.position`, t.times, t.values));
        }
        this.actions[key] = this.mixer.clipAction(new THREE.AnimationClip(name, a.length, tracks));
      };
      make('UalJumpLoop', 'jumpLoop');
      make('UalJumpLand', 'jumpLand');
      if (this.actions.jumpLand) {
        this.actions.jumpLand.setLoop(THREE.LoopOnce, 1);
        this.actions.jumpLand.clampWhenFinished = true;
      }
    } catch (e) { console.warn('ual anims', e); }
  }

  // 着地: しばらく浮いていたら、止まって降りたときだけ着地のクリップ（ゲームと同じ: 0.35 秒以上、水平 1.2 m/s 未満、1.25 倍速）
  _landing(dt, vel) {
    const speed = Math.hypot(vel.x, vel.z);
    if ((this.airSec || 0) > 0) {
      const landed = this.airSec > 0.35;
      this.airSec = 0;
      if (landed && this.actions.jumpLand && speed < 1.2) {
        this.landing = true;
        this.play('jumpLand', 0.1);
        this.actions.jumpLand.timeScale = 1.25;
        return true;
      }
      return false;
    }
    if (!this.landing) return false;
    const a = this.actions.jumpLand;
    if (speed > 1.2 || !a.isRunning() || a.time >= a.getClip().duration - 0.01) { this.landing = false; return false; }
    return true;
  }

  play(name, fade = 0.2) {
    if (this.current === name || !this.actions[name]) return;
    const next = this.actions[name];
    const prev = this.actions[this.current];
    next.reset().play();
    if (prev) prev.crossFadeTo(next, fade, false);
    this.current = name;
  }

  // facing: 体の向き（PC・スマホはカメラの向き。ゲームと同じく横歩きでも体は回さない）。
  // 地上では待機クリップを土台に、手続きの歩き（gait.js。ゲームの procedural_gait.gd）で脚・腰・腕を動かす
  update(dt, pos, facing, vel, onGround, climb = null, gliding = false) {
    this.root.position.copy(pos);
    this.root.rotation.y = facing;
    const gait = this.gait;
    if (gait) gait.restore();
    if (climb && this.actions.hanging) {
      // よじ登り: ぶら下がりのアニメ。動いている速さで回し、下りは逆回し
      this.play('hanging', 0.15);
      const m = Math.max(Math.abs(climb.upAxis), Math.abs(climb.sideAxis));
      const a = this.actions.hanging;
      a.timeScale = m < 0.12 ? 0.15 : (climb.upAxis < -0.12 ? -1 : 1) * Math.min(1.35, Math.max(0.7, m));
    } else if (!onGround) {
      // 空中はジャンプループ（ゲームと同じ。無ければ glb のジャンプ）
      this.airSec = (this.airSec || 0) + dt;
      this.landing = false;
      if (this.actions.jumpLoop) this.play('jumpLoop', 0.15);
      else this.play('jump', 0.15);
    } else if (this._landing(dt, vel)) {
      // 着地のクリップの途中（歩き出したら歩きへ）
    } else if (gait && gait.ok) {
      this.play('idle', 0.15);
    } else {
      // 骨が見つからないモデルはクリップで歩く
      const speed = Math.hypot(vel.x, vel.z);
      this.play(speed > RUN_SPEED_THRESHOLD ? 'run' : (speed > 0.4 ? 'walk' : 'idle'));
    }
    if (this.mixer) this.mixer.update(dt);
    if (gait) {
      gait.gaitOn = !climb && onGround && !this.landing;
      gait.measure(dt, pos);
      gait.apply(dt, pos, facing);
    }
    this._flyPose(dt, gliding);
  }

  // 滑空の姿勢: 体を前へ倒して横にする（ゲームの Flying の見た目合わせ: 前へ 72.9 度・少し傾ける。腰の高さを中心に）
  _flyPose(dt, gliding) {
    const m = this.model;
    if (!m || !this.modelBase) return;
    const want = gliding ? 1 : 0;
    this.fly += (want - this.fly) * (1 - Math.exp(-(gliding ? 7 : 10) * dt));
    if (this.fly < 0.001 && !gliding) {
      this.fly = 0;
      m.quaternion.identity();
      m.position.copy(this.modelBase);
      return;
    }
    const t = this.fly;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(72.9) * t, 0, THREE.MathUtils.degToRad(-15) * t, 'XYZ'));
    const pivot = new THREE.Vector3(0, 0.8, 0);
    m.quaternion.copy(q);
    m.position.copy(this.modelBase).sub(pivot).applyQuaternion(q).add(pivot);
  }
}
