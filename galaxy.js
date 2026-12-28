'use strict';
// Der Punkt auf dem ersten i von "Digital" ist ein schwarzes Loch.
// Ablauf: Seite als Bild erfassen, im freien Fall hineinziehen, daraus entsteht eine Galaxie.
(() => {
const card = document.querySelector('.card');
const study = document.querySelector('.study');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const INK = () => getComputedStyle(card).getPropertyValue('--ink').trim();
const PAPER = () => getComputedStyle(card).getPropertyValue('--paper').trim();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ramp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
const smooth = (a, b, v) => { const x = ramp(a, b, v); return x * x * (3 - 2 * x); };

const FALL = 2.7, END = 6.6;      // Sekunden: Seite verschluckt, Galaxie fertig
const TURN = 48;                  // Sekunden pro Umdrehung
const TILT = 1.02, ROLL = -0.36;  // Neigung und Schräglage der Scheibe

/* ---------- Shader ---------- */
const QUAD = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); }`;

const HEAD = `#version 300 es
precision highp float;
out vec4 o;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * noise(p); p = mat2(1.6,1.2,-1.2,1.6) * p + 7.3; a *= .5; } return s; }
float ridge(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * (1. - abs(2. * noise(p) - 1.)); p = mat2(1.6,1.2,-1.2,1.6) * p + 3.1; a *= .5; } return s; }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
`;

// Einmal berechnet: Aufsicht der Scheibe. R = Licht, G = Staub, B = Sternentstehung
const DISC = HEAD + `
uniform float uSize;
const float PITCH = 3.3;  // 1 / tan(17 Grad)
void main(){
  vec2 p = (gl_FragCoord.xy / uSize * 2. - 1.) * 1.2;
  float r = length(p) + 1e-4;
  float lr = log(r / .17) * PITCH;
  vec2 q = rot(-lr * .55) * p;                 // halb abgewickelt: Fasern laufen schräg zu den Armen
  float bend = (fbm(p * 2.6 + 4.) - .5) * .7 + (fbm(p * 11. + 1.) - .5) * .35;
  float phi = atan(p.y, p.x) - lr + bend;
  float side = r * .29;                        // Winkel -> Abstand quer zum Arm
  float x = (mod(phi + 1.5708, 3.14159) - 1.5708) * side;
  float x2 = (mod(phi + .35, 3.14159) - 1.5708) * side;
  float w = .02 + .05 * r;
  float open = smoothstep(.13, .3, r);
  float arm = .62 * exp(-x * x / (w * w)) + .5 * exp(-abs(x) / (w * 1.9));
  float minor = exp(-x2 * x2 / (w * w * .8)) * smoothstep(.28, .45, r) * smoothstep(1., .65, r);
  float cloud = fbm(p * 13.), fine = fbm(p * 34. + 2.);
  float clump = clamp(.25 + 2.6 * (cloud - .28) * (.55 + .9 * fine) + .7 * (ridge(q * 11.) - .5), .06, 1.7);
  float disc = exp(-r / .52) * .95;
  float edge = smoothstep(1.14, .55, r + (fbm(p * 4. + 9.) - .5) * .4);
  vec2 b = rot(-.5) * p;
  float bar = exp(-pow(length(b * vec2(1., 2.5)) / .16, 2.)) * .35;
  float light = disc * (.11 * (.6 + .8 * fine) + open * (arm * 1.25 + minor * .6) * clump) * edge + bar;
  // Staub: scharfe Bahn an der Innenkante der Arme, dazu Ausläufer
  float fil = ridge(q * 8. + 2.), web = ridge(p * 10. + fbm(p * 6.) * 1.6);
  float y = x - w * .75;
  float lane = exp(-y * y / (w * w * .11)) * smoothstep(.36, .66, fil * .5 + web * .5) * 1.35;
  float feather = smoothstep(.55, .8, web * .6 + fil * .4) * exp(-abs(y) / (w * 1.9)) * .95;
  float inner = smoothstep(.52, .78, ridge(p * 15. + fbm(p * 9.))) * smoothstep(.42, .16, r) * .55;
  float dust = ((lane + feather) * open + inner) * smoothstep(.06, .17, r) * smoothstep(1.02, .5, r);
  float knot = pow(noise(p * 62.), 10.) * 1.6 + pow(noise(p * 120. + 5.), 12.) * 1.5;
  knot *= (exp(-x * x / (w * w * .7)) + minor * .5) * open * edge * smoothstep(1.1, .4, r) * exp(-dust);
  o = vec4(sqrt(clamp(light, 0., 1.)), clamp(dust * .5, 0., 1.), clamp(knot, 0., 1.), 1);
}`;

const PLANE = `
uniform vec2 uCenter; uniform float uScale, uSpin, uWind, uTilt, uRoll;
float wind(float r){ return uWind * 2.4 / (r + .22); }
`;

// Scheibe schräg von der Seite, mit Staub vor dem Kern
const GALAXY = HEAD + PLANE + `
uniform sampler2D uDisc; uniform float uGain, uRatio, uHeight;
vec4 plane(vec2 v, float z){
  vec2 p = vec2(v.x, (v.y - z * sin(uTilt)) / cos(uTilt));
  float r = length(p);
  vec4 t = texture(uDisc, rot(uSpin - wind(r)) * p / 2.4 + .5);
  return r < 1.18 ? t : vec4(0);
}
void main(){
  vec2 px = vec2(gl_FragCoord.x, gl_FragCoord.y) / uRatio;
  vec2 v = rot(-uRoll) * (px - uCenter) / uScale;
  vec4 a = plane(v, 0.), up = plane(v, .014), lo = plane(v, -.014);
  float light = a.r * a.r * .6 + up.r * up.r * .2 + lo.r * lo.r * .2;
  float tau = (a.g + up.g + lo.g) * .667;
  float m = length(v * vec2(1., 1.5));
  float bulge = 1.1 * pow(1. + pow(m / .024, 2.), -1.1) + .3 * exp(-m / .085);
  float near = smoothstep(.03, -.05, v.y);      // untere Hälfte liegt vor dem Kern
  float halo = .035 * exp(-m / .3);
  float c = (light * 1.5 + a.b * .55) * exp(-2.5 * tau) + bulge * exp(-tau * mix(.3, 2.6, near)) + halo;
  c = pow(1. - exp(-c * 1.75), 1.12) * uGain;
  c += (hash(gl_FragCoord.xy) - .5) / 255.;
  o = vec4(vec3(c), 1);
}`;

const STARS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a; layout(location=1) in vec2 b;
uniform sampler2D uDisc; uniform vec2 uView; uniform float uRatio, uGain;
${PLANE}
out float vLight;
void main(){
  float r = a.x, free = .42 / (r + .2);
  float body = a.y + (a.w > .5 ? uSpin - uSpin * free : 0.);
  float s = body - uSpin + wind(r);
  vec2 p = r * vec2(cos(s), sin(s));
  vec2 v = vec2(p.x, p.y * cos(uTilt) + a.z * sin(uTilt));
  float c = cos(uRoll), n = sin(uRoll);
  vec2 px = vec2(c * v.x - n * v.y, n * v.x + c * v.y) * uScale + uCenter;
  float tau = textureLod(uDisc, r * vec2(cos(body), sin(body)) / 2.4 + .5, 1.).g * 2.;
  gl_Position = vec4(px / uView * 2. - 1., 0, 1);
  gl_PointSize = max(1., b.y * uRatio * clamp(uScale / 300., .35, 1.6));
  vLight = b.x * exp(-2. * tau) * uGain;
}`;
const DOT = `#version 300 es
precision highp float;
in float vLight; out vec4 o;
void main(){ vec2 q = gl_PointCoord * 2. - 1.; o = vec4(vec3(vLight * exp(-dot(q, q) * 2.2)), 1); }`;

