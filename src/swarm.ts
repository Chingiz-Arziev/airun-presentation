import * as THREE from "three";
import { N, hash, type Shape } from "./shapes";

/**
 * Рой презентации. Тот же характер, что у ядра на сайте (curl-шум,
 * плотность вместо свечения, кромка силуэта пылит, тело держится), но
 * переходы идут не «сфера ↔ знак», а из любой формы в любую: у каждой
 * частицы есть `aFrom` и `aTo`, а при смене формы текущее положение
 * запекается в `aFrom` на процессоре по той же формуле, что в шейдере.
 */

const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
vec3 curlNoise(vec3 p){
  const float e=0.12; vec3 dx=vec3(e,0,0); vec3 dy=vec3(0,e,0); vec3 dz=vec3(0,0,e);
  float x0=snoise(p-dx); float x1=snoise(p+dx);
  float y0=snoise(p-dy); float y1=snoise(p+dy);
  float z0=snoise(p-dz); float z1=snoise(p+dz);
  vec3 pa=p+vec3(31.4,17.1,9.7);
  float ax0=snoise(pa-dx); float ax1=snoise(pa+dx);
  float ay0=snoise(pa-dy); float ay1=snoise(pa+dy);
  float az0=snoise(pa-dz); float az1=snoise(pa+dz);
  return normalize(vec3((ay1-ay0)-(z1-z0),(z1-z0)-(ax1-ax0),(x1-x0)-(az1-az0))/(2.0*e)+1e-6);
}
`;

const VERTEX = /* glsl */ `
uniform float uTime, uT, uSize, uScale;
uniform float uFlowA, uFlowB, uWobble, uAlphaA, uAlphaB;
uniform float uSpin, uSpinOn, uRoll, uRollOn;
uniform vec3  uSpinC;
uniform float uOrbs, uVoiceL, uVoiceR, uOrbA, uOrbB;
uniform vec2  uOrbL, uOrbR;
uniform float uPulse, uCalmA, uCalmB, uSizeA, uSizeB, uSwirlA, uSwirlB, uFloatA, uFloatB;

attribute vec3 aFrom;
attribute vec3 aTo;
attribute float aSeed, aDepth;
attribute vec2 aNormal;
uniform float uDark;

varying float vSeed, vDepth, vAlpha, vLife, vVoice, vFly, vSide, vShine, vOrb;

${NOISE}

vec3 rotY(vec3 p, vec3 c, float a){
  vec3 q=p-c; float s=sin(a), co=cos(a);
  return c+vec3(co*q.x+s*q.z, q.y, -s*q.x+co*q.z);
}
vec3 rotX(vec3 q, float a){
  float s=sin(a), co=cos(a);
  return vec3(q.x, co*q.y-s*q.z, s*q.y+co*q.z);
}

