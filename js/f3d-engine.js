/* SMARTFACTORY 3D — мини-движок на чистом WebGL (без внешних библиотек, работает офлайн).
   Возможности: карта теней (PCF), процедурные материалы (бетон, дерево, металл, перфорация),
   полусферическое освещение, световые пятна светильников, туман, тон-маппинг. */
(function () {
  'use strict';
  const F = (window.F3D = window.F3D || {});

  /* ---------- математика ---------- */
  const M = {
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        o[c * 4 + r] = s;
      }
      return o;
    },
    persp(fov, asp, n, f) {
      const t = 1 / Math.tan(fov / 2), o = new Float32Array(16);
      o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
      return o;
    },
    ortho(l, r, b, t, n, f) {
      const o = new Float32Array(16);
      o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
      return o;
    },
    look(e, c, u) {
      let fx = c[0] - e[0], fy = c[1] - e[1], fz = c[2] - e[2];
      let l = Math.hypot(fx, fy, fz); fx /= l; fy /= l; fz /= l;
      let sx = fy * u[2] - fz * u[1], sy = fz * u[0] - fx * u[2], sz = fx * u[1] - fy * u[0];
      l = Math.hypot(sx, sy, sz); sx /= l; sy /= l; sz /= l;
      const ux = sy * fz - sz * fy, uy = sz * fx - sx * fz, uz = sx * fy - sy * fx;
      return new Float32Array([
        sx, ux, -fx, 0, sy, uy, -fy, 0, sz, uz, -fz, 0,
        -(sx * e[0] + sy * e[1] + sz * e[2]), -(ux * e[0] + uy * e[1] + uz * e[2]), fx * e[0] + fy * e[1] + fz * e[2], 1]);
    },
    project(vp, x, y, z) {
      const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
      const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
      const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      const cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14];
      return [cx / cw, cy / cw, cz / cw, cw];
    }
  };
  F.M = M;

  const colCache = {};
  const C = (h) => {
    if (Array.isArray(h)) return h;
    if (colCache[h]) return colCache[h];
    const s = h.replace('#', '');
    return (colCache[h] = [parseInt(s.slice(0, 2), 16) / 255, parseInt(s.slice(2, 4), 16) / 255, parseInt(s.slice(4, 6), 16) / 255]);
  };
  F.C = C;

  /* ---------- Материалы ---------- */
  const MAT = { PLAIN: 0, FLOOR: 1, WOOD: 2, METAL: 3, EMIT: 4, SIGN: 5, SCREEN: 6, PLASTIC: 7, ROUTE: 8, RUBBER: 9, GLASS: 10, ESD: 11, PALLET: 12, CARD: 13, WALL: 14, PEG: 15, PAINT: 16, FABRIC: 17 };
  F.MAT = MAT;

  /* ---------- Сетка (меш) ---------- */
  class Mesh {
    constructor(cap) {
      this.buf = new Float32Array((cap || 60000) * 36);
      this.n = 0;
      this.tf = [{ c: 1, s: 0, x: 0, y: 0, z: 0 }];
    }
    reset() { this.n = 0; this.tf.length = 1; }
    get t() { return this.tf[this.tf.length - 1]; }
    push(x, z, a, y) {
      const p = this.t, c2 = Math.cos(a || 0), s2 = Math.sin(a || 0);
      this.tf.push({
        c: p.c * c2 - p.s * s2, s: p.s * c2 + p.c * s2,
        x: p.c * x + p.s * z + p.x, z: -p.s * x + p.c * z + p.z, y: p.y + (y || 0)
      });
    }
    pop() { this.tf.pop(); }
    vtx(px, py, pz, nx, ny, nz, col, mat, u, v) {
      if (this.n + 12 > this.buf.length) {
        const nb = new Float32Array(this.buf.length * 2); nb.set(this.buf); this.buf = nb;
      }
      const t = this.t, b = this.buf; let i = this.n;
      b[i++] = t.c * px + t.s * pz + t.x; b[i++] = py + t.y; b[i++] = -t.s * px + t.c * pz + t.z;
      b[i++] = t.c * nx + t.s * nz; b[i++] = ny; b[i++] = -t.s * nx + t.c * nz;
      b[i++] = col[0]; b[i++] = col[1]; b[i++] = col[2]; b[i++] = u; b[i++] = v; b[i++] = mat;
      this.n = i;
    }
    tri(a, b, c, n, col, mat, ua, ub, uc) {
      this.vtx(a[0], a[1], a[2], n[0], n[1], n[2], col, mat, ua[0], ua[1]);
      this.vtx(b[0], b[1], b[2], n[0], n[1], n[2], col, mat, ub[0], ub[1]);
      this.vtx(c[0], c[1], c[2], n[0], n[1], n[2], col, mat, uc[0], uc[1]);
    }
    /* четырёхугольник против часовой стрелки (если смотреть снаружи) */
    quad(p0, p1, p2, p3, col, mat, uv) {
      const ex = p1[0] - p0[0], ey = p1[1] - p0[1], ez = p1[2] - p0[2];
      const fx = p2[0] - p0[0], fy = p2[1] - p0[1], fz = p2[2] - p0[2];
      let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
      const l = Math.hypot(nx, ny, nz) || 1; const n = [nx / l, ny / l, nz / l];
      const u = uv || [[0, 0], [1, 0], [1, 1], [0, 1]];
      this.tri(p0, p1, p2, n, col, mat, u[0], u[1], u[2]);
      this.tri(p0, p2, p3, n, col, mat, u[0], u[2], u[3]);
    }
    /* параллелепипед: центр по x,z; y — низ */
    box(x, y, z, w, h, d, col, mat, o) {
      o = o || {};
      col = C(col); mat = mat || 0;
      if (o.r) { this.push(x, z, o.r); x = 0; z = 0; }
      const x0 = x - w / 2, x1 = x + w / 2, y0 = y, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
      const tc = o.top ? C(o.top) : col, tm = o.mt != null ? o.mt : mat;
      const bc = o.bot ? C(o.bot) : col;
      const sc = o.side ? C(o.side) : col;
      if (!o.noTop) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], tc, tm, [[0, d], [w, d], [w, 0], [0, 0]]);
      if (!o.noBot) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], bc, mat, [[0, 0], [w, 0], [w, d], [0, d]]);
      if (!o.noFront) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], o.front ? C(o.front) : sc, o.mf != null ? o.mf : mat, [[0, 0], [w, 0], [w, h], [0, h]]);
      if (!o.noBack) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], sc, mat, [[0, 0], [w, 0], [w, h], [0, h]]);
      if (!o.noSide) {
        this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], sc, mat, [[0, 0], [d, 0], [d, h], [0, h]]);
        this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], sc, mat, [[0, 0], [d, 0], [d, h], [0, h]]);
      }
      if (o.r) this.pop();
    }
    /* цилиндр / усечённый конус между точками A и B */
    cylAB(ax, ay, az, bx, by, bz, r1, col, mat, seg, r2, caps) {
      col = C(col); mat = mat || 0; seg = seg || 12; if (r2 == null) r2 = r1;
      let dx = bx - ax, dy = by - ay, dz = bz - az; const L = Math.hypot(dx, dy, dz) || 1e-6;
      dx /= L; dy /= L; dz /= L;
      let hx = 1, hy = 0, hz = 0; if (Math.abs(dx) > 0.9) { hx = 0; hz = 1; }
      let ux = dy * hz - dz * hy, uy = dz * hx - dx * hz, uz = dx * hy - dy * hx;
      let l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
      // v = u × d
      const vx = uy * dz - uz * dy, vy = uz * dx - ux * dz, vz = ux * dy - uy * dx;
      const ring = (a, t) => {
        const ca = Math.cos(a), sa = Math.sin(a), r = t ? r2 : r1;
        const nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa;
        const px = (t ? bx : ax) + nx * r, py = (t ? by : ay) + ny * r, pz = (t ? bz : az) + nz * r;
        return { p: [px, py, pz], n: [nx, ny, nz] };
      };
      for (let i = 0; i < seg; i++) {
        const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
        const p0 = ring(a1, 0), p1 = ring(a0, 0), p2 = ring(a0, 1), p3 = ring(a1, 1);
        const u0 = i / seg * 2 * Math.PI * r1, u1 = (i + 1) / seg * 2 * Math.PI * r1;
        this.vtx(...p0.p, ...p0.n, col, mat, u1, 0); this.vtx(...p1.p, ...p1.n, col, mat, u0, 0); this.vtx(...p2.p, ...p2.n, col, mat, u0, L);
        this.vtx(...p0.p, ...p0.n, col, mat, u1, 0); this.vtx(...p2.p, ...p2.n, col, mat, u0, L); this.vtx(...p3.p, ...p3.n, col, mat, u1, L);
      }
      if (caps !== false) {
        const cap = (t, sign) => {
          const c = t ? [bx, by, bz] : [ax, ay, az], n = [dx * sign, dy * sign, dz * sign];
          for (let i = 0; i < seg; i++) {
            const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
            const p0 = ring(a0, t).p, p1 = ring(a1, t).p;
            if (sign > 0) this.tri(c, p1, p0, n, col, mat, [0, 0], [0, 0], [0, 0]); else this.tri(c, p0, p1, n, col, mat, [0, 0], [0, 0], [0, 0]);
          }
        };
        cap(1, 1); cap(0, -1);
      }
    }
    cyl(x, y, z, r, h, col, mat, seg, r2, caps) { this.cylAB(x, y, z, x, y + h, z, r, col, mat, seg, r2, caps); }
    sph(x, y, z, r, col, mat, seg, sy) {
      col = C(col); mat = mat || 0; seg = seg || 10; sy = sy || 1;
      const rows = Math.max(4, Math.round(seg * 0.7));
      const P = (f, t) => {
        const sf = Math.sin(f), cf = Math.cos(f), ct = Math.cos(t), st = Math.sin(t);
        return { p: [x + r * sf * ct, y + r * sy * cf, z + r * sf * st], n: [sf * ct, cf / sy, sf * st] };
      };
      for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
        const f0 = j / rows * Math.PI, f1 = (j + 1) / rows * Math.PI, t0 = i / seg * Math.PI * 2, t1 = (i + 1) / seg * Math.PI * 2;
        const a = P(f1, t1), b = P(f1, t0), c = P(f0, t0), d = P(f0, t1);
        const ln = (n) => { const l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l]; };
        const nn = [a, b, c, d].map(v => ln(v.n));
        this.vtx(...a.p, ...nn[0], col, mat, 0, 0); this.vtx(...b.p, ...nn[1], col, mat, 0, 0); this.vtx(...c.p, ...nn[2], col, mat, 0, 0);
        this.vtx(...a.p, ...nn[0], col, mat, 0, 0); this.vtx(...c.p, ...nn[2], col, mat, 0, 0); this.vtx(...d.p, ...nn[3], col, mat, 0, 0);
      }
    }
    /* плоский прямоугольник на полу (вид сверху) */
    flat(x, z, w, d, y, col, mat, rot) {
      col = C(col);
      if (rot) this.push(x, z, rot);
      const cx = rot ? 0 : x, cz = rot ? 0 : z;
      this.quad([cx - w / 2, y, cz + d / 2], [cx + w / 2, y, cz + d / 2], [cx + w / 2, y, cz - d / 2], [cx - w / 2, y, cz - d / 2], col, mat || 0, [[0, d], [w, d], [w, 0], [0, 0]]);
      if (rot) this.pop();
    }
    /* текстурная плоскость из атласа; a,b,c,d — по часовой от нижнего левого (снаружи) */
    tex(p0, p1, p2, p3, rect, mat) {
      const [u0, v0, u1, v1] = rect; // v0 — верх региона
      this.quad(p0, p1, p2, p3, [1, 1, 1], mat == null ? MAT.SIGN : mat, [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]);
    }
    /* полоса-маршрут: точки [[x,z],...] */
    strip(pts, w, y, col, mat) {
      col = C(col); let acc = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
        let dx = x1 - x0, dz = z1 - z0; const L = Math.hypot(dx, dz); if (L < 1e-4) continue; dx /= L; dz /= L;
        const nx = -dz * w / 2, nz = dx * w / 2, e = w / 2;
        const ax = x0 - dx * e, az = z0 - dz * e, bx = x1 + dx * e, bz = z1 + dz * e;
        // порядок против часовой при взгляде сверху
        const P0 = [ax + nx, y, az + nz], P1 = [bx + nx, y, bz + nz], P2 = [bx - nx, y, bz - nz], P3 = [ax - nx, y, az - nz];
        const uv = [[acc - e, -1], [acc + L + e, -1], [acc + L + e, 1], [acc - e, 1]];
        // двусторонняя полоса: нормаль всегда вверх, поэтому рисуем оба порядка вершин
        this.quad(P0, P1, P2, P3, col, mat, uv);
        this.quad(P0, P3, P2, P1, col, mat, [uv[0], uv[3], uv[2], uv[1]]);
        acc += L;
      }
    }
  }
  F.Mesh = Mesh;

  /* ---------- Шейдеры ---------- */
  const VS = `
attribute vec3 aPos;attribute vec3 aNrm;attribute vec3 aCol;attribute vec2 aUV;attribute float aMat;
uniform mat4 uVP;uniform mat4 uLVP;
varying vec3 vPos;varying vec3 vNrm;varying vec3 vCol;varying vec2 vUV;varying float vMat;varying vec4 vLP;
void main(){vPos=aPos;vNrm=aNrm;vCol=aCol;vUV=aUV;vMat=aMat;
vLP=uLVP*vec4(aPos+aNrm*0.035,1.0);gl_Position=uVP*vec4(aPos,1.0);}`;

  const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vPos;varying vec3 vNrm;varying vec3 vCol;varying vec2 vUV;varying float vMat;varying vec4 vLP;