const SKY = `#version 300 es
precision highp float;
layout(location=0) in vec4 a;
uniform float uRatio, uTime; uniform vec2 uShift;
out float vLight; out vec2 vShape;
void main(){
  gl_Position = vec4(a.xy + uShift * a.z * .012, 0, 1);
  gl_PointSize = a.z * uRatio * (a.w > 0. ? 1. : 5.);
  vLight = a.w > 0. ? a.w * (.85 + .15 * sin(uTime * (1. + a.w * 2.) + a.x * 90.)) : .3;
  vShape = a.w > 0. ? vec2(0) : vec2(1, a.x * 40.);
}`;
const SKYDOT = `#version 300 es
precision highp float;
in float vLight; in vec2 vShape; out vec4 o;
void main(){ vec2 q = gl_PointCoord * 2. - 1.;
  if (vShape.x > 0.) { float c = cos(vShape.y), s = sin(vShape.y); q = mat2(c, s, -s, c) * q; q.y *= 3.2; }
  float d = dot(q, q); o = vec4(vec3(vLight * (exp(-d * (vShape.x > 0. ? 9. : 2.6)) - .0001)), 1); }`;

// Seite im freien Fall plus schwarzes Loch mit gekrümmten Lichtstrahlen
const HOLE = HEAD + `
uniform sampler2D uPage; uniform vec2 uView, uDot; uniform float uRatio, uFall, uHole, uTime, uSpark, uShow, uWhite;
void main(){
  vec2 px = vec2(gl_FragCoord.x / uRatio, uView.y - gl_FragCoord.y / uRatio);
  vec2 d = px - uDot;
  float r = max(length(d), .01);
  // Freier Fall: r0^1.5 = r^1.5 + K. Innen zuerst, aussen zuletzt, dabei in die Länge gezogen
  float r0 = pow(pow(r, 1.5) + uFall, 2. / 3.);
  vec2 src = uDot + rot(.85 * log(r0 / r)) * d * (r0 / r);
  vec2 uv = src / uView;
  vec3 page = texture(uPage, uv).rgb;
  vec2 e = min(src, uView - src);
  float soft = max(fwidth(min(e.x, e.y)), 1e-3);
  float inside = uFall > 0. ? smoothstep(-soft, soft, min(e.x, e.y)) : 1.;
  inside *= uShow;
  float fall = smoothstep(0., 1., uHole);
  page *= mix(1., smoothstep(.75, uWhite > .5 ? 4.2 : 2., r / max(uHole, .01)), fall);
  float rim = exp(-abs(min(e.x, e.y)) / (soft * 1.5)) * step(.5, uFall) * .22 * uShow;
  vec3 c = page * inside; float al = inside;
  c += rim * inside;

  float u = r / max(uHole, .01);
  if (uHole > .3 && u < 4.4) {
    vec3 pos = vec3(d.x, -d.y, 0) * 2.6 / uHole; pos.z = -14.;
    vec3 dir = vec3(0, 0, 1);
    float t = 1.36, k = -.3;                     // Scheibe fast von der Kante gesehen
    mat3 M = mat3(cos(k), sin(k), 0, -sin(k), cos(k), 0, 0, 0, 1);
    mat3 N = mat3(1, 0, 0, 0, cos(t), sin(t), 0, -sin(t), cos(t));
    pos = N * (M * pos); dir = N * (M * dir);
    float h2 = dot(cross(pos, dir), cross(pos, dir));
    float glow = 0., through = 1., caught = 0.; int hits = 0;
    for (int i = 0; i < 110; i++) {
      float R = length(pos);
      if (R < 1.) { caught = 1.; break; }
      if (R > 16. && dot(pos, dir) > 0.) break;
      float st = clamp(R * .11, .04, 1.2);
      dir += -1.5 * h2 * pos / pow(R, 5.) * st;
      vec3 nx = pos + dir * st;
      if (pos.z * nx.z < 0. && ++hits < 3) {
        vec3 hit = mix(pos, nx, pos.z / (pos.z - nx.z));
        float R2 = length(hit.xy);
        if (R2 > 2.7 && R2 < 10.5) {
          float an = atan(hit.y, hit.x);
          float w = uTime * 7. / pow(R2, 1.1);
          vec2 s = rot(w) * hit.xy;
          float streak = .35 + 1.1 * fbm(vec2(R2 * 3.2, 0) + s * .28) * (.6 + .8 * noise(vec2(R2 * 7., 3.)));
          float shine = pow(3. / R2, 2.1) * smoothstep(2.7, 3.2, R2) * smoothstep(10.5, 6., R2);
          float dop = pow(1. + .52 * dot(normalize(vec2(-hit.y, hit.x)), normalize(dir.xy + 1e-4)) , 2.6);
          float dens = clamp(shine * streak * 2.4, 0., 1.);
          glow += through * shine * streak * dop * 2.3;
          through *= 1. - dens * .75;
        }
      }
      pos = nx;
    }
    float lum = 1. - exp(-glow * 1.5);
    float cover = max(caught, 1. - through);
    c = mix(c, vec3(0), cover) + lum;
    al = max(max(al, cover), lum);
  }
  float spark = uSpark * (exp(-r * r / 60.) + 14. / (r * r + 14.) * .8 + .5 * exp(-abs(d.y) * .8) * exp(-abs(d.x) / 70.));
  c += spark; al = max(al, min(spark, 1.));
  o = vec4(min(c, 1.), al);
}`;

