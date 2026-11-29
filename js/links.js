// 屋上の北の端に立てる看板（Steam・Discord・YouTube へのリンク）
import * as THREE from 'three';
import { ROOF_Y, HALL_HALF_Z } from './roof.js';

export const LINKS = [
  { label: 'Steam', sub: 'ストアページ・ウィッシュリスト', url: 'https://store.steampowered.com/app/5254900/', color: '#1b2838', accent: '#66c0f4' },
  { label: 'Discord', sub: 'コミュニティに参加', url: 'https://discord.gg/5tVwyskeCd', color: '#5865f2', accent: '#ffffff' },
  { label: 'YouTube', sub: '動画を見る', url: 'https://www.youtube.com/@%E3%81%97%E3%82%8D%E3%82%92%E5%A1%97%E3%82%8BCastlePaint', color: '#ff0033', accent: '#ffffff' },
];

export class LinkBoards {
  constructor(scene, o) {
    this.o = o;
    this.boards = [];
    const z = -HALL_HALF_Z + 0.6;
    LINKS.forEach((l, i) => {
      const g = new THREE.Group();
      const tex = boardTexture(l);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshBasicMaterial({ map: tex }));
      face.position.y = 1.55;
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.35, 0.08), new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.8 }));
      back.position.set(0, 1.55, -0.05);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 0.12), new THREE.MeshStandardMaterial({ color: 0x5a4632 }));
      post.position.y = 0.5;
      // マウスを合わせると看板の上へバネのように飛び出すアイコン（押してもリンクへ）
      const icon = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3),
        new THREE.MeshBasicMaterial({ map: iconTexture(l), transparent: true, alphaTest: 0.02, depthWrite: false }));
      icon.position.set(0, 1.55, 0.02);
      icon.scale.setScalar(0.001);
      icon.visible = false;
      icon.renderOrder = 2;
      g.add(face, back, post, icon);
      g.position.set((i - 1) * 3.2 - 4.0, ROOF_Y, z);
      back.castShadow = post.castShadow = true;
      scene.add(g);
      // spring: 0 = しまう、1 = 出す。y / s は位置と大きさのバネ（速度つき）
      this.boards.push({ g, face, icon, link: l, hover: false, y: 0, vy: 0, s: 0, vs: 0 });
    });
    this._rc = new THREE.Raycaster();
    this._last = performance.now();
  }

  _hit(origin, dir) {
    this._rc.set(origin, dir.clone().normalize());
    this._rc.far = 30;
    const targets = [];
    for (const b of this.boards) { targets.push(b.face); if (b.icon.visible && b.s > 0.3) targets.push(b.icon); }
    const hit = this._rc.intersectObjects(targets, false)[0];
    return hit ? this.boards.find((b) => b.face === hit.object || b.icon === hit.object) : null;
  }

  update(origin, dir) {
    const now = performance.now();
    const dt = Math.min((now - this._last) / 1000, 1 / 20);
    this._last = now;
    const b = this._hit(origin, dir);
    for (const x of this.boards) {
      const on = x === b;
      if (on !== x.hover) { x.hover = on; x.g.scale.setScalar(on ? 1.05 : 1); }
      // バネ（少し行き過ぎて戻る）。出すときは強め、しまうときは早めに
      const k = on ? 170 : 260, c = on ? 9 : 22;
      const ty = on ? 1 : 0;
      x.vy += (k * (ty - x.y) - c * x.vy) * dt;
      x.y += x.vy * dt;
      x.vs += (k * (ty - x.s) - c * x.vs) * dt;
      x.s += x.vs * dt;
      const s = Math.max(0, x.s);
      x.icon.visible = s > 0.01;
      x.icon.scale.setScalar(Math.max(s, 0.001));
      x.icon.position.y = 1.55 + x.y * 1.6;
      x.icon.rotation.z = Math.sin(now * 0.004) * 0.06 * s;
    }
    document.body.classList.toggle('over-link', !!b);
  }

  handleRay(origin, dir) {
    const b = this._hit(origin, dir);
    if (!b) return false;
    this.o.onOpen(b.link.url, b.link.label);
    return true;
  }
}

// アイコン（各サービスの色の丸と、簡単な印）
function iconTexture(l) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 14;
  g.shadowOffsetY = 6;
  g.fillStyle = l.color;
  g.beginPath();
  g.arc(128, 122, 104, 0, Math.PI * 2);
  g.fill();
  g.shadowColor = 'transparent';
  g.lineWidth = 8;
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.stroke();
  g.fillStyle = l.accent;
  g.strokeStyle = l.accent;
  if (l.label === 'YouTube') {
    g.fillStyle = '#ffffff';
    roundRect(g, 46, 72, 164, 108, 30);
    g.fill();
    g.fillStyle = l.color;
    g.beginPath();
    g.moveTo(106, 98); g.lineTo(106, 154); g.lineTo(156, 126); g.closePath();
    g.fill();
  } else if (l.label === 'Discord') {
    // コントローラーの形の顔と目
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(66, 96);
    g.quadraticCurveTo(128, 64, 190, 96);
    g.quadraticCurveTo(212, 142, 196, 172);
    g.quadraticCurveTo(176, 180, 162, 166);
    g.quadraticCurveTo(128, 178, 94, 166);
    g.quadraticCurveTo(80, 180, 60, 172);
    g.quadraticCurveTo(44, 142, 66, 96);
    g.fill();
    g.fillStyle = l.color;
    for (const x of [104, 152]) { g.beginPath(); g.ellipse(x, 132, 13, 15, 0, 0, Math.PI * 2); g.fill(); }
  } else {
    // Steam: 歯車のつながった丸
    g.lineCap = 'round';
    g.lineWidth = 22;
    g.beginPath(); g.moveTo(96, 152); g.lineTo(150, 104); g.stroke();
    g.lineWidth = 14;
    g.beginPath(); g.arc(156, 98, 34, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(156, 98, 14, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(92, 158, 26, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#ffffff';
  g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('↗', 214, 222);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function boardTexture(l) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = l.color;
  g.fillRect(0, 0, 512, 256);
  g.fillStyle = l.accent;
  g.font = 'bold 92px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(l.label, 256, 104);
  g.font = '30px system-ui, sans-serif';
  g.fillText(l.sub, 256, 186);
  g.font = '24px system-ui, sans-serif';
  g.globalAlpha = 0.75;
  g.fillText('しろを塗る Castle Paint ↗', 256, 232);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