uniform vec3 uCam;uniform vec3 uL;uniform float uTime;uniform float uTexel;uniform float uExp;uniform vec3 uBg;uniform float uShadowOn;
uniform sampler2D uShadow;uniform sampler2D uAtlas;
float unpackD(vec4 c){return dot(c,vec4(1.0,1.0/255.0,1.0/65025.0,1.0/16581375.0));}
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),f.x),mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),f.x),f.y);}
float fbm(vec2 p){return 0.5*vn(p)+0.25*vn(p*2.07)+0.125*vn(p*4.3)+0.0625*vn(p*8.9);}
float shadow(){
  vec3 p=vLP.xyz/vLP.w*0.5+0.5;
  if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0||p.z>1.0) return 1.0;
  float s=0.0;
  for(int i=-2;i<=2;i++){for(int j=-2;j<=2;j++){
    float d=unpackD(texture2D(uShadow,p.xy+vec2(float(i),float(j))*uTexel*1.15));
    s+=(p.z-0.0007>d)?0.0:1.0;}}
  return s/25.0;
}
void main(){
  vec3 N=normalize(vNrm);vec3 V=normalize(uCam-vPos);
  if(dot(N,V)<0.0 && vMat<7.5 && vMat>0.5 && vMat<1.5) N=-N;
  int mt=int(vMat+0.5);
  vec3 alb=vCol;float spec=0.12;float shin=24.0;float emis=0.0;float env=0.0;
  vec3 em=vec3(0.0);
  if(mt==1){ // бетонный пол с эпоксидным покрытием
    vec2 p=vPos.xz;float n=fbm(p*1.3);float n2=fbm(p*9.0);
    alb*=0.90+0.16*n+0.05*n2;
    vec2 g=abs(fract(p/4.0+0.5)-0.5)*4.0;float j=min(g.x,g.y);
    alb*=mix(0.50,1.0,smoothstep(0.0,0.03,j));
    alb*=0.97+0.05*h21(floor(p*60.0));
    spec=0.55;shin=70.0;env=0.55;
  }else if(mt==2){ // дерево (бук)
    float g=fbm(vec2(vUV.x*1.2,vUV.y*26.0));
    float rings=sin(vUV.y*85.0+g*10.0+vn(vec2(vUV.x*3.0,vUV.y*5.0))*3.0)*0.5+0.5;
    alb=mix(alb*0.80,alb*1.08,rings*0.55+g*0.45);
    alb*=0.97+0.05*h21(floor(vUV*400.0));
    spec=0.28;shin=40.0;env=0.18;
  }else if(mt==3){ // металл
    float br=vn(vec2(vUV.x*70.0,vUV.y*3.0));
    alb*=0.93+0.12*br;spec=0.9;shin=90.0;env=0.85;
  }else if(mt==4){ em=alb*1.7;alb=vec3(0.0);spec=0.0;
  }else if(mt==5||mt==6){
    vec3 t=texture2D(uAtlas,vUV).rgb;alb=t;spec=0.05;
    if(mt==6){em=pow(t,vec3(2.2))*1.15;
      em*=0.93+0.07*sin(vUV.y*3200.0);alb=vec3(0.0);spec=0.6;shin=120.0;env=0.35;}
  }else if(mt==7){spec=0.55;shin=60.0;env=0.45;
  }else if(mt==8){ // маршрут движения изделия
    float ch=fract(vUV.x*0.85-uTime*0.55+abs(vUV.y)*0.42);
    float a=smoothstep(0.0,0.08,ch)*(1.0-smoothstep(0.30,0.42,ch));
    float edge=smoothstep(0.78,0.95,abs(vUV.y));
    vec3 base=vec3(0.02,0.16,0.26);
    em=mix(base*1.6,vec3(0.25,0.95,1.0),a)*2.0+vec3(0.1,0.55,0.9)*edge*1.2;alb=vec3(0.0);spec=0.0;
  }else if(mt==9){ // антиусталостный коврик
    vec2 c=fract(vUV*30.0)-0.5;alb*=0.82+0.18*smoothstep(0.38,0.28,length(c));spec=0.1;
  }else if(mt==10){ // остекление
    vec3 sky=mix(vec3(0.62,0.78,1.0),vec3(0.95,0.98,1.0),clamp(vUV.y,0.0,1.0));
    float bars=smoothstep(0.02,0.0,abs(fract(vUV.x*1.0)-0.5)-0.47)*0.0;
    em=sky*1.9;alb=vec3(0.0);spec=0.0;
  }else if(mt==11){ // ESD коврик
    vec2 c=abs(fract(vUV*20.0)-0.5);float gr=smoothstep(0.46,0.5,max(c.x,c.y));
    alb*=0.95-0.08*gr;spec=0.25;shin=30.0;env=0.15;
  }else if(mt==12){ // поддон
    float g=fbm(vec2(vUV.x*6.0,vUV.y*30.0));alb*=0.75+0.4*g;spec=0.03;
  }else if(mt==13){ // картон
    alb*=0.88+0.2*fbm(vUV*70.0);spec=0.04;
  }else if(mt==14){ // стеновая панель
    vec2 g=abs(fract(vec2(vPos.x+vPos.z,vPos.y/9.0)*vec2(1.0/1.2,1.0)+0.5)-0.5);
    float seam=smoothstep(0.0,0.006,g.x);
    alb*=mix(0.78,1.0,seam)*(0.97+0.05*fbm(vPos.xy*3.0+vPos.zz));spec=0.1;
  }else if(mt==15){ // перфорированная панель
    vec2 c=fract(vUV*22.0)-0.5;alb*=mix(0.35,1.0,smoothstep(0.17,0.24,length(c)));spec=0.4;shin=40.0;env=0.2;
  }else if(mt==16){ // окрашенный металл
    alb*=0.97+0.04*fbm(vUV*30.0);spec=0.45;shin=50.0;env=0.4;
  }else if(mt==17){alb*=0.9+0.15*fbm(vUV*90.0+vPos.xz*40.0);spec=0.03;}
  vec3 lin=pow(alb,vec3(2.2));
  float ndl=max(dot(N,uL),0.0);
  float sh=uShadowOn>0.5?shadow():1.0;
  float up=N.y*0.5+0.5;
  vec3 hemi=mix(vec3(0.16,0.17,0.19),vec3(0.50,0.56,0.66),up);
  float ao=mix(0.52,1.0,smoothstep(0.0,0.55,vPos.y));
  if(N.y<0.6) ao*=mix(0.78,1.0,smoothstep(0.0,1.3,vPos.y));
  vec2 gp=mod(vPos.xz+vec2(3.0),6.0)-3.0;
  float pool=exp(-dot(gp,gp)*0.07);
  float lampL=pool*(0.30+0.70*smoothstep(-0.3,1.0,N.y))*(1.0-smoothstep(3.2,5.5,vPos.y));
  vec3 col=lin*(vec3(1.0,0.96,0.90)*ndl*sh*1.55+hemi*ao*1.05+vec3(1.0,0.97,0.92)*lampL*0.85*ao);
  vec3 H=normalize(uL+V);
  float sp=pow(max(dot(N,H),0.0),shin)*spec*sh*ndl;
  col+=vec3(1.0,0.97,0.92)*sp*2.2;
  vec3 R=reflect(-V,N);
  vec3 e=mix(vec3(0.10,0.11,0.13),vec3(0.80,0.86,0.95),smoothstep(-0.05,0.9,R.y));
  e+=pow(max(0.0,sin(R.x*4.0+R.z*2.5)),24.0)*0.9*step(0.25,R.y);
  float fr=pow(1.0-max(dot(N,V),0.0),4.0)*0.85+0.06;
  col+=e*env*fr*ao*mix(0.35,1.0,spec);
  col+=em;
  float fd=length(uCam-vPos);
  col=mix(col,pow(uBg,vec3(2.2)),smoothstep(45.0,130.0,fd)*0.55);
  col*=uExp;
  col=(col*(2.51*col+0.03))/(col*(2.43*col+0.59)+0.14);
  col=pow(clamp(col,0.0,1.0),vec3(1.0/2.2));
  gl_FragColor=vec4(col,1.0);
}`;

  const SVS = `attribute vec3 aPos;uniform mat4 uLVP;void main(){gl_Position=uLVP*vec4(aPos,1.0);}`;
  const SFS = `precision highp float;