/* ---------- Punkt auf dem i ---------- */
const textNode = study.firstChild;
const iAt = study.textContent.indexOf('i');
const dot = document.createElement('button');
dot.type = 'button';
dot.className = 'dot';
dot.setAttribute('aria-label', 'Schwarzes Loch öffnen');

let mark = null;   // Lage des Punkts im Zeichen i, in em
function findMark() {
  const c = document.createElement('canvas'); c.width = 200; c.height = 300;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.font = `${getComputedStyle(study).fontWeight} 200px "Familjen Grotesk"`;
  g.fillText('i', 50, 230);
  const px = g.getImageData(0, 0, 200, 300).data;
  let top = -1, bottom = -1, left = 200, right = 0;
  for (let y = 0; y < 300; y++) {
    let any = false;
    for (let x = 0; x < 200; x++) if (px[(y * 200 + x) * 4 + 3] > 128) { any = true; if (bottom < 0) { left = Math.min(left, x); right = Math.max(right, x); } }
    if (any && top < 0) top = y;
    if (!any && top >= 0) { bottom = y; break; }
  }
  const m = g.measureText('i');
  mark = { x: ((left + right + 1) / 2 - 50) / 200, y: (m.fontBoundingBoxAscent - 230 + (top + bottom) / 2) / 200, d: (bottom - top) / 200 };
}
function dotCenter() {
  const range = document.createRange();
  range.setStart(textNode, iAt); range.setEnd(textNode, iAt + 1);
  const b = range.getBoundingClientRect(), em = parseFloat(getComputedStyle(study).fontSize);
  return { x: b.left + mark.x * em, y: b.top + mark.y * em, d: mark.d * em };
}
function placeDot() {
  const p = dotCenter(), b = card.getBoundingClientRect();
  dot.style.left = p.x - b.left + 'px';
  dot.style.top = p.y - b.top + 'px';
  dot.style.setProperty('--d', p.d + 'px');
}