void main(){
  vSeed=aSeed;
  // Перелив: частицы трогаются волной слева направо (по месту старта),
  // внутри волны — вразброс по seed. Та же формула — в Swarm.bake().
  float sweep = clamp((aFrom.x+5.5)/11.0,0.0,1.0);
  float m=smoothstep(0.0,1.0,clamp((uT-aSeed*0.22-sweep*0.28)/0.5,0.0,1.0));
  float fly = sin(m*3.14159265);
  vFly = fly;

  vec3 to = uSpinOn>0.5 ? rotY(aTo,uSpinC,uSpin) : aTo;
  if (uRollOn>0.5) {
    vec2 q = to.xy-uSpinC.xy; float s=sin(uRoll), co=cos(uRoll);
    to.xy = uSpinC.xy + vec2(co*q.x-s*q.y, s*q.x+co*q.y);
  }
  vec3 base = mix(aFrom,to,m);

  // В полёте рой идёт не по прямой: дуга наружу и крупный вихрь,
  // общий для соседей, — читается как жидкость, которая переливается
  // из формы в форму.
  vec3 mid = (aFrom+to)*0.5;
  vec3 dir = normalize(base-mid+vec3(0.0001,0.0002,0.0));
  base += dir*fly*0.45*(0.4+aSeed);
  if (fly > 0.001) {
    vec3 swirl = curlNoise(mid*0.32+vec3(uTime*0.18,0.0,uTime*0.1));
    base += swirl*fly*(0.55+0.7*aSeed);
  }

  float flow = mix(uFlowA,uFlowB,m);
  vec3 curl = curlNoise(base*0.55+vec3(0.0,uTime*mix(0.05,0.13,1.0-min(flow,1.0)),uTime*0.02));

  float rim = smoothstep(0.7,0.0,aDepth);
  float phase = aSeed*6.2831;

  float swing = 0.018+0.03*rim;
  vec3 idle = vec3(
    cos(uTime*(0.55+0.5*aSeed)+phase)*swing,
    sin(uTime*(0.48+0.6*aSeed)+phase*1.7)*swing,
    sin(uTime*0.7+base.y*2.6+phase)*0.05);

  float sparkSeed = fract(sin(aSeed*91.17+12.9898)*43758.5453);
  float spark = smoothstep(0.84,1.0,sparkSeed)*(0.2+0.8*rim);

  vec3 drift = curl*(0.09+0.16*aSeed)*flow + curl*(0.03+0.07*rim+0.22*spark)*(1.0-min(flow,1.0));
  vec3 wander = idle+drift;
  float across = dot(wander.xy,aNormal);
  float allowed = mix(1.0,0.12+0.88*spark,rim*(1.0-min(flow,1.0)));
  wander.xy -= aNormal*across*(1.0-allowed);
  wander *= mix(uCalmA,uCalmB,m);

  // Плавание (QR): частица кружит вокруг своей точки, не выходя из клетки,
  // а по коду медленной волной проходит подъём по глубине.
  float swirl = mix(uSwirlA,uSwirlB,m);
  if (swirl > 0.0) {
    float sp = 0.6 + 1.4*fract(aSeed*7.3);
    float ph = aSeed*40.0;
    wander.xy += vec2(cos(uTime*sp+ph), sin(uTime*sp*1.13+ph))*swirl*(0.45+0.55*fract(aSeed*3.1));
    wander.z += sin(length(base.xy-uSpinC.xy)*2.2 - uTime*1.8)*swirl*1.2;
  }

  vec3 pos = base + wander;
  pos.y += sin(pos.x*1.9-uTime*2.2)*0.16*uWobble*m;

  // Фигура покачивается целиком: подъём, лёгкий крен и дыхание.
  // Фаза почти одинакова внутри одного объекта (to.x * 0.08), поэтому он
  // движется как тело, а соседние объекты в ряду идут волной друг за другом.
  float fl = mix(uFloatA,uFloatB,m);
  if (fl > 0.0) {
    float ph2 = uTime*0.75 + to.x*0.08;
    pos.y += sin(ph2)*0.07*fl;
    pos.x += cos(ph2*0.8)*0.025*fl;
    pos.z += sin(ph2*0.6+1.3)*0.12*fl;
  }
  pos += normalize(pos-uSpinC+0.0001)*uPulse*0.25*(0.3+aSeed);

  // Думающие шары. Каждый вращается в себе (оболочка и ядро — с разной
  // скоростью), поверхность дышит шумом, а голос раскачивает её волнами
  // от центра: шар говорит всем телом.
  // Шар живёт у той формы, которая шары: на входе — у новой (uOrbB),
  // на выходе — у прежней (uOrbA). Раньше стояло uOrbs*m, и при уходе
  // со слайда демо m обнулялось: шары в один кадр теряли вращение,
  // дыхание и цвет. Теперь частица остаётся шаром, пока не улетит.
  float side = step(0.0, uOrbB>0.5 ? to.x : aFrom.x);
  vSide = side;
  float orb = uOrbs*mix(uOrbA,uOrbB,m);
  vOrb = orb;
  float voice = mix(uVoiceL,uVoiceR,side)*orb;
  vVoice = voice;
  if (orb > 0.001) {
    vec3 c3 = vec3(mix(uOrbL,uOrbR,side),0.0);
    vec3 q = pos-c3;
    float spinA = uTime*(0.18+0.3*aSeed)*(side>0.5?-1.0:1.0);
    q = rotY(q,vec3(0.0),spinA);
    q = rotX(q,0.35+0.1*sin(uTime*0.3+side*3.0));
    float r = length(q);
    vec3 n = q/max(r,1e-4);
    float wob = snoise(n*1.6+vec3(side*7.0,uTime*0.55,0.0));
    float ripple = sin(r*13.0-uTime*11.0);
    float k = 1.0 + 0.03*wob + 0.025*sin(uTime*1.2+side*2.1)
            + voice*(0.16*wob + 0.06*ripple + 0.1);
    q = n*r*k;
    // искры: при громкой речи часть частиц оболочки срывается наружу
    q += n*voice*spark*0.6;
    pos = mix(pos, c3+q, orb);
  }

  // Блик: раз в несколько секунд по рою проходит светлая полоса
  // по диагонали — форма переливается, даже когда стоит.
  float sweepPos = mod(uTime*1.7, 26.0) - 13.0;
  float band = exp(-pow(pos.x*0.8 + pos.y*0.45 - sweepPos, 2.0)*1.2);
  // спокойным формам (QR) блик не положен: он раздувает частицы
  band *= smoothstep(0.2, 0.9, mix(uCalmA,uCalmB,m));
  vShine = band;

  vLife = (1.0+0.25*sin(uTime*1.05+phase*2.3))*(1.0-0.35*spark*(1.0-min(flow,1.0)));
  vAlpha = mix(uAlphaA,uAlphaB,m);

  vec4 mv = modelViewMatrix*vec4(pos,1.0);
  vDepth = clamp((mv.z+11.5)/4.0,0.0,1.0);
  gl_Position = projectionMatrix*mv;
  gl_PointSize = uSize*uScale*(1.0/-mv.z)*(0.55+0.9*aSeed)*(1.0+voice*0.7+fly*0.55+band*0.3)*mix(uSizeA,uSizeB,m)*(1.0+uDark*0.9);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uDeep, uBrand, uLight, uGlow;
uniform vec3 uPDeep, uPBrand, uPLight, uPGlow;
uniform float uDark, uOpacity, uOrbs, uPinkOn;
varying float vSeed, vDepth, vAlpha, vLife, vVoice, vFly, vSide, vShine, vOrb;
void main(){
  vec2 uv=gl_PointCoord-0.5;
  float l=length(uv);
  // в ночи у точки мягкий ореол: рой светится, а не лежит краской
  float a=max(smoothstep(0.5,0.16,l)*(1.0-uDark*0.45), uDark*exp(-l*l*16.0)*0.9);
  if(a<0.01) discard;
  // Палитра сайта: половина роя — цвет логотипа, четверть глубже,
  // четверть светлее. Правый шар демо — та же раскладка в розовом.
  float pink = vOrb*vSide*uPinkOn;
  vec3 deep = mix(uDeep,uPDeep,pink), brand = mix(uBrand,uPBrand,pink);
  vec3 light = mix(uLight,uPLight,pink), glow = mix(uGlow,uPGlow,pink);
  vec3 c = vSeed<0.25 ? deep : (vSeed>0.75 ? light : brand);
  vec3 cd = vSeed<0.25 ? brand : (vSeed>0.75 ? glow : light);
  c = mix(c, cd, uDark);
  // в полёте рой светлеет и переливается — к светлой ступени и обратно
  c = mix(c, light, vFly*0.55*(0.5+0.5*sin(vSeed*40.0)));
  c = mix(c, glow, clamp(vVoice,0.0,1.0)*0.7);
  c = mix(c, light, vShine*0.55);
  float depth = 0.3+0.7*vDepth;
  float alpha = a*(0.34+0.56*vSeed)*depth*vLife*vAlpha*uOpacity*(1.0+uDark*0.6)*(1.0-0.25*vFly);
  // предумноженная альфа: днём — обычное наложение, ночью — сложение
  // (свет копится, как на экране), между ними — плавно
  gl_FragColor = vec4(c*alpha, alpha*(1.0-uDark));
}
`;

/* Поток между шарами: звук идёт от говорящего к собеседнику
   и по пути меняет цвет — из цвета говорящего в цвет слушающего. */
const STREAM_V = /* glsl */ `
uniform float uTime, uSize, uScale, uLevel, uDir, uOn;
uniform vec2 uA, uB;
attribute float aSeed;
varying float vA, vSeed, vT;
void main(){
  vSeed=aSeed;
  float s = fract(aSeed*7.13 + uTime*0.42*(0.7+0.6*fract(aSeed*3.7)));
  float t = uDir>0.0 ? s : 1.0-s;
  vT = uDir>0.0 ? t : 1.0-t;
  vec2 p = mix(uA,uB,t);
  float env = sin(3.14159*t);
  float lane = (fract(aSeed*13.7)-0.5)*2.0;
  float w = sin(t*18.0-uTime*9.0*uDir + lane*1.4)*(0.06+0.5*uLevel)*env;
  p.y += w + lane*0.06*env;
  vA = env*uOn*(0.3+uLevel*1.2);
  vec4 mv = modelViewMatrix*vec4(p,(fract(aSeed*5.1)-0.5)*0.4,1.0);
  gl_Position = projectionMatrix*mv;
  gl_PointSize = uSize*uScale*(1.0/-mv.z)*(0.5+fract(aSeed*9.1))*(1.0+uLevel);
}
`;
const STREAM_F = /* glsl */ `
uniform vec3 uFrom, uTo;
varying float vA, vSeed, vT;
void main(){
  float a=smoothstep(0.5,0.1,length(gl_PointCoord-0.5));
  if(a<0.01) discard;
  gl_FragColor=vec4(mix(uFrom,uTo,vT), a*vA*(0.35+0.55*vSeed));
}
`;

function rgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const smooth = (x: number) => x * x * (3 - 2 * x);

export class Swarm {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  material: THREE.ShaderMaterial;
  stream: THREE.ShaderMaterial;
  geo = new THREE.BufferGeometry();
  seeds = new Float32Array(N);
  from: Float32Array;
  to: Float32Array;
  current: Shape | null = null;
  previous: Shape | null = null;
  spin = 0;
  roll = 0;
  t = 1;
  private clock = new THREE.Clock();
  onFrame: ((dt: number) => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    // Кадр 16:9 высотой 6 единиц на плоскости z = 0.
    const fov = 35;
    this.camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 100);
    this.camera.position.z = 3 / Math.tan((fov / 2) * (Math.PI / 180));

    for (let i = 0; i < N; i++) this.seeds[i] = hash(i + 1013);
    this.from = new Float32Array(N * 3);
    this.to = new Float32Array(N * 3);
    // Старт — пыль во весь кадр: на открытии рой собирается из неё в ядро.
    for (let i = 0; i < N; i++) {
      this.from[i * 3] = this.to[i * 3] = (hash(i, 97) - 0.5) * 13;
      this.from[i * 3 + 1] = this.to[i * 3 + 1] = (hash(i, 98) - 0.5) * 7.5;
      this.from[i * 3 + 2] = this.to[i * 3 + 2] = (hash(i, 99) - 0.5) * 6;
    }

    this.geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.geo.setAttribute("aFrom", new THREE.BufferAttribute(this.from, 3));
    this.geo.setAttribute("aTo", new THREE.BufferAttribute(this.to, 3));
    this.geo.setAttribute("aSeed", new THREE.BufferAttribute(this.seeds, 1));
    this.geo.setAttribute("aDepth", new THREE.BufferAttribute(new Float32Array(N).fill(1), 1));
    this.geo.setAttribute("aNormal", new THREE.BufferAttribute(new Float32Array(N * 2), 2));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 100);

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uTime: { value: 0 },
        uT: { value: 1 },
        uSize: { value: 40 },
        uScale: { value: 1 },
        uFlowA: { value: 1 },
        uFlowB: { value: 1 },
        uWobble: { value: 0 },
        uAlphaA: { value: 0 },
        uAlphaB: { value: 0 },
        uSpin: { value: 0 },
        uSpinOn: { value: 0 },
        uRoll: { value: 0 },
        uRollOn: { value: 0 },
        uSpinC: { value: new THREE.Vector3() },
        uOrbs: { value: 0 },
        uOrbA: { value: 0 },
        uOrbB: { value: 0 },
        uVoiceL: { value: 0 },
        uVoiceR: { value: 0 },
        uOrbL: { value: new THREE.Vector2(-2.4, 0) },
        uOrbR: { value: new THREE.Vector2(2.4, 0) },
        uPulse: { value: 0 },
        uCalmA: { value: 1 },
        uCalmB: { value: 1 },
        uSizeA: { value: 1 },
        uSizeB: { value: 1 },
        uSwirlA: { value: 0 },
        uSwirlB: { value: 0 },
        uFloatA: { value: 0 },
        uFloatB: { value: 0 },
        uDark: { value: 0 },
        uOpacity: { value: 1 },
        uDeep: { value: rgb("#1f42b5") },
        uBrand: { value: rgb("#2650d8") },
        uLight: { value: rgb("#5580ff") },
        uGlow: { value: rgb("#8fb0ff") },
        // Розовый — только у правого шара демо (женский голос).
        uPinkOn: { value: 1 },
        uPDeep: { value: rgb("#d6337f") },
        uPBrand: { value: rgb("#ec4899") },
        uPLight: { value: rgb("#f472b6") },
        uPGlow: { value: rgb("#fbb6d8") },
      },
    });
    const points = new THREE.Points(this.geo, this.material);
    points.frustumCulled = false;
    this.scene.add(points);

    const sg = new THREE.BufferGeometry();
    const S = 5000;
    const ss = new Float32Array(S);
    for (let i = 0; i < S; i++) ss[i] = hash(i, 777);
    sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(S * 3), 3));
    sg.setAttribute("aSeed", new THREE.BufferAttribute(ss, 1));
    this.stream = new THREE.ShaderMaterial({
      vertexShader: STREAM_V,
      fragmentShader: STREAM_F,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      // Обычная альфа: аддитивный поток на белом исчезал бы.
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: 26 },
        uScale: { value: 1 },
        uLevel: { value: 0 },
        uDir: { value: 1 },
        uOn: { value: 0 },
        uA: { value: new THREE.Vector2(-1, 0) },
        uB: { value: new THREE.Vector2(1, 0) },
        uFrom: { value: rgb("#5580ff") },
        uTo: { value: rgb("#f472b6") },
      },
    });
    const sp = new THREE.Points(sg, this.stream);
    sp.frustumCulled = false;
    this.scene.add(sp);

    this.loop();
  }

  resize(w: number, h: number, dpr: number) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    // Точки одного видимого размера на любом экране: масштаб от высоты кадра.
    const scale = (h * dpr) / 1080;
    this.material.uniforms.uScale.value = scale;
    this.stream.uniforms.uScale.value = scale;
  }

  /** Где частица сейчас (без шума) — по той же формуле, что в шейдере. */
  private bake(out: Float32Array) {
    const T = this.t;
    const spinOn = this.current?.spin ? 1 : 0;
    const rollOn = this.current?.roll ? 1 : 0;
    const rs = Math.sin(this.roll);
    const rc = Math.cos(this.roll);
    const c = this.current?.spinCenter ?? [0, 0, 0];
    const s = Math.sin(this.spin);
    const co = Math.cos(this.spin);
    for (let i = 0; i < N; i++) {
      const sweep = Math.min(1, Math.max(0, (this.from[i * 3] + 5.5) / 11));
      const m = smooth(Math.min(1, Math.max(0, (T - this.seeds[i] * 0.22 - sweep * 0.28) / 0.5)));
      let tx = this.to[i * 3];
      const ty = this.to[i * 3 + 1];
      let tz = this.to[i * 3 + 2];
      if (spinOn) {
        const qx = tx - c[0];
        const qz = tz - c[2];
        tx = c[0] + co * qx + s * qz;
        tz = c[2] - s * qx + co * qz;
      }
      let ry = ty;
      if (rollOn) {
        const qx = tx - c[0];
        const qy = ty - c[1];
        tx = c[0] + rc * qx - rs * qy;
        ry = c[1] + rs * qx + rc * qy;
      }
      out[i * 3] = this.from[i * 3] + (tx - this.from[i * 3]) * m;
      out[i * 3 + 1] = this.from[i * 3 + 1] + (ry - this.from[i * 3 + 1]) * m;
      out[i * 3 + 2] = this.from[i * 3 + 2] + (tz - this.from[i * 3 + 2]) * m;
    }
  }

  /**
   * Новая форма. Частицы и точки формы сортируются по углу вокруг своих
   * центров и сшиваются по рангу — траектории не пересекаются, и переход
   * читается движением, а не помехой (как в `silhouette-cloud.ts`).
   */
  morph(shape: Shape, duration = 2.8) {
    const now = new Float32Array(N * 3);
    this.bake(now);

    const centroid = (a: Float32Array) => {
      let x = 0;
      let y = 0;
      for (let i = 0; i < N; i++) {
        x += a[i * 3];
        y += a[i * 3 + 1];
      }
      return [x / N, y / N];
    };
    const key = (a: Float32Array, c: number[]) => {
      const k = new Float32Array(N);
      for (let i = 0; i < N; i++) k[i] = Math.atan2(a[i * 3 + 1] - c[1], a[i * 3] - c[0]);
      return k;
    };
    const kp = key(now, centroid(now));
    const ks = key(shape.pos, centroid(shape.pos));
    const byP = Array.from({ length: N }, (_, i) => i).sort((a, b) => kp[a] - kp[b]);
    const byS = Array.from({ length: N }, (_, i) => i).sort((a, b) => ks[a] - ks[b]);

    const depth = this.geo.getAttribute("aDepth") as THREE.BufferAttribute;
    const normal = this.geo.getAttribute("aNormal") as THREE.BufferAttribute;
    const d = depth.array as Float32Array;
    const n = normal.array as Float32Array;
    for (let r = 0; r < N; r++) {
      const p = byP[r];
      const s = byS[r];
      this.to[p * 3] = shape.pos[s * 3];
      this.to[p * 3 + 1] = shape.pos[s * 3 + 1];
      this.to[p * 3 + 2] = shape.pos[s * 3 + 2];
      d[p] = shape.depth[s];
      n[p * 2] = shape.normal[s * 2];
      n[p * 2 + 1] = shape.normal[s * 2 + 1];
    }
    this.from.set(now);
    (this.geo.getAttribute("aFrom") as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute("aTo") as THREE.BufferAttribute).needsUpdate = true;
    depth.needsUpdate = true;
    normal.needsUpdate = true;

    const u = this.material.uniforms;
    const prev = this.current;
    // Старая форма уже запечена в aFrom — её вихрь гасим к новому.
    u.uFlowA.value = prev ? lerp(prev.flow, shape.flow, 0) : 1.4;
    u.uFlowB.value = shape.flow;
    u.uAlphaA.value = prev ? prev.alpha * (this.t >= 1 ? 1 : 0.8) : 0;
    u.uAlphaB.value = shape.alpha;
    u.uWobble.value = shape.wobble;
    u.uCalmA.value = prev ? prev.calm : 1;
    u.uCalmB.value = shape.calm;
    u.uSizeA.value = prev ? prev.size : 1;
    u.uSizeB.value = shape.size;
    u.uSwirlA.value = prev ? prev.swirl : 0;
    u.uSwirlB.value = shape.swirl;
    u.uFloatA.value = prev ? prev.float : 0;
    u.uFloatB.value = shape.float;
    u.uOrbA.value = prev ? prev.orb : 0;
    u.uOrbB.value = shape.orb;
    u.uSpinOn.value = shape.spin ? 1 : 0;
    u.uSpinC.value.set(...shape.spinCenter);
    this.spin = 0;
    u.uSpin.value = 0;
    u.uRollOn.value = shape.roll ? 1 : 0;
    this.roll = 0;
    u.uRoll.value = 0;

    this.previous = prev;
    this.current = shape;
    this.t = 0;
    this.duration = duration;
  }

  /** Мгновенно поставить форму (экспорт PDF, переход назад). */
  snap(shape: Shape) {
    this.morph(shape);
    this.t = 1;
  }

  private duration = 2.8;

  /** Запись видео: кадры идут не по часам, а вызовами frame(dt). */
  manual = false;

  private loop = () => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    if (!this.manual) this.frame(dt);
  };

  frame(dt: number) {
    const u = this.material.uniforms;
    u.uTime.value += dt;
    this.stream.uniforms.uTime.value += dt;
    if (this.t < 1) this.t = Math.min(1, this.t + dt / this.duration);
    u.uT.value = this.t;
    if (this.current?.spin) {
      this.spin += dt * 0.12;
      u.uSpin.value = this.spin;
    }
    if (this.current?.roll) {
      this.roll += dt * this.current.roll;
      u.uRoll.value = this.roll;
    }
    this.onFrame?.(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