vec4 pk(float d){vec4 e=fract(d*vec4(1.0,255.0,65025.0,16581375.0));e-=e.yzww*vec4(1.0/255.0,1.0/255.0,1.0/255.0,0.0);return e;}
void main(){gl_FragColor=pk(gl_FragCoord.z);}`;

  function compile(gl, type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
    return s;
  }
  function program(gl, vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
    return p;
  }

  /* ---------- Рендерер ---------- */
  F.Renderer = function (canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }) ||
      canvas.getContext('experimental-webgl');
    if (!gl) throw new Error('WebGL недоступен');
    const R = { gl, canvas, shadows: true };
    const prog = program(gl, VS, FS), sprog = program(gl, SVS, SFS);
    const loc = (p, n) => gl.getUniformLocation(p, n);
    const U = {}; ['uVP', 'uLVP', 'uCam', 'uL', 'uTime', 'uTexel', 'uExp', 'uBg', 'uShadowOn', 'uShadow', 'uAtlas'].forEach(n => U[n] = loc(prog, n));
    const SU = { uLVP: loc(sprog, 'uLVP') };
    const A = { aPos: gl.getAttribLocation(prog, 'aPos'), aNrm: gl.getAttribLocation(prog, 'aNrm'), aCol: gl.getAttribLocation(prog, 'aCol'), aUV: gl.getAttribLocation(prog, 'aUV'), aMat: gl.getAttribLocation(prog, 'aMat') };
    const SA = gl.getAttribLocation(sprog, 'aPos');

    const SM = 2048;
    const stex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, stex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SM, SM, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SM, SM);
    const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, stex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) R.shadows = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const atlas = gl.createTexture();
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    R.setAtlas = (cv) => {
      gl.bindTexture(gl.TEXTURE_2D, atlas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    };

    /* GPU-буфер */
    R.makeBuffer = () => ({ b: gl.createBuffer(), n: 0 });
    R.upload = (gb, mesh, dynamic) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gb.b);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.buf.subarray(0, mesh.n), dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      gb.n = mesh.n / 12;
    };
    const bindMain = (gb) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gb.b);
      const S = 48;
      gl.vertexAttribPointer(A.aPos, 3, gl.FLOAT, false, S, 0);
      gl.vertexAttribPointer(A.aNrm, 3, gl.FLOAT, false, S, 12);
      gl.vertexAttribPointer(A.aCol, 3, gl.FLOAT, false, S, 24);
      gl.vertexAttribPointer(A.aUV, 2, gl.FLOAT, false, S, 36);
      gl.vertexAttribPointer(A.aMat, 1, gl.FLOAT, false, S, 44);
    };
    const bindShadow = (gb) => { gl.bindBuffer(gl.ARRAY_BUFFER, gb.b); gl.vertexAttribPointer(SA, 3, gl.FLOAT, false, 48, 0); };

    R.resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(2, Math.floor(canvas.clientWidth * dpr)), h = Math.max(2, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    };

    /* frame: {vp, lvp, cam, L, time, buffers:{static,dyn,over}, over:boolean, bg} */
    R.draw = (f) => {
      R.resize();
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      const lists = [f.stat, f.dyn].concat(f.over ? [f.over] : []);
      if (R.shadows && f.shadows !== false) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, SM, SM);
        gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(sprog); gl.uniformMatrix4fv(SU.uLVP, false, f.lvp);
        gl.enableVertexAttribArray(SA);
        [f.stat, f.dyn].forEach(gb => { if (gb && gb.n) { bindShadow(gb); gl.drawArrays(gl.TRIANGLES, 0, gb.n); } });
        gl.disableVertexAttribArray(SA);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      const bg = f.bg || [0.05, 0.09, 0.14];
      gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(U.uVP, false, f.vp); gl.uniformMatrix4fv(U.uLVP, false, f.lvp);
      gl.uniform3fv(U.uCam, f.cam); gl.uniform3fv(U.uL, f.L); gl.uniform1f(U.uTime, f.time);
      gl.uniform1f(U.uTexel, 1 / SM); gl.uniform1f(U.uExp, f.exposure || 1.0); gl.uniform3fv(U.uBg, bg);
      gl.uniform1f(U.uShadowOn, R.shadows && f.shadows !== false ? 1 : 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, stex); gl.uniform1i(U.uShadow, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, atlas); gl.uniform1i(U.uAtlas, 1);
      Object.values(A).forEach(a => gl.enableVertexAttribArray(a));
      lists.forEach(gb => { if (gb && gb.n) { bindMain(gb); gl.drawArrays(gl.TRIANGLES, 0, gb.n); } });
      Object.values(A).forEach(a => gl.disableVertexAttribArray(a));
    };
    return R;
  };
})();