/* ---------- Seite als Bild ---------- */
const STRETCH = [[50, 'ultra-condensed'], [62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal'], [112.5, 'semi-expanded'], [125, 'expanded'], [150, 'extra-expanded']];
const shot = document.createElement('canvas');
function capture(W, H, ratio) {
  shot.width = Math.round(W * ratio); shot.height = Math.round(H * ratio);
  const g = shot.getContext('2d'), ink = INK();
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.fillStyle = PAPER(); g.fillRect(0, 0, W, H);
  g.fillStyle = g.strokeStyle = ink;
  const name = document.querySelector('.name'), board = name.querySelector('.board');
  if (board) {
    const n = name.getBoundingClientRect(), turned = board.style.transform.includes('rotate');
    g.save();
    if (turned) { g.translate(n.left + n.width, n.top); g.rotate(Math.PI / 2); } else g.translate(n.left, n.top);
    for (const row of board.children) {
      const base = parseFloat(row.style.top) + parseFloat(row.style.height), size = parseFloat(row.style.fontSize);
      for (const s of row.children) {
        const b = s.getBoundingClientRect();
        const wdth = parseFloat(s.style.fontVariationSettings.split(' ')[1]);
        const key = STRETCH.reduce((x, y) => (Math.abs(y[0] - wdth) < Math.abs(x[0] - wdth) ? y : x))[1];
        g.font = `900 ${key} ${size}px Anybody`;
        g.save();
        g.translate(turned ? b.top - n.top : b.left - n.left, base);
        g.scale((turned ? b.height : b.width) / g.measureText(s.textContent).width, 1);
        g.fillText(s.textContent, 0, 0);
        g.restore();
      }
    }
    g.restore();
  }
  for (const node of [study, ...card.querySelectorAll('.base a')]) {
    const cs = getComputedStyle(node), t = node.firstChild, range = document.createRange();
    g.font = `${cs.fontWeight} ${cs.fontSize} "Familjen Grotesk", system-ui, sans-serif`;
    const up = g.measureText('H').fontBoundingBoxAscent;
    for (let i = 0; i < t.length; i++) {
      range.setStart(t, i); range.setEnd(t, i + 1);
      const b = range.getBoundingClientRect();
      g.fillText(t.data[i], b.left, b.top + up);
    }
    if (node !== study) { const b = node.getBoundingClientRect(); g.fillRect(b.left, b.bottom - 10, b.width, 2); }
  }
  const f = card.querySelector('.flip').getBoundingClientRect(), R = f.width / 2;
  g.lineWidth = 2;
  g.beginPath(); g.arc(f.left + R, f.top + R, R - 1, 0, 7); g.stroke();
  g.beginPath(); g.arc(f.left + R, f.top + R, R - 1, Math.PI / 2, Math.PI * 1.5); g.fill();
}

/* ---------- WebGL ---------- */
const stage = document.createElement('button');
stage.type = 'button'; stage.className = 'space'; stage.hidden = true;
stage.setAttribute('aria-label', 'Drehende Galaxie. Zurück zur Visitenkarte');
const canvas = document.createElement('canvas');
stage.append(canvas);

let gl = null, prog = {}, disc, page, starVao, skyVao, starCount = 0, skyCount = 0;

function compile(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); gl.attachShader(p, x);
  }
  gl.linkProgram(p);
  return { p, u: null };
}
function check({ p }) {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p).map((x) => gl.getShaderInfoLog(x)).join(''));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return u;
}
function use(q, values) {
  gl.useProgram(q.p);
  for (const [k, v] of Object.entries(values)) if (q.u[k]) Array.isArray(v) ? gl.uniform2f(q.u[k], v[0], v[1]) : gl.uniform1f(q.u[k], v);
}

function makeStars(total, map, N) {
  let seed = 20261228;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2832 * rnd());
  const out = [];
  const add = (r, th, z, free, light, size) => out.push(r, th, z, free ? 1 : 0, light, size);
  const mag = () => 0.035 + 0.5 * Math.pow(rnd(), 9);
  while (out.length / 6 < total) {
    const k = rnd();
    if (k < 0.62) {            // Sterne dort, wo die Scheibe hell ist
      const i = Math.floor(rnd() * N), j = Math.floor(rnd() * N), at = (j * N + i) * 4;
      const l = (map[at] / 255) ** 2 * Math.exp(-map[at + 1] / 90) + map[at + 2] / 300;
      if (rnd() > l * 2.2) continue;
      const x = ((i + rnd()) / N * 2 - 1) * 1.2, y = ((j + rnd()) / N * 2 - 1) * 1.2, r = Math.hypot(x, y);
      if (map[at + 2] > 120 && r > 0.2) for (let n = 0; n < 5; n++) add(r + gauss() * 0.005, Math.atan2(y, x) + gauss() * 0.005 / r, gauss() * 0.004, false, 0.1 + 0.5 * Math.pow(rnd(), 4), 1 + rnd() * 0.6);
      add(r, Math.atan2(y, x), gauss() * 0.007, false, mag(), 1 + rnd() * 0.6);
    } else if (k < 0.88) {     // Scheibe, jeder Stern auf eigener Bahn
      const r = Math.min(1.15, -0.27 * Math.log(1 - rnd() * 0.985));
      add(r, rnd() * 6.2832, gauss() * 0.016, true, mag(), 1 + rnd() * 0.5);
    } else if (rnd() < 0.5) {  // Kern und Halo
      const R = 0.03 + 0.2 * Math.pow(rnd(), 1.3) + (rnd() < 0.05 ? rnd() * 0.8 : 0), c = rnd() * 2 - 1;
      add(R * Math.sqrt(1 - c * c), rnd() * 6.2832, R * c * 0.7, true, mag() * 0.5, 1 + rnd() * 0.4);
    }
  }
  starCount = out.length / 6;
  const sky = [];
  for (let i = 0; i < 620; i++) { const l = Math.pow(rnd(), 9); sky.push(rnd() * 2 - 1, rnd() * 2 - 1, 1 + l * 1.7 + rnd() * 0.4, 0.1 + 0.25 * rnd() + 0.65 * l); }
  for (let i = 0; i < 9; i++) sky.push(rnd() * 2 - 1, rnd() * 2 - 1, 1 + rnd() * 1.2, -1);
  skyCount = sky.length / 4;
  const vao = (data, parts) => {
    const v = gl.createVertexArray(); gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    const stride = parts.reduce((a, b) => a + b) * 4; let off = 0;
    parts.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, off); off += n * 4; });
    gl.bindVertexArray(null); return v;
  };
  starVao = vao(out, [4, 2]); skyVao = vao(sky, [4]);
}

// Vorbereitung in drei Etappen, damit weder das Laden noch der Klick ruckelt
const N = 512, small = Math.min(screen.width, screen.height) < 700;
let map = null, stageDone = 0;
const STEPS = [() => {
  gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 fehlt');
  prog = { disc: compile(QUAD, DISC), galaxy: compile(QUAD, GALAXY), stars: compile(STARS, DOT), sky: compile(SKY, SKYDOT), hole: compile(QUAD, HOLE) };
}, () => {
  for (const q of Object.values(prog)) q.u = check(q);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const texture = () => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  };
  const size = small ? 1024 : 2048;
  disc = texture();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, disc, 0);
  gl.viewport(0, 0, size, size); use(prog.disc, { uSize: size }); gl.drawArrays(gl.TRIANGLES, 0, 3);
  map = new Uint8Array(N * N * 4);
  gl.bindTexture(gl.TEXTURE_2D, disc); gl.generateMipmap(gl.TEXTURE_2D);
  // Kleine Fassung derselben Scheibe auslesen, damit die Sterne genau auf den Armen liegen
  page = texture();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, page, 0);
  gl.viewport(0, 0, N, N); use(prog.disc, { uSize: N }); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, map);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
}, () => makeStars(small ? 45000 : 110000, map, N)];
function init() { while (stageDone < STEPS.length) STEPS[stageDone++](); }
function warm() {
  if (stageDone >= STEPS.length) return;
  if (stageDone === 1) {             // warten, bis die Shader im Hintergrund übersetzt sind
    const ext = gl.getExtension('KHR_parallel_shader_compile');
    if (ext && Object.values(prog).some((q) => !gl.getProgramParameter(q.p, ext.COMPLETION_STATUS_KHR))) return void setTimeout(warm, 120);
  }
  try { STEPS[stageDone++](); setTimeout(warm, 150); } catch { dot.remove(); }
}

let W = 0, H = 0, ratio = 1, home = { x: 0, y: 0 };
let time = 0, dir = 1, spin = 0, clock = 0, last = 0, frame = 0, open = false;
let mx = 0, my = 0, tx = 0, ty = 0;

function resize() {
  W = innerWidth; H = innerHeight;
  ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(8e6 / (W * H)));
  canvas.width = Math.round(W * ratio); canvas.height = Math.round(H * ratio);
  home = dotCenter();
  capture(W, H, ratio);
  gl.bindTexture(gl.TEXTURE_2D, page);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, shot);
  gl.generateMipmap(gl.TEXTURE_2D);
}

function draw() {
  const far = Math.hypot(Math.max(home.x, W - home.x), Math.max(home.y, H - home.y)) * 1.03;
  const f = ramp(0.25, FALL, time);
  const fall = Math.pow(far, 1.5) * Math.pow(f, 2.6);
  const big = clamp(Math.min(W, H) * 0.075, 26, 90);
  const hole = big * smooth(0, 1.7, time) ** 1.4 * (1 - smooth(FALL - 0.05, FALL + 0.55, time));
  const spark = smooth(FALL + 0.15, FALL + 0.5, time) * (1 - smooth(FALL + 0.5, FALL + 0.85, time)) * 1.6;
  const born = ramp(FALL + 0.45, END, time);
  const grow = 1 - Math.pow(1 - born, 3.2);
  const glide = smooth(FALL + 0.65, END - 0.4, time);
  const size = Math.min(W * 0.36, H * 0.3, 400);

  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.activeTexture(gl.TEXTURE0);
  if (born > 0) {
    const cx = home.x + (W / 2 - home.x) * glide, cy = H - (home.y + (H / 2 - home.y) * glide);
    const g = { uCenter: [cx, cy], uScale: Math.max(size * grow, 0.5), uSpin: spin, uWind: (1 - grow) * 1.6, uTilt: TILT + my * 0.16, uRoll: ROLL + mx * 0.1, uRatio: ratio, uGain: smooth(0, 0.25, born), uView: [W, H] };
    gl.bindTexture(gl.TEXTURE_2D, disc);
    use(prog.galaxy, g); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    use(prog.stars, g); gl.bindVertexArray(starVao); gl.drawArrays(gl.POINTS, 0, starCount);
  }
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  use(prog.sky, { uRatio: ratio, uTime: clock, uShift: [mx, -my] });
  gl.bindVertexArray(skyVao); gl.drawArrays(gl.POINTS, 0, skyCount);
  gl.bindVertexArray(null);
  if (time < FALL + 1.6) {
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindTexture(gl.TEXTURE_2D, page);
    use(prog.hole, { uView: [W, H], uDot: [home.x, home.y], uRatio: ratio, uFall: fall, uHole: hole, uTime: clock, uSpark: spark, uShow: f < 1 ? 1 : 0, uWhite: document.documentElement.classList.contains('light') ? 1 : 0 });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

function loop(now) {
  frame = 0;
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
  clock += dt;
  time = clamp(time + dt * (dir > 0 ? 1 : -1.7), 0, END);
  // Beim Entstehen dreht sie schneller und beruhigt sich dann
  spin += dt * 6.2832 / TURN * (1 + 5 * (1 - smooth(FALL + 0.5, END + 0.0, time)));
  const ease = 1 - Math.exp(-dt * 3); mx += (tx - mx) * ease; my += (ty - my) * ease;
  draw();
  if (dir < 0 && time <= 0) return finish();
  frame = requestAnimationFrame(loop);
}

function enter() {
  if (open) return;
  try { init(); } catch { dot.remove(); return; }
  open = true; dir = 1; last = 0; mx = my = tx = ty = 0;
  time = calm.matches ? END : 0;
  stage.hidden = false;
  resize(); draw();
  document.documentElement.classList.add('in-space');
  stage.focus({ preventScroll: true });
  if (!calm.matches) frame = requestAnimationFrame(loop);
}
function leave() {
  if (!open) return;
  if (calm.matches) return finish();
  if (dir > 0) { dir = -1; resize(); }
}
function finish() {
  cancelAnimationFrame(frame); frame = 0; open = false;
  document.documentElement.classList.remove('in-space');
  stage.hidden = true;
  dot.focus({ preventScroll: true });
}

dot.addEventListener('click', enter);
stage.addEventListener('click', leave);
stage.addEventListener('keydown', (e) => { if (e.key === 'Escape') leave(); });
stage.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
stage.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { tx = e.clientX / W * 2 - 1; ty = e.clientY / H * 2 - 1; } });
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; if (open) finish(); dot.remove(); });
addEventListener('resize', () => { if (open) { resize(); draw(); } });

document.fonts.load('500 40px "Familjen Grotesk"').then(() => {
  findMark();
  study.after(dot); document.body.append(stage);
  placeDot();
  new ResizeObserver(placeDot).observe(card);
  new ResizeObserver(placeDot).observe(study);
  setTimeout(warm, 1200);
});
})();
