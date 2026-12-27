import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
function mulberry32(a) {
  return function() {
    a |= 0;
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const isMobile = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent);

/* ============================================================
主岛地形
============================================================ */
const ISLAND_R = 170;
const MTN_CX = 75, MTN_CZ = -70;
const MTN_R = 72, MTN_TOP_R = 24, MTN_H = 36;

function mountainAdd(x, z) {
  const d = Math.hypot(x - MTN_CX, z - MTN_CZ);
  if (d >= MTN_R) return 0;
  if (d <= MTN_TOP_R) return MTN_H;
  const t = (d - MTN_TOP_R) / (MTN_R - MTN_TOP_R);
  return MTN_H * (1 - Math.pow(t, 1.35));
}

function islandHeightBase(x, z) {
  const r = Math.hypot(x, z);
  const ang = Math.atan2(z, x);
  const shape = 1 +
    Math.sin(ang * 3 + 0.5) * 0.11 +
    Math.sin(ang * 5 - 1.2) * 0.07 +
    Math.sin(ang * 7 + 2.1) * 0.04 +
    Math.sin(ang * 11 + 0.3) * 0.022;
  const maxR = ISLAND_R * shape;
  const t = r / maxR;
  let h;
  if (t >= 1) {
    h = -(t - 1) * maxR * 0.75;
  } else {
    h = 22 * Math.pow(1 - t, 1.65);
    const flat = smoothstep(0.72, 0.98, t);
    h = lerp(h, 0.9 + (1 - t) * 1.2, flat);
  }
  const ridge1 = Math.sin(x * 0.035 + z * 0.020 + 0.8) * Math.cos(z * 0.038 - 0.3);
  const ridge2 = Math.sin(x * 0.070 - 1.2) * Math.sin(z * 0.062 + 0.9);
  const ridgeMask = Math.max(0, 1 - t * 1.4);
  h += (ridge1 * 5.5 + ridge2 * 2.8) * ridgeMask;
  const peakD = Math.hypot(x - 10, z + 38);
  if (peakD < 48) h += Math.pow(48 - peakD, 1.35) * 0.28;
  h += Math.sin(x * 0.42) * Math.cos(z * 0.38) * 0.22 * (1 - t);
  h += Math.sin(x * 0.85 + 1.2) * Math.sin(z * 0.79 - 0.4) * 0.10 * (1 - t);
  const beachBand = smoothstep(0.85, 1.0, t);
  h += Math.sin(ang * 12) * 0.35 * beachBand;
  const dHill = Math.hypot(x + 40, z - 60);
  const hillR = 24;
  if (dHill < hillR) {
    const ht = dHill / hillR;
    const fade = 1 - ht * ht;
    h += 15 * fade;
  }
  h += mountainAdd(x, z);
  return h;
}

/* ============================================================
城市岛地形
============================================================ */
const CITY_CX = 900, CITY_CZ = 0;
const CITY_R = 250;
const CITY_GROUND_Y = 16;
const MARKET_X = CITY_CX + 136;
const MARKET_Z = CITY_CZ + 93;
const GA_X = CITY_CX - 165;
const GA_Z = CITY_CZ + 32;
const FIRE_STATION_X = CITY_CX - 136;
const FIRE_STATION_Z = CITY_CZ - 93;
const REPAIR_STATION_X = CITY_CX + 91;
const REPAIR_STATION_Z = CITY_CZ - 137;

function cityIslandHeight(x, z) {
  const dx = x - CITY_CX, dz = z - CITY_CZ;
  const r = Math.hypot(dx, dz);
  const ang = Math.atan2(dz, dx);
  const shape = 1 +
    Math.sin(ang * 2 + 1.1) * 0.085 +
    Math.sin(ang * 3 - 0.6) * 0.055 +
    Math.sin(ang * 5 + 2.2) * 0.035;
  const maxR = CITY_R * shape;
  const t = r / maxR;
  if (t >= 1) return -(t - 1) * maxR * 0.9;
  const edge = smoothstep(0.75, 0.97, t);
  return lerp(CITY_GROUND_Y, 0.6, edge);
}

/* ============================================================
农村岛地形
============================================================ */
const RURAL_CX = -520, RURAL_CZ = 0;
const RURAL_R = 200;
const RURAL_GROUND_Y = 9;
const RURAL_POLICE_X = RURAL_CX + 72;
const RURAL_POLICE_Z = RURAL_CZ - 74;
const VILLAGE_HQ_X = RURAL_CX - 71;
const VILLAGE_HQ_Z = RURAL_CZ + 97;

function ruralIslandHeight(x, z) {
  const dx = x - RURAL_CX, dz = z - RURAL_CZ;
  const r = Math.hypot(dx, dz);
  const ang = Math.atan2(dz, dx);
  const shape = 1 +
    Math.sin(ang * 3 + 0.7) * 0.10 +
    Math.sin(ang * 5 - 1.4) * 0.06 +
    Math.sin(ang * 7 + 2.0) * 0.035;
  const maxR = RURAL_R * shape;
  const t = r / maxR;
  if (t >= 1) return -(t - 1) * maxR * 0.85;
  const edge = smoothstep(0.76, 0.97, t);
  let h = lerp(RURAL_GROUND_Y, 0.6, edge);
  const n = 1 - edge;
  h += Math.sin(x * 0.031 + 1.1) * Math.cos(z * 0.028 - 0.5) * 1.7 * n;
  h += Math.sin(x * 0.09 - 0.6) * Math.sin(z * 0.08 + 1.3) * 0.6 * n;
  return h;
}

function islandHeight(x, z) {
  if (x > 400) return cityIslandHeight(x, z);
  if (x < -300) return ruralIslandHeight(x, z);
  return islandHeightBase(x, z);
}

/* ============================================================
渲染器 / 场景 / 相机
============================================================ */
const renderer = new THREE.WebGLRenderer({
  antialias: !isMobile,
  powerPreference: 'high-performance',
  stencil: false
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.6 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();

function createBackgroundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.00, '#0d1424');
  g.addColorStop(0.38, '#131b2e');
  g.addColorStop(0.66, '#0a0f1b');
  g.addColorStop(1.00, '#04060b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
scene.background = createBackgroundTexture();
scene.fog = new THREE.FogExp2(0x0a1020, 0.0032);

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 4200);

const hemi = new THREE.HemisphereLight(0x8fb4ff, 0x1a1208, 0.85);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff4e0, 3.0);
sun.position.set(60, 100, 70);
sun.castShadow = true;
sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 400;
sun.shadow.camera.left = -110;
sun.shadow.camera.right = 110;
sun.shadow.camera.top = 110;
sun.shadow.camera.bottom = -110;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);

const rimBlue = new THREE.PointLight(0x2f7bff, 120, 50, 2);
rimBlue.position.set(-40, 15, -40);
scene.add(rimBlue);

const rimPink = new THREE.PointLight(0xff2d6f, 90, 50, 2);
rimPink.position.set(40, 15, -40);
scene.add(rimPink);

const fillLight = new THREE.DirectionalLight(0x9ec8ff, 0.7);
fillLight.position.set(-60, 50, -40);
scene.add(fillLight);

const underGlow = new THREE.PointLight(0xffb300, 45, 14, 2);
underGlow.position.set(0, 0.5, 0);
scene.add(underGlow);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const envScene = new RoomEnvironment();
const envRenderTarget = pmrem.fromScene(envScene, 0.04);
scene.environment = envRenderTarget.texture;
if (typeof envScene.dispose === 'function') envScene.dispose();
pmrem.dispose();

const skyGeo = new THREE.SphereGeometry(2600, 32, 24);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    uSunDir: { value: sun.position.clone().normalize() },
    uTime: { value: 0 }
  },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
precision highp float;
uniform vec3 uSunDir; uniform float uTime;
varying vec3 vDir;
float hash21(vec2 p){return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453123);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);float a=hash21(i),b=hash21(i+vec2(1.0,0.0)),c=hash21(i+vec2(0.0,1.0)),d=hash21(i+vec2(1.0,1.0));return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
void main(){
vec3 d=normalize(vDir); float h=d.y;
vec3 zenith=vec3(0.10,0.18,0.34);
vec3 mid=vec3(0.20,0.32,0.52);
vec3 horiz=vec3(0.42,0.52,0.66);
float t=clamp(h,0.0,1.0);
vec3 col=mix(horiz,mid,smoothstep(0.0,0.30,t));
col=mix(col,zenith,smoothstep(0.20,0.85,t));
col=mix(col,vec3(0.10,0.14,0.22),smoothstep(0.0,-0.20,h));
vec3 sN=normalize(uSunDir); float sd=max(dot(d,sN),0.0);
col+=vec3(1.0,0.96,0.85)*pow(sd,1800.0)*14.0;
col+=vec3(1.0,0.92,0.75)*pow(sd,240.0)*1.9;
col+=vec3(1.0,0.85,0.62)*pow(sd,45.0)*0.55;
col+=vec3(1.0,0.78,0.52)*pow(sd,9.0)*0.20;
col+=vec3(0.20,0.12,0.04)*exp(-abs(h)*7.0)*0.6;
vec2 cp=d.xz/max(abs(d.y)+0.22,0.22);
float n1=vnoise(cp*1.3+vec2(uTime*0.004,0.0));
float n2=vnoise(cp*3.1-vec2(uTime*0.006,uTime*0.002));
float cl=n1*0.6+n2*0.4;
cl=smoothstep(0.52,0.85,cl)*smoothstep(0.02,0.40,h);
vec3 cloudCol=mix(vec3(0.30,0.38,0.52),vec3(0.75,0.82,0.92),sd);
col=mix(col,cloudCol,cl*0.55);
gl_FragColor=vec4(col,1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}
`
});
const sky = new THREE.Mesh(skyGeo, skyMat);
sky.frustumCulled = false;
scene.add(sky);

/* ---------- 主地形网格 ---------- */
const TERR_SIZE = 580;
const TERR_SEG = isMobile ? 185 : 250;
const terrGeo = new THREE.PlaneGeometry(TERR_SIZE, TERR_SIZE, TERR_SEG, TERR_SEG);
terrGeo.rotateX(-Math.PI / 2);
const posAttr = terrGeo.attributes.position;
const vCount = posAttr.count;
for (let i = 0; i < vCount; i++) {
  const x = posAttr.getX(i), z = posAttr.getZ(i);
  posAttr.setY(i, islandHeightBase(x, z));
}
terrGeo.computeVertexNormals();
const colors = new Float32Array(vCount * 3);
for (let i = 0; i < vCount; i++) {
  const y = posAttr.getY(i);
  const t = clamp((y + 2) / 40, 0, 1);
  const j = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.05;
  colors[i * 3] = clamp(t + j, 0, 1);
}
terrGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

const terrainMat = new THREE.ShaderMaterial({
  uniforms: {
    uSunDir: { value: sun.position.clone().normalize() },
    uTime: { value: 0 },
    uUrban: { value: 0.0 }
  },
  vertexShader: `
attribute vec3 color;
varying vec3 vWorldPos; varying vec3 vNormal; varying float vHeightT; varying vec3 vViewPos;
void main(){
vec4 wp=modelMatrix*vec4(position,1.0);
vWorldPos=wp.xyz;
vNormal=normalize(normalMatrix*normal);
vHeightT=color.r;
vec4 mv=viewMatrix*wp; vViewPos=mv.xyz;
gl_Position=projectionMatrix*mv;
}
`,
  fragmentShader: `
precision highp float;
uniform vec3 uSunDir; uniform float uTime; uniform float uUrban;
varying vec3 vWorldPos; varying vec3 vNormal; varying float vHeightT; varying vec3 vViewPos;
float hash21(vec2 p){return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453123);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);float a=hash21(i),b=hash21(i+vec2(1.0,0.0)),c=hash21(i+vec2(0.0,1.0)),d=hash21(i+vec2(1.0,1.0));return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
float fbm(vec2 p){float v=0.0;v+=vnoise(p*1.0)*0.5;v+=vnoise(p*2.0)*0.25;v+=vnoise(p*4.0)*0.125;v+=vnoise(p*8.0)*0.0625;return v;}
void main(){
vec3 N=normalize(vNormal); vec3 V=normalize(-vViewPos);
float h=vHeightT; float wx=vWorldPos.x, wz=vWorldPos.z, wy=vWorldPos.y;
float slope=1.0-N.y;
float macro1=fbm(vec2(wx,wz)*0.06);
float macro2=fbm(vec2(wx,wz)*0.18+5.0);
float micro=vnoise(vec2(wx,wz)*12.0);
float micro2=vnoise(vec2(wx,wz)*46.0);
vec3 cWetSand=vec3(0.48,0.40,0.28);
vec3 cDrySand=vec3(0.82,0.74,0.52);
vec3 cGrass=vec3(0.32,0.50,0.22);
vec3 cGrassDry=vec3(0.55,0.60,0.32);
vec3 cRock=vec3(0.44,0.42,0.38);
vec3 cRockDark=vec3(0.28,0.26,0.24);
vec3 cDirt=vec3(0.40,0.30,0.20);
vec3 cPeak=vec3(0.78,0.78,0.76);
float wetBand=1.0-smoothstep(0.0,0.08,h);
vec3 sand=mix(cDrySand,cWetSand,wetBand);
sand*=0.85+macro1*0.3; sand*=0.9+micro*0.2;
sand=mix(sand,sand*1.12,micro2*0.5);
float grassBand=smoothstep(0.10,0.18,h)*(1.0-smoothstep(0.32,0.42,h));
vec3 grass=mix(cGrass,cGrassDry,macro1);
grass*=0.8+macro2*0.4;
float grassPatch=smoothstep(0.35,0.55,fbm(vec2(wx,wz)*0.45));
grass=mix(grass,cGrass*0.7,grassPatch*0.4);
float rockH=smoothstep(0.32,0.52,h);
float rockSlope=smoothstep(0.30,0.60,slope);
float rockBand=max(rockH,rockSlope);
vec3 rock=mix(cRock,cRockDark,macro2);
rock*=0.8+micro*0.4;
float strata=sin(wy*0.55+macro1*6.0)*0.5+0.5;
rock=mix(rock,rock*1.15,strata*0.3);
float dirtBand=smoothstep(0.28,0.40,h)*(1.0-smoothstep(0.42,0.56,h));
vec3 dirt=cDirt*(0.8+macro1*0.4);
float peakBand=smoothstep(0.60,0.75,h);
vec3 col=sand;
col=mix(col,dirt,dirtBand);
col=mix(col,grass,grassBand);
col=mix(col,rock,rockBand);
col=mix(col,cPeak,peakBand);
vec3 urban=mix(vec3(0.36,0.36,0.355),vec3(0.50,0.50,0.49),macro1);
urban*=0.88+micro*0.24;
urban=mix(urban,vec3(0.26,0.28,0.26),grassPatch*0.35);
col=mix(col,urban,uUrban*0.78);
vec3 L=normalize(uSunDir);
float ndl=max(dot(N,L),0.0);
float sky=0.30+0.70*clamp(N.y,0.0,1.0);
float ao=1.0-smoothstep(0.35,0.75,slope)*0.55; ao*=0.85+macro1*0.30;
vec3 ambientCol=mix(vec3(0.30,0.36,0.42),vec3(0.65,0.72,0.85),sky);
vec3 lit=col*(ambientCol+vec3(1.05,0.98,0.85)*ndl*1.15);
lit*=ao;
float fres=pow(1.0-max(dot(N,V),0.0),3.0);
lit+=vec3(0.35,0.45,0.55)*fres*0.20;
float underwater=smoothstep(0.05,-1.5,wy);
lit=mix(lit,lit*vec3(0.30,0.55,0.70),underwater);
float dist=length(vViewPos);
float fogF=1.0-exp(-pow(dist*0.0032,2.0));
lit=mix(lit,vec3(0.10,0.14,0.22),fogF);
gl_FragColor=vec4(lit,1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}
`
});
const terrain = new THREE.Mesh(terrGeo, terrainMat);
scene.add(terrain);

/* ---------- 城市岛地形网格 ---------- */
const CITY_TERR_SIZE = 700;
const CITY_TERR_SEG = isMobile ? 120 : 200;
const cityTerrGeo = new THREE.PlaneGeometry(CITY_TERR_SIZE, CITY_TERR_SIZE, CITY_TERR_SEG, CITY_TERR_SEG);
cityTerrGeo.rotateX(-Math.PI / 2);
{
  const cp = cityTerrGeo.attributes.position;
  const cc = new Float32Array(cp.count * 3);
  for (let i = 0; i < cp.count; i++) {
    const wx = cp.getX(i) + CITY_CX;
    const wz = cp.getZ(i) + CITY_CZ;
    const hh = cityIslandHeight(wx, wz);
    cp.setY(i, hh);
    cc[i * 3] = clamp((hh + 2) / 40, 0, 1);
  }
  cityTerrGeo.setAttribute('color', new THREE.BufferAttribute(cc, 3));
}
cityTerrGeo.computeVertexNormals();
const cityTerrainMat = terrainMat.clone();
cityTerrainMat.uniforms.uUrban = { value: 1.0 };
const cityTerrain = new THREE.Mesh(cityTerrGeo, cityTerrainMat);
cityTerrain.position.set(CITY_CX, 0, CITY_CZ);
cityTerrain.receiveShadow = true;
cityTerrain.castShadow = false;
scene.add(cityTerrain);

/* ---------- 农村岛地形网格 ---------- */
const RURAL_TERR_SIZE = 520;
const RURAL_TERR_SEG = isMobile ? 100 : 160;
const ruralTerrGeo = new THREE.PlaneGeometry(RURAL_TERR_SIZE, RURAL_TERR_SIZE, RURAL_TERR_SEG, RURAL_TERR_SEG);
ruralTerrGeo.rotateX(-Math.PI / 2);
{
  const cp = ruralTerrGeo.attributes.position;
  const cc = new Float32Array(cp.count * 3);
  for (let i = 0; i < cp.count; i++) {
    const wx = cp.getX(i) + RURAL_CX;
    const wz = cp.getZ(i) + RURAL_CZ;
    const hh = ruralIslandHeight(wx, wz);
    cp.setY(i, hh);
    cc[i * 3] = clamp((hh + 2) / 40, 0, 1);
  }
  ruralTerrGeo.setAttribute('color', new THREE.BufferAttribute(cc, 3));
}
ruralTerrGeo.computeVertexNormals();
const ruralTerrainMat = terrainMat.clone();
ruralTerrainMat.uniforms.uUrban = { value: 0.0 };
const ruralTerrain = new THREE.Mesh(ruralTerrGeo, ruralTerrainMat);
ruralTerrain.position.set(RURAL_CX, 0, RURAL_CZ);
ruralTerrain.receiveShadow = true;
scene.add(ruralTerrain);

/* ---------- 海面 ---------- */
const waterGeo = new THREE.PlaneGeometry(4400, 4400, 140, 140);
waterGeo.rotateX(-Math.PI / 2);
const waterMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    uTime: { value: 0 },
    uSunDir: { value: sun.position.clone().normalize() }
  },
  vertexShader: `
uniform float uTime;
varying vec3 vWorldPos; varying float vWaveH;
void main(){
vec4 wp=modelMatrix*vec4(position,1.0);
vec3 p=wp.xyz; vec3 disp=vec3(0.0);
{vec2 d=normalize(vec2(1.0,0.3));float k=6.2831853/34.0;float c=sqrt(9.81/k);float f=k*(dot(d,p.xz)-c*1.05*uTime);float a=0.28/k;disp+=vec3(d.x*a*cos(f),a*sin(f),d.y*a*cos(f));}
{vec2 d=normalize(vec2(0.7,-0.7));float k=6.2831853/16.0;float c=sqrt(9.81/k);float f=k*(dot(d,p.xz)-c*1.15*uTime);float a=0.16/k;disp+=vec3(d.x*a*cos(f),a*sin(f),d.y*a*cos(f));}
p+=disp; vWorldPos=p; vWaveH=disp.y;
gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);
}
`,
  fragmentShader: `
precision highp float;
uniform float uTime; uniform vec3 uSunDir;
varying vec3 vWorldPos; varying float vWaveH;
void main(){
vec3 V=normalize(cameraPosition-vWorldPos);
vec3 N=normalize(vec3(0.0,1.0,0.0)+vec3(cos(vWorldPos.x*0.4+uTime*2.0)*0.06,0.0,sin(vWorldPos.z*0.4+uTime*2.0)*0.06));
float fres=pow(1.0-max(dot(N,V),0.0),5.0); fres=0.02+0.98*fres;
vec3 cShallow=vec3(0.18,0.42,0.52);
vec3 cDeep=vec3(0.03,0.09,0.20);
float depthT=clamp(length(vWorldPos.xz)/170.0,0.0,1.0);
vec3 waterCol=mix(cShallow,cDeep,smoothstep(0.9,1.5,depthT));
vec3 R=reflect(-V,N);
vec3 skyRefl=mix(vec3(0.30,0.42,0.58),vec3(0.15,0.25,0.42),clamp(R.y,0.0,1.0));
vec3 col=mix(waterCol,skyRefl,fres);
vec3 H=normalize(normalize(uSunDir)+V);
col+=vec3(1.0,0.95,0.85)*pow(max(dot(N,H),0.0),500.0)*3.0;
float foam=0.0;
{
float d1=abs(length(vWorldPos.xz)-170.0);
foam=max(foam,1.0-smoothstep(0.0,7.0,d1));
float d2=abs(length(vWorldPos.xz-vec2(900.0,0.0))-256.0);
foam=max(foam,1.0-smoothstep(0.0,9.0,d2));
float d3=abs(length(vWorldPos.xz-vec2(-520.0,0.0))-206.0);
foam=max(foam,1.0-smoothstep(0.0,8.0,d3));
}
foam*=smoothstep(0.3,0.75,sin(vWorldPos.x*0.4+uTime*1.2)*0.5+0.5);
col=mix(col,vec3(0.9,0.95,1.0),clamp(foam,0.0,1.0));
float distToCam=length(cameraPosition-vWorldPos);
float fogF=1.0-exp(-pow(distToCam*0.0032,2.0));
col=mix(col,vec3(0.10,0.14,0.22),fogF);
float alpha=mix(0.65,0.95,fres);
alpha=mix(alpha,1.0,foam);
alpha*=1.0-fogF;
if(alpha<0.01) discard;
gl_FragColor=vec4(col,alpha);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}
`
});
const water = new THREE.Mesh(waterGeo, waterMat);
water.position.set(500, 0, 0);
scene.add(water);

/* ============================================================
树木
============================================================ */
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 0.95, flatShading: true });
const leafMats = [
  new THREE.MeshStandardMaterial({ color: 0x2f5a25, roughness: 0.9, flatShading: true }),
  new THREE.MeshStandardMaterial({ color: 0x3a6a2a, roughness: 0.9, flatShading: true }),
  new THREE.MeshStandardMaterial({ color: 0x254a1e, roughness: 0.92, flatShading: true }),
  new THREE.MeshStandardMaterial({ color: 0x4a7a35, roughness: 0.88, flatShading: true })
];
const brokenTrunkMat = new THREE.MeshStandardMaterial({ color: 0x6a4e30, roughness: 0.95, flatShading: true });

function createTree(seed) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  const h = 3.5 + rng() * 4.5;
  const trunkR = 0.20 + rng() * 0.14;
  const segs = 5;
  const pts = [];
  const lean = (rng() - 0.5) * 0.5;
  const leanDir = rng() * Math.PI * 2;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const bend = Math.pow(t, 1.6);
    pts.push(new THREE.Vector3(
      Math.cos(leanDir) * lean * bend + Math.sin(t * 3) * 0.05,
      t * h,
      Math.sin(leanDir) * lean * bend + Math.cos(t * 2.7) * 0.05
    ));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const trunkGeo = new THREE.TubeGeometry(curve, 12, trunkR, 6, false);
  const p = trunkGeo.attributes.position;
  const uv = trunkGeo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const v = uv.getY(i);
    const c = curve.getPointAt(clamp(v, 0, 1));
    const taper = 1 - v * 0.6;
    p.setX(i, c.x + (p.getX(i) - c.x) * taper);
    p.setZ(i, c.z + (p.getZ(i) - c.z) * taper);
  }
  trunkGeo.computeVertexNormals();
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.castShadow = true;
  g.add(trunk);
  const topPoint = curve.getPointAt(1);
  const leafMat = leafMats[Math.floor(rng() * leafMats.length)];
  const crownCount = 4 + Math.floor(rng() * 4);
  const crownBase = h * 0.55;
  for (let i = 0; i < crownCount; i++) {
    const a = rng() * Math.PI * 2;
    const r = rng() * 1.3;
    const px = topPoint.x + Math.cos(a) * r;
    const pz = topPoint.z + Math.sin(a) * r;
    const py = crownBase + rng() * (h * 0.5);
    const radius = 1.0 + rng() * 0.9;
    const ico = new THREE.IcosahedronGeometry(radius, 0);
    const ip = ico.attributes.position;
    for (let j = 0; j < ip.count; j++) {
      const f = 0.7 + rng() * 0.6;
      ip.setXYZ(j, ip.getX(j) * f, ip.getY(j) * f * 0.85, ip.getZ(j) * f);
    }
    ico.computeVertexNormals();
    const blob = new THREE.Mesh(ico, leafMat);
    blob.position.set(px, py, pz);
    blob.castShadow = true;
    g.add(blob);
  }
  g.userData.height = h;
  g.userData.trunkR = trunkR;
  return g;
}

const trees = [];
const TREE_TARGET = isMobile ? 150 : 195;

function scatterTrees() {
  const rng = mulberry32(20241006);
  let placed = 0, tries = 0;
  while (placed < TREE_TARGET && tries < 5000) {
    tries++;
    const ang = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * ISLAND_R * 0.84;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    const y = islandHeight(x, z);
    if (y < 2 || y > 17) continue;
    const dHill = Math.hypot(x + 40, z - 60);
    if (dHill < 16) continue;
    const dMtn = Math.hypot(x - MTN_CX, z - MTN_CZ);
    if (dMtn < MTN_R + 4) continue;
    const tree = createTree(Math.floor(rng() * 1e9));
    tree.position.set(x, y, z);
    tree.rotation.y = rng() * Math.PI * 2;
    scene.add(tree);
    trees.push({ group: tree, x, z, r: 0.75, broken: false, rural: false });
    placed++;
  }
}
scatterTrees();

function scatterRuralTrees() {
  const rng = mulberry32(77553311);
  const target = isMobile ? 60 : 95;
  let placed = 0, tries = 0;
  while (placed < target && tries < 4000) {
    tries++;
    const ang = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * RURAL_R * 0.86;
    const x = RURAL_CX + Math.cos(ang) * r;
    const z = RURAL_CZ + Math.sin(ang) * r;
    const y = ruralIslandHeight(x, z);
    if (y < 4 || y > 14) continue;
    if (Math.hypot(x - RURAL_POLICE_X, z - RURAL_POLICE_Z) < 26) continue;
    if (Math.hypot(x - VILLAGE_HQ_X, z - VILLAGE_HQ_Z) < 28) continue;
    const tree = createTree(Math.floor(rng() * 1e9));
    tree.position.set(x, y, z);
    tree.rotation.y = rng() * Math.PI * 2;
    scene.add(tree);
    trees.push({ group: tree, x, z, r: 0.75, broken: false, rural: true });
    placed++;
  }
}
scatterRuralTrees();

function breakTree(tree, impactDir, impactSpeed) {
  if (tree.broken) return;
  tree.broken = true;
  tree.group.visible = false;
  const y0 = islandHeight(tree.x, tree.z);
  const h = tree.group.userData.height;
  const trunkR = tree.group.userData.trunkR;
  const brokenGroup = new THREE.Group();
  brokenGroup.position.set(tree.x, y0, tree.z);
  const stumpH = h * 0.35;
  const stumpGeo = new THREE.CylinderGeometry(trunkR * 1.05, trunkR * 1.25, stumpH, 8);
  const stump = new THREE.Mesh(stumpGeo, brokenTrunkMat);
  stump.position.y = stumpH / 2;
  stump.castShadow = true;
  brokenGroup.add(stump);
  const cutGeo = new THREE.CircleGeometry(trunkR * 1.1, 8);
  const cut = new THREE.Mesh(cutGeo, new THREE.MeshStandardMaterial({ color: 0xa07850, roughness: 0.9, side: THREE.DoubleSide }));
  cut.rotation.x = -Math.PI / 2 + 0.22;
  cut.position.y = stumpH + 0.02;
  brokenGroup.add(cut);
  const ang = Math.random() * Math.PI * 2;
  const fallDir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
  const upperLen = h * 0.65;
  const upperGeo = new THREE.CylinderGeometry(trunkR * 0.7, trunkR * 1.0, upperLen, 8);
  const upper = new THREE.Mesh(upperGeo, brokenTrunkMat);
  upper.castShadow = true;
  upper.position.set(fallDir.x * (upperLen * 0.4), trunkR * 0.9, fallDir.z * (upperLen * 0.4));
  upper.rotation.z = Math.PI / 2;
  upper.rotation.y = -ang + Math.PI / 2;
  upper.rotation.x = (Math.random() - 0.5) * 0.3;
  brokenGroup.add(upper);
  const crownCount = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < crownCount; i++) {
    const a2 = ang + (Math.random() - 0.5) * 1.6;
    const dist = 1.2 + Math.random() * 1.8;
    const rx = Math.cos(a2) * dist;
    const rz = Math.sin(a2) * dist;
    const ico = new THREE.IcosahedronGeometry(0.9 + Math.random() * 0.6, 0);
    const ip = ico.attributes.position;
    for (let j = 0; j < ip.count; j++) {
      const f = 0.7 + Math.random() * 0.6;
      ip.setXYZ(j, ip.getX(j) * f, ip.getY(j) * f * 0.55, ip.getZ(j) * f);
    }
    ico.computeVertexNormals();
    const blob = new THREE.Mesh(ico, leafMats[Math.floor(Math.random() * leafMats.length)]);
    blob.position.set(rx, 0.45 + Math.random() * 0.3, rz);
    blob.rotation.y = Math.random() * Math.PI * 2;
    blob.castShadow = true;
    brokenGroup.add(blob);
  }
  scene.add(brokenGroup);
  emitWoodChips(tree.x, y0 + 1.2, tree.z, impactDir, impactSpeed);
}

/* ============================================================
粒子系统（木头 / 火花 / 火焰 / 水）
============================================================ */
const WOOD_COUNT = 1500;
const woodGeo = new THREE.BufferGeometry();
const woodPositions = new Float32Array(WOOD_COUNT * 3);
const woodColors = new Float32Array(WOOD_COUNT * 3);
for (let i = 0; i < WOOD_COUNT; i++) {
  woodPositions[i * 3 + 1] = -9999;
  woodColors[i * 3] = 0.65;
  woodColors[i * 3 + 1] = 0.5;
  woodColors[i * 3 + 2] = 0.3;
}
woodGeo.setAttribute('position', new THREE.BufferAttribute(woodPositions, 3));
woodGeo.setAttribute('color', new THREE.BufferAttribute(woodColors, 3));
const woodMat = new THREE.PointsMaterial({
  size: 0.20,
  vertexColors: true,
  transparent: true,
  opacity: 0.95,
  depthWrite: false,
  sizeAttenuation: true
});
const woodParticles = new THREE.Points(woodGeo, woodMat);
woodParticles.frustumCulled = false;
scene.add(woodParticles);

const woodState = [];
for (let i = 0; i < WOOD_COUNT; i++) woodState.push({ active: false, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, isSpark: false, isFire: false, isWater: false });
let woodCursor = 0;

function emitParticles(x, y, z, count, r, g, b, speedMul) {
  const n = count || 30;
  for (let k = 0; k < n; k++) {
    const i = woodCursor;
    woodCursor = (woodCursor + 1) % WOOD_COUNT;
    const s = woodState[i];
    s.active = true;
    s.isSpark = false;
    s.isFire = false;
    s.isWater = false;
    s.life = 0.6 + Math.random() * 0.8;
    s.maxLife = s.life;
    const a = Math.random() * Math.PI * 2;
    const sp = (1.5 + Math.random() * 4) * (speedMul || 1);
    s.vx = Math.cos(a) * sp;
    s.vy = 2.0 + Math.random() * 4.0;
    s.vz = Math.sin(a) * sp;
    woodPositions[i * 3] = x + (Math.random() - 0.5) * 0.5;
    woodPositions[i * 3 + 1] = y + Math.random() * 0.4;
    woodPositions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.5;
    woodColors[i * 3] = r;
    woodColors[i * 3 + 1] = g;
    woodColors[i * 3 + 2] = b;
  }
  woodGeo.attributes.position.needsUpdate = true;
  woodGeo.attributes.color.needsUpdate = true;
}

function emitWoodChips(x, y, z, dir, speed) { emitParticles(x, y, z, 40, 0.65, 0.5, 0.3, 1.2); }
function emitSparkles(x, y, z) { emitParticles(x, y, z, 50, 1.0, 0.85, 0.35, 1.0); }
function emitVegChunks(x, y, z) { emitParticles(x, y, z, 26, 0.35, 0.62, 0.20, 0.9); }
function emitTomatoJuice(x, y, z) { emitParticles(x, y, z, 40, 0.92, 0.10, 0.07, 1.4); }

function emitFireParticle(x, y, z) {
  const i = woodCursor;
  woodCursor = (woodCursor + 1) % WOOD_COUNT;
  const s = woodState[i];
  s.active = true;
  s.isFire = true;
  s.isSpark = false;
  s.isWater = false;
  s.life = 0.34 + Math.random() * 0.46;
  s.maxLife = s.life;
  s.vx = (Math.random() - 0.5) * 1.9;
  s.vy = 2.8 + Math.random() * 3.6;
  s.vz = (Math.random() - 0.5) * 1.9;
  woodPositions[i * 3] = x + (Math.random() - 0.5) * 0.6;
  woodPositions[i * 3 + 1] = y + (Math.random() - 0.4) * 0.5;
  woodPositions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.6;
  woodColors[i * 3] = 1.0;
  woodColors[i * 3 + 1] = 0.55;
  woodColors[i * 3 + 2] = 0.12;
  woodGeo.attributes.position.needsUpdate = true;
  woodGeo.attributes.color.needsUpdate = true;
}

function emitWaterParticle(x, y, z, vx, vy, vz) {
  const i = woodCursor;
  woodCursor = (woodCursor + 1) % WOOD_COUNT;
  const s = woodState[i];
  s.active = true;
  s.isWater = true;
  s.isFire = false;
  s.isSpark = false;
  s.life = 0.55 + Math.random() * 0.45;
  s.maxLife = s.life;
  s.vx = vx + (Math.random() - 0.5) * 2.4;
  s.vy = vy + (Math.random() - 0.5) * 1.6;
  s.vz = vz + (Math.random() - 0.5) * 2.4;
  woodPositions[i * 3] = x + (Math.random() - 0.5) * 0.3;
  woodPositions[i * 3 + 1] = y + (Math.random() - 0.5) * 0.3;
  woodPositions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.3;
  woodColors[i * 3] = 0.55;
  woodColors[i * 3 + 1] = 0.82;
  woodColors[i * 3 + 2] = 1.0;
  woodGeo.attributes.position.needsUpdate = true;
  woodGeo.attributes.color.needsUpdate = true;
}

function updateWoodParticles(dt) {
  let dirty = false;
  let colorDirty = false;
  for (let i = 0; i < WOOD_COUNT; i++) {
    const s = woodState[i];
    if (!s.active) continue;
    dirty = true;
    s.life -= dt;
    if (s.life <= 0) {
      s.active = false;
      woodPositions[i * 3 + 1] = -9999;
      continue;
    }
    if (s.isFire) {
      s.vy += 3.4 * dt;
      s.vx *= (1 - 1.5 * dt);
      s.vz *= (1 - 1.5 * dt);
      const k = clamp(s.life / s.maxLife, 0, 1);
      woodColors[i * 3] = 1.00 * k;
      woodColors[i * 3 + 1] = 0.55 * k * k;
      woodColors[i * 3 + 2] = 0.12 * k * k * k;
      colorDirty = true;
      woodPositions[i * 3] += s.vx * dt;
      woodPositions[i * 3 + 1] += s.vy * dt;
      woodPositions[i * 3 + 2] += s.vz * dt;
    } else if (s.isWater) {
      s.vy -= 9.5 * dt;
      woodPositions[i * 3] += s.vx * dt;
      woodPositions[i * 3 + 1] += s.vy * dt;
      woodPositions[i * 3 + 2] += s.vz * dt;
      const k = clamp(s.life / s.maxLife, 0, 1);
      woodColors[i * 3] = 0.55 * k;
      woodColors[i * 3 + 1] = 0.82 * k;
      woodColors[i * 3 + 2] = 1.00 * k;
      colorDirty = true;
      if (woodPositions[i * 3 + 1] < 0.05) {
        s.active = false;
        woodPositions[i * 3 + 1] = -9999;
      }
    } else {
      s.vy -= 11 * dt;
      woodPositions[i * 3] += s.vx * dt;
      woodPositions[i * 3 + 1] += s.vy * dt;
      woodPositions[i * 3 + 2] += s.vz * dt;
      if (woodPositions[i * 3 + 1] < 0) {
        woodPositions[i * 3 + 1] = 0;
        s.vy *= -0.3;
        s.vx *= 0.6;
        s.vz *= 0.6;
      }
    }
  }
  if (dirty) woodGeo.attributes.position.needsUpdate = true;
  if (colorDirty) woodGeo.attributes.color.needsUpdate = true;
}

/* ============================================================
火焰系统
============================================================ */
const fireSources = [];
const fireTrucks = [];
let uiFireEl = null;

function addFire(x, y, z, kind, ref, opts) {
  const o = opts || {};
  if (kind !== 'car' && ref) {
    for (let i = 0; i < fireSources.length; i++) {
      const f = fireSources[i];
      if (f.kind === kind && f.ref === ref) {
        f.intensity = Math.min(1.4, f.intensity + 0.35);
        return f;
      }
    }
  }
  const f = { x, y, z, kind, ref: ref || null, intensity: o.intensity !== undefined ? o.intensity : 1.0, wet: 0, radius: o.radius !== undefined ? o.radius : 1.5, height: o.height !== undefined ? o.height : 1.8, age: 0, truck: null };
  fireSources.push(f);
  return f;
}

function removeFire(f) {
  const i = fireSources.indexOf(f);
  if (i >= 0) fireSources.splice(i, 1);
  if (f.truck) f.truck.fire = null;
}

function removeFiresNear(x, z, radius) {
  for (let i = fireSources.length - 1; i >= 0; i--) {
    const f = fireSources[i];
    if (f.kind === 'car') continue;
    if (Math.hypot(f.x - x, f.z - z) < radius) {
      if (f.truck) f.truck.fire = null;
      fireSources.splice(i, 1);
    }
  }
}

function updateFires(dt) {
  for (let i = 0; i < fireSources.length; i++) {
    const f = fireSources[i];
    if (f.kind === 'car') {
      const fx = Math.cos(CAR.yaw), fz = -Math.sin(CAR.yaw);
      f.x = CAR.pos.x + fx * 2.0;
      f.z = CAR.pos.z + fz * 2.0;
      f.y = CAR.pos.y + 0.95;
    }
  }
  for (let i = fireSources.length - 1; i >= 0; i--) {
    const f = fireSources[i];
    f.age += dt;
    if (f.intensity > 0.06) {
      const n = f.intensity > 0.65 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2;
        const rr = Math.random() * f.radius;
        emitFireParticle(f.x + Math.cos(a) * rr, f.y + Math.random() * f.height * 0.6, f.z + Math.sin(a) * rr);
      }
    }
    if (!f.truck && f.age > 1.3 && fireTrucks.length < 5) requestFireTruck(f);
    if (f.wet > 0) f.wet = Math.max(0, f.wet - dt);
    const decay = (f.wet > 0) ? 0.62 : 0.020;
    f.intensity -= dt * decay;
    if (f.intensity <= 0) {
      if (f.kind === 'car') extinguishCarVisual();
      removeFire(f);
    }
  }
  if (uiFireEl) {
    if (fireSources.length === 0) {
      uiFireEl.textContent = '无';
      uiFireEl.style.color = '#7fb8ff';
    } else {
      uiFireEl.textContent = fireSources.length + ' 处';
      uiFireEl.style.color = '#ff8040';
    }
  }
}

/* ============================================================
消防车
============================================================ */
const TRUCK_COLORS = { red: 0xd0201c, white: 0xf0f2f5, dark: 0x1a1c20, glass: 0x0a1420, metal: 0xc8ccd0, light: 0xfff0c0 };

function createFireTruckMesh() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const redMat = new THREE.MeshPhysicalMaterial({ color: TRUCK_COLORS.red, metalness: 0.42, roughness: 0.30, clearcoat: 1.0, clearcoatRoughness: 0.09, envMapIntensity: 1.5 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: TRUCK_COLORS.white, roughness: 0.5, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: TRUCK_COLORS.dark, roughness: 0.82, metalness: 0.2 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: TRUCK_COLORS.glass, metalness: 0.92, roughness: 0.07, transparent: true, opacity: 0.92 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: TRUCK_COLORS.metal, metalness: 0.9, roughness: 0.25 });
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.62, 2.4), darkMat);
  chassis.position.set(0, 0.72, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  body.add(chassis);
  const tank = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.0, 2.36), redMat);
  tank.position.set(-1.35, 2.05, 0);
  tank.castShadow = true;
  tank.receiveShadow = true;
  body.add(tank);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.75, 2.3), redMat);
  cab.position.set(2.55, 1.92, 0);
  cab.castShadow = true;
  cab.receiveShadow = true;
  body.add(cab);
  const wind = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 1.95), glassMat);
  wind.position.set(3.72, 2.22, 0);
  body.add(wind);
  [-1, 1].forEach((s) => {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.72, 0.12), glassMat);
    sideWin.position.set(2.6, 2.2, s * 1.16);
    body.add(sideWin);
  });
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.28, 2.42), whiteMat);
  stripe.position.set(-1.35, 1.62, 0);
  body.add(stripe);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.5, 2.44), darkMat);
  bumper.position.set(3.8, 0.86, 0);
  body.add(bumper);
  const ladder = new THREE.Group();
  ladder.position.set(-1.4, 3.12, 0);
  ladder.rotation.z = -0.10;
  [-1, 1].forEach((s) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.13, 0.13), chromeMat);
    rail.position.set(0, 0, s * 0.48);
    rail.castShadow = true;
    ladder.add(rail);
  });
  for (let i = 0; i < 13; i++) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.09, 0.96), chromeMat);
    rung.position.set(-2.7 + i * 0.45, 0, 0);
    ladder.add(rung);
  }
  body.add(ladder);
  const nozzleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 10), chromeMat);
  nozzleBase.position.set(1.9, 3.05, 0);
  nozzleBase.castShadow = true;
  body.add(nozzleBase);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 1.0, 10), chromeMat);
  nozzle.position.set(2.05, 3.55, 0);
  nozzle.rotation.z = -0.35;
  nozzle.castShadow = true;
  body.add(nozzle);
  const lightBar = new THREE.Group();
  lightBar.position.set(2.6, 2.86, 0);
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 1.6), darkMat);
  lightBar.add(barBase);
  const redMat2 = new THREE.MeshStandardMaterial({ color: 0xff1830, emissive: 0xff0a20, emissiveIntensity: 2.0, roughness: 0.3 });
  const blueMat2 = new THREE.MeshStandardMaterial({ color: 0x2060ff, emissive: 0x1040ff, emissiveIntensity: 2.0, roughness: 0.3 });
  const rLamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.68), redMat2);
  rLamp.position.z = -0.42;
  lightBar.add(rLamp);
  const bLamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.68), blueMat2);
  bLamp.position.z = 0.42;
  lightBar.add(bLamp);
  body.add(lightBar);
  [-1, 1].forEach((s) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.5), new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff1010, emissiveIntensity: 3.2, roughness: 0.3 }));
    tl.position.set(-3.72, 1.05, s * 0.85);
    body.add(tl);
  });
  const wheelsArr = [];
  [[2.55, 1.22], [2.55, -1.22], [-0.6, 1.22], [-0.6, -1.22], [-2.9, 1.22], [-2.9, -1.22]].forEach((wp) => {
    const wg = new THREE.Group();
    wg.position.set(wp[0], 0.48, wp[1]);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.36, 20), MAT.rubber);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    wg.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.38, 14), chromeMat);
    rim.rotation.x = Math.PI / 2;
    wg.add(rim);
    body.add(wg);
    wheelsArr.push(wg);
  });
  g.userData.body = body;
  g.userData.wheels = wheelsArr;
  g.userData.redMat = redMat2;
  g.userData.blueMat = blueMat2;
  g.userData.nozzle = nozzle;
  return g;
}

function requestFireTruck(f) {
  if (f.truck) return;
  if (fireTrucks.length >= 6) return;
  const sx = FIRE_STATION_X + (Math.random() - 0.5) * 10;
  const sz = FIRE_STATION_Z + 16 + (Math.random() - 0.5) * 6;
  const sy = Math.max(getGroundY(sx, sz, 999), 0.6);
  const mesh = createFireTruckMesh();
  mesh.position.set(sx, sy, sz);
  scene.add(mesh);
  const distToFire = Math.hypot(sx - f.x, sz - f.z);
  const topSpeed = distToFire > 500 ? 160 : distToFire > 200 ? 110 : 70;
  const truck = { mesh, body: mesh.userData.body, wheels: mesh.userData.wheels, redMat: mesh.userData.redMat, blueMat: mesh.userData.blueMat, pos: new THREE.Vector3(sx, sy, sz), yaw: Math.atan2(-(f.z - sz), (f.x - sx)), speed: 0, targetSpeed: 0, state: 'drive', fire: f, extinguishT: 0, sprayT: 0, flash: Math.random() * 6, leaveT: 0, life: 0, topSpeed };
  mesh.rotation.y = truck.yaw;
  fireTrucks.push(truck);
  f.truck = truck;
}

function updateFireTrucks(dt) {
  for (let i = fireTrucks.length - 1; i >= 0; i--) {
    const tk = fireTrucks[i];
    tk.life += dt;
    let targetX = tk.pos.x, targetZ = tk.pos.z;
    if (tk.state === 'drive' && tk.fire) {
      targetX = tk.fire.x;
      targetZ = tk.fire.z;
    } else if (tk.state === 'leave') {
      targetX = tk.pos.x + Math.cos(tk.yaw) * 40;
      targetZ = tk.pos.z - Math.sin(tk.yaw) * 40;
    }
    const dx = targetX - tk.pos.x;
    const dz = targetZ - tk.pos.z;
    const dist = Math.hypot(dx, dz);
    if (tk.state === 'drive') {
      if (!tk.fire) { tk.state = 'leave'; tk.targetSpeed = 20; }
      else if (dist < 15) { tk.state = 'extinguish'; tk.sprayT = 0; tk.targetSpeed = 0; }
      else if (dist > 60) tk.targetSpeed = tk.topSpeed;
      else if (dist > 30) tk.targetSpeed = Math.min(tk.topSpeed, 30);
      else tk.targetSpeed = 14;
    } else if (tk.state === 'extinguish') {
      tk.targetSpeed = 0;
      if (!tk.fire) { tk.state = 'leave'; tk.targetSpeed = 20; }
    } else if (tk.state === 'leave') {
      tk.targetSpeed = 22;
      tk.leaveT += dt;
      if (tk.leaveT > 12) { scene.remove(tk.mesh); fireTrucks.splice(i, 1); continue; }
    }
    if (dist > 0.5) {
      const desiredYaw = Math.atan2(-dz, dx);
      let diff = desiredYaw - tk.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turnRate = tk.state === 'drive' ? 3.6 : 1.6;
      tk.yaw += clamp(diff, -turnRate * dt, turnRate * dt);
    }
    const accel = tk.state === 'drive' ? 95 : 22;
    const decel = tk.state === 'drive' ? 130 : 30;
    if (tk.targetSpeed > tk.speed) tk.speed = Math.min(tk.targetSpeed, tk.speed + accel * dt);
    else tk.speed = Math.max(tk.targetSpeed, tk.speed - decel * dt);
    const fx = Math.cos(tk.yaw), fz = -Math.sin(tk.yaw);
    tk.pos.x += fx * tk.speed * dt;
    tk.pos.z += fz * tk.speed * dt;
    tk.pos.x = clamp(tk.pos.x, -830, 1300);
    tk.pos.z = clamp(tk.pos.z, -290, 290);
    const gy = Math.max(getGroundY(tk.pos.x, tk.pos.z, tk.pos.y), 0.45);
    tk.pos.y += (gy - tk.pos.y) * Math.min(1, dt * 7);
    const look = 4;
    const fh2 = islandHeight(tk.pos.x + fx * look, tk.pos.z + fz * look);
    const bh2 = islandHeight(tk.pos.x - fx * look, tk.pos.z - fz * look);
    tk.body.rotation.z = Math.atan2(fh2 - bh2, look * 2) * 0.7;
    tk.mesh.position.copy(tk.pos);
    tk.mesh.rotation.y = tk.yaw;
    const spin = tk.speed * 1.9;
    for (let w = 0; w < tk.wheels.length; w++) tk.wheels[w].rotation.z -= spin * dt;
    const blink = Math.sin((elapsed + tk.flash) * 16) > 0;
    tk.redMat.emissiveIntensity = blink ? 12 : 0.7;
    tk.blueMat.emissiveIntensity = blink ? 0.7 : 12;
    if (tk.state === 'extinguish' && tk.fire) {
      tk.sprayT += dt;
      const mfx = Math.cos(tk.yaw), mfz = -Math.sin(tk.yaw);
      const mx = tk.pos.x + mfx * 2.1;
      const mz = tk.pos.z + mfz * 2.1;
      const my = tk.pos.y + 3.6;
      const tdx = tk.fire.x - mx;
      const tdy = tk.fire.y - my;
      const tdz = tk.fire.z - mz;
      const tdist = Math.max(1, Math.hypot(tdx, tdz));
      const speed = 30;
      const tt = tdist / speed;
      const vy = (tdy + 0.5 * 9.5 * tt * tt) / tt;
      for (let k = 0; k < 4; k++) emitWaterParticle(mx, my, mz, (tdx / tdist) * speed, vy, (tdz / tdist) * speed);
      tk.fire.wet = 0.75;
      tk.fire.intensity -= dt * 0.55;
      if (tk.fire.intensity <= 0) {
        const dying = tk.fire;
        if (dying.kind === 'car') extinguishCarVisual();
        removeFire(dying);
        tk.fire = null;
        tk.state = 'leave';
        tk.leaveT = 0;
      }
    }
    if (tk.state === 'extinguish' && tk.fire) {
      const mfx = Math.cos(tk.yaw), mfz = -Math.sin(tk.yaw);
      const ang = Math.atan2(tk.fire.y - (tk.pos.y + 3.6), Math.hypot(tk.fire.x - tk.pos.x, tk.fire.z - tk.pos.z) - 2.1);
      tk.mesh.userData.nozzle.rotation.z = -0.35 - clamp(ang, -0.5, 0.6);
    }
  }
}

/* ============================================================
可摧毁建筑
============================================================ */
const BURN_COLOR = new THREE.Color(0x1a1008);

function collapseBuilding(d) {
  if (d.destroyed) return;
  d.destroyed = true;
  d.collapseT = 0;
  if (d.box) d.box.disabled = true;
  emitParticles(d.x, d.y + 1.0, d.z, 60, 0.55, 0.50, 0.44, 1.3);
  emitParticles(d.x, d.y + 0.6, d.z, 40, 0.42, 0.38, 0.34, 0.9);
  emitSparkles(d.x, d.y + 1.2, d.z);
  cameraShake = Math.min(1.6, cameraShake + 0.55);
  const fireN = 3 + Math.floor(Math.random() * 2);
  for (let i = 0; i < fireN; i++) {
    addFire(d.x + (Math.random() - 0.5) * d.hw * 1.4, d.y + 0.7 + Math.random() * 0.8, d.z + (Math.random() - 0.5) * d.hd * 1.4, 'building', null, { radius: 2.0, height: 2.6, intensity: 1.1 });
  }
}

function updateDestructibles(dt) {
  for (let i = 0; i < destructibles.length; i++) {
    const d = destructibles[i];
    if (!d.destroyed) continue;
    if (d.repairing) continue;
    if (d.collapseT >= 1) continue;
    d.collapseT = Math.min(1, d.collapseT + dt * 0.85);
    const e = 1 - Math.pow(1 - d.collapseT, 2.2);
    d.group.scale.y = lerp(1, 0.22, e);
    d.group.scale.x = lerp(1, 1.15, e);
    d.group.scale.z = lerp(1, 1.15, e);
    d.group.rotation.z = lerp(0, d.tiltZ, e);
    d.group.rotation.x = lerp(0, d.tiltX, e);
    d.group.position.y = d.y - e * 0.55;
  }
}

function igniteCrops(x, z, radius) {
  let count = 0;
  let cx = 0, cz = 0;
  for (let i = 0; i < crops.length; i++) {
    const c = crops[i];
    if (c.dead || c.burning) continue;
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < radius) {
      c.burning = true;
      c.burnT = 5 + Math.random() * 8;
      cx += c.x;
      cz += c.z;
      count++;
      if (count > 70) break;
    }
  }
  if (count > 0) {
    cx /= count;
    cz /= count;
    const gy = Math.max(islandHeight(cx, cz), 0.4);
    addFire(cx, gy + 0.85, cz, 'field', null, { radius: Math.max(4.5, radius * 0.55), height: 1.6, intensity: 1.05 });
  }
  return count;
}

function updateBurningCrops(dt) {
  for (let i = 0; i < crops.length; i++) {
    const c = crops[i];
    if (!c.burning) continue;
    c.burnT -= dt;
    if (c.mesh.material && c.mesh.material.color) c.mesh.material.color.lerp(BURN_COLOR, Math.min(1, dt * 0.9));
    c.mesh.scale.y = Math.max(0.12, c.mesh.scale.y - dt * 0.10);
    if (c.burnT <= 0) {
      c.burning = false;
      c.dead = true;
      c.mesh.visible = false;
    }
  }
}

function igniteCar() {
  if (CAR.onFire) return;
  if (CAR.launched || CAR.crashed) return;
  CAR.onFire = true;
  CAR.fireT = 32;
  CAR.fireAccum = 0;
  const fx = Math.cos(CAR.yaw), fz = -Math.sin(CAR.yaw);
  addFire(CAR.pos.x + fx * 2.0, CAR.pos.y + 0.95, CAR.pos.z + fz * 2.0, 'car', CAR, { radius: 0.85, height: 0.95, intensity: 1.0 });
  carFireLight.visible = true;
  if (btnWrench) btnWrench.classList.add('show');
}

function extinguishCarVisual() {
  CAR.onFire = false;
  CAR.fireT = 0;
  carFireLight.visible = false;
}

function extinguishCar() {
  extinguishCarVisual();
  for (let i = fireSources.length - 1; i >= 0; i--) {
    if (fireSources[i].kind === 'car') {
      if (fireSources[i].truck) fireSources[i].truck.fire = null;
      fireSources.splice(i, 1);
    }
  }
}

function igniteAround(x, y, z, radius) {
  for (let i = 0; i < destructibles.length; i++) {
    const d = destructibles[i];
    if (d.destroyed) continue;
    const dd = Math.hypot(d.x - x, d.z - z);
    const reach = radius + Math.max(d.hw, d.hd) * 0.9;
    if (dd < reach) collapseBuilding(d);
  }
  let treeFire = 0;
  for (let i = 0; i < trees.length; i++) {
    const tree = trees[i];
    if (tree.broken) continue;
    if (treeFire >= 4) break;
    const dd = Math.hypot(tree.x - x, tree.z - z);
    if (dd < radius * 0.9) {
      const dir = new THREE.Vector3(tree.x - x, 0, tree.z - z).normalize();
      breakTree(tree, dir, 14);
      const ty = islandHeight(tree.x, tree.z);
      addFire(tree.x, ty + 1.2, tree.z, 'tree', tree, { radius: 1.0, height: 1.6, intensity: 0.85 });
      treeFire++;
    }
  }
  igniteCrops(x, z, radius * 1.15);
  const dToCar = Math.hypot(CAR.pos.x - x, CAR.pos.z - z);
  if (dToCar < radius * 1.2) igniteCar();
  for (let i = 0; i < policeCars.length; i++) {
    const pc = policeCars[i];
    if (pc.launched || pc.crashed) continue;
    const dd = Math.hypot(pc.pos.x - x, pc.pos.z - z);
    if (dd < radius) addFire(pc.pos.x, pc.pos.y + 0.9, pc.pos.z, 'police', pc, { radius: 1.0, height: 1.2, intensity: 0.9 });
  }
}

/* ============================================================
岩石材质 + 碰撞盒
============================================================ */
const rockMatA = new THREE.MeshStandardMaterial({ color: 0x8f8a82, roughness: 0.94, flatShading: true });
const rockMatB = new THREE.MeshStandardMaterial({ color: 0x6e6a62, roughness: 0.96, flatShading: true });
const rockMatC = new THREE.MeshStandardMaterial({ color: 0x9a9489, roughness: 0.92, flatShading: true });
const roadMat = new THREE.MeshStandardMaterial({ color: 0x8a7c66, roughness: 0.95, flatShading: true, side: THREE.DoubleSide });
const solidBoxes = [];
const destructibles = [];

function collideSolidBoxes(pos, radius) {
  const R = radius || CAR_RADIUS;
  for (let i = 0; i < solidBoxes.length; i++) {
    const b = solidBoxes[i];
    if (b.disabled) continue;
    const dx = pos.x - b.x;
    const dz = pos.z - b.z;
    const lim = b.hw + b.hd + R + 3;
    if (dx * dx + dz * dz > lim * lim) continue;
    const cos = Math.cos(b.rotY), sin = Math.sin(b.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const clx = clamp(lx, -b.hw, b.hw);
    const clz = clamp(lz, -b.hd, b.hd);
    const ddx = lx - clx;
    const ddz = lz - clz;
    const d2 = ddx * ddx + ddz * ddz;
    if (d2 < R * R) {
      let nlx, nlz, push;
      if (d2 < 1e-6) {
        const pushX = b.hw - Math.abs(lx);
        const pushZ = b.hd - Math.abs(lz);
        if (pushX < pushZ) { nlx = Math.sign(lx) || 1; nlz = 0; push = pushX + R; }
        else { nlx = 0; nlz = Math.sign(lz) || 1; push = pushZ + R; }
      } else {
        const d = Math.sqrt(d2);
        nlx = ddx / d;
        nlz = ddz / d;
        push = R - d;
      }
      const wnx = nlx * cos + nlz * sin;
      const wnz = -nlx * sin + nlz * cos;
      pos.x += wnx * push;
      pos.z += wnz * push;
      const impact = Math.abs(CAR.speed);
      if (impact > 4 && CAR.railHitCooldown <= 0) {
        CAR.railHitCooldown = 0.30;
        applyDamage(clamp(impact * 0.0014, 0.002, 0.018));
        cameraShake = Math.min(0.9, cameraShake + 0.18);
        emitSparkles(pos.x, pos.y + 0.7, pos.z);
      }
      CAR.speed *= 0.35;
    }
  }
}

/* ============================================================
桥梁系统
============================================================ */
const bridges = [];

function bridgeArchY(b, t) {
  const tt = clamp(t, 0, 1);
  return b.endY + (b.midY - b.endY) * Math.sin(Math.PI * tt);
}

function bridgeHeightAt(x, z) {
  let best = -Infinity;
  for (let i = 0; i < bridges.length; i++) {
    const b = bridges[i];
    const px = x - b.ax, pz = z - b.az;
    const t = (px * b.ux + pz * b.uz) / b.len;
    if (t < -0.02 || t > 1.02) continue;
    const s = px * b.nx + pz * b.nz;
    if (Math.abs(s) > b.halfW) continue;
    const y = bridgeArchY(b, t) + 0.22;
    if (y > best) best = y;
  }
  return best;
}

function buildDirtRoadBridge(ax, az, bx, bz, width, opts) {
  const o = opts || {};
  const matA = o.matA || new THREE.MeshStandardMaterial({ color: 0x9a7a4e, roughness: 1.0, flatShading: true });
  const matB = o.matB || new THREE.MeshStandardMaterial({ color: 0xab8a5c, roughness: 1.0, flatShading: true });
  const rutMat = o.rutMat || new THREE.MeshStandardMaterial({ color: 0x6d5432, roughness: 1.0, flatShading: true });
  const baseMat = o.baseMat || new THREE.MeshStandardMaterial({ color: 0x6d5432, roughness: 1.0, flatShading: true });
  const arch = (o.arch !== undefined) ? o.arch : 1.9;
  const y0off = (o.y0off !== undefined) ? o.y0off : 0.30;
  const ay = islandHeight(ax, az);
  const by = islandHeight(bx, bz);
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 6) return;
  const ux = dx / len, uz = dz / len;
  const nx = -uz, nz = ux;
  const halfW = width * 0.5;
  const endY = Math.max(ay, by) + y0off;
  const midY = endY + arch;
  const bRef = { ax, az, ux, uz, nx, nz, len, halfW, endY, midY };
  bridges.push(bRef);
  const group = new THREE.Group();
  const N = 46;
  const segL = len / N;
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N;
    const tm = (t0 + t1) * 0.5;
    const y0 = bridgeArchY(bRef, t0);
    const y1 = bridgeArchY(bRef, t1);
    const ym = (y0 + y1) * 0.5;
    const pitch = Math.atan2(y1 - y0, segL);
    const cx = ax + ux * len * tm;
    const cz = az + uz * len * tm;
    const pivot = new THREE.Group();
    pivot.position.set(cx, ym, cz);
    pivot.rotation.y = Math.atan2(-uz, ux);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(segL * 1.08, 0.44, width), (i % 2 === 0) ? matA : matB);
    slab.rotation.z = pitch;
    slab.castShadow = true;
    slab.receiveShadow = true;
    pivot.add(slab);
    if (o.ruts !== false) {
      [-1, 1].forEach((s) => {
        const rut = new THREE.Mesh(new THREE.BoxGeometry(segL * 1.08, 0.06, 0.55), rutMat);
        rut.position.set(0, 0.235, s * (halfW * 0.42));
        rut.rotation.z = pitch;
        pivot.add(rut);
      });
    }
    group.add(pivot);
  }
  for (let i = 2; i < N; i += 4) {
    const t = i / N;
    const cx = ax + ux * len * t;
    const cz = az + uz * len * t;
    const topY = bridgeArchY(bRef, t) - 0.40;
    const botY = -7;
    const hh = topY - botY;
    const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.1, hh, 7), rockMatB);
    pier.position.set(cx, botY + hh / 2, cz);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);
  }
  [0, 1].forEach((e) => {
    const cx = ax + ux * len * e;
    const cz = az + uz * len * e;
    const gy = Math.min(islandHeight(cx, cz), bridgeArchY(bRef, e) - 0.3);
    const top = bridgeArchY(bRef, e);
    const hh = Math.max(0.8, top - gy + 0.5);
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, hh, width + 1.6), baseMat);
    base.position.set(cx, gy + hh / 2 - 0.2, cz);
    base.rotation.y = Math.atan2(-uz, ux);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);
  });
  scene.add(group);
  return bRef;
}

function buildStoneBridge(ax, az, bx, bz, width) {
  const ay = islandHeight(ax, az);
  const by = islandHeight(bx, bz);
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 10) return;
  const ux = dx / len, uz = dz / len;
  const nx = -uz, nz = ux;
  const halfW = width * 0.5;
  const endY = Math.max(ay, by) + 0.6;
  const midY = endY + 2.5;
  const bRef = { ax, az, ux, uz, nx, nz, len, halfW, endY, midY };
  bridges.push(bRef);
  const group = new THREE.Group();
  const N = 16;
  const segL = len / N;
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N;
    const tm = (t0 + t1) * 0.5;
    const y0 = bridgeArchY(bRef, t0);
    const y1 = bridgeArchY(bRef, t1);
    const ym = (y0 + y1) * 0.5;
    const pitch = Math.atan2(y1 - y0, segL);
    const cx = ax + ux * len * tm;
    const cz = az + uz * len * tm;
    const pivot = new THREE.Group();
    pivot.position.set(cx, ym, cz);
    pivot.rotation.y = Math.atan2(-uz, ux);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(segL * 1.06, 0.46, width), (i % 3 === 0) ? rockMatB : rockMatA);
    slab.rotation.z = pitch;
    slab.castShadow = true;
    slab.receiveShadow = true;
    pivot.add(slab);
    group.add(pivot);
  }
  const RAIL = 11;
  for (let i = 0; i <= RAIL; i++) {
    const t = i / RAIL;
    const y = bridgeArchY(bRef, t);
    const cx = ax + ux * len * t;
    const cz = az + uz * len * t;
    [-1, 1].forEach((s) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.44, 1.05, 0.44), rockMatC);
      post.position.set(cx + nx * s * (halfW - 0.26), y + 0.72, cz + nz * s * (halfW - 0.26));
      post.rotation.y = Math.atan2(-uz, ux);
      post.castShadow = true;
      group.add(post);
    });
  }
  for (let i = 1; i < 5; i++) {
    const t = i / 5;
    const cx = ax + ux * len * t;
    const cz = az + uz * len * t;
    const gy = islandHeight(cx, cz);
    const top = bridgeArchY(bRef, t) - 0.45;
    const hh = Math.max(0.6, top - gy);
    const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.85, hh, 8), rockMatB);
    pier.position.set(cx, gy + hh / 2, cz);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);
  }
  scene.add(group);
}

function placeStoneBridges() {
  const rng = mulberry32(90210777);
  const sites = [];
  for (let i = 0; i < 900 && sites.length < 2; i++) {
    const ang = rng() * Math.PI * 2;
    const rr = 35 + rng() * 110;
    const cx = Math.cos(ang) * rr;
    const cz = Math.sin(ang) * rr;
    if (Math.hypot(cx - MTN_CX, cz - MTN_CZ) < MTN_R + 8) continue;
    const dir = rng() * Math.PI * 2;
    const len = 34 + rng() * 14;
    const ax = cx - Math.cos(dir) * len * 0.5;
    const az = cz - Math.sin(dir) * len * 0.5;
    const bx = cx + Math.cos(dir) * len * 0.5;
    const bz = cz + Math.sin(dir) * len * 0.5;
    const ay = islandHeight(ax, az);
    const by = islandHeight(bx, bz);
    if (ay < 2.5 || by < 2.5) continue;
    if (Math.abs(ay - by) > 2.6) continue;
    let ok = true;
    for (let s = 0; s < sites.length; s++) {
      if (Math.hypot(sites[s].cx - cx, sites[s].cz - cz) < 80) { ok = false; break; }
    }
    if (!ok) continue;
    sites.push({ cx, cz, ax, az, bx, bz });
  }
  for (let i = 0; i < sites.length; i++) buildStoneBridge(sites[i].ax, sites[i].az, sites[i].bx, sites[i].bz, 5.4);
  if (bridges.length === 0) buildStoneBridge(-62, -62, -28, -82, 5.4);
}
placeStoneBridges();

function buildHighwayBridge(ax, az, bx, bz, width) {
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 10) return;
  const ux = dx / len, uz = dz / len;
  const nx = -uz, nz = ux;
  const halfW = width * 0.5;
  const ay = islandHeight(ax, az);
  const by = islandHeight(bx, bz);
  const endY = Math.max(ay, by) + 0.8;
  const midY = endY + 12;
  const bRef = { ax, az, ux, uz, nx, nz, len, halfW, endY, midY };
  bridges.push(bRef);
  const group = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x35383d, roughness: 0.9, metalness: 0.08 });
  const railMat2 = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.45, metalness: 0.65 });
  const railRedMat = new THREE.MeshStandardMaterial({ color: 0xd05030, roughness: 0.6, metalness: 0.3 });
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x5e6167, roughness: 0.92, metalness: 0.05 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x9096a0, roughness: 0.4, metalness: 0.7 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff0c0, emissive: 0xffe090, emissiveIntensity: 2.0, roughness: 0.3 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x707880, roughness: 0.5, metalness: 0.6 });
  const N = 80;
  const segL = len / N;
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N;
    const tm = (t0 + t1) * 0.5;
    const y0 = bridgeArchY(bRef, t0);
    const y1 = bridgeArchY(bRef, t1);
    const ym = (y0 + y1) * 0.5;
    const pitch = Math.atan2(y1 - y0, segL);
    const cx = ax + ux * len * tm;
    const cz = az + uz * len * tm;
    const pivot = new THREE.Group();
    pivot.position.set(cx, ym, cz);
    pivot.rotation.y = Math.atan2(-uz, ux);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(segL * 1.06, 0.55, width), deckMat);
    slab.rotation.z = pitch;
    slab.castShadow = true;
    slab.receiveShadow = true;
    pivot.add(slab);
    if (i % 2 === 0) {
      const div = new THREE.Mesh(new THREE.BoxGeometry(segL * 1.02, 0.28, 0.5), railMat2);
      div.position.set(0, 0.42, 0);
      div.rotation.z = pitch;
      pivot.add(div);
    }
    [-1, 1].forEach((s) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(segL * 1.06, 0.62, 0.24), railMat2);
      rail.position.set(0, 0.58, s * (halfW - 0.16));
      rail.rotation.z = pitch;
      rail.castShadow = true;
      pivot.add(rail);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(segL * 1.06, 0.14, 0.26), railRedMat);
      stripe.position.set(0, 0.82, s * (halfW - 0.16));
      stripe.rotation.z = pitch;
      pivot.add(stripe);
    });
    if (i % 5 === 2) {
      [-1, 1].forEach((s) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, 5.2, 8), poleMat);
        pole.position.set(0, 3.2, s * (halfW + 0.35));
        pole.castShadow = true;
        pivot.add(pole);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.12), poleMat);
        arm.position.set(0, 5.7, s * (halfW - 0.4));
        pivot.add(arm);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.42), lampMat);
        lamp.position.set(0, 5.55, s * (halfW - 1.1));
        pivot.add(lamp);
      });
    }
    group.add(pivot);
  }
  for (let i = 5; i < N; i += 5) {
    const t = i / N;
    const topY = bridgeArchY(bRef, t) - 0.4;
    const cx = ax + ux * len * t;
    const cz = az + uz * len * t;
    const botY = -6;
    const hh = topY - botY;
    const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.4, hh, 12), pierMat);
    pier.position.set(cx, botY + hh / 2, cz);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.7, width * 0.85), pierMat);
    cap.position.set(cx, topY - 0.2, cz);
    cap.rotation.y = Math.atan2(-uz, ux);
    group.add(cap);
  }
  [0.28, 0.72].forEach((tt) => {
    const cx = ax + ux * len * tt;
    const cz = az + uz * len * tt;
    const baseY = bridgeArchY(bRef, tt);
    const towerH = 34;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.4, towerH, 2.4), pierMat);
    tower.position.set(cx, baseY + towerH / 2 - 1, cz);
    tower.rotation.y = Math.atan2(-uz, ux);
    tower.castShadow = true;
    group.add(tower);
    const topY = baseY + towerH - 1;
    const cables = 7;
    for (let k = 1; k <= cables; k++) {
      const dt2 = k * 0.028;
      [-1, 1].forEach((dirSign) => {
        const t2 = clamp(tt + dt2 * dirSign, 0.02, 0.98);
        const ex = ax + ux * len * t2;
        const ez = az + uz * len * t2;
        const ey = bridgeArchY(bRef, t2) + 0.9;
        const dxc = ex - cx, dyc = ey - topY, dzc = ez - cz;
        const l = Math.hypot(dxc, dyc, dzc);
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, l, 5), cableMat);
        cable.position.set(cx + dxc * 0.5, topY + dyc * 0.5, cz + dzc * 0.5);
        cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dxc / l, dyc / l, dzc / l));
        group.add(cable);
      });
    }
  });
  scene.add(group);
}
buildHighwayBridge(170, 0, 640, 0, 17);

const dirtMatA = new THREE.MeshStandardMaterial({ color: 0x9a7a4e, roughness: 1.0, flatShading: true });
const dirtMatLight = new THREE.MeshStandardMaterial({ color: 0xab8a5c, roughness: 1.0, flatShading: true });
const dirtMatDark = new THREE.MeshStandardMaterial({ color: 0x6d5432, roughness: 1.0, flatShading: true });
const concreteA = new THREE.MeshStandardMaterial({ color: 0xa8aca8, roughness: 0.92, flatShading: true });
const concreteB = new THREE.MeshStandardMaterial({ color: 0xb8bcb8, roughness: 0.9, flatShading: true });
const concreteBase = new THREE.MeshStandardMaterial({ color: 0x7a7e7a, roughness: 0.95, flatShading: true });

buildDirtRoadBridge(-140, 0, -330, 0, 9, { matA: dirtMatA, matB: dirtMatLight, rutMat: dirtMatDark, baseMat: dirtMatDark, arch: 1.9, y0off: 0.30 });
buildDirtRoadBridge(-140, 11, -330, 11, 9, { matA: concreteA, matB: concreteB, rutMat: concreteB, baseMat: concreteBase, arch: 1.9, y0off: 0.30, ruts: false });

/* ============================================================
盘山路
============================================================ */
const roadSegs = [];
const guardRails = [];

function roadHeightAt(x, z) {
  let best = -Infinity;
  for (let i = 0; i < roadSegs.length; i++) {
    const s = roadSegs[i];
    const dx = s.x1 - s.x0;
    const dz = s.z1 - s.z0;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-6) continue;
    let t = ((x - s.x0) * dx + (z - s.z0) * dz) / len2;
    if (t < -0.08 || t > 1.08) continue;
    t = clamp(t, 0, 1);
    const px = s.x0 + dx * t;
    const pz = s.z0 + dz * t;
    const ddx = x - px;
    const ddz = z - pz;
    const d2 = ddx * ddx + ddz * ddz;
    if (d2 > s.halfW * s.halfW) continue;
    const y = s.y0 + (s.y1 - s.y0) * t + 0.16;
    if (y > best) best = y;
  }
  return best;
}

function buildMountainRoad() {
  const N = isMobile ? 120 : 200;
  const turns = 1.3;
  const rStart = MTN_R * 0.92;
  const rEnd = MTN_TOP_R + 0.5;
  const roadWidth = 22;
  const halfW = roadWidth * 0.5;
  const upVec = new THREE.Vector3(0, 1, 0);
  const railMatHard = new THREE.MeshStandardMaterial({ color: 0xb8bec8, roughness: 0.42, metalness: 0.72 });
  const railPostMat = new THREE.MeshStandardMaterial({ color: 0x5e6268, roughness: 0.6, metalness: 0.55 });
  const railStripeMat = new THREE.MeshStandardMaterial({ color: 0xd8482a, roughness: 0.55, metalness: 0.2 });
  const railOff = halfW + 0.55;
  const railH = 1.15;
  const centers = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = rStart + (rEnd - rStart) * t;
    const a = t * turns * Math.PI * 2;
    const x = MTN_CX + Math.cos(a) * r;
    const z = MTN_CZ + Math.sin(a) * r;
    const y = islandHeight(x, z) + 0.40;
    centers.push(new THREE.Vector3(x, y, z));
  }
  for (let i = 0; i < N; i++) {
    const c0 = centers[i];
    const c1 = centers[i + 1];
    const dx = c1.x - c0.x, dy = c1.y - c0.y, dz = c1.z - c0.z;
    const segLen = Math.hypot(dx, dy, dz);
    if (segLen < 0.01) continue;
    const xAxis = new THREE.Vector3(dx, dy, dz).normalize();
    let zAxis = new THREE.Vector3().crossVectors(xAxis, upVec);
    if (zAxis.lengthSq() < 1e-8) continue;
    zAxis.normalize();
    const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
    const basisM = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
    const basisQ = new THREE.Quaternion().setFromRotationMatrix(basisM);
    const midX = (c0.x + c1.x) * 0.5;
    const midY = (c0.y + c1.y) * 0.5;
    const midZ = (c0.z + c1.z) * 0.5;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(segLen * 1.25, 0.35, roadWidth), roadMat);
    slab.position.set(midX, midY, midZ);
    slab.setRotationFromQuaternion(basisQ);
    slab.castShadow = true;
    slab.receiveShadow = true;
    scene.add(slab);
    roadSegs.push({ x0: c0.x, z0: c0.z, x1: c1.x, z1: c1.z, y0: c0.y, y1: c1.y, halfW });
    const cLen = Math.hypot(c0.x - MTN_CX, c0.z - MTN_CZ) || 1;
    const nToCenterX = (MTN_CX - c0.x) / cLen;
    const nToCenterZ = (MTN_CZ - c0.z) / cLen;
    const dotZA = zAxis.x * nToCenterX + zAxis.z * nToCenterZ;
    const outerSign = dotZA > 0 ? -1 : 1;
    [-1, 1].forEach((s) => {
      if (s !== outerSign) return;
      const rx0 = c0.x + zAxis.x * s * railOff;
      const rz0 = c0.z + zAxis.z * s * railOff;
      const rx1 = c1.x + zAxis.x * s * railOff;
      const rz1 = c1.z + zAxis.z * s * railOff;
      const rmx = (rx0 + rx1) * 0.5;
      const rmz = (rz0 + rz1) * 0.5;
      const railMesh = new THREE.Mesh(new THREE.BoxGeometry(segLen * 1.25, railH, 0.42), railMatHard);
      railMesh.position.set(rmx, midY + railH * 0.5 + 0.16, rmz);
      railMesh.setRotationFromQuaternion(basisQ);
      railMesh.castShadow = true;
      railMesh.receiveShadow = true;
      scene.add(railMesh);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(segLen * 1.25, 0.16, 0.45), railStripeMat);
      stripe.position.set(rmx, midY + railH * 0.72 + 0.16, rmz);
      stripe.setRotationFromQuaternion(basisQ);
      scene.add(stripe);
      if (i % 4 === 0) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, railH + 0.45, 0.34), railPostMat);
        post.position.set(rx0, c0.y + (railH + 0.45) * 0.5 + 0.1, rz0);
        post.rotation.y = Math.atan2(xAxis.x, xAxis.z);
        post.castShadow = true;
        scene.add(post);
      }
      guardRails.push({ x1: rx0, z1: rz0, x2: rx1, z2: rz1, mx: rmx, mz: rmz, y: midY });
    });
  }
}
buildMountainRoad();

/* ============================================================
山顶机关
============================================================ */
const pendulums = [];
const crushers = [];
const rollers = [];
const pillars = [];

function createPendulum(x, z) {
  const groundY = islandHeight(x, z);
  const g = new THREE.Group();
  g.position.set(x, groundY, z);
  const H = 9.5;
  [-1, 1].forEach((s) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, H, 8), rockMatB);
    col.position.set(s * 2.9, H / 2, 0);
    col.castShadow = true;
    col.receiveShadow = true;
    g.add(col);
  });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.30, 6.2, 8), rockMatB);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = H;
  bar.castShadow = true;
  g.add(bar);
  const pivot = new THREE.Group();
  pivot.position.y = H;
  g.add(pivot);
  const rodLen = 6.0;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, rodLen, 8), rockMatC);
  rod.position.y = -rodLen / 2;
  rod.castShadow = true;
  pivot.add(rod);
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 1), rockMatA);
  ball.position.y = -rodLen;
  ball.castShadow = true;
  pivot.add(ball);
  scene.add(g);
  pendulums.push({ pivot, x, z, groundY, H, rodLen, phase: Math.random() * Math.PI * 2, speed: 1.0 + Math.random() * 0.5, amp: 0.85 + Math.random() * 0.45, worldX: x, worldY: groundY, worldZ: z });
}

function updatePendulums(dt) {
  for (let i = 0; i < pendulums.length; i++) {
    const p = pendulums[i];
    const s = elapsed * p.speed + p.phase;
    const ang = Math.sin(s) * p.amp;
    p.pivot.rotation.z = ang;
    p.worldX = p.x + Math.sin(ang) * p.rodLen;
    p.worldY = p.groundY + p.H - Math.cos(ang) * p.rodLen;
    p.worldZ = p.z;
  }
}

function createCrusher(x, z) {
  const groundY = islandHeight(x, z);
  const g = new THREE.Group();
  g.position.set(x, groundY, z);
  const base = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.5, 6.0), rockMatB);
  base.position.y = 0.25;
  base.receiveShadow = true;
  base.castShadow = true;
  g.add(base);
  [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]].forEach((c) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, 7.5, 0.32), rockMatB);
    col.position.set(c[0], 3.75, c[1]);
    col.castShadow = true;
    g.add(col);
  });
  const top = new THREE.Group();
  const topSlab = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.0, 5.2), rockMatA);
  topSlab.position.y = 1.0;
  topSlab.castShadow = true;
  topSlab.receiveShadow = true;
  top.add(topSlab);
  for (let k = 0; k < 3; k++) {
    const peb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4 + Math.random() * 0.3, 0), rockMatC);
    peb.position.set((Math.random() - 0.5) * 3, 2.2, (Math.random() - 0.5) * 3);
    peb.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    top.add(peb);
  }
  g.add(top);
  scene.add(g);
  crushers.push({ top, x, z, groundY, highY: 4.5, lowY: 0.55, phase: Math.random(), speed: 0.55 + Math.random() * 0.25, worldX: x, worldY: groundY, worldZ: z, curY: 4.5 });
}

function updateCrushers(dt) {
  for (let i = 0; i < crushers.length; i++) {
    const c = crushers[i];
    const cyc = ((elapsed * c.speed + c.phase) % 1 + 1) % 1;
    let y;
    if (cyc < 0.50) y = c.highY;
    else if (cyc < 0.56) y = lerp(c.highY, c.lowY, (cyc - 0.50) / 0.06);
    else if (cyc < 0.68) y = c.lowY;
    else y = lerp(c.lowY, c.highY, (cyc - 0.68) / 0.32);
    c.top.position.y = y;
    c.curY = y;
  }
}

function createRoller(x, z) {
  const groundY = islandHeight(x, z);
  const g = new THREE.Group();
  g.position.set(x, groundY, z);
  const rR = 2.2, rH = 7;
  const leftRoller = new THREE.Mesh(new THREE.CylinderGeometry(rR, rR, rH, 18), rockMatA);
  leftRoller.position.set(0, rH / 2, -3.2);
  leftRoller.castShadow = true;
  leftRoller.receiveShadow = true;
  g.add(leftRoller);
  const rightRoller = new THREE.Mesh(new THREE.CylinderGeometry(rR, rR, rH, 18), rockMatA);
  rightRoller.position.set(0, rH / 2, 3.2);
  rightRoller.castShadow = true;
  rightRoller.receiveShadow = true;
  g.add(rightRoller);
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.7, 9.2), rockMatB);
  topBeam.position.y = rH + 0.35;
  topBeam.castShadow = true;
  g.add(topBeam);
  const track = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.35, 9.0), rockMatB);
  track.position.y = 0.18;
  track.receiveShadow = true;
  g.add(track);
  scene.add(g);
  rollers.push({ left: leftRoller, right: rightRoller, x, z, groundY, worldX: x, worldY: groundY, worldZ: z });
}

function updateRollers(dt) {
  for (let i = 0; i < rollers.length; i++) {
    const r = rollers[i];
    r.left.rotation.y += dt * 3.4;
    r.right.rotation.y -= dt * 3.4;
  }
}

function createPillar(x, z, h) {
  const groundY = islandHeight(x, z);
  const g = new THREE.Group();
  g.position.set(x, groundY, z);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, h, 14), rockMatB);
  pillar.position.y = h / 2;
  pillar.castShadow = true;
  pillar.receiveShadow = true;
  g.add(pillar);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.15, 0.6, 14), rockMatA);
  cap.position.y = h + 0.3;
  cap.castShadow = true;
  g.add(cap);
  scene.add(g);
  pillars.push({ x, z, r: 1.5, y: groundY });
}

function placeMountainHazards() {
  createPendulum(MTN_CX - 10, MTN_CZ - 6);
  createPendulum(MTN_CX, MTN_CZ - 16);
  createPendulum(MTN_CX + 10, MTN_CZ - 6);
  createCrusher(MTN_CX - 8, MTN_CZ + 10);
  createCrusher(MTN_CX + 8, MTN_CZ + 10);
  createRoller(MTN_CX, MTN_CZ + 17);
  createPillar(MTN_CX, MTN_CZ, 11);
  createPillar(MTN_CX - 14, MTN_CZ + 1, 9);
  createPillar(MTN_CX + 14, MTN_CZ + 1, 9);
}
placeMountainHazards();

/* ============================================================
摇摆石
============================================================ */
const wobbleRocks = [];

function createWobbleRock(x, z, scale) {
  const y = islandHeight(x, z);
  if (y < 1.0) return;
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.5, 0.75, 7), rockMatB);
  base.position.y = 0.36;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);
  const pivot = new THREE.Group();
  pivot.position.y = 0.72;
  g.add(pivot);
  const rockGeo = new THREE.IcosahedronGeometry(1.15 * scale, 1);
  const ip = rockGeo.attributes.position;
  for (let j = 0; j < ip.count; j++) {
    const f = 0.78 + Math.random() * 0.5;
    ip.setXYZ(j, ip.getX(j) * f, ip.getY(j) * f * 0.85, ip.getZ(j) * f);
  }
  rockGeo.computeVertexNormals();
  const rock = new THREE.Mesh(rockGeo, rockMatC);
  rock.position.y = 0.95 * scale;
  rock.castShadow = true;
  pivot.add(rock);
  const cap = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42 * scale, 0), rockMatA);
  cap.position.set(0.3 * scale, 1.95 * scale, -0.2 * scale);
  cap.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
  cap.castShadow = true;
  pivot.add(cap);
  g.position.set(x, y, z);
  g.rotation.y = Math.random() * Math.PI * 2;
  scene.add(g);
  wobbleRocks.push({ pivot, phase: Math.random() * Math.PI * 2, speed: 0.5 + Math.random() * 0.6, ampZ: 0.045 + Math.random() * 0.06, ampX: 0.035 + Math.random() * 0.05 });
}

[{ x: -58, z: -48, s: 1.0 }, { x: 78, z: 24, s: 1.2 }, { x: -14, z: 64, s: 0.9 }, { x: 104, z: -40, s: 1.1 }, { x: -96, z: -12, s: 1.0 }, { x: 42, z: -96, s: 1.15 }, { x: -118, z: 48, s: 0.95 }, { x: MTN_CX - 18, z: MTN_CZ + 14, s: 1.05 }, { x: MTN_CX + 18, z: MTN_CZ + 14, s: 1.0 }].forEach((w) => createWobbleRock(w.x, w.z, w.s));

function updateWobbleRocks(dt) {
  for (let i = 0; i < wobbleRocks.length; i++) {
    const w = wobbleRocks[i];
    const s = elapsed * w.speed + w.phase;
    w.pivot.rotation.z = Math.sin(s) * w.ampZ;
    w.pivot.rotation.x = Math.cos(s * 0.83 + 1.1) * w.ampX;
  }
}

/* ============================================================
城市岛
============================================================ */
const cityGroup = new THREE.Group();
scene.add(cityGroup);
const ASPHALT = new THREE.MeshStandardMaterial({ color: 0x2b2e34, roughness: 0.93, metalness: 0.04 });
const ASPHALT_LIGHT = new THREE.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.9, metalness: 0.05 });
const SIDEWALK_MAT = new THREE.MeshStandardMaterial({ color: 0x9a9d9f, roughness: 0.95, metalness: 0.02 });
const CONCRETE_MAT = new THREE.MeshStandardMaterial({ color: 0xb0b3b5, roughness: 0.9, metalness: 0.03 });
const WHITE_LINE_MAT = new THREE.MeshStandardMaterial({ color: 0xe8e8e0, roughness: 0.7, emissive: 0x222018, emissiveIntensity: 0.4 });
const RAIL_METAL = new THREE.MeshStandardMaterial({ color: 0xaab0b8, roughness: 0.42, metalness: 0.75 });
const BUILDING_MAT_A = new THREE.MeshStandardMaterial({ color: 0x6b7178, roughness: 0.8, metalness: 0.18 });
const BUILDING_MAT_B = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.78, metalness: 0.2 });
const BUILDING_MAT_C = new THREE.MeshStandardMaterial({ color: 0x565c64, roughness: 0.82, metalness: 0.16 });

const CITY_RING_ROADS = [{ r: 62, w: 22 }, { r: 130, w: 20 }, { r: 190, w: 18 }];
const CITY_RADIAL_COUNT = 8;
const CITY_RADIAL_ANGLES = [];
for (let i = 0; i < CITY_RADIAL_COUNT; i++) CITY_RADIAL_ANGLES.push(i * Math.PI / 4 + 0.2);
const CITY_RADIAL_INNER = 26;
const CITY_RADIAL_OUTER = 196;
const CITY_RADIAL_W = 15;

function buildCityRoads() {
  const roadY = CITY_GROUND_Y + 0.16;
  CITY_RING_ROADS.forEach((ring) => {
    const geo = new THREE.RingGeometry(ring.r - ring.w * 0.5, ring.r + ring.w * 0.5, 128, 1);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, ASPHALT);
    mesh.position.set(CITY_CX, roadY, CITY_CZ);
    mesh.receiveShadow = true;
    cityGroup.add(mesh);
    [ring.r - ring.w * 0.5 - 3.0, ring.r + ring.w * 0.5 + 3.0].forEach((swR) => {
      const sg = new THREE.RingGeometry(swR - 2.6, swR + 2.6, 128, 1);
      sg.rotateX(-Math.PI / 2);
      const sm = new THREE.Mesh(sg, SIDEWALK_MAT);
      sm.position.set(CITY_CX, roadY - 0.02, CITY_CZ);
      sm.receiveShadow = true;
      cityGroup.add(sm);
    });
    const dashCount = Math.floor(ring.r * 1.6);
    const dashGeo = new THREE.BoxGeometry(4.0, 0.06, 0.5);
    const dashMesh = new THREE.InstancedMesh(dashGeo, WHITE_LINE_MAT, dashCount);
    const tmpM = new THREE.Matrix4();
    const tmpQ = new THREE.Quaternion();
    const tmpS = new THREE.Vector3(1, 1, 1);
    const tmpP = new THREE.Vector3();
    for (let i = 0; i < dashCount; i++) {
      const a = (i / dashCount) * Math.PI * 2;
      tmpP.set(CITY_CX + Math.cos(a) * ring.r, roadY + 0.05, CITY_CZ + Math.sin(a) * ring.r);
      tmpQ.setFromEuler(new THREE.Euler(0, -a, 0));
      tmpM.compose(tmpP, tmpQ, tmpS);
      dashMesh.setMatrixAt(i, tmpM);
    }
    dashMesh.instanceMatrix.needsUpdate = true;
    cityGroup.add(dashMesh);
  });
  CITY_RADIAL_ANGLES.forEach((ang) => {
    const len = CITY_RADIAL_OUTER - CITY_RADIAL_INNER;
    const midR = (CITY_RADIAL_INNER + CITY_RADIAL_OUTER) * 0.5;
    const geo = new THREE.PlaneGeometry(len, CITY_RADIAL_W);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, ASPHALT_LIGHT);
    mesh.position.set(CITY_CX + Math.cos(ang) * midR, roadY, CITY_CZ + Math.sin(ang) * midR);
    mesh.rotation.y = -ang;
    mesh.receiveShadow = true;
    cityGroup.add(mesh);
    [-1, 1].forEach((s) => {
      const sg = new THREE.PlaneGeometry(len, 4.0);
      sg.rotateX(-Math.PI / 2);
      const sm = new THREE.Mesh(sg, SIDEWALK_MAT);
      const off = (CITY_RADIAL_W * 0.5 + 2.4) * s;
      sm.position.set(CITY_CX + Math.cos(ang) * midR - Math.sin(ang) * off, roadY - 0.02, CITY_CZ + Math.sin(ang) * midR + Math.cos(ang) * off);
      sm.rotation.y = -ang;
      sm.receiveShadow = true;
      cityGroup.add(sm);
    });
  });
  const plazaGeo = new THREE.CircleGeometry(24, 64);
  plazaGeo.rotateX(-Math.PI / 2);
  const plaza = new THREE.Mesh(plazaGeo, SIDEWALK_MAT);
  plaza.position.set(CITY_CX, roadY - 0.02, CITY_CZ);
  plaza.receiveShadow = true;
  cityGroup.add(plaza);
  const fountainBase = new THREE.Mesh(new THREE.CylinderGeometry(7, 8, 1.2, 32), CONCRETE_MAT);
  fountainBase.position.set(CITY_CX, CITY_GROUND_Y + 0.6, CITY_CZ);
  fountainBase.castShadow = true;
  fountainBase.receiveShadow = true;
  cityGroup.add(fountainBase);
  const fountainWater = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.4, 0.3, 32), new THREE.MeshStandardMaterial({ color: 0x3d8fb5, roughness: 0.15, metalness: 0.4, transparent: true, opacity: 0.85 }));
  fountainWater.position.set(CITY_CX, CITY_GROUND_Y + 1.15, CITY_CZ);
  cityGroup.add(fountainWater);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 4.2, 12), new THREE.MeshStandardMaterial({ color: 0xc8cdd2, roughness: 0.4, metalness: 0.7 }));
  spout.position.set(CITY_CX, CITY_GROUND_Y + 3.3, CITY_CZ);
  spout.castShadow = true;
  cityGroup.add(spout);
}
buildCityRoads();

/* ============================================================
20 层摩天楼
============================================================ */
const cityTowers = [];

function makeTowerTexture(seed) {
  const rng = mulberry32(seed);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#171b22';
  ctx.fillRect(0, 0, 512, 1024);
  const floors = 20;
  const fh = 1024 / floors;
  for (let f = 0; f < floors; f++) {
    const cols = 10;
    const cw = 512 / cols;
    for (let w = 0; w < cols; w++) {
      const lit = rng() < 0.42;
      const wx = w * cw + cw * 0.18;
      const wy = f * fh + fh * 0.22;
      const ww = cw * 0.64;
      const wh = fh * 0.5;
      if (lit) {
        const g = 200 + Math.floor(rng() * 55);
        ctx.fillStyle = `rgba(255,${g},${140 + Math.floor(rng() * 60)},${0.55 + rng() * 0.42})`;
      } else {
        ctx.fillStyle = `rgba(${38 + Math.floor(rng() * 22)},${52 + Math.floor(rng() * 22)},${72 + Math.floor(rng() * 24)},0.92)`;
      }
      ctx.fillRect(wx, wy, ww, wh);
    }
  }
  ctx.fillStyle = 'rgba(96,102,112,0.95)';
  for (let f = 0; f <= floors; f++) ctx.fillRect(0, f * fh - 3, 512, 7);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createCityTower(relX, relZ, floors, seed) {
  const x = CITY_CX + relX;
  const z = CITY_CZ + relZ;
  const baseY = islandHeight(x, z);
  const CORE_R = 14;
  const RAMP_RI = 15.5;
  const RAMP_RO = 28.5;
  const FLOOR_H = 3.0;
  const H = floors * FLOOR_H;
  const RISE_PER_TURN = 18;
  const turns = H / RISE_PER_TURN;
  const totalAngle = turns * Math.PI * 2;
  const ROOF_R = RAMP_RO + 2.5;
  const group = new THREE.Group();
  group.position.set(x, baseY, z);
  cityGroup.add(group);
  const coreTex = makeTowerTexture(seed);
  const coreMat = new THREE.MeshStandardMaterial({ map: coreTex, roughness: 0.5, metalness: 0.42, emissiveMap: coreTex, emissive: 0xffffff, emissiveIntensity: 0.45 });
  const coreGeo = new THREE.CylinderGeometry(CORE_R, CORE_R * 1.06, H, 40, 1, false);
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = H / 2;
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);
  const roofCap = new THREE.Mesh(new THREE.CylinderGeometry(ROOF_R, ROOF_R, 0.6, 40), CONCRETE_MAT);
  roofCap.position.y = H + 0.3;
  roofCap.castShadow = true;
  roofCap.receiveShadow = true;
  group.add(roofCap);
  const parapet = new THREE.Mesh(new THREE.TorusGeometry(ROOF_R - 0.35, 0.45, 8, 48), RAIL_METAL);
  parapet.rotation.x = Math.PI / 2;
  parapet.position.y = H + 1.15;
  parapet.castShadow = true;
  group.add(parapet);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.5, 0.22), RAIL_METAL);
    p.position.set(Math.cos(a) * (ROOF_R - 0.35), H + 1.15, Math.sin(a) * (ROOF_R - 0.35));
    group.add(p);
  }
  const segsPerTurn = 72;
  const totalSegs = Math.ceil(turns * segsPerTurn);
  const rampPos = [];
  const rampUv = [];
  const rampIdx = [];
  for (let i = 0; i <= totalSegs; i++) {
    const a = (i / segsPerTurn) * Math.PI * 2;
    const y = (a / (Math.PI * 2)) * RISE_PER_TURN;
    const ca = Math.cos(a), sa = Math.sin(a);
    rampPos.push(ca * RAMP_RI, y, sa * RAMP_RI);
    rampUv.push(i / segsPerTurn, 0);
    rampPos.push(ca * RAMP_RO, y, sa * RAMP_RO);
    rampUv.push(i / segsPerTurn, 1);
  }
  for (let i = 0; i < totalSegs; i++) {
    const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
    rampIdx.push(a, b, d);
    rampIdx.push(a, d, c);
  }
  const rampGeo = new THREE.BufferGeometry();
  rampGeo.setAttribute('position', new THREE.Float32BufferAttribute(rampPos, 3));
  rampGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rampUv, 2));
  rampGeo.setIndex(rampIdx);
  rampGeo.computeVertexNormals();
  const rampMesh = new THREE.Mesh(rampGeo, new THREE.MeshStandardMaterial({ color: 0x4a4e55, roughness: 0.88, metalness: 0.12, side: THREE.DoubleSide }));
  rampMesh.castShadow = true;
  rampMesh.receiveShadow = true;
  group.add(rampMesh);
  const outerRailPos = [];
  const outerRailIdx = [];
  const RAIL_H = 1.0;
  for (let i = 0; i <= totalSegs; i++) {
    const a = (i / segsPerTurn) * Math.PI * 2;
    const y = (a / (Math.PI * 2)) * RISE_PER_TURN;
    const ca = Math.cos(a), sa = Math.sin(a);
    outerRailPos.push(ca * RAMP_RO, y + RAIL_H * 0.5, sa * RAMP_RO);
    outerRailPos.push(ca * RAMP_RO, y + RAIL_H, sa * RAMP_RO);
  }
  for (let i = 0; i < totalSegs; i++) {
    const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
    outerRailIdx.push(a, b, d);
    outerRailIdx.push(a, d, c);
  }
  const railGeo = new THREE.BufferGeometry();
  railGeo.setAttribute('position', new THREE.Float32BufferAttribute(outerRailPos, 3));
  railGeo.setIndex(outerRailIdx);
  railGeo.computeVertexNormals();
  const railMesh = new THREE.Mesh(railGeo, RAIL_METAL);
  railMesh.material.side = THREE.DoubleSide;
  railMesh.castShadow = true;
  group.add(railMesh);
  for (let i = 0; i < totalSegs; i += 8) {
    const a = (i / segsPerTurn) * Math.PI * 2;
    const y = (a / (Math.PI * 2)) * RISE_PER_TURN;
    if (y < 4) continue;
    const ca = Math.cos(a), sa = Math.sin(a);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, y, 8), CONCRETE_MAT);
    col.position.set(ca * (RAMP_RO - 0.8), y / 2, sa * (RAMP_RO - 0.8));
    col.castShadow = true;
    group.add(col);
  }
  const base = new THREE.Mesh(new THREE.CylinderGeometry(ROOF_R + 1.5, ROOF_R + 2.8, 1.6, 40), CONCRETE_MAT);
  base.position.y = 0.8;
  base.receiveShadow = true;
  base.castShadow = true;
  group.add(base);
  const entryMark = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0xffc400, emissive: 0xffa000, emissiveIntensity: 0.6, roughness: 0.6 }));
  entryMark.position.set(RAMP_RO + 5, 0.12, 0);
  group.add(entryMark);
  for (let f = 5; f <= 20; f += 5) {
    const y = f * FLOOR_H;
    const a = (y / RISE_PER_TURN) * Math.PI * 2;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.6, 3.2), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x8899aa, emissiveIntensity: 0.5 }));
    plate.position.set(Math.cos(a) * (CORE_R + 0.3), y, Math.sin(a) * (CORE_R + 0.3));
    plate.rotation.y = -a;
    group.add(plate);
  }
  const tower = { x, z, baseY, coreR: CORE_R, ri: RAMP_RI, ro: RAMP_RO, roofY: baseY + H + 0.6, roofR: ROOF_R, risePerTurn: RISE_PER_TURN, totalAngle, turns, topY: baseY + H };
  cityTowers.push(tower);
  return tower;
}

function towerHeightAt(tower, x, z, carY) {
  const dx = x - tower.x, dz = z - tower.z;
  const r = Math.hypot(dx, dz);
  if (r < tower.coreR - 0.5) {
    if (carY > tower.roofY - 6) return tower.roofY;
    return -Infinity;
  }
  if (r < tower.roofR && carY > tower.roofY - 6) return tower.roofY;
  if (r < tower.ri - 0.3 || r > tower.ro + 0.6) return -Infinity;
  let th = Math.atan2(dz, dx);
  if (th < 0) th += Math.PI * 2;
  let best = -Infinity, bestD = Infinity;
  const maxK = Math.ceil(tower.turns) + 2;
  for (let k = 0; k <= maxK; k++) {
    const a = th + k * Math.PI * 2;
    if (a > tower.totalAngle + 0.02) continue;
    const h = tower.baseY + (a / (Math.PI * 2)) * tower.risePerTurn;
    const d = Math.abs(h - carY);
    if (d < bestD) { bestD = d; best = h; }
  }
  if (bestD > 4.5) return -Infinity;
  return best;
}

(function placeCityTowers() {
  const layout = [{ relA: 0, relR: 96 }, { relA: 2, relR: 96 }, { relA: 4, relR: 96 }, { relA: 6, relR: 96 }, { relA: 1, relR: 160 }, { relA: 5, relR: 160 }];
  layout.forEach((L, idx) => {
    const ang = 0.2 + L.relA * (Math.PI / 4) + Math.PI / 8;
    const relX = Math.cos(ang) * L.relR;
    const relZ = Math.sin(ang) * L.relR;
    createCityTower(relX, relZ, 20, 1234 + idx * 977);
  });
})();

(function placeSmallBuildings() {
  const rng = mulberry32(778899);
  const mats = [BUILDING_MAT_A, BUILDING_MAT_B, BUILDING_MAT_C];
  for (let i = 0; i < 90; i++) {
    const ang = rng() * Math.PI * 2;
    const r = 26 + rng() * 165;
    const x = CITY_CX + Math.cos(ang) * r;
    const z = CITY_CZ + Math.sin(ang) * r;
    let ok = true;
    for (const ring of CITY_RING_ROADS) {
      if (Math.abs(r - ring.r) < ring.w * 0.5 + 8) { ok = false; break; }
    }
    if (!ok) continue;
    let minAngDist = 999;
    for (const ra of CITY_RADIAL_ANGLES) {
      let d = Math.abs(((ang - ra + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      minAngDist = Math.min(minAngDist, d);
    }
    if (r > CITY_RADIAL_INNER - 6 && r < CITY_RADIAL_OUTER + 6) {
      if (minAngDist > Math.PI / 4 - 0.22) {} else continue;
    }
    let clash = false;
    for (const t of cityTowers) {
      if (Math.hypot(x - t.x, z - t.z) < 40) { clash = true; break; }
    }
    if (clash) continue;
    if (Math.hypot(x - MARKET_X, z - MARKET_Z) < 28) continue;
    if (Math.hypot(x - GA_X, z - GA_Z) < 40) continue;
    if (Math.hypot(x - FIRE_STATION_X, z - FIRE_STATION_Z) < 36) continue;
    if (Math.hypot(x - REPAIR_STATION_X, z - REPAIR_STATION_Z) < 34) continue;
    const w = 8 + rng() * 16;
    const d = 8 + rng() * 16;
    const h = 8 + rng() * 42;
    const rotY = rng() * Math.PI * 2;
    const wrap = new THREE.Group();
    wrap.position.set(x, CITY_GROUND_Y, z);
    wrap.rotation.y = rotY;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats[Math.floor(rng() * 3)]);
    b.position.y = h / 2;
    b.castShadow = true;
    b.receiveShadow = true;
    wrap.add(b);
    if (rng() < 0.6) {
      const rw = new THREE.Mesh(new THREE.BoxGeometry(w * 0.35, 2.2, d * 0.35), CONCRETE_MAT);
      rw.position.y = h + 1.1;
      rw.castShadow = true;
      wrap.add(rw);
    }
    cityGroup.add(wrap);
    const box = { x, z, hw: w / 2 + 0.4, hd: d / 2 + 0.4, rotY, disabled: false };
    solidBoxes.push(box);
    destructibles.push({ group: wrap, x, z, y: CITY_GROUND_Y, hw: w / 2, hd: d / 2, rotY, type: 'city', destroyed: false, collapseT: 0, box, tiltX: (Math.random() - 0.5) * 0.45, tiltZ: (Math.random() - 0.5) * 0.45 });
  }
})();

/* ============================================================
红绿灯
============================================================ */
const citySignals = [];

function createTrafficSignal(x, z, rotY) {
  const g = new THREE.Group();
  g.position.set(x, CITY_GROUND_Y, z);
  g.rotation.y = rotY;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4c525a, roughness: 0.55, metalness: 0.65 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 6.2, 10), poleMat);
  pole.position.y = 3.1;
  pole.castShadow = true;
  g.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.18), poleMat);
  arm.position.set(1.7, 6.0, 0);
  arm.castShadow = true;
  g.add(arm);
  const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.5, 0.45), new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.7, metalness: 0.3 }));
  headBox.position.set(3.2, 5.4, 0);
  headBox.castShadow = true;
  g.add(headBox);
  const mkLamp = (color, y, intensity) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.3 }));
    m.position.set(3.2, y, 0.24);
    g.add(m);
    return m.material;
  };
  const redMat = mkLamp(0xff2020, 5.92, 0.15);
  const yelMat = mkLamp(0xffc000, 5.40, 0.15);
  const grnMat = mkLamp(0x20dd50, 4.88, 0.15);
  cityGroup.add(g);
  return { group: g, redMat, yelMat, grnMat };
}

(function placeSignals() {
  [CITY_RING_ROADS[0], CITY_RING_ROADS[1]].forEach((ring, ri) => {
    CITY_RADIAL_ANGLES.forEach((ang, ai) => {
      const px = CITY_CX + Math.cos(ang) * ring.r;
      const pz = CITY_CZ + Math.sin(ang) * ring.r;
      const s1 = createTrafficSignal(px + Math.cos(ang + Math.PI * 0.5) * (ring.w * 0.5 + 3.2), pz + Math.sin(ang + Math.PI * 0.5) * (ring.w * 0.5 + 3.2), -ang);
      const s2 = createTrafficSignal(px - Math.cos(ang + Math.PI * 0.5) * (ring.w * 0.5 + 3.2), pz - Math.sin(ang + Math.PI * 0.5) * (ring.w * 0.5 + 3.2), -ang + Math.PI);
      citySignals.push({ s1, s2, junctionIndex: ri * 10 + ai });
    });
  });
})();

function ringGreenNow() {
  const t = elapsed % 12;
  return t < 5.5;
}

function radialGreenNow() {
  const t = elapsed % 12;
  return t >= 6.0 && t < 11.5;
}

function updateSignals() {
  const rg = ringGreenNow();
  const t = elapsed % 12;
  const inAllRed = (t >= 5.5 && t < 6.0) || (t >= 11.5);
  for (let i = 0; i < citySignals.length; i++) {
    const s = citySignals[i].s1;
    const s2 = citySignals[i].s2;
    if (inAllRed) {
      s.redMat.emissiveIntensity = 0.15;
      s.yelMat.emissiveIntensity = 3.2;
      s.grnMat.emissiveIntensity = 0.15;
      s2.redMat.emissiveIntensity = 0.15;
      s2.yelMat.emissiveIntensity = 3.2;
      s2.grnMat.emissiveIntensity = 0.15;
    } else if (rg) {
      s.redMat.emissiveIntensity = 0.15;
      s.yelMat.emissiveIntensity = 0.15;
      s.grnMat.emissiveIntensity = 3.6;
      s2.redMat.emissiveIntensity = 3.2;
      s2.yelMat.emissiveIntensity = 0.15;
      s2.grnMat.emissiveIntensity = 0.15;
    } else {
      s.redMat.emissiveIntensity = 3.2;
      s.yelMat.emissiveIntensity = 0.15;
      s.grnMat.emissiveIntensity = 0.15;
      s2.redMat.emissiveIntensity = 0.15;
      s2.yelMat.emissiveIntensity = 0.15;
      s2.grnMat.emissiveIntensity = 3.6;
    }
  }
}

/* ============================================================
菜市场
============================================================ */
const marketStalls = [];
const marketGroup = new THREE.Group();
cityGroup.add(marketGroup);

function buildCityMarket() {
  const baseY = cityIslandHeight(MARKET_X, MARKET_Z);
  const groundGeo = new THREE.CircleGeometry(24, 40);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMesh = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ color: 0x9a9d9a, roughness: 0.95, metalness: 0.02 }));
  groundMesh.position.set(MARKET_X, baseY + 0.12, MARKET_Z);
  groundMesh.receiveShadow = true;
  marketGroup.add(groundMesh);
  const well = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 1.2, 20), CONCRETE_MAT);
  well.position.set(MARKET_X, baseY + 0.6, MARKET_Z);
  well.castShadow = true;
  well.receiveShadow = true;
  marketGroup.add(well);
  const wellWater = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.25, 20), new THREE.MeshStandardMaterial({ color: 0x4aa0c0, roughness: 0.2, metalness: 0.3, transparent: true, opacity: 0.85 }));
  wellWater.position.set(MARKET_X, baseY + 1.15, MARKET_Z);
  marketGroup.add(wellWater);
  const stallPositions = [{ x: MARKET_X - 10, z: MARKET_Z - 8, rot: 0.30 }, { x: MARKET_X - 3, z: MARKET_Z - 12, rot: -0.20 }, { x: MARKET_X + 5, z: MARKET_Z - 10, rot: 0.45 }, { x: MARKET_X + 11, z: MARKET_Z - 4, rot: -0.35 }, { x: MARKET_X - 11, z: MARKET_Z + 7, rot: -0.15 }, { x: MARKET_X - 1, z: MARKET_Z + 12, rot: 0.25 }, { x: MARKET_X + 9, z: MARKET_Z + 8, rot: -0.40 }, { x: MARKET_X + 13, z: MARKET_Z - 13, rot: 0.10 }];
  stallPositions.forEach((p, idx) => createMarketStall(p.x, p.z, p.rot, 3000 + idx * 731, baseY));
  const signMat = new THREE.MeshStandardMaterial({ color: 0xd04040, roughness: 0.7, emissive: 0x502020, emissiveIntensity: 0.4 });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.4, 5.6), signMat);
  signBoard.position.set(MARKET_X + 15, baseY + 3.6, MARKET_Z);
  marketGroup.add(signBoard);
  [-1, 1].forEach((s) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 3.8, 8), RAIL_METAL);
    pole.position.set(MARKET_X + 15, baseY + 1.9, MARKET_Z + s * 2.6);
    pole.castShadow = true;
    marketGroup.add(pole);
  });
}
buildCityMarket();

function createMarketStall(x, z, rotY, seed, baseY) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  g.rotation.y = rotY;
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xa07848, roughness: 0.9, flatShading: true });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x7a5838, roughness: 0.95, flatShading: true });
  const canopyColors = [0xd04040, 0x4080d0, 0x40a050, 0xd0a020];
  const canopyMat = new THREE.MeshStandardMaterial({ color: canopyColors[Math.floor(rng() * canopyColors.length)], roughness: 0.85, side: THREE.DoubleSide });
  const top = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 1.9), woodMat);
  top.position.y = 1.0;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);
  [[-1.5, -0.8], [1.5, -0.8], [-1.5, 0.8], [1.5, 0.8]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.0, 0.13), legMat);
    leg.position.set(lx, 0.5, lz);
    leg.castShadow = true;
    g.add(leg);
  });
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.10, 2.4), canopyMat);
  canopy.position.y = 2.5;
  canopy.castShadow = true;
  g.add(canopy);
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.8, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 2.42), stripeMat);
    stripe.position.set(-1.5 + i * 1.0, 2.56, 0);
    g.add(stripe);
  }
  [[-1.8, -1.0], [1.8, -1.0], [-1.8, 1.0], [1.8, 1.0]].forEach(([lx, lz]) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.5, 8), RAIL_METAL);
    pole.position.set(lx, 1.25, lz);
    pole.castShadow = true;
    g.add(pole);
  });
  const vegList = [];
  const vegColors = [0xd04030, 0x4a9a30, 0xe0a020, 0x2a8a2a, 0xc04080, 0x50b0d0];
  for (let i = 0; i < 16; i++) {
    const r = 0.13 + rng() * 0.09;
    const ico = new THREE.IcosahedronGeometry(r, 0);
    const ip = ico.attributes.position;
    for (let j = 0; j < ip.count; j++) {
      const f = 0.75 + rng() * 0.5;
      ip.setXYZ(j, ip.getX(j) * f, ip.getY(j) * f, ip.getZ(j) * f);
    }
    ico.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: vegColors[Math.floor(rng() * vegColors.length)], roughness: 0.85, flatShading: true });
    const veg = new THREE.Mesh(ico, mat);
    veg.position.set((rng() - 0.5) * 3.0, 1.14 + r * 0.5, (rng() - 0.5) * 1.6);
    veg.castShadow = true;
    g.add(veg);
    vegList.push(veg);
  }
  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.05), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
  tag.position.set(0, 1.6, 1.0);
  g.add(tag);
  marketGroup.add(g);
  marketStalls.push({ group: g, x, z, rotY, baseY, knocked: false, knockTimer: 0, vegList, hw: 1.85, hd: 1.15 });
}

function updateMarketStalls(dt) {
  for (let i = 0; i < marketStalls.length; i++) {
    const s = marketStalls[i];
    if (!s.knocked) continue;
    if (s.knockTimer < 1) {
      s.knockTimer = Math.min(1, s.knockTimer + dt * 2.2);
      const e = 1 - Math.pow(1 - s.knockTimer, 3);
      s.group.rotation.x = -e * Math.PI * 0.5;
      s.group.position.y = s.baseY + Math.sin(e * Math.PI) * 0.35;
      s.group.position.z += 0;
      s.group.scale.y = lerp(1, 0.85, e);
    }
  }
}

function restoreMarketStalls() {
  for (let i = 0; i < marketStalls.length; i++) {
    const s = marketStalls[i];
    if (!s.knocked) continue;
    s.knocked = false;
    s.knockTimer = 0;
    s.group.rotation.x = 0;
    s.group.position.y = s.baseY;
    s.group.position.z = s.z;
    s.group.scale.y = 1;
  }
}

function collideMarketStalls(pos) {
  for (let i = 0; i < marketStalls.length; i++) {
    const s = marketStalls[i];
    if (s.knocked) continue;
    const dx = pos.x - s.x;
    const dz = pos.z - s.z;
    if (dx * dx + dz * dz > 25) continue;
    const cos = Math.cos(s.rotY), sin = Math.sin(s.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const clx = clamp(lx, -s.hw, s.hw);
    const clz = clamp(lz, -s.hd, s.hd);
    const ddx = lx - clx;
    const ddz = lz - clz;
    const d2 = ddx * ddx + ddz * ddz;
    if (d2 < CAR_RADIUS * CAR_RADIUS) {
      s.knocked = true;
      s.knockTimer = 0;
      emitTomatoJuice(s.x + (Math.random() - 0.5) * 2.5, s.baseY + 1.2, s.z + (Math.random() - 0.5) * 1.6);
      emitTomatoJuice(s.x + (Math.random() - 0.5) * 2.5, s.baseY + 1.2, s.z + (Math.random() - 0.5) * 1.6);
      emitVegChunks(s.x, s.baseY + 0.9, s.z);
      emitSparkles(s.x, s.baseY + 1.1, s.z);
      CAR.speed *= 0.78;
      cameraShake = Math.min(1.0, cameraShake + 0.28);
      alertGeneralAffairs();
    }
  }
}

/* ============================================================
自动汽车（AI）
============================================================ */
const aiCars = [];

function createAICar(colorHex) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: colorHex, metalness: 0.55, roughness: 0.28, clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 1.4 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0a1420, metalness: 0.9, roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.9 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.92 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.72, 1.85), bodyMat);
  body.position.y = 0.78;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.68, 1.66), glassMat);
  cabin.position.set(-0.18, 1.46, 0);
  cabin.castShadow = true;
  g.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.10, 1.72), bodyMat);
  roof.position.set(-0.18, 1.82, 0);
  roof.castShadow = true;
  g.add(roof);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffeec0, emissiveIntensity: 2.4, roughness: 0.25 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff1020, emissiveIntensity: 2.0, roughness: 0.3 });
  [-1, 1].forEach((s) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.20, 0.44), headMat);
    hl.position.set(2.06, 0.86, s * 0.60);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.18, 0.42), tailMat);
    tl.position.set(-2.06, 0.92, s * 0.58);
    g.add(tl);
  });
  const wheelGroups = [];
  [[1.35, 0.95], [1.35, -0.95], [-1.35, 0.95], [-1.35, -0.95]].forEach((wp) => {
    const wg = new THREE.Group();
    wg.position.set(wp[0], 0.40, wp[1]);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.40, 0.30, 16), wheelMat);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    wg.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 12), new THREE.MeshStandardMaterial({ color: 0xc0c6ce, metalness: 0.9, roughness: 0.25 }));
    rim.rotation.x = Math.PI / 2;
    wg.add(rim);
    g.add(wg);
    wheelGroups.push(wg);
  });
  g.userData.wheels = wheelGroups;
  return g;
}

function spawnAICars() {
  const rng = mulberry32(4242424);
  const colors = [0xd63a2a, 0x2a6ed6, 0xe0a020, 0x22a060, 0xdddddd, 0x222428, 0x9040c0, 0xe06090, 0x40c8d0];
  CITY_RING_ROADS.forEach((ring, ri) => {
    const count = ri === 0 ? 5 : (ri === 1 ? 7 : 6);
    for (let i = 0; i < count; i++) {
      const dir = (i % 2 === 0) ? 1 : -1;
      const laneR = ring.r + (dir > 0 ? ring.w * 0.22 : -ring.w * 0.22);
      const mesh = createAICar(colors[Math.floor(rng() * colors.length)]);
      cityGroup.add(mesh);
      aiCars.push({ type: 'ring', mesh, ringR: laneR, ringIndex: ri, angle: rng() * Math.PI * 2, dir, speed: 14 + rng() * 8, curSpeed: 0, yaw: 0, wheels: mesh.userData.wheels, y: CITY_GROUND_Y + 0.16, _hitCooldown: 0 });
    }
  });
  CITY_RADIAL_ANGLES.forEach((ang, ai) => {
    const n = 1 + (ai % 2);
    for (let i = 0; i < n; i++) {
      const dir = i === 0 ? 1 : -1;
      const mesh = createAICar(colors[Math.floor(rng() * colors.length)]);
      cityGroup.add(mesh);
      aiCars.push({ type: 'radial', mesh, radAngle: ang, laneOff: dir > 0 ? 3.4 : -3.4, radius: CITY_RADIAL_INNER + rng() * (CITY_RADIAL_OUTER - CITY_RADIAL_INNER), dir, speed: 12 + rng() * 7, curSpeed: 0, yaw: 0, wheels: mesh.userData.wheels, y: CITY_GROUND_Y + 0.16, _hitCooldown: 0 });
    }
  });
}
spawnAICars();

function updateAICars(dt) {
  const rg = ringGreenNow();
  const rdg = radialGreenNow();
  const stopLineGap = 14;
  for (let i = 0; i < aiCars.length; i++) {
    const c = aiCars[i];
    let targetSpeed = c.speed;
    if (c.type === 'ring') {
      let gap = Infinity;
      for (const ra of CITY_RADIAL_ANGLES) {
        let d;
        if (c.dir > 0) d = ((ra - c.angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        else d = ((c.angle - ra) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        gap = Math.min(gap, d);
      }
      const gapDist = gap * c.ringR;
      if (!rg && gapDist < stopLineGap) targetSpeed = Math.max(0, (gapDist - 2.5) * 1.6);
      if (gapDist < 2.5) targetSpeed = 0;
      c.curSpeed += (targetSpeed - c.curSpeed) * Math.min(1, dt * 2.2);
      const angular = (c.curSpeed / c.ringR) * c.dir;
      c.angle += angular * dt;
      const px = CITY_CX + Math.cos(c.angle) * c.ringR;
      const pz = CITY_CZ + Math.sin(c.angle) * c.ringR;
      c.mesh.position.set(px, c.y, pz);
      const fwdX = -Math.sin(c.angle) * c.dir;
      const fwdZ = Math.cos(c.angle) * c.dir;
      c.yaw = Math.atan2(-fwdZ, fwdX);
      c.mesh.rotation.y = c.yaw;
      const spin = c.curSpeed * 2.1;
      for (const w of c.wheels) w.rotation.z -= spin * dt;
    } else {
      let blockDist = Infinity;
      for (const ring of CITY_RING_ROADS) {
        const d = (ring.r - c.radius) * c.dir;
        if (d > 0 && d < 20) blockDist = Math.min(blockDist, d);
      }
      if (!rdg && blockDist < stopLineGap) targetSpeed = Math.max(0, (blockDist - 2.5) * 1.6);
      if (blockDist < 2.5) targetSpeed = 0;
      c.curSpeed += (targetSpeed - c.curSpeed) * Math.min(1, dt * 2.2);
      c.radius += c.curSpeed * c.dir * dt;
      if (c.radius > CITY_RADIAL_OUTER) c.radius = CITY_RADIAL_INNER + 1;
      if (c.radius < CITY_RADIAL_INNER) c.radius = CITY_RADIAL_OUTER - 1;
      const px = CITY_CX + Math.cos(c.radAngle) * c.radius - Math.sin(c.radAngle) * c.laneOff;
      const pz = CITY_CZ + Math.sin(c.radAngle) * c.radius + Math.cos(c.radAngle) * c.laneOff;
      c.mesh.position.set(px, c.y, pz);
      const fwdX = Math.cos(c.radAngle) * c.dir;
      const fwdZ = Math.sin(c.radAngle) * c.dir;
      c.yaw = Math.atan2(-fwdZ, fwdX);
      c.mesh.rotation.y = c.yaw;
      const spin = c.curSpeed * 2.1;
      for (const w of c.wheels) w.rotation.z -= spin * dt;
    }
  }
}

/* ============================================================
行人
============================================================ */
const pedestrians = [];

function createPedestrian(seed) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.07 + rng() * 0.03, 0.45, 0.42 + rng() * 0.22), roughness: 0.9, flatShading: true });
  const shirt = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(rng(), 0.55, 0.35 + rng() * 0.25), roughness: 0.92, flatShading: true });
  const pants = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.58 + rng() * 0.12, 0.30, 0.18 + rng() * 0.16), roughness: 0.95, flatShading: true });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.60, 0.26), shirt);
  torso.position.y = 1.10;
  torso.castShadow = true;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.24), skin);
  head.position.y = 1.56;
  head.castShadow = true;
  g.add(head);
  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.10, 0.26), new THREE.MeshStandardMaterial({ color: 0x22160e, roughness: 0.95, flatShading: true }));
  hair.position.y = 1.71;
  g.add(hair);
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.78, 0.18), pants);
  legL.position.set(-0.11, 0.39, 0);
  legL.castShadow = true;
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.78, 0.18), pants);
  legR.position.set(0.11, 0.39, 0);
  legR.castShadow = true;
  g.add(legR);
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.52, 0.13), shirt);
  armL.position.set(-0.27, 1.08, 0);
  armL.castShadow = true;
  g.add(armL);
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.52, 0.13), shirt);
  armR.position.set(0.27, 1.08, 0);
  armR.castShadow = true;
  g.add(armR);
  g.userData.legL = legL;
  g.userData.legR = legR;
  g.userData.armL = armL;
  g.userData.armR = armR;
  return g;
}

(function spawnPedestrians() {
  const rng = mulberry32(556677);
  const COUNT = isMobile ? 18 : 28;
  for (let i = 0; i < COUNT; i++) {
    const ringIdx = i % CITY_RING_ROADS.length;
    const ring = CITY_RING_ROADS[ringIdx];
    const side = rng() < 0.5 ? -1 : 1;
    const walkR = ring.r + side * (ring.w * 0.5 + 2.6);
    const ang = rng() * Math.PI * 2;
    const dir = rng() < 0.5 ? 1 : -1;
    const speed = 1.1 + rng() * 0.9;
    const mesh = createPedestrian(Math.floor(rng() * 1e9));
    cityGroup.add(mesh);
    pedestrians.push({ mesh, ringR: walkR, angle: ang, dir, speed, phase: rng() * Math.PI * 2, legL: mesh.userData.legL, legR: mesh.userData.legR, armL: mesh.userData.armL, armR: mesh.userData.armR });
  }
})();

function updatePedestrians(dt) {
  for (let i = 0; i < pedestrians.length; i++) {
    const p = pedestrians[i];
    const angular = (p.speed / p.ringR) * p.dir;
    p.angle += angular * dt;
    const px = CITY_CX + Math.cos(p.angle) * p.ringR;
    const pz = CITY_CZ + Math.sin(p.angle) * p.ringR;
    const walkY = cityIslandHeight(px, pz) + 0.16;
    const bob = Math.sin(elapsed * p.speed * 7 + p.phase) * 0.045;
    p.mesh.position.set(px, walkY + bob, pz);
    const fwdX = -Math.sin(p.angle) * p.dir;
    const fwdZ = Math.cos(p.angle) * p.dir;
    p.mesh.rotation.y = Math.atan2(-fwdZ, fwdX);
    const swing = Math.sin(elapsed * p.speed * 7 + p.phase) * 0.62;
    p.legL.rotation.x = swing;
    p.legR.rotation.x = -swing;
    p.armL.rotation.x = -swing * 0.75;
    p.armR.rotation.x = swing * 0.75;
  }
}

/* ============================================================
赛车
============================================================ */
const MAT = {
  paint: new THREE.MeshPhysicalMaterial({ color: 0xffc400, metalness: 0.55, roughness: 0.2, clearcoat: 1.0, clearcoatRoughness: 0.045, envMapIntensity: 1.7 }),
  paintDark: new THREE.MeshPhysicalMaterial({ color: 0x15171d, metalness: 0.7, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.08, envMapIntensity: 1.2 }),
  carbon: new THREE.MeshPhysicalMaterial({ color: 0x0e1014, metalness: 0.9, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.2, envMapIntensity: 1.3 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x050b14, metalness: 0.95, roughness: 0.055, clearcoat: 1.0, clearcoatRoughness: 0.02, transparent: true, opacity: 0.94, envMapIntensity: 2.6 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xe2e9f5, metalness: 1.0, roughness: 0.14, envMapIntensity: 1.6 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x0a0a0c, metalness: 0.04, roughness: 0.92 }),
  caliper: new THREE.MeshStandardMaterial({ color: 0xff3b1f, metalness: 0.55, roughness: 0.38, emissive: 0x2a0500, emissiveIntensity: 1 }),
  disc: new THREE.MeshStandardMaterial({ color: 0x5a6069, metalness: 1.0, roughness: 0.42 }),
  headlight: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0c0, emissiveIntensity: 5.0, metalness: 0.1, roughness: 0.15 }),
  taillight: new THREE.MeshStandardMaterial({ color: 0xff2233, emissive: 0xff0a1e, emissiveIntensity: 6.0, metalness: 0.1, roughness: 0.25 }),
};
const PAINT_ORIGINAL = new THREE.Color(0xffc400);
const PAINT_DAMAGED = new THREE.Color(0x504030);
const PAINT_BURNT = new THREE.Color(0x2a2018);

const carPivot = new THREE.Group();
scene.add(carPivot);
const carBody = new THREE.Group();
carPivot.add(carBody);

(function() {
  const shape = new THREE.Shape();
  shape.moveTo(-2.30, 0.16);
  shape.lineTo(1.55, 0.16);
  shape.lineTo(2.30, 0.22);
  shape.lineTo(2.40, 0.32);
  shape.lineTo(2.08, 0.46);
  shape.lineTo(1.28, 0.66);
  shape.lineTo(0.38, 0.86);
  shape.lineTo(-0.40, 1.00);
  shape.lineTo(-1.10, 1.06);
  shape.lineTo(-1.80, 1.04);
  shape.lineTo(-2.32, 0.94);
  shape.lineTo(-2.40, 0.56);
  shape.lineTo(-2.30, 0.16);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.5, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 5, curveSegments: 16, steps: 1 });
  geo.translate(0, 0, -0.75);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, MAT.paint);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  carBody.add(mesh);
})();

(function() {
  const shape = new THREE.Shape();
  shape.moveTo(-1.05, 0.90);
  shape.lineTo(0.86, 0.90);
  shape.lineTo(0.54, 1.34);
  shape.lineTo(-0.10, 1.48);
  shape.lineTo(-0.76, 1.38);
  shape.lineTo(-1.05, 0.90);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.86, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.09, bevelSegments: 5, curveSegments: 16, steps: 1 });
  geo.translate(0, 0, -0.43);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, MAT.glass);
  mesh.castShadow = true;
  carBody.add(mesh);
})();

(function() {
  const group = new THREE.Group();
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 1.78), MAT.carbon);
  wing.position.set(-2.44, 1.32, 0);
  wing.rotation.z = -0.07;
  wing.castShadow = true;
  group.add(wing);
  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 1.60), MAT.carbon);
  upper.position.set(-2.62, 1.44, 0);
  upper.rotation.z = -0.16;
  upper.castShadow = true;
  group.add(upper);
  [-1, 1].forEach((s) => {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.34, 0.05), MAT.carbon);
    plate.position.set(-2.50, 1.34, s * 0.885);
    plate.rotation.z = -0.07;
    plate.castShadow = true;
    group.add(plate);
    const accent = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.055, 0.055), MAT.paint);
    accent.position.set(-2.50, 1.48, s * 0.885);
    accent.rotation.z = -0.07;
    group.add(accent);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.11), MAT.carbon);
    strut.position.set(-2.42, 1.08, s * 0.46);
    strut.castShadow = true;
    group.add(strut);
  });
  carBody.add(group);
})();

(function() {
  const group = new THREE.Group();
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.055, 1.86), MAT.carbon);
  splitter.position.set(2.12, 0.115, 0);
  splitter.castShadow = true;
  group.add(splitter);
  const lipAccent = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.022, 0.10), MAT.paint);
  lipAccent.position.set(2.30, 0.148, 0);
  group.add(lipAccent);
  [-1, 1].forEach((s) => {
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.035, 0.34), MAT.carbon);
    canard.position.set(2.02, 0.33, s * 0.74);
    canard.rotation.z = -0.10;
    canard.castShadow = true;
    group.add(canard);
  });
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.20, 0.96), MAT.paintDark);
  grille.position.set(2.28, 0.33, 0);
  group.add(grille);
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.022, 0.90), MAT.chrome);
    bar.position.set(2.34, 0.27 + i * 0.045, 0);
    group.add(bar);
  }
  carBody.add(group);
})();

(function() {
  const group = new THREE.Group();
  [-1, 1].forEach((s) => {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.46), MAT.paintDark);
    housing.position.set(2.28, 0.43, s * 0.50);
    housing.rotation.z = -0.28;
    group.add(housing);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.085, 0.38), MAT.headlight);
    lamp.position.set(2.34, 0.44, s * 0.50);
    lamp.rotation.z = -0.28;
    group.add(lamp);
  });
  [-1, 1].forEach((s) => {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.10, 0.56), MAT.taillight);
    lamp.position.set(-2.44, 0.78, s * 0.40);
    group.add(lamp);
  });
  const center = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.42), MAT.taillight);
  center.position.set(-2.42, 1.00, 0);
  group.add(center);
  carBody.add(group);
})();

(function() {
  const group = new THREE.Group();
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.26, 1.56), MAT.carbon);
  diffuser.position.set(-2.30, 0.17, 0);
  diffuser.castShadow = true;
  group.add(diffuser);
  for (let i = -3; i <= 3; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.028), MAT.paintDark);
    fin.position.set(-2.34, 0.16, i * 0.22);
    group.add(fin);
  }
  [-1, 1].forEach((s) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.098, 0.32, 20), MAT.chrome);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(-2.48, 0.36, s * 0.36);
    pipe.castShadow = true;
    group.add(pipe);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.34, 16), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 }));
    inner.rotation.z = Math.PI / 2;
    inner.position.set(-2.50, 0.36, s * 0.36);
    group.add(inner);
  });
  carBody.add(group);
})();

(function() {
  const group = new THREE.Group();
  [-1, 1].forEach((s) => {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.10, 0.16), MAT.carbon);
    skirt.position.set(-0.10, 0.145, s * 0.84);
    skirt.castShadow = true;
    group.add(skirt);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.055, 0.045), MAT.paint);
    stripe.position.set(-0.30, 0.44, s * 0.885);
    stripe.rotation.z = 0.05;
    group.add(stripe);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.26, 0.10), MAT.paintDark);
    intake.position.set(-1.42, 0.66, s * 0.84);
    intake.rotation.z = 0.05;
    group.add(intake);
    for (let i = 0; i < 3; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.022, 0.05), MAT.chrome);
      slat.position.set(-1.42, 0.60 + i * 0.07, s * 0.90);
      slat.rotation.z = 0.05;
      group.add(slat);
    }
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.09), MAT.carbon);
    arm.position.set(0.70, 1.02, s * 0.70);
    group.add(arm);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.10, 0.22), MAT.paint);
    mirror.position.set(0.68, 1.07, s * 0.82);
    mirror.rotation.y = s * 0.18;
    mirror.castShadow = true;
    group.add(mirror);
  });
  carBody.add(group);
})();

(function() {
  const group = new THREE.Group();
  const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.15, 0.44), MAT.paintDark);
  scoop.position.set(-1.28, 1.15, 0);
  scoop.castShadow = true;
  group.add(scoop);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.36), new THREE.MeshStandardMaterial({ color: 0x030303, roughness: 1 }));
  mouth.position.set(-0.92, 1.16, 0);
  group.add(mouth);
  carBody.add(group);
})();

const boostFlames = [];
[-1, 1].forEach((s) => {
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.6, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x66ddff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  flame.position.set(-3.2, 0.36, s * 0.36);
  flame.rotation.z = Math.PI / 2;
  carBody.add(flame);
  boostFlames.push(flame);
});

const carFireLight = new THREE.PointLight(0xff7020, 0, 14, 2);
carFireLight.position.set(2.2, 1.05, 0);
carFireLight.visible = false;
carBody.add(carFireLight);

function createWheel(radius, width, isFront) {
  const group = new THREE.Group();
  const spinGroup = new THREE.Group();
  group.add(spinGroup);
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 44, 1, false);
  tireGeo.rotateX(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, MAT.rubber);
  tire.castShadow = true;
  tire.receiveShadow = true;
  spinGroup.add(tire);
  [-1, 1].forEach((s) => {
    const ringGeo = new THREE.TorusGeometry(radius * 0.79, radius * 0.10, 10, 44);
    const ring = new THREE.Mesh(ringGeo, MAT.rubber);
    ring.position.z = s * (width / 2 - 0.008);
    spinGroup.add(ring);
  });
  const rimRadius = radius * 0.66;
  const rimGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, width * 1.02, 32);
  rimGeo.rotateX(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, MAT.chrome);
  rim.castShadow = true;
  spinGroup.add(rim);
  const spokeCount = isFront ? 5 : 6;
  for (let i = 0; i < spokeCount; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.055, rimRadius * 1.92, width * 0.34), MAT.chrome);
    spoke.rotation.z = (i / spokeCount) * Math.PI * 2;
    spoke.position.z = width * 0.30;
    spinGroup.add(spoke);
    const spokeBack = spoke.clone();
    spokeBack.position.z = -width * 0.30;
    spinGroup.add(spokeBack);
  }
  const capGeo = new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, width * 1.12, 20);
  capGeo.rotateX(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, MAT.paint);
  spinGroup.add(cap);
  const discGeo = new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, 0.035, 28);
  discGeo.rotateX(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, MAT.disc);
  spinGroup.add(disc);
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.10, radius * 0.44, 0.10), MAT.caliper);
  caliper.position.set(-radius * 0.42, radius * 0.26, 0);
  group.add(caliper);
  if (isFront) group.rotation.y = 0.055;
  group.userData.spinGroup = spinGroup;
  group.userData.isFront = isFront;
  return group;
}

const FRONT_RADIUS = 0.375;
const REAR_RADIUS = 0.405;
const wheelDefs = [{ x: 1.46, z: 0.795, r: FRONT_RADIUS, w: 0.30, front: true }, { x: 1.46, z: -0.795, r: FRONT_RADIUS, w: 0.30, front: true }, { x: -1.52, z: 0.800, r: REAR_RADIUS, w: 0.35, front: false }, { x: -1.52, z: -0.800, r: REAR_RADIUS, w: 0.35, front: false }];
const wheels = [];
wheelDefs.forEach((def) => {
  const wheel = createWheel(def.r, def.w, def.front);
  wheel.position.set(def.x, def.r, def.z);
  carBody.add(wheel);
  wheels.push(wheel);
});

function createContactShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0.0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.36)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.9 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.6), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.012;
  return mesh;
}

const shadowGroup = new THREE.Group();
scene.add(shadowGroup);
const contactShadow = createContactShadow();
shadowGroup.add(contactShadow);

const dentMeshes = [];
const dentMat = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 0.95, metalness: 0.1, flatShading: true });
const dentSpots = [{ p: [2.25, 0.55, 0.55], s: 0.28 }, { p: [2.30, 0.40, -0.45], s: 0.32 }, { p: [1.95, 0.70, 0.35], s: 0.22 }, { p: [-2.10, 0.85, -0.30], s: 0.24 }, { p: [-1.60, 0.55, 0.55], s: 0.20 }];
dentSpots.forEach((d) => {
  const geo = new THREE.IcosahedronGeometry(d.s, 0);
  const ip = geo.attributes.position;
  for (let j = 0; j < ip.count; j++) {
    const f = 0.6 + Math.random() * 0.7;
    ip.setXYZ(j, ip.getX(j) * f, ip.getY(j) * f * 0.6, ip.getZ(j) * f);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, dentMat);
  m.position.set(d.p[0], d.p[1], d.p[2]);
  m.scale.setScalar(0.001);
  m.visible = false;
  carBody.add(m);
  dentMeshes.push(m);
});

const lowBeamLights = [];
[-1, 1].forEach((s) => {
  const light = new THREE.SpotLight(0xffe8b0, 0, 62, Math.PI / 5.2, 0.55, 2.0);
  light.position.set(2.30, 0.46, s * 0.52);
  light.target.position.set(18, -1.2, s * 0.52);
  light.castShadow = false;
  carBody.add(light);
  carBody.add(light.target);
  lowBeamLights.push(light);
});

const highBeamLights = [];
[-1, 1].forEach((s) => {
  const light = new THREE.SpotLight(0xfff8e8, 0, 140, Math.PI / 9, 0.38, 2.0);
  light.position.set(2.30, 0.46, s * 0.52);
  light.target.position.set(50, -4, s * 0.52);
  light.castShadow = false;
  carBody.add(light);
  carBody.add(light.target);
  highBeamLights.push(light);
});

const headFill = new THREE.PointLight(0xffe4b0, 0, 16, 2);
headFill.position.set(2.9, 0.5, 0);
carBody.add(headFill);

const beamGlows = [];
[-1, 1].forEach((s) => {
  const glow = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4.4, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe8b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  glow.position.set(4.4, 0.46, s * 0.52);
  glow.rotation.z = -Math.PI / 2;
  carBody.add(glow);
  beamGlows.push(glow);
});

const turnSignalMeshes = { left: [], right: [] };
function createTurnSignal(x, y, z, side) {
  const geo = new THREE.BoxGeometry(0.075, 0.10, 0.16);
  const mat = new THREE.MeshStandardMaterial({ color: 0xff8a20, emissive: 0xff7000, emissiveIntensity: 0, roughness: 0.4, metalness: 0.2 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.visible = false;
  carBody.add(mesh);
  turnSignalMeshes[side].push(mesh);
}
createTurnSignal(2.36, 0.36, 0.66, 'left');
createTurnSignal(2.36, 0.36, -0.66, 'right');
createTurnSignal(-2.46, 0.72, 0.52, 'left');
createTurnSignal(-2.46, 0.72, -0.52, 'right');

const axeGroup = new THREE.Group();
const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.15, 8), new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.85, flatShading: true }));
axeHandle.position.y = 0.55;
axeGroup.add(axeHandle);
const axeHeadShape = new THREE.Shape();
axeHeadShape.moveTo(0, 0);
axeHeadShape.lineTo(0.32, 0.10);
axeHeadShape.lineTo(0.38, 0.32);
axeHeadShape.lineTo(0.28, 0.48);
axeHeadShape.lineTo(0.06, 0.42);
axeHeadShape.lineTo(0, 0.30);
axeHeadShape.closePath();
const axeHeadGeo = new THREE.ExtrudeGeometry(axeHeadShape, { depth: 0.08, bevelEnabled: false });
axeHeadGeo.translate(-0.04, 1.06, -0.04);
const axeHead = new THREE.Mesh(axeHeadGeo, new THREE.MeshStandardMaterial({ color: 0xb8c0c8, metalness: 0.92, roughness: 0.22, flatShading: true }));
axeGroup.add(axeHead);
const axeEdgeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.42, 0.06), new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.6 }));
axeEdgeGlow.position.set(0.36, 1.28, 0);
axeGroup.add(axeEdgeGlow);
axeGroup.position.set(0.2, 1.15, 0.85);
axeGroup.rotation.set(0, -0.35, -0.6);
axeGroup.visible = false;
carBody.add(axeGroup);

let axeSwingTime = 0;
const AXE_SWING_DURATION = 0.55;
let axeHasHit = false;
let chopCount = 0;

/* ============================================================
车辆状态
============================================================ */
const CAR = {
  pos: new THREE.Vector3(0, 0, 90),
  yaw: Math.PI,
  speed: 0,
  maxSpeed: 42,
  boostSpeed: 70,
  maxReverse: 12,
  accel: 26,
  brakeDecel: 40,
  drag: 5.5,
  steerAngle: 0,
  steerInput: 0,
  damage: 0,
  stuck: false,
  jumpTimer: 0,
  boostFuel: 1.0,
  boosting: false,
  boostTimeLeft: 0,
  railHitCooldown: 0,
  wobble: 0,
  launched: false,
  launchT: 0,
  launchVel: new THREE.Vector3(),
  launchGravity: 26,
  spinX: 0,
  spinY: 0,
  spinZ: 0,
  crashed: false,
  crashTimer: 0,
  blastCount: 0,
  onFire: false,
  fireT: 0,
  fireAccum: 0,
};
const BOOST_MAX_TIME = 8.0;
const BOOST_RECHARGE = 0.20;
CAR.pos.y = islandHeight(CAR.pos.x, CAR.pos.z);
carPivot.position.copy(CAR.pos);
carPivot.rotation.y = CAR.yaw;
const CAR_RADIUS = 1.6;
let cameraShake = 0;

/* ============================================================
宝藏
============================================================ */
const TREASURES = [
  { id: 0, name: '沙滩宝箱', pos: new THREE.Vector3(-128, 0, 30), found: false },
  { id: 1, name: '古树金币', pos: new THREE.Vector3(-45, 0, -98), found: false },
  { id: 2, name: '山顶秘宝', pos: new THREE.Vector3(MTN_CX, 0, MTN_CZ), found: false },
  { id: 3, name: '礁石之藏', pos: new THREE.Vector3(112, 0, 74), found: false },
  { id: 4, name: '营地遗物', pos: new THREE.Vector3(46, 0, 108), found: false }
];
for (const t of TREASURES) t.pos.y = islandHeight(t.pos.x, t.pos.z);

const woodMat2 = new THREE.MeshStandardMaterial({ color: 0x8a5a28, roughness: 0.75, metalness: 0.05, flatShading: true });
const woodMatDark = new THREE.MeshStandardMaterial({ color: 0x5a3a18, roughness: 0.85, metalness: 0.05, flatShading: true });
const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a840, roughness: 0.32, metalness: 0.9, emissive: 0x402000, emissiveIntensity: 0.35 });

function createTreasureChest() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.6, 0.68), woodMat2);
  box.position.y = 0.30;
  g.add(box);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 0.72), woodMatDark);
  base.position.y = 0.04;
  g.add(base);
  const lid = new THREE.Group();
  const lidBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.68), woodMat2);
  lidBody.position.y = 0.11;
  lid.add(lidBody);
  const lidTop = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.58), woodMat2);
  lidTop.position.y = 0.26;
  lid.add(lidTop);
  lid.position.y = 0.60;
  g.add(lid);
  const band1 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.70), goldMat);
  band1.position.set(-0.34, 0.30, 0);
  g.add(band1);
  const band2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.70), goldMat);
  band2.position.set(0.34, 0.30, 0);
  g.add(band2);
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.20, 0.08), goldMat);
  lock.position.set(0, 0.42, 0.36);
  g.add(lock);
  g.userData.lid = lid;
  return g;
}

const chests = [];
for (const t of TREASURES) {
  const chest = createTreasureChest();
  chest.position.copy(t.pos);
  chest.scale.setScalar(0.001);
  chest.visible = false;
  scene.add(chest);
  chests.push({ data: t, mesh: chest, revealed: false, liftT: 0 });
}

/* ============================================================
砍树人
============================================================ */
const CHOPPER_COUNT = 28;
const choppers = [];

function createChopper(seed) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.06 + rng() * 0.04, 0.45, 0.40 + rng() * 0.22), roughness: 0.88, flatShading: true });
  const shirtMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(rng(), 0.42 + rng() * 0.25, 0.30 + rng() * 0.22), roughness: 0.92, flatShading: true });
  const pantMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.55 + rng() * 0.12, 0.25, 0.20 + rng() * 0.14), roughness: 0.95, flatShading: true });
  const hatMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.08 + rng() * 0.04, 0.65, 0.32 + rng() * 0.18), roughness: 0.8, flatShading: true });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.95, flatShading: true });
  const woodMat3 = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.9, flatShading: true });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xc0c8d0, metalness: 0.9, roughness: 0.25, flatShading: true });
  [-1, 1].forEach((s) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.66, 0.17), pantMat);
    leg.position.set(s * 0.12, 0.33, 0);
    g.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.25), bootMat);
    boot.position.set(s * 0.12, 0.06, 0.03);
    g.add(boot);
  });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.28), shirtMat);
  torso.position.y = 0.96;
  torso.castShadow = true;
  g.add(torso);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.09, 0.30), new THREE.MeshStandardMaterial({ color: 0x3a2a18, roughness: 0.9, flatShading: true }));
  belt.position.y = 0.68;
  g.add(belt);
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.10, 0.13), skinMat);
  neck.position.y = 1.32;
  g.add(neck);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.28, 0.25), skinMat);
  head.position.y = 1.50;
  g.add(head);
  const hatDome = new THREE.Mesh(new THREE.SphereGeometry(0.175, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), hatMat);
  hatDome.position.y = 1.56;
  g.add(hatDome);
  const hatBrim = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.035, 0.30), hatMat);
  hatBrim.position.set(0, 1.575, 0.03);
  g.add(hatBrim);
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), shirtMat);
  armL.position.set(-0.30, 0.98, 0);
  g.add(armL);
  const armR = new THREE.Group();
  armR.position.set(0.30, 1.24, 0);
  const armRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.12), shirtMat);
  armRMesh.position.y = -0.26;
  armR.add(armRMesh);
  const handR = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.13), skinMat);
  handR.position.y = -0.55;
  armR.add(handR);
  const axe = new THREE.Group();
  axe.position.y = -0.55;
  const axeHandleC = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.70, 6), woodMat3);
  axeHandleC.position.y = -0.20;
  axe.add(axeHandleC);
  const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 0.20), steelMat);
  axeBlade.position.set(0, -0.46, 0.10);
  axe.add(axeBlade);
  axe.rotation.x = 0.22;
  armR.add(axe);
  g.add(armR);
  g.userData.armR = armR;
  g.userData.phase = rng();
  g.userData.speed = 0.85 + rng() * 0.5;
  return g;
}

function scatterChoppers() {
  const rng = mulberry32(31337);
  const avail = trees.filter(t => !t.broken && !t.rural && islandHeight(t.x, t.z) > 2.2);
  for (let i = avail.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = avail[i];
    avail[i] = avail[j];
    avail[j] = tmp;
  }
  let placed = 0;
  for (let i = 0; i < avail.length && placed < CHOPPER_COUNT; i++) {
    const tree = avail[i];
    const ang = rng() * Math.PI * 2;
    const dist = 1.45 + rng() * 0.55;
    const px = tree.x + Math.cos(ang) * dist;
    const pz = tree.z + Math.sin(ang) * dist;
    const py = islandHeight(px, pz);
    if (py < 1.2) continue;
    const man = createChopper(Math.floor(rng() * 1e9));
    man.position.set(px, py, pz);
    man.rotation.y = Math.atan2(tree.x - px, tree.z - pz);
    scene.add(man);
    choppers.push({ group: man, tree, baseY: py, armR: man.userData.armR, phase: man.userData.phase, speed: man.userData.speed, bob: rng() * Math.PI * 2 });
    placed++;
  }
}

function updateChoppers(dt) {
  for (let i = 0; i < choppers.length; i++) {
    const c = choppers[i];
    if (!c.tree.broken) {
      const p = (elapsed * c.speed * 0.78 + c.phase) % 1;
      let a;
      if (p < 0.45) a = lerp(-0.8, 1.95, smoothstep(0, 1, p / 0.45));
      else if (p < 0.62) a = lerp(1.95, -0.8, smoothstep(0, 1, (p - 0.45) / 0.17));
      else a = -0.8 + Math.sin(((p - 0.62) / 0.38) * Math.PI) * 0.18;
      c.armR.rotation.x = a;
      c.group.position.y = c.baseY + Math.sin(elapsed * 4.2 + c.bob) * 0.022;
    } else {
      c.armR.rotation.x += (0.25 - c.armR.rotation.x) * Math.min(1, dt * 3.5);
      c.group.position.y = c.baseY;
    }
  }
}

/* ============================================================
警车
============================================================ */
const policeCars = [];
const POLICE_DISENGAGE_DIST = 85;
const POLICE_DISENGAGE_TIME = 2.0;
const POLICE_MIN_SEP = 6.0;

function createPoliceCar(bodyColor) {
  const paint = bodyColor !== undefined ? bodyColor : 0xf2f5fa;
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const whiteMat = new THREE.MeshPhysicalMaterial({ color: paint, metalness: 0.45, roughness: 0.26, clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.5 });
  const blackMat = new THREE.MeshPhysicalMaterial({ color: 0x101216, metalness: 0.65, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.15, envMapIntensity: 1.2 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x060d16, metalness: 0.95, roughness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.02, transparent: true, opacity: 0.93, envMapIntensity: 2.4 });
  const lower = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.72, 1.90), whiteMat);
  lower.position.y = 0.78;
  lower.castShadow = true;
  lower.receiveShadow = true;
  body.add(lower);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.50, 1.80), whiteMat);
  nose.position.set(2.18, 0.72, 0);
  nose.castShadow = true;
  body.add(nose);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 1.84), whiteMat);
  hood.position.set(1.45, 1.16, 0);
  hood.castShadow = true;
  body.add(hood);
  const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 1.84), whiteMat);
  trunk.position.set(-1.62, 1.16, 0);
  trunk.castShadow = true;
  body.add(trunk);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.72, 1.72), glassMat);
  cabin.position.set(-0.12, 1.54, 0);
  cabin.castShadow = true;
  body.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.10, 1.80), whiteMat);
  roof.position.set(-0.12, 1.94, 0);
  roof.castShadow = true;
  body.add(roof);
  [-1, 1].forEach((s) => {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.42, 0.05), blackMat);
    panel.position.set(-0.10, 0.88, s * 0.96);
    body.add(panel);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 0.06), whiteMat);
    strip.position.set(-0.10, 1.13, s * 0.965);
    body.add(strip);
  });
  const bullbar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 1.98), blackMat);
  bullbar.position.set(2.44, 0.62, 0);
  bullbar.castShadow = true;
  body.add(bullbar);
  [-1, 1].forEach((s) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.12), blackMat);
    bar.position.set(2.48, 0.76, s * 0.62);
    bar.castShadow = true;
    body.add(bar);
  });
  [-1, 1].forEach((s) => {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.16, 0.42), new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff0c8, emissiveIntensity: 4.5, roughness: 0.2 }));
    lamp.position.set(2.44, 0.88, s * 0.60);
    body.add(lamp);
  });
  [-1, 1].forEach((s) => {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.44), new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff0a10, emissiveIntensity: 5.0, roughness: 0.3 }));
    lamp.position.set(-2.16, 1.04, s * 0.55);
    body.add(lamp);
  });
  const barGroup = new THREE.Group();
  barGroup.position.set(-0.12, 2.04, 0);
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.10, 1.40), blackMat);
  barGroup.add(barBase);
  const redMat = new THREE.MeshStandardMaterial({ color: 0xff1830, emissive: 0xff0a20, emissiveIntensity: 1.5, roughness: 0.3 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x2060ff, emissive: 0x1040ff, emissiveIntensity: 1.5, roughness: 0.3 });
  const redLamp = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.20, 0.56), redMat);
  redLamp.position.z = -0.36;
  barGroup.add(redLamp);
  const blueLamp = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.20, 0.56), blueMat);
  blueLamp.position.z = 0.36;
  barGroup.add(blueLamp);
  body.add(barGroup);
  const wheelsArr = [];
  [[1.45, 0.98], [1.45, -0.98], [-1.45, 0.98], [-1.45, -0.98]].forEach((wp) => {
    const wg = new THREE.Group();
    wg.position.set(wp[0], 0.42, wp[1]);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.32, 22), MAT.rubber);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    wg.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.34, 16), MAT.chrome);
    rim.rotation.x = Math.PI / 2;
    wg.add(rim);
    body.add(wg);
    wheelsArr.push(wg);
  });
  g.userData.body = body;
  g.userData.wheels = wheelsArr;
  g.userData.redMat = redMat;
  g.userData.blueMat = blueMat;
  return g;
}

function spawnPolice() {
  const spots = [{ x: -42, z: 66, patrolR: 15 }, { x: 34, z: 62, patrolR: 15 }, { x: CITY_CX + 130, z: CITY_CZ - 60, patrolR: 26 }, { x: CITY_CX - 130, z: CITY_CZ + 60, patrolR: 26 }];
  spots.forEach((s, i) => {
    const mesh = createPoliceCar();
    const y = islandHeight(s.x, s.z);
    const pc = { mesh, pos: new THREE.Vector3(s.x, y, s.z), homeX: s.x, homeZ: s.z, patrolR: s.patrolR, yaw: Math.PI * (i === 0 ? 0.35 : 1.25), speed: 0, state: 'idle', hitCooldown: 0, flashPhase: i * 1.9, ang: i * Math.PI * 0.5, body: mesh.userData.body, wheels: mesh.userData.wheels, redMat: mesh.userData.redMat, blueMat: mesh.userData.blueMat, damage: 0, stun: 0, escapeTimer: 0, isRural: false, isGreen: false, launched: false, crashed: false, launchT: 0, crashTimer: 0, launchVel: new THREE.Vector3(), launchGravity: 26, spinX: 0, spinY: 0, spinZ: 0, towerRide: null, towerAng: 0 };
    mesh.position.copy(pc.pos);
    mesh.rotation.y = pc.yaw;
    scene.add(mesh);
    policeCars.push(pc);
  });
}

const uiPolice = document.getElementById('uiPolice');
const uiFire = document.getElementById('uiFire');
uiFireEl = uiFire;

function launchPolice(pc) {
  if (pc.launched || pc.crashed) return;
  pc.launched = true;
  pc.launchT = 0;
  pc.crashed = false;
  pc.towerRide = null;
  pc.state = 'idle';
  pc.escapeTimer = 0;
  const tx = RURAL_CX - pc.pos.x;
  const tz = RURAL_CZ - pc.pos.z;
  const tl = Math.max(1, Math.hypot(tx, tz));
  const T = 5.0;
  const g = 26;
  const hSpeed = tl / T;
  pc.launchGravity = g;
  pc.launchVel.set((tx / tl) * hSpeed, 0.5 * g * T, (tz / tl) * hSpeed);
  pc.spinX = (Math.random() - 0.5) * 11;
  pc.spinY = (Math.random() - 0.5) * 9;
  pc.spinZ = (Math.random() - 0.5) * 11;
  pc.damage = 1;
  emitSparkles(pc.pos.x, pc.pos.y + 1, pc.pos.z);
  emitParticles(pc.pos.x, pc.pos.y + 1, pc.pos.z, 30, 1.0, 0.6, 0.2, 1.8);
}

function updatePolice(dt) {
  let anyChasing = false;
  for (let i = 0; i < policeCars.length; i++) {
    const pc = policeCars[i];
    if (pc.launched) {
      pc.launchT += dt;
      pc.launchVel.y -= pc.launchGravity * dt;
      pc.pos.x += pc.launchVel.x * dt;
      pc.pos.y += pc.launchVel.y * dt;
      pc.pos.z += pc.launchVel.z * dt;
      pc.body.rotation.x += pc.spinX * dt;
      pc.body.rotation.y += pc.spinY * dt;
      pc.body.rotation.z += pc.spinZ * dt;
      pc.mesh.position.copy(pc.pos);
      pc.mesh.rotation.y = pc.yaw;
      if (Math.random() < 0.55) emitParticles(pc.pos.x, pc.pos.y, pc.pos.z, 2, 0.85, 0.45, 0.15, 0.5);
      const gy = Math.max(islandHeight(pc.pos.x, pc.pos.z), 0.2);
      if ((pc.pos.y <= gy && pc.launchT > 0.7) || pc.launchT > 9) {
        pc.pos.y = gy;
        pc.launched = false;
        pc.crashed = true;
        pc.crashTimer = 7.0;
        pc.speed = 0;
        pc.state = 'idle';
        pc.escapeTimer = 0;
        pc.mesh.position.copy(pc.pos);
        spawnExplosion(pc.pos.x, pc.pos.y + 1.2, pc.pos.z, 11, 0);
        igniteAround(pc.pos.x, pc.pos.y + 1.2, pc.pos.z, 12);
        emitParticles(pc.pos.x, pc.pos.y + 0.6, pc.pos.z, 46, 0.5, 0.5, 0.5, 1.7);
        emitParticles(pc.pos.x, pc.pos.y + 0.6, pc.pos.z, 22, 1.0, 0.6, 0.2, 1.3);
        cameraShake = Math.min(1.6, cameraShake + 0.55);
      }
      continue;
    }
    if (pc.crashed) {
      pc.crashTimer -= dt;
      pc.body.scale.set(1.38, 0.22, 1.48);
      pc.body.rotation.z = 0.30;
      pc.body.rotation.x = 0.12;
      pc.body.position.y = -0.12;
      pc.mesh.position.copy(pc.pos);
      pc.redMat.emissiveIntensity = 0.5;
      pc.blueMat.emissiveIntensity = 0.5;
      if (pc.crashTimer <= 0) {
        pc.crashed = false;
        pc.damage = 0;
        pc.stun = 0;
        pc.body.scale.set(1, 1, 1);
        pc.body.rotation.set(0, 0, 0);
        pc.body.position.y = 0;
        pc.pos.set(pc.homeX, Math.max(islandHeight(pc.homeX, pc.homeZ), 0.5), pc.homeZ);
        pc.mesh.position.copy(pc.pos);
        pc.ang = Math.random() * Math.PI * 2;
      }
      continue;
    }
    const dx = CAR.pos.x - pc.pos.x;
    const dz = CAR.pos.z - pc.pos.z;
    const dist = Math.max(0.001, Math.hypot(dx, dz));
    pc.hitCooldown = Math.max(0, pc.hitCooldown - dt);
    if (pc.stun > 0) {
      pc.stun -= dt;
      pc.speed = Math.max(0, pc.speed - 48 * dt);
    } else if (pc.damage > 0) pc.damage = Math.max(0, pc.damage - dt * 0.38);
    if (pc.state === 'chase' && pc.stun <= 0) {
      if (dist > POLICE_DISENGAGE_DIST) {
        pc.escapeTimer += dt;
        if (pc.escapeTimer > POLICE_DISENGAGE_TIME) { pc.state = 'idle'; pc.escapeTimer = 0; }
      } else pc.escapeTimer = 0;
    } else if (pc.state !== 'chase') pc.escapeTimer = 0;
    let towerTarget = pc.towerRide;
    if (!towerTarget && pc.state === 'chase' && pc.stun <= 0 && pc.pos.y < CAR.pos.y - 5) {
      for (let ti = 0; ti < cityTowers.length; ti++) {
        const tw = cityTowers[ti];
        const hx = pc.pos.x - tw.x, hz = pc.pos.z - tw.z;
        const hd = Math.hypot(hx, hz);
        if (hd > tw.ro + 26) continue;
        const cdx = CAR.pos.x - tw.x, cdz = CAR.pos.z - tw.z;
        const cd = Math.hypot(cdx, cdz);
        if (cd > tw.ro + 8) continue;
        if (CAR.pos.y < tw.baseY + 3) continue;
        if (pc.pos.y > tw.roofY - 4) continue;
        towerTarget = tw;
        break;
      }
    }
    if (towerTarget) {
      const tw = towerTarget;
      const hd = Math.hypot(pc.pos.x - tw.x, pc.pos.z - tw.z);
      if (!pc.towerRide || pc.towerRide !== tw) {
        if (hd > tw.ro + 10) towerTarget = null;
        else { pc.towerRide = tw; pc.towerAng = 0; const midR0 = (tw.ri + tw.ro) * 0.5; pc.pos.set(tw.x + midR0, tw.baseY + 0.4, tw.z); }
      }
    }
    if (pc.towerRide) {
      const tw = pc.towerRide;
      const midR = (tw.ri + tw.ro) * 0.5;
      pc.speed += (32 - pc.speed) * Math.min(1, dt * 3.2);
      pc.towerAng += (pc.speed / midR) * dt;
      if (pc.towerAng >= tw.totalAngle) {
        pc.towerRide = null;
        pc.pos.set(tw.x + tw.roofR * 0.45, tw.roofY, tw.z);
        pc.yaw = Math.atan2(-(CAR.pos.z - pc.pos.z), (CAR.pos.x - pc.pos.x));
      } else {
        pc.pos.x = tw.x + Math.cos(pc.towerAng) * midR;
        pc.pos.z = tw.z + Math.sin(pc.towerAng) * midR;
        pc.pos.y = tw.baseY + (pc.towerAng / (Math.PI * 2)) * tw.risePerTurn;
        const fxT = -Math.sin(pc.towerAng);
        const fzT = Math.cos(pc.towerAng);
        pc.yaw = Math.atan2(-fzT, fxT);
      }
      pc.mesh.position.copy(pc.pos);
      pc.mesh.rotation.y = pc.yaw;
      const spinT = pc.speed * 2.0;
      for (let w = 0; w < pc.wheels.length; w++) pc.wheels[w].rotation.z -= spinT * dt;
      const chasingT = pc.state === 'chase';
      const blinkT = Math.sin((elapsed + pc.flashPhase) * (chasingT ? 22 : 7)) > 0;
      pc.redMat.emissiveIntensity = chasingT ? (blinkT ? 14 : 0.6) : (blinkT ? 3.2 : 0.6);
      pc.blueMat.emissiveIntensity = chasingT ? (blinkT ? 0.6 : 14) : (blinkT ? 0.6 : 3.2);
      anyChasing = anyChasing || chasingT;
      continue;
    }
    let targetSpeed = 0;
    let desiredYaw = pc.yaw;
    const speedMul = pc.isGreen ? 1.85 : 1.0;
    if (pc.stun > 0) { targetSpeed = 0; desiredYaw = pc.yaw; }
    else if (pc.state === 'chase') {
      anyChasing = true;
      desiredYaw = Math.atan2(-dz, dx);
      if (dist > 45) targetSpeed = 36 * speedMul;
      else if (dist > 25) targetSpeed = 32 * speedMul;
      else if (dist > 14) targetSpeed = 27 * speedMul;
      else if (dist > 8) targetSpeed = 21 * speedMul;
      else if (dist > 5) targetSpeed = 14 * speedMul;
      else targetSpeed = 8 * speedMul;
    } else {
      const pr = pc.patrolR || 15;
      pc.ang += dt * ((pc.isGreen ? 12 : 7.5) / pr);
      const tx = pc.homeX + Math.cos(pc.ang) * pr;
      const tz = pc.homeZ + Math.sin(pc.ang) * pr;
      desiredYaw = Math.atan2(-(tz - pc.pos.z), (tx - pc.pos.x));
      targetSpeed = pc.isRural ? (pc.isGreen ? 9 : 6.0) : 7.5;
    }
    let diff = desiredYaw - pc.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turnRate = clamp(pc.speed / 3.5, 0.4, 1.15) * (pc.isGreen ? 3.6 : 2.8);
    pc.yaw += clamp(diff, -turnRate * dt, turnRate * dt);
    const accel = pc.isGreen ? 42 : 22;
    const decel = pc.isGreen ? 40 : 26;
    if (targetSpeed > pc.speed) pc.speed = Math.min(targetSpeed, pc.speed + accel * dt);
    else pc.speed = Math.max(targetSpeed, pc.speed - decel * dt);
    const fx = Math.cos(pc.yaw), fz = -Math.sin(pc.yaw);
    pc.pos.x += fx * pc.speed * dt;
    pc.pos.z += fz * pc.speed * dt;
    pc.pos.x = clamp(pc.pos.x, -830, 1300);
    pc.pos.z = clamp(pc.pos.z, -290, 290);
    let gh = Math.max(islandHeight(pc.pos.x, pc.pos.z), -0.3);
    const pbh = bridgeHeightAt(pc.pos.x, pc.pos.z);
    if (pbh > -Infinity && pc.pos.y > pbh - 1.3) gh = Math.max(gh, pbh);
    const prh = roadHeightAt(pc.pos.x, pc.pos.z);
    if (prh > -Infinity && pc.pos.y > prh - 1.4) gh = Math.max(gh, prh);
    for (let ti = 0; ti < cityTowers.length; ti++) {
      const th = towerHeightAt(cityTowers[ti], pc.pos.x, pc.pos.z, pc.pos.y);
      if (th > -Infinity && th > gh) gh = th;
    }
    const yLerp = Math.min(1, dt * (Math.abs(gh - pc.pos.y) > 3 ? 22 : 12));
    pc.pos.y += (gh - pc.pos.y) * yLerp;
    const look = 2.2;
    const fh = islandHeight(pc.pos.x + fx * look, pc.pos.z + fz * look);
    const bh = islandHeight(pc.pos.x - fx * look, pc.pos.z - fz * look);
    const slopeRot = Math.atan2(fh - bh, look * 2) * 0.7;
    const crush = pc.damage;
    pc.body.scale.set(1 + crush * 0.10, 1 - crush * 0.42, 1 + crush * 0.16);
    pc.body.position.y = 0.42 * 0.42 * crush;
    pc.body.rotation.z = slopeRot + Math.sin(elapsed * 26 + i * 1.7) * crush * 0.05;
    pc.body.rotation.x = clamp(diff, -0.5, 0.5) * clamp(Math.abs(pc.speed) / 30, 0, 1) * 0.35;
    pc.mesh.position.copy(pc.pos);
    pc.mesh.rotation.y = pc.yaw;
    const spin = pc.speed * 2.0;
    for (let w = 0; w < pc.wheels.length; w++) pc.wheels[w].rotation.z -= spin * dt;
    const chasing = pc.state === 'chase' && pc.stun <= 0;
    const blink = Math.sin((elapsed + pc.flashPhase) * (chasing ? 22 : 7)) > 0;
    pc.redMat.emissiveIntensity = chasing ? (blink ? 14 : 0.6) : (blink ? 3.2 : 0.6);
    pc.blueMat.emissiveIntensity = chasing ? (blink ? 0.6 : 14) : (blink ? 0.6 : 3.2);
    for (let t = 0; t < trees.length; t++) {
      const tree = trees[t];
      if (tree.broken) continue;
      const tdx = pc.pos.x - tree.x;
      const tdz = pc.pos.z - tree.z;
      const td = Math.hypot(tdx, tdz);
      if (td < tree.r + 1.7) {
        const dir = new THREE.Vector3(-tdx, 0, -tdz).normalize();
        breakTree(tree, dir, Math.abs(pc.speed));
        pc.speed *= 0.72;
        emitSparkles(pc.pos.x, pc.pos.y + 0.7, pc.pos.z);
      }
    }
    const collideDist = 3.3;
    const heightClose = Math.abs(pc.pos.y - CAR.pos.y) < 4.5;
    if (dist < collideDist && pc.stun <= 0 && heightClose) {
      const nx = dx / dist, nz = dz / dist;
      const push = (collideDist - dist);
      CAR.pos.x += nx * push * 0.75;
      CAR.pos.z += nz * push * 0.75;
      pc.pos.x -= nx * push * 0.45;
      pc.pos.z -= nz * push * 0.45;
      const impact = Math.abs(pc.speed) * 0.5 + Math.abs(CAR.speed) * 0.8;
      CAR.speed *= 0.70;
      pc.speed *= 0.40;
      if (pc.hitCooldown <= 0) {
        pc.hitCooldown = 0.42;
        if (pc.state !== 'chase') {
          pc.state = 'chase';
          pc.escapeTimer = 0;
          for (let k = 0; k < policeCars.length; k++) {
            if (policeCars[k].launched || policeCars[k].crashed) continue;
            policeCars[k].state = 'chase';
            policeCars[k].stun = 0;
            policeCars[k].escapeTimer = 0;
          }
        }
        const dmg = clamp(impact * 0.0012, 0.005, 0.026);
        applyDamage(dmg);
        cameraShake = Math.min(1.2, cameraShake + 0.40 + dmg * 4.5);
        pc.damage = clamp(pc.damage + impact * 0.0016 + 0.028, 0, 1);
        pc.stun = 1.1 + pc.damage * 2.2;
        pc.yaw += (Math.random() - 0.5) * 0.6;
        emitSparkles((CAR.pos.x + pc.pos.x) * 0.5, Math.max(CAR.pos.y, pc.pos.y) + 0.9, (CAR.pos.z + pc.pos.z) * 0.5);
      }
    }
  }
  for (let a = 0; a < policeCars.length; a++) {
    for (let b = a + 1; b < policeCars.length; b++) {
      const A = policeCars[a], B = policeCars[b];
      if (A.launched || B.launched || A.crashed || B.crashed) continue;
      const ddx = B.pos.x - A.pos.x, ddz = B.pos.z - A.pos.z;
      let dd = Math.hypot(ddx, ddz);
      if (dd < 0.001) { A.pos.x -= 1.5; B.pos.x += 1.5; continue; }
      if (dd < POLICE_MIN_SEP) {
        const nx = ddx / dd, nz = ddz / dd;
        const push = (POLICE_MIN_SEP - dd) * 0.55;
        A.pos.x -= nx * push;
        A.pos.z -= nz * push;
        B.pos.x += nx * push;
        B.pos.z += nz * push;
        A.mesh.position.copy(A.pos);
        B.mesh.position.copy(B.pos);
      }
    }
  }
  if (uiPolice) {
    uiPolice.textContent = anyChasing ? '追缉中!' : '巡逻中';
    uiPolice.style.color = anyChasing ? '#ff5a5a' : '#7fb8ff';
  }
}

/* ============================================================
农村岛
============================================================ */
const ruralGroup = new THREE.Group();
scene.add(ruralGroup);
const FARM_SOIL = new THREE.MeshStandardMaterial({ color: 0x6a4a2e, roughness: 1.0, flatShading: true });
const FARM_SOIL_DARK = new THREE.MeshStandardMaterial({ color: 0x513a22, roughness: 1.0, flatShading: true });
const FARM_WOOD = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.95, flatShading: true });
const FARM_WALL = new THREE.MeshStandardMaterial({ color: 0xb0a084, roughness: 0.97, flatShading: true });
const FARM_ROOF = new THREE.MeshStandardMaterial({ color: 0x6a4030, roughness: 0.95, flatShading: true });
const FARM_ROOF2 = new THREE.MeshStandardMaterial({ color: 0x7d5a38, roughness: 0.95, flatShading: true });
const FARM_DARK = new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 1.0 });

const RURAL_FIELDS = [];
const crops = [];
const vegGeoShared = new THREE.IcosahedronGeometry(0.34, 0);

function createField(cx, cz, w, d, rotY, seed) {
  const rng = mulberry32(seed);
  const baseY = ruralIslandHeight(cx, cz);
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  const soil = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), FARM_SOIL);
  soil.position.y = -0.15;
  soil.receiveShadow = true;
  soil.castShadow = false;
  g.add(soil);
  const rows = Math.max(3, Math.floor(d / 2.4));
  for (let i = 0; i < rows; i++) {
    const zz = -d / 2 + (i + 0.5) * (d / rows);
    const f = new THREE.Mesh(new THREE.BoxGeometry(w - 1.0, 0.22, 0.55), FARM_SOIL_DARK);
    f.position.set(0, 0.32, zz);
    f.receiveShadow = true;
    g.add(f);
  }
  const cols = Math.max(2, Math.floor(w / 2.0));
  const vegColors = [0x3f8a2e, 0x4fa035, 0x357a26, 0x5cb03e, 0x2f6b20];
  const cosR = Math.cos(rotY), sinR = Math.sin(rotY);
  for (let r = 0; r < rows; r++) {
    const zz = -d / 2 + (r + 0.5) * (d / rows);
    for (let c = 0; c < cols; c++) {
      if (rng() < 0.12) continue;
      const xx = -w / 2 + (c + 0.5) * (w / cols) + (rng() - 0.5) * 0.6;
      const mat = new THREE.MeshStandardMaterial({ color: vegColors[Math.floor(rng() * vegColors.length)], roughness: 0.92, flatShading: true });
      const veg = new THREE.Mesh(vegGeoShared, mat);
      const sc = 0.75 + rng() * 0.55;
      veg.scale.set(sc, sc * (0.85 + rng() * 0.35), sc);
      veg.position.set(xx, 0.46 + sc * 0.22, zz + (rng() - 0.5) * 0.4);
      veg.rotation.y = rng() * Math.PI * 2;
      veg.castShadow = true;
      g.add(veg);
      const wx = cx + xx * cosR + zz * sinR;
      const wz = cz - xx * sinR + zz * cosR;
      crops.push({ mesh: veg, x: wx, z: wz, r: 0.55 * sc, dead: false, burning: false, burnT: 0, baseY: veg.position.y, repairAssigned: false });
    }
  }
  ruralGroup.add(g);
}

(function placeRuralFields() {
  const rng = mulberry32(555111);
  let tries = 0;
  while (RURAL_FIELDS.length < 14 && tries < 1200) {
    tries++;
    const ang = rng() * Math.PI * 2;
    const rr = 34 + Math.sqrt(rng()) * 100;
    const cx = RURAL_CX + Math.cos(ang) * rr;
    const cz = RURAL_CZ + Math.sin(ang) * rr;
    const h = ruralIslandHeight(cx, cz);
    if (h < 5.5) continue;
    if (Math.hypot(cx - VILLAGE_HQ_X, cz - VILLAGE_HQ_Z) < 44) continue;
    let ok = true;
    for (const f of RURAL_FIELDS) {
      if (Math.hypot(f.x - cx, f.z - cz) < 48) { ok = false; break; }
    }
    if (!ok) continue;
    if (Math.hypot(cx - RURAL_POLICE_X, cz - RURAL_POLICE_Z) < 46) continue;
    const w = 22 + rng() * 16;
    const d = 16 + rng() * 12;
    const rot = rng() * Math.PI * 2;
    createField(cx, cz, w, d, rot, Math.floor(rng() * 1e9));
    RURAL_FIELDS.push({ x: cx, z: cz, w, d, rot });
  }
})();

function createFarmHouse(cx, cz, rotY, seed) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  g.position.set(cx, ruralIslandHeight(cx, cz), cz);
  g.rotation.y = rotY;
  g.rotation.z = (rng() - 0.5) * 0.05;
  const W = 7.5 + rng() * 3;
  const D = 6.0 + rng() * 2;
  const Hf = 2.6 + rng() * 0.5;
  const Hb = Hf + 1.8 + rng() * 0.9;
  const wallMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.085, 0.16 + rng() * 0.12, 0.40 + rng() * 0.16), roughness: 0.97, flatShading: true });
  const roofMat = (rng() < 0.5) ? FARM_ROOF : FARM_ROOF2;
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0);
  shape.lineTo(W / 2, 0);
  shape.lineTo(W / 2, Hf);
  shape.lineTo(-W / 2, Hb);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: false, steps: 1, curveSegments: 1 });
  geo.translate(0, 0, -D / 2);
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, wallMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const slopeAngle = Math.atan2(Hf - Hb, W);
  const slopeLen = Math.hypot(W, Hb - Hf);
  const roofPlate = new THREE.Mesh(new THREE.BoxGeometry(slopeLen + 0.9, 0.22, D + 0.9), roofMat);
  roofPlate.position.set(0, (Hb + Hf) / 2 + 0.10, 0);
  roofPlate.rotation.z = slopeAngle;
  roofPlate.castShadow = true;
  roofPlate.receiveShadow = true;
  g.add(roofPlate);
  const missing = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < missing; i++) {
    const t = (rng() - 0.5) * 0.75;
    const hole = new THREE.Mesh(new THREE.BoxGeometry(slopeLen * 0.14, 0.26, D * 0.22), FARM_DARK);
    hole.position.set(t * slopeLen, (Hb + Hf) / 2 + 0.12 + Math.abs(t) * (Hb - Hf) * 0.4, (rng() - 0.5) * D * 0.7);
    hole.rotation.z = slopeAngle;
    g.add(hole);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.5, 0.95), FARM_WOOD);
  door.position.set(W / 2 + 0.02, 0.78, (rng() - 0.5) * D * 0.35);
  g.add(door);
  const winCount = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < winCount; i++) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.75, 0.85), FARM_DARK);
    win.position.set(W / 2 + 0.02, Hf * 0.68, -D * 0.28 + i * 1.4);
    g.add(win);
  }
  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.10), FARM_DARK);
  sideWin.position.set((rng() - 0.5) * W * 0.4, Hf * 0.66, D / 2 + 0.02);
  g.add(sideWin);
  if (rng() < 0.7) {
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.6, 0.7), FARM_WALL);
    chimney.position.set(-W * 0.28, Hb + 0.7, (rng() - 0.5) * D * 0.4);
    chimney.castShadow = true;
    g.add(chimney);
  }
  if (rng() < 0.6) {
    const stack = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.6, 6), FARM_WOOD);
      log.rotation.z = Math.PI / 2;
      log.position.set(0, 0.18 + Math.floor(i / 3) * 0.34, (i % 3) * 0.34 - 0.34);
      log.castShadow = true;
      stack.add(log);
    }
    stack.position.set(-W * 0.6, 0, D * 0.6);
    g.add(stack);
  }
  const fenceG = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    if (rng() < 0.25) continue;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.1 + rng() * 0.5, 0.13), FARM_WOOD);
    post.position.set(-W * 0.9 + i * 1.1, 0.55, -D * 0.8);
    post.rotation.z = (rng() - 0.5) * 0.22;
    post.castShadow = true;
    fenceG.add(post);
  }
  g.add(fenceG);
  ruralGroup.add(g);
  const box = { x: cx, z: cz, hw: W / 2 + 0.5, hd: D / 2 + 0.5, rotY, disabled: false };
  solidBoxes.push(box);
  destructibles.push({ group: g, x: cx, z: cz, y: g.position.y, hw: W / 2, hd: D / 2, rotY, type: 'farm', destroyed: false, collapseT: 0, box, repairing: false, repairProgress: 0, repairAssigned: false, tiltX: (Math.random() - 0.5) * 0.5, tiltZ: (Math.random() - 0.5) * 0.5 });
  return g;
}

const farmHouseSpots = [{ a: 0.4, r: 96 }, { a: 1.6, r: 118 }, { a: 2.8, r: 84 }, { a: 3.9, r: 112 }, { a: 5.1, r: 92 }, { a: 5.9, r: 140 }];
farmHouseSpots.forEach((s, i) => {
  const x = RURAL_CX + Math.cos(s.a) * s.r;
  const z = RURAL_CZ + Math.sin(s.a) * s.r;
  createFarmHouse(x, z, -s.a + Math.PI * 0.5, 4000 + i * 313);
});

function makePoliceSignTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#16305c';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#88aaff';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 148);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 86px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('派 出 所', 256, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRuralPoliceStation() {
  const x = RURAL_POLICE_X, z = RURAL_POLICE_Z;
  const y = ruralIslandHeight(x, z);
  const rotY = 0.42;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  const W = 13.5, D = 10, Hf = 3.4, Hb = 5.6;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.95, flatShading: true });
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0);
  shape.lineTo(W / 2, 0);
  shape.lineTo(W / 2, Hf);
  shape.lineTo(-W / 2, Hb);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: false, steps: 1, curveSegments: 1 });
  geo.translate(0, 0, -D / 2);
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, wallMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const slopeAngle = Math.atan2(Hf - Hb, W);
  const slopeLen = Math.hypot(W, Hb - Hf);
  const roofPlate = new THREE.Mesh(new THREE.BoxGeometry(slopeLen + 1.0, 0.24, D + 1.0), new THREE.MeshStandardMaterial({ color: 0x3c4a5c, roughness: 0.94, flatShading: true }));
  roofPlate.position.set(0, (Hb + Hf) / 2 + 0.11, 0);
  roofPlate.rotation.z = slopeAngle;
  roofPlate.castShadow = true;
  roofPlate.receiveShadow = true;
  g.add(roofPlate);
  for (let i = 0; i < 3; i++) {
    const t = (i - 1) * 0.28;
    const hole = new THREE.Mesh(new THREE.BoxGeometry(slopeLen * 0.12, 0.28, D * 0.16), FARM_DARK);
    hole.position.set(t * slopeLen, (Hb + Hf) / 2 + 0.13 + Math.abs(t) * (Hb - Hf) * 0.5, (i - 1) * 1.6);
    hole.rotation.z = slopeAngle;
    g.add(hole);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 1.6), new THREE.MeshStandardMaterial({ color: 0x2a3a52, roughness: 0.9, flatShading: true }));
  door.position.set(W / 2 + 0.03, 1.1, 0);
  g.add(door);
  for (let i = 0; i < 3; i++) {
    const zz = -3.0 + i * 3.0;
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 1.6), FARM_DARK);
    win.position.set(W / 2 + 0.03, 2.35, zz);
    g.add(win);
    for (let k = -1; k <= 1; k++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.15, 0.08), RAIL_METAL);
      bar.position.set(W / 2 + 0.10, 2.35, zz + k * 0.42);
      g.add(bar);
    }
  }
  [-1, 1].forEach((s) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 0.12), FARM_DARK);
    sw.position.set(s * W * 0.22, 2.35, D / 2 + 0.03);
    g.add(sw);
  });
  const signTex = makePoliceSignTexture();
  const policeSignMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.25 });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 3.8), policeSignMat);
  signBoard.position.set(W / 2 + 0.22, 4.35, 0);
  g.add(signBoard);
  const step = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 2.6), CONCRETE_MAT);
  step.position.set(W / 2 + 0.8, 0.15, 0);
  step.receiveShadow = true;
  g.add(step);
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 7.5, 8), new THREE.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 0.7, roughness: 0.35 }));
  flagPole.position.set(-W * 0.55, 3.75, D * 0.62);
  flagPole.castShadow = true;
  g.add(flagPole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.3), new THREE.MeshStandardMaterial({ color: 0xd02020, side: THREE.DoubleSide, roughness: 0.8 }));
  flag.position.set(-W * 0.55 + 1.0, 6.6, D * 0.62);
  g.add(flag);
  const bike = new THREE.Group();
  [-1, 1].forEach((s) => {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.05, 6, 14), FARM_DARK);
    wheel.position.set(s * 0.7, 0.35, 0);
    bike.add(wheel);
  });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.07, 0.07), FARM_DARK);
  frame.position.set(0, 0.6, 0);
  bike.add(frame);
  bike.position.set(-W * 0.2, 0, -D * 0.65);
  bike.rotation.z = 0.35;
  bike.rotation.y = 0.6;
  g.add(bike);
  ruralGroup.add(g);
  const box = { x: x, z: z, hw: W / 2 + 0.6, hd: D / 2 + 0.6, rotY, disabled: false };
  solidBoxes.push(box);
  destructibles.push({ group: g, x, z, y, hw: W / 2, hd: D / 2, rotY, type: 'station', destroyed: false, collapseT: 0, box, repairing: false, repairProgress: 0, repairAssigned: false, tiltX: (Math.random() - 0.5) * 0.4, tiltZ: (Math.random() - 0.5) * 0.4 });
  const yard = new THREE.Mesh(new THREE.CircleGeometry(15, 24), FARM_SOIL_DARK);
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(x + 4, y + 0.10, z + 8);
  yard.receiveShadow = true;
  ruralGroup.add(yard);
  return g;
}
buildRuralPoliceStation();

/* ============================================================
★★★ 新增：护村总部（农村岛） ★★★
============================================================ */
const villageWorkers = [];
let villageCheckTimer = 0;

function buildVillageHQ() {
  const x = VILLAGE_HQ_X, z = VILLAGE_HQ_Z;
  const y = ruralIslandHeight(x, z);
  const rotY = 0.6;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  ruralGroup.add(g);
  const W = 15, D = 12, H = 6.5;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x6a8a5a, roughness: 0.92, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x3a5a2a, roughness: 0.95, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd0c8a0, roughness: 0.85, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), wallMat);
  body.position.y = H / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(W * 0.78, 3.4, 4), roofMat);
  roof.position.y = H + 1.7;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);
  const door = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.0, 0.3), trimMat);
  door.position.set(0, 1.5, D / 2 + 0.05);
  g.add(door);
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512;
  signCanvas.height = 160;
  const sctx = signCanvas.getContext('2d');
  sctx.fillStyle = '#2a4a20';
  sctx.fillRect(0, 0, 512, 160);
  sctx.strokeStyle = '#a0e080';
  sctx.lineWidth = 8;
  sctx.strokeRect(6, 6, 500, 148);
  sctx.fillStyle = '#ffffff';
  sctx.font = 'bold 76px "PingFang SC","Microsoft YaHei",sans-serif';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillText('护 村 总 部', 256, 84);
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.3 });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.3, 4.6), signMat);
  signBoard.position.set(W / 2 + 0.18, H - 1.6, 0);
  g.add(signBoard);
  for (let i = 0; i < 4; i++) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.95, flatShading: true }));
    crate.position.set(-W / 2 - 2 - i * 1.5, 0.6, D / 2 - 1 + (i % 2) * 0.6);
    crate.rotation.y = (i * 0.6) % 1.0;
    crate.castShadow = true;
    g.add(crate);
  }
  solidBoxes.push({ x, z, hw: W / 2 + 0.5, hd: D / 2 + 0.5, rotY, disabled: false });
  const yard = new THREE.Mesh(new THREE.CircleGeometry(12, 20), FARM_SOIL_DARK);
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(x + 4, y + 0.10, z + 8);
  yard.receiveShadow = true;
  ruralGroup.add(yard);
  return g;
}
buildVillageHQ();

function findBrokenFarmBuilding() {
  for (let i = 0; i < destructibles.length; i++) {
    const d = destructibles[i];
    if (d.type !== 'farm') continue;
    if (!d.destroyed) continue;
    if (d.repairAssigned) continue;
    return d;
  }
  return null;
}

function findDeadCropPatch() {
  const visited = new Set();
  for (let i = 0; i < crops.length; i++) {
    const c = crops[i];
    if (!c.dead || c.repairAssigned) continue;
    if (visited.has(i)) continue;
    const cluster = [c];
    visited.add(i);
    for (let j = i + 1; j < crops.length; j++) {
      const c2 = crops[j];
      if (!c2.dead || c2.repairAssigned) continue;
      if (visited.has(j)) continue;
      if (Math.hypot(c2.x - c.x, c2.z - c.z) < 35) { cluster.push(c2); visited.add(j); }
    }
    return cluster;
  }
  return null;
}

function spawnVillageWorker(type, target) {
  const g = createFarmerModel(Math.floor(Math.random() * 1e9));
  const sx = VILLAGE_HQ_X + 9 + Math.random() * 4;
  const sz = VILLAGE_HQ_Z + 7;
  const sy = Math.max(ruralIslandHeight(sx, sz), 1.0);
  g.position.set(sx, sy, sz);
  ruralGroup.add(g);
  let tx, tz;
  if (type === 'building') { tx = target.x + target.hw + 3; tz = target.z + target.hd + 3; }
  else { let cx = 0, cz = 0; for (const c of target) { cx += c.x; cz += c.z; } cx /= target.length; cz /= target.length; tx = cx; tz = cz; }
  villageWorkers.push({ group: g, type, target, tx, tz, state: 'toTarget', timer: 0, armR: g.userData.armR, armL: g.userData.armL });
}

function updateVillageProtection(dt) {
  villageCheckTimer -= dt;
  if (villageCheckTimer > 0) return;
  villageCheckTimer = 3.0;
  if (villageWorkers.length >= 3) return;
  const bldg = findBrokenFarmBuilding();
  if (bldg) {
    bldg.repairAssigned = true;
    spawnVillageWorker('building', bldg);
    return;
  }
  const cluster = findDeadCropPatch();
  if (cluster && cluster.length > 0) {
    for (const c of cluster) c.repairAssigned = true;
    spawnVillageWorker('crops', cluster);
  }
}

function updateVillageWorkers(dt) {
  for (let i = villageWorkers.length - 1; i >= 0; i--) {
    const w = villageWorkers[i];
    w.timer += dt;
    const walkAnim = () => { const sw = Math.sin(elapsed * 8) * 0.7; w.armR.rotation.x = -sw; w.armL.rotation.x = sw; };
    if (w.state === 'toTarget') {
      const dx = w.tx - w.group.position.x;
      const dz = w.tz - w.group.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.2) { w.state = 'repairing'; w.timer = 0; }
      else {
        const sp = 15;
        w.group.position.x += (dx / d) * sp * dt;
        w.group.position.z += (dz / d) * sp * dt;
        w.group.position.y = Math.max(ruralIslandHeight(w.group.position.x, w.group.position.z), 0.5);
        w.group.rotation.y = Math.atan2(dx, dz);
        walkAnim();
      }
    } else if (w.state === 'repairing') {
      const a = Math.sin(elapsed * 10) * 0.6;
      w.armR.rotation.x = -1.0 + a;
      w.armL.rotation.x = -0.5 + a * 0.5;
      if (w.type === 'building') {
        const d = w.target;
        d.repairing = true;
        d.repairProgress = (d.repairProgress || 0) + dt * 0.30;
        const p = Math.min(1, d.repairProgress);
        const e = 1 - p;
        d.collapseT = e;
        d.group.scale.y = lerp(1, 0.22, e);
        d.group.scale.x = lerp(1, 1.15, e);
        d.group.scale.z = lerp(1, 1.15, e);
        d.group.rotation.z = lerp(0, d.tiltZ, e);
        d.group.rotation.x = lerp(0, d.tiltX, e);
        d.group.position.y = d.y - e * 0.55;
        if (Math.random() < 0.4) emitSparkles(d.x + (Math.random() - 0.5) * d.hw * 2, d.y + 1.0, d.z + (Math.random() - 0.5) * d.hd * 2);
        if (p >= 1) {
          d.destroyed = false;
          d.repairing = false;
          d.repairAssigned = false;
          d.repairProgress = 0;
          if (d.box) d.box.disabled = false;
          removeFiresNear(d.x, d.z, 26);
          w.state = 'returning';
          w.timer = 0;
        }
      } else {
        if (w.timer > 3.2) {
          for (const c of w.target) {
            c.dead = false;
            c.burning = false;
            c.repairAssigned = false;
            c.mesh.visible = true;
            c.mesh.scale.set(1, 1, 1);
            c.mesh.position.y = c.baseY;
            if (c.mesh.material) { c.mesh.material.color.setHex(0x3f8a2e); c.mesh.material.roughness = 0.92; }
          }
          removeFiresNear(w.tx, w.tz, 28);
          w.state = 'returning';
          w.timer = 0;
        }
      }
    } else if (w.state === 'returning') {
      const dx = VILLAGE_HQ_X + 9 - w.group.position.x;
      const dz = VILLAGE_HQ_Z + 7 - w.group.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.2) { ruralGroup.remove(w.group); villageWorkers.splice(i, 1); continue; }
      else {
        const sp = 15;
        w.group.position.x += (dx / d) * sp * dt;
        w.group.position.z += (dz / d) * sp * dt;
        w.group.position.y = Math.max(ruralIslandHeight(w.group.position.x, w.group.position.z), 0.5);
        w.group.rotation.y = Math.atan2(dx, dz);
        walkAnim();
      }
    }
  }
}

/* ============================================================
农村岛道路 / 路径
============================================================ */
function buildDirtPathRibbon(rawPts, width, mat) {
  const pts = [];
  for (let i = 0; i < rawPts.length - 1; i++) {
    const a = rawPts[i], b = rawPts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(2, Math.ceil(segLen / 4));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      pts.push({ x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t) });
    }
  }
  pts.push(rawPts[rawPts.length - 1]);
  const halfW = width * 0.5;
  const posArr = [];
  const uvArr = [];
  const idxArr = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let tx = next.x - prev.x, tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = -tz, nz = tx;
    const lx = p.x + nx * halfW, lz = p.z + nz * halfW;
    const rx = p.x - nx * halfW, rz = p.z - nz * halfW;
    const ly = Math.max(ruralIslandHeight(lx, lz), 0.35) + 0.14;
    const ry = Math.max(ruralIslandHeight(rx, rz), 0.35) + 0.14;
    posArr.push(lx, ly, lz);
    posArr.push(rx, ry, rz);
    uvArr.push(i / (pts.length - 1), 0, i / (pts.length - 1), 1);
    if (i > 0) {
      const a = (i - 1) * 2, b = a + 1, c = i * 2, d = c + 1;
      idxArr.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.setIndex(idxArr);
  geo.computeVertexNormals();
  const material = mat || new THREE.MeshStandardMaterial({ color: 0x8f6f48, roughness: 1.0, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  ruralGroup.add(mesh);
  return pts;
}

const ruralPathMat = new THREE.MeshStandardMaterial({ color: 0x8f6f48, roughness: 1.0, side: THREE.DoubleSide });
const ruralSidewalkMat = new THREE.MeshStandardMaterial({ color: 0xb0b4b0, roughness: 0.95, side: THREE.DoubleSide });
const ruralPathPts = [];
ruralPathPts.push(buildDirtPathRibbon([{ x: -330, z: 0 }, { x: -372, z: -18 }, { x: -412, z: -46 }, { x: RURAL_POLICE_X + 6, z: RURAL_POLICE_Z + 10 }], 8, ruralPathMat));
const ruralPathPts2 = [];
ruralPathPts2.push(buildDirtPathRibbon([{ x: RURAL_POLICE_X + 4, z: RURAL_POLICE_Z + 12 }, { x: RURAL_CX - 10, z: RURAL_CZ + 52 }, { x: RURAL_CX + 34, z: RURAL_CZ + 96 }, { x: RURAL_CX + 86, z: RURAL_CZ + 60 }], 7.4, ruralPathMat));
buildDirtPathRibbon([{ x: -330, z: 0 }, { x: -320, z: 42 }, { x: -368, z: 86 }, { x: RURAL_CX - 20, z: RURAL_CZ + 108 }], 7, ruralPathMat);
buildDirtPathRibbon([{ x: -330, z: 11 }, { x: -326, z: 36 }, { x: -352, z: 66 }, { x: RURAL_CX - 30, z: RURAL_CZ + 96 }], 7, ruralSidewalkMat);
buildDirtPathRibbon([{ x: -140, z: 11 }, { x: -100, z: 22 }, { x: -50, z: 38 }], 7, ruralSidewalkMat);

const potholes = [];
function createPothole(x, z, r, overrideY) {
  const y = (overrideY !== undefined) ? overrideY : Math.max(ruralIslandHeight(x, z), 0.4);
  const g = new THREE.Group();
  g.position.set(x, y + 0.02, z);
  const dark = new THREE.Mesh(new THREE.CircleGeometry(r, 12), new THREE.MeshStandardMaterial({ color: 0x2a1e12, roughness: 1.0 }));
  dark.rotation.x = -Math.PI / 2;
  g.add(dark);
  const rim = new THREE.Mesh(new THREE.RingGeometry(r, r * 1.28, 12), new THREE.MeshStandardMaterial({ color: 0x7a5c38, roughness: 1.0, side: THREE.DoubleSide }));
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.008;
  g.add(rim);
  ruralGroup.add(g);
  potholes.push({ x, z, r: r + 0.6 });
}

(function placePotholes() {
  const rng = mulberry32(2468013);
  for (let i = 0; i < ruralPathPts.length; i += 3) {
    const p = ruralPathPts[i];
    if (rng() < 0.75) createPothole(p.x + (rng() - 0.5) * 4, p.z + (rng() - 0.5) * 4, 1.2 + rng() * 1.1);
  }
  for (let i = 0; i < ruralPathPts2.length; i += 4) {
    const p = ruralPathPts2[i];
    if (rng() < 0.6) createPothole(p.x + (rng() - 0.5) * 4, p.z + (rng() - 0.5) * 4, 1.1 + rng() * 1.0);
  }
  for (let t = 0.12; t < 0.9; t += 0.09) {
    const bx = -140 + (-330 - (-140)) * t;
    const bz = 0;
    const by = bridgeArchY({ endY: 1.5, midY: 3.4 }, t) + 0.26;
    createPothole(bx + (rng() - 0.5) * 2, bz + (rng() - 0.5) * 4, 1.3 + rng() * 0.9, by);
  }
  for (let i = 0; i < 26; i++) {
    const ang = rng() * Math.PI * 2;
    const rr = 30 + Math.sqrt(rng()) * 130;
    const x = RURAL_CX + Math.cos(ang) * rr;
    const z = RURAL_CZ + Math.sin(ang) * rr;
    if (ruralIslandHeight(x, z) < 5) continue;
    createPothole(x, z, 1.0 + rng() * 1.2);
  }
})();

/* ============================================================
农民
============================================================ */
const ruralFarmers = [];
const cartFarmers = [];

function createFarmerModel(seed) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.07 + rng() * 0.03, 0.5, 0.42 + rng() * 0.18), roughness: 0.9, flatShading: true });
  const shirtMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.08 + rng() * 0.28, 0.42, 0.34 + rng() * 0.22), roughness: 0.94, flatShading: true });
  const pantMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.55 + rng() * 0.10, 0.25, 0.22 + rng() * 0.12), roughness: 0.95, flatShading: true });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xc8a860, roughness: 0.88, flatShading: true });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.95, flatShading: true });
  const woodM = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.9, flatShading: true });
  const steelM = new THREE.MeshStandardMaterial({ color: 0x8f979f, metalness: 0.8, roughness: 0.35, flatShading: true });
  [-1, 1].forEach((s) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.62, 0.17), pantMat);
    leg.position.set(s * 0.12, 0.31, 0);
    leg.castShadow = true;
    g.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.25), bootMat);
    boot.position.set(s * 0.12, 0.06, 0.03);
    g.add(boot);
  });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.60, 0.27), shirtMat);
  torso.position.y = 0.92;
  torso.castShadow = true;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.27, 0.24), skinMat);
  head.position.y = 1.42;
  head.castShadow = true;
  g.add(head);
  const hatDome = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), hatMat);
  hatDome.position.y = 1.50;
  g.add(hatDome);
  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.39, 0.035, 12), hatMat);
  hatBrim.position.y = 1.505;
  g.add(hatBrim);
  const armL = new THREE.Group();
  armL.position.set(-0.29, 1.16, 0);
  const armLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.12), shirtMat);
  armLMesh.position.y = -0.24;
  armLMesh.castShadow = true;
  armL.add(armLMesh);
  g.add(armL);
  const armR = new THREE.Group();
  armR.position.set(0.29, 1.16, 0);
  const armRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.12), shirtMat);
  armRMesh.position.y = -0.24;
  armRMesh.castShadow = true;
  armR.add(armRMesh);
  const hoe = new THREE.Group();
  hoe.position.y = -0.46;
  const hoeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 1.0, 6), woodM);
  hoeHandle.position.y = -0.42;
  hoe.add(hoeHandle);
  const hoeHead = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 0.28), steelM);
  hoeHead.position.set(0, -0.90, 0.11);
  hoe.add(hoeHead);
  armR.add(hoe);
  g.add(armR);
  g.userData.armR = armR;
  g.userData.armL = armL;
  g.userData.phase = rng();
  return g;
}

function createCart(seed) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  const woodM = new THREE.MeshStandardMaterial({ color: 0x9a7a4a, roughness: 0.92, flatShading: true });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x6a4a28, roughness: 0.95, flatShading: true });
  const wheelM = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9, flatShading: true });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.1), woodM);
  box.position.y = 0.72;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);
  [-1, 1].forEach((s) => {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 1.1), darkWood);
    side.position.set(s * 0.75, 0.72, 0);
    g.add(side);
  });
  const vegColors = [0xd04030, 0x4a9a30, 0xe0a020, 0x2a8a2a, 0xc04080];
  for (let i = 0; i < 10; i++) {
    const veg = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14 + rng() * 0.07, 0), new THREE.MeshStandardMaterial({ color: vegColors[Math.floor(rng() * vegColors.length)], roughness: 0.85, flatShading: true }));
    veg.position.set((rng() - 0.5) * 1.2, 1.05, (rng() - 0.5) * 0.8);
    veg.castShadow = true;
    g.add(veg);
  }
  [-1, 1].forEach((s) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12), wheelM);
    w.rotation.z = Math.PI / 2;
    w.position.set(s * 0.62, 0.28, 0.55);
    w.castShadow = true;
    g.add(w);
  });
  [-1, 1].forEach((s) => {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 6), darkWood);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(s * 0.55, 0.95, -0.9);
    g.add(handle);
  });
  return g;
}

function createCartFarmer(seed) {
  const g = new THREE.Group();
  const farmer = createFarmerModel(seed + 1);
  farmer.position.set(0, 0, 0.95);
  g.add(farmer);
  const cart = createCart(seed + 2);
  cart.position.set(0, 0, -0.2);
  g.add(cart);
  g.userData.farmer = farmer;
  g.userData.cart = cart;
  g.userData.armR = farmer.userData.armR;
  g.userData.armL = farmer.userData.armL;
  return g;
}

(function spawnFarmers() {
  const rng = mulberry32(880011);
  const COUNT = isMobile ? 12 : 18;
  for (let i = 0; i < COUNT; i++) {
    let fx, fz;
    if (RURAL_FIELDS.length > 0 && rng() < 0.8) {
      const f = RURAL_FIELDS[i % RURAL_FIELDS.length];
      const ox = (rng() - 0.5) * f.w * 0.8;
      const oz = (rng() - 0.5) * f.d * 0.8;
      const cosR = Math.cos(f.rot), sinR = Math.sin(f.rot);
      fx = f.x + ox * cosR + oz * sinR;
      fz = f.z - ox * sinR + oz * cosR;
    } else {
      const ang = rng() * Math.PI * 2;
      const rr = 40 + rng() * 110;
      fx = RURAL_CX + Math.cos(ang) * rr;
      fz = RURAL_CZ + Math.sin(ang) * rr;
    }
    const fy = ruralIslandHeight(fx, fz);
    if (fy < 5) continue;
    const man = createFarmerModel(Math.floor(rng() * 1e9));
    man.position.set(fx, fy, fz);
    man.rotation.y = rng() * Math.PI * 2;
    ruralGroup.add(man);
    ruralFarmers.push({ group: man, armR: man.userData.armR, armL: man.userData.armL, phase: man.userData.phase, baseY: fy, state: 'work', homeX: fx, homeZ: fz, targetX: fx, targetZ: fz, workTimer: rng() * 3, knockTimer: 0, fleeTimer: 0, respawnTimer: 0 });
  }
})();

const MARKET_PATH = [{ x: -330, z: 11 }, { x: -140, z: 11 }, { x: -70, z: 28 }, { x: 0, z: 55 }, { x: 70, z: 30 }, { x: 170, z: 0 }, { x: 400, z: 0 }, { x: 640, z: 0 }, { x: 780, z: 30 }, { x: MARKET_X, z: MARKET_Z }];

function createCartFarmerEntity(seed, homeX, homeZ) {
  const g = createCartFarmer(seed);
  const y = ruralIslandHeight(homeX, homeZ);
  g.position.set(homeX, y, homeZ);
  ruralGroup.add(g);
  const entity = { group: g, x: homeX, z: homeZ, y: y, homeX, homeZ, state: 'work', workTimer: 4 + Math.random() * 8, pathIndex: 0, pathDir: 1, speed: 22, armR: g.userData.armR, armL: g.userData.armL, phase: Math.random() * Math.PI * 2, splashTimer: 0, fleeTimer: 0, stall: null, sellTimer: 0, knockedTimer: 0 };
  cartFarmers.push(entity);
  return entity;
}

(function spawnCartFarmers() {
  const rng = mulberry32(99118877);
  const COUNT = isMobile ? 10 : 18;
  for (let i = 0; i < COUNT; i++) {
    let hx, hz;
    if (RURAL_FIELDS.length > 0) {
      const f = RURAL_FIELDS[i % RURAL_FIELDS.length];
      const ox = (rng() - 0.5) * f.w * 0.7;
      const oz = (rng() - 0.5) * f.d * 0.7;
      const cosR = Math.cos(f.rot), sinR = Math.sin(f.rot);
      hx = f.x + ox * cosR + oz * sinR;
      hz = f.z - ox * sinR + oz * cosR;
    } else {
      const ang = rng() * Math.PI * 2;
      const rr = 50 + rng() * 90;
      hx = RURAL_CX + Math.cos(ang) * rr;
      hz = RURAL_CZ + Math.sin(ang) * rr;
    }
    createCartFarmerEntity(Math.floor(rng() * 1e9), hx, hz);
  }
})();

let greenAlarmCount = 0;

function spawnGreenPolice(fromX, fromZ) {
  if (policeCars.length > 34) return;
  const mesh = createPoliceCar(0x2a9a3a);
  const ang = Math.atan2(CAR.pos.z - fromZ, CAR.pos.x - fromX) + (Math.random() - 0.5) * 0.4;
  const px = fromX + Math.cos(ang) * 14;
  const pz = fromZ + Math.sin(ang) * 14;
  const y = Math.max(ruralIslandHeight(px, pz), 0.6);
  const pc = { mesh, pos: new THREE.Vector3(px, y, pz), homeX: fromX, homeZ: fromZ, patrolR: 18, yaw: ang, speed: 0, state: 'chase', hitCooldown: 0, flashPhase: Math.random() * 6, ang: ang, body: mesh.userData.body, wheels: mesh.userData.wheels, redMat: mesh.userData.redMat, blueMat: mesh.userData.blueMat, damage: 0, stun: 0, escapeTimer: 0, isRural: true, isGreen: true, launched: false, crashed: false, launchT: 0, crashTimer: 0, launchVel: new THREE.Vector3(), launchGravity: 26, spinX: 0, spinY: 0, spinZ: 0, towerRide: null, towerAng: 0 };
  mesh.position.copy(pc.pos);
  mesh.rotation.y = pc.yaw;
  scene.add(mesh);
  policeCars.push(pc);
  greenAlarmCount++;
}

function spawnRuralPolice() {
  for (let i = 0; i < 2; i++) {
    const mesh = createPoliceCar();
    const ang = (i / 2) * Math.PI * 2 + 0.6;
    const px = RURAL_POLICE_X + Math.cos(ang) * 16;
    const pz = RURAL_POLICE_Z + Math.sin(ang) * 16 + 8;
    const y = ruralIslandHeight(px, pz);
    const pc = { mesh, pos: new THREE.Vector3(px, y, pz), homeX: RURAL_POLICE_X, homeZ: RURAL_POLICE_Z, patrolR: 18, yaw: ang + Math.PI, speed: 0, state: 'idle', hitCooldown: 0, flashPhase: i * 1.9 + 3, ang: ang, body: mesh.userData.body, wheels: mesh.userData.wheels, redMat: mesh.userData.redMat, blueMat: mesh.userData.blueMat, damage: 0, stun: 0, escapeTimer: 0, isRural: true, isGreen: false, launched: false, crashed: false, launchT: 0, crashTimer: 0, launchVel: new THREE.Vector3(), launchGravity: 26, spinX: 0, spinY: 0, spinZ: 0, towerRide: null, towerAng: 0 };
    mesh.position.copy(pc.pos);
    mesh.rotation.y = pc.yaw;
    scene.add(mesh);
    policeCars.push(pc);
  }
}

let ruralAlarmCooldown = 0;

function triggerRuralAlarm() {
  if (ruralAlarmCooldown > 0) return;
  ruralAlarmCooldown = 3.0;
  let woke = 0;
  for (let k = 0; k < policeCars.length; k++) {
    const pc = policeCars[k];
    if (!pc.isRural) continue;
    if (pc.launched || pc.crashed) continue;
    pc.state = 'chase';
    pc.escapeTimer = 0;
    pc.stun = 0;
    woke++;
  }
  if (woke > 0) {}
  else { spawnGreenPolice(RURAL_POLICE_X, RURAL_POLICE_Z); }
}

function updateFarmers(dt) {
  ruralAlarmCooldown = Math.max(0, ruralAlarmCooldown - dt);
  for (let i = 0; i < ruralFarmers.length; i++) {
    const f = ruralFarmers[i];
    const gp = f.group.position;
    if (f.state === 'work') {
      f.workTimer -= dt;
      const dxT = f.targetX - gp.x;
      const dzT = f.targetZ - gp.z;
      const dT = Math.hypot(dxT, dzT);
      if (dT > 1.2) {
        const sp = 1.5;
        gp.x += (dxT / dT) * sp * dt;
        gp.z += (dzT / dT) * sp * dt;
        gp.y = ruralIslandHeight(gp.x, gp.z);
        f.group.rotation.y = Math.atan2(dxT, dzT);
      }
      if (f.workTimer <= 0) {
        f.workTimer = 2.2 + Math.random() * 3.2;
        const ang = Math.random() * Math.PI * 2;
        const rr = 3 + Math.random() * 8;
        f.targetX = f.homeX + Math.cos(ang) * rr;
        f.targetZ = f.homeZ + Math.sin(ang) * rr;
      }
      const p = (elapsed * 0.8 + f.phase) % 1;
      f.armR.rotation.x = -0.9 + Math.sin(p * Math.PI * 2) * 1.1;
      f.armL.rotation.x = Math.sin(p * Math.PI * 2) * 0.28;
      gp.y = f.baseY + Math.sin(elapsed * 3.1 + f.phase) * 0.02;
      const dx = CAR.pos.x - gp.x;
      const dz = CAR.pos.z - gp.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.3 && Math.abs(CAR.speed) > 2.0) {
        f.state = 'knocked';
        f.knockTimer = 1.5;
        cameraShake = Math.min(1.1, cameraShake + 0.32);
        CAR.speed *= 0.82;
        emitSparkles(gp.x, gp.y + 0.8, gp.z);
      }
    } else if (f.state === 'knocked') {
      f.knockTimer -= dt;
      const t = clamp(1 - f.knockTimer / 1.5, 0, 1);
      const fall = Math.min(1, t * 2.2);
      f.group.rotation.x = fall * Math.PI * 0.5;
      gp.y = f.baseY + 0.42 * fall;
      f.armR.rotation.x = 0.4;
      f.armL.rotation.x = 0.4;
      if (f.knockTimer <= 0) {
        f.group.rotation.x = 0;
        gp.y = f.baseY;
        f.state = 'flee';
        f.fleeTimer = 0;
      }
    } else if (f.state === 'flee') {
      f.fleeTimer += dt;
      const dx = RURAL_POLICE_X - gp.x;
      const dz = RURAL_POLICE_Z - gp.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.0) {
        const sp = 10;
        gp.x += (dx / d) * sp * dt;
        gp.z += (dz / d) * sp * dt;
        gp.y = Math.max(ruralIslandHeight(gp.x, gp.z), 0.4);
        f.group.rotation.y = Math.atan2(dx, dz);
        const swing = Math.sin(elapsed * 15) * 1.0;
        f.armR.rotation.x = swing;
        f.armL.rotation.x = -swing;
      }
      if (d < 9 || f.fleeTimer > 8) {
        f.state = 'done';
        f.group.visible = false;
        f.respawnTimer = 0;
        triggerRuralAlarm();
      }
    } else if (f.state === 'done') {
      f.respawnTimer = (f.respawnTimer || 0) + dt;
      if (f.respawnTimer > 26) {
        f.respawnTimer = 0;
        const ang = Math.random() * Math.PI * 2;
        const rr = 40 + Math.random() * 110;
        const nx = RURAL_CX + Math.cos(ang) * rr;
        const nz = RURAL_CZ + Math.sin(ang) * rr;
        const ny = ruralIslandHeight(nx, nz);
        if (ny >= 5) {
          gp.set(nx, ny, nz);
          f.homeX = nx;
          f.homeZ = nz;
          f.baseY = ny;
          f.targetX = nx;
          f.targetZ = nz;
          f.group.rotation.set(0, Math.random() * Math.PI * 2, 0);
          f.group.visible = true;
          f.state = 'work';
          f.workTimer = 3 + Math.random() * 4;
        }
      }
    }
  }
}

function updateCartFarmers(dt) {
  for (let i = 0; i < cartFarmers.length; i++) {
    const c = cartFarmers[i];
    const gp = c.group.position;
    if (c.state === 'work') {
      c.workTimer -= dt;
      const p = (elapsed * 0.75 + c.phase) % 1;
      c.armR.rotation.x = -0.9 + Math.sin(p * Math.PI * 2) * 1.05;
      c.armL.rotation.x = Math.sin(p * Math.PI * 2) * 0.25;
      gp.y = ruralIslandHeight(gp.x, gp.z) + Math.sin(elapsed * 2.8 + c.phase) * 0.02;
      const dx = CAR.pos.x - gp.x;
      const dz = CAR.pos.z - gp.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.8 && Math.abs(CAR.speed) > 2.0) triggerCartFarmerHit(c, dx, dz, d);
      if (c.workTimer <= 0) { c.state = 'gotoPath'; c.pathIndex = 0; c.pathDir = 1; }
    } else if (c.state === 'gotoPath') {
      const t = MARKET_PATH[0];
      const dx = t.x - gp.x;
      const dz = t.z - gp.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.5) { c.state = 'travel'; c.pathIndex = 0; }
      else {
        const sp = c.speed;
        gp.x += (dx / d) * sp * dt;
        gp.z += (dz / d) * sp * dt;
        const gy = getGroundYForFarmer(gp.x, gp.z);
        gp.y = gy;
        c.group.rotation.y = Math.atan2(dx, dz);
        walkAnim(c, dt);
      }
      const dx2 = CAR.pos.x - gp.x;
      const dz2 = CAR.pos.z - gp.z;
      const d2 = Math.hypot(dx2, dz2);
      if (d2 < 2.8 && Math.abs(CAR.speed) > 2.0) triggerCartFarmerHit(c, dx2, dz2, d2);
    } else if (c.state === 'travel') {
      const target = MARKET_PATH[c.pathIndex];
      const dx = target.x - gp.x;
      const dz = target.z - gp.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.0) {
        c.pathIndex++;
        if (c.pathIndex >= MARKET_PATH.length) { c.state = 'selling'; c.sellTimer = 6 + Math.random() * 6; if (marketStalls.length > 0) c.stall = marketStalls[Math.floor(Math.random() * marketStalls.length)]; }
      } else {
        const sp = c.speed;
        gp.x += (dx / d) * sp * dt;
        gp.z += (dz / d) * sp * dt;
        const gy = getGroundYForFarmer(gp.x, gp.z);
        gp.y = gy;
        c.group.rotation.y = Math.atan2(dx, dz);
        walkAnim(c, dt);
      }
      const dx2 = CAR.pos.x - gp.x;
      const dz2 = CAR.pos.z - gp.z;
      const d2 = Math.hypot(dx2, dz2);
      if (d2 < 2.8 && Math.abs(CAR.speed) > 2.0) triggerCartFarmerHit(c, dx2, dz2, d2);
    } else if (c.state === 'selling') {
      c.sellTimer -= dt;
      if (c.stall) {
        const dx = c.stall.x - gp.x;
        const dz = c.stall.z - gp.z;
        const d = Math.hypot(dx, dz);
        if (d > 2.5) { gp.x += (dx / d) * 4 * dt; gp.z += (dz / d) * 4 * dt; gp.y = getGroundYForFarmer(gp.x, gp.z); c.group.rotation.y = Math.atan2(dx, dz); walkAnim(c, dt); }
        else { c.armR.rotation.x = -0.6 + Math.sin(elapsed * 3) * 0.4; c.armL.rotation.x = 0.2 + Math.sin(elapsed * 3 + 1) * 0.3; }
      }
      const dx = CAR.pos.x - gp.x;
      const dz = CAR.pos.z - gp.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.8 && Math.abs(CAR.speed) > 2.0) triggerCartFarmerHit(c, dx, dz, d);
      if (c.sellTimer <= 0) { c.state = 'return'; c.pathIndex = MARKET_PATH.length - 1; c.stall = null; }
    } else if (c.state === 'return') {
      const target = MARKET_PATH[c.pathIndex];
      const dx = target.x - gp.x;
      const dz = target.z - gp.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.0) {
        c.pathIndex--;
        if (c.pathIndex < 0) { c.state = 'work'; c.workTimer = 8 + Math.random() * 10; c.group.position.set(c.homeX, ruralIslandHeight(c.homeX, c.homeZ), c.homeZ); }
      } else {
        const sp = c.speed;
        gp.x += (dx / d) * sp * dt;
        gp.z += (dz / d) * sp * dt;
        const gy = getGroundYForFarmer(gp.x, gp.z);
        gp.y = gy;
        c.group.rotation.y = Math.atan2(dx, dz);
        walkAnim(c, dt);
      }
      const dx2 = CAR.pos.x - gp.x;
      const dz2 = CAR.pos.z - gp.z;
      const d2 = Math.hypot(dx2, dz2);
      if (d2 < 2.8 && Math.abs(CAR.speed) > 2.0) triggerCartFarmerHit(c, dx2, dz2, d2);
    } else if (c.state === 'splash') {
      c.splashTimer -= dt;
      const t = clamp(1 - c.splashTimer / 1.6, 0, 1);
      const e = 1 - Math.pow(1 - t, 2);
      gp.y = lerp(c.splashStartY, 0.15, e);
      gp.x = lerp(c.splashStartX, c.splashEndX, e);
      gp.z = lerp(c.splashStartZ, c.splashEndZ, e);
      c.group.rotation.z = Math.sin(t * Math.PI) * 1.4;
      c.group.rotation.x = Math.sin(t * Math.PI * 1.3) * 0.8;
      if (Math.random() < 0.4) emitParticles(gp.x, 0.3, gp.z, 3, 0.7, 0.85, 1.0, 0.7);
      if (c.splashTimer <= 0) { c.state = 'fleeCart'; c.fleeTimer = 0; c.group.rotation.set(0, 0, 0); }
    } else if (c.state === 'fleeCart') {
      c.fleeTimer += dt;
      const dx = RURAL_POLICE_X - gp.x;
      const dz = RURAL_POLICE_Z - gp.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.0) {
        const sp = 11;
        gp.x += (dx / d) * sp * dt;
        gp.z += (dz / d) * sp * dt;
        const gy = getGroundYForFarmer(gp.x, gp.z);
        gp.y = gy;
        c.group.rotation.y = Math.atan2(dx, dz);
        c.group.rotation.x = 0;
        walkAnim(c, dt);
      }
      if (d < 9 || c.fleeTimer > 10) {
        c.state = 'done';
        c.group.visible = false;
        spawnGreenPolice(RURAL_POLICE_X, RURAL_POLICE_Z);
      }
    }
  }
}

function walkAnim(c, dt) {
  const swing = Math.sin(elapsed * 9 + c.phase) * 0.9;
  c.armR.rotation.x = -swing;
  c.armL.rotation.x = swing;
}

function getGroundYForFarmer(x, z) {
  let g = Math.max(islandHeight(x, z), 0.3);
  const bh = bridgeHeightAt(x, z);
  if (bh > -Infinity) g = Math.max(g, bh + 0.02);
  const rh = roadHeightAt(x, z);
  if (rh > -Infinity) g = Math.max(g, rh);
  return g;
}

function triggerCartFarmerHit(c, dx, dz, d) {
  if (c.state === 'splash' || c.state === 'fleeCart' || c.state === 'done') return;
  const gp = c.group.position;
  const onDirtBridge = (gp.x > -345 && gp.x < -125 && Math.abs(gp.z) < 18);
  cameraShake = Math.min(1.2, cameraShake + 0.35);
  CAR.speed *= 0.75;
  emitSparkles(gp.x, gp.y + 1.0, gp.z);
  emitVegChunks(gp.x, gp.y + 0.8, gp.z);
  if (onDirtBridge) {
    const sideSign = (gp.z >= 0) ? 1 : -1;
    c.state = 'splash';
    c.splashTimer = 1.6;
    c.splashStartX = gp.x;
    c.splashStartY = gp.y;
    c.splashStartZ = gp.z;
    c.splashEndX = gp.x + (Math.random() - 0.5) * 4;
    c.splashEndZ = gp.z + sideSign * (10 + Math.random() * 4);
    for (let i = 0; i < 3; i++) emitParticles(gp.x, gp.y, gp.z + sideSign * 4, 20, 0.7, 0.85, 1.0, 1.2);
  } else {
    c.state = 'knockedCart';
    c.knockedTimer = 1.2;
    c.group.rotation.x = -Math.PI * 0.5;
    setTimeout(() => { if (c.state === 'knockedCart') { c.group.rotation.x = 0; c.state = 'gotoPath'; c.pathIndex = 0; } }, 1200);
  }
}

/* ============================================================
总务处 + 坦克（循环维修）
============================================================ */
const tanks = [];
const shells = [];
const explosions = [];
let gaPhase = 'idle';
let gaTimer = 0;
let gaCooldown = 0;
let tankRef = null;
let repairSoldier = null;
const repairWorkers = [];
const BLAST_RADIUS = 15;

function makeSignTexture(text, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 148);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 86px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildGeneralAffairs() {
  const x = GA_X, z = GA_Z;
  const y = cityIslandHeight(x, z);
  const rotY = -0.42;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  cityGroup.add(g);
  const W = 26, D = 18, H = 13.5;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x7d838c, roughness: 0.86, metalness: 0.14 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xb6bcc4, roughness: 0.7, metalness: 0.25 });
  const darkGlassMat = new THREE.MeshStandardMaterial({ color: 0x0f1620, roughness: 0.35, metalness: 0.55 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), wallMat);
  body.position.y = H / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  for (let f = 1; f <= 2; f++) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(W + 0.7, 0.55, D + 0.7), trimMat);
    band.position.y = (H / 3) * f;
    band.castShadow = true;
    g.add(band);
  }
  for (let f = 0; f < 3; f++) {
    for (let i = -3; i <= 3; i++) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.0, 2.1), darkGlassMat);
      win.position.set(W / 2 + 0.05, 2.4 + f * 4.4, i * 2.6);
      g.add(win);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.7, 1.8), new THREE.MeshStandardMaterial({ color: 0xa8e4ff, emissive: 0x3a86c8, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.5 }));
      glow.position.set(W / 2 + 0.12, 2.4 + f * 4.4, i * 2.6);
      g.add(glow);
    }
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 1.8, 0.9, D + 1.8), CONCRETE_MAT);
  roof.position.y = H + 0.45;
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);
  const signTex = makeSignTexture('总 务 处', '#1d3320', '#7fe08a');
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.4 });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.9, 7.2), signMat);
  signBoard.position.set(W / 2 + 0.25, H - 2.0, 0);
  g.add(signBoard);
  const garageMat = new THREE.MeshStandardMaterial({ color: 0x3a4038, roughness: 0.8, metalness: 0.35 });
  const garage = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.6, 9.0), garageMat);
  garage.position.set(-W / 2 - 0.1, 2.3, 0);
  g.add(garage);
  for (let i = -4; i <= 4; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.3), trimMat);
    rib.position.set(-W / 2 - 0.18, 2.3 + i * 0.5, 0);
    g.add(rib);
  }
  const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.4, 4.0), CONCRETE_MAT);
  step.position.set(-W / 2 - 1.2, 0.2, 0);
  step.receiveShadow = true;
  g.add(step);
  cityGroup.add(g);
  const box = { x, z, hw: W / 2 + 0.8, hd: D / 2 + 0.8, rotY, disabled: false };
  solidBoxes.push(box);
  destructibles.push({ group: g, x, z, y, hw: W / 2, hd: D / 2, rotY, type: 'ga', destroyed: false, collapseT: 0, box, repairing: false, repairProgress: 0, repairAssigned: false, tiltX: (Math.random() - 0.5) * 0.35, tiltZ: (Math.random() - 0.5) * 0.35 });
  return g;
}
buildGeneralAffairs();

/* ============================================================
★ 消防总站（城市岛）
============================================================ */
function buildFireStation() {
  const x = FIRE_STATION_X, z = FIRE_STATION_Z;
  const y = cityIslandHeight(x, z);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = -2.4;
  cityGroup.add(g);
  const W = 22, D = 16, H = 8.5;
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc02020, roughness: 0.75, metalness: 0.15 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe8eaee, roughness: 0.7, metalness: 0.1 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.85, metalness: 0.2 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.7, metalness: 0.3 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), redMat);
  body.position.y = H / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(W + 0.25, 1.3, D + 0.25), whiteMat);
  stripe.position.y = H - 2.0;
  g.add(stripe);
  for (let i = -1; i <= 1; i++) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(5.4, 6.2, 0.35), whiteMat);
    frame.position.set(i * 6.2, 3.1, D / 2 + 0.12);
    g.add(frame);
    const door = new THREE.Mesh(new THREE.BoxGeometry(5.0, 5.8, 0.22), doorMat);
    door.position.set(i * 6.2, 2.9, D / 2 + 0.22);
    g.add(door);
    for (let k = 0; k < 5; k++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.16, 0.06), whiteMat);
      bar.position.set(i * 6.2, 0.8 + k * 1.15, D / 2 + 0.34);
      g.add(bar);
    }
  }
  const siren = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 1.0, 12), new THREE.MeshStandardMaterial({ color: 0xff4020, emissive: 0xff2000, emissiveIntensity: 1.2, roughness: 0.4 }));
  siren.position.set(0, H + 0.9, 0);
  siren.castShadow = true;
  g.add(siren);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(3.5, 12, 3.5), new THREE.MeshStandardMaterial({ color: 0xa03020, roughness: 0.9 }));
  tower.position.set(-W / 2 - 3.5, 6, -D / 2 + 2);
  tower.castShadow = true;
  tower.receiveShadow = true;
  g.add(tower);
  const towerTop = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.4, 4.0), whiteMat);
  towerTop.position.set(-W / 2 - 3.5, 12.2, -D / 2 + 2);
  g.add(towerTop);
  const signTex = makeSignTexture('消 防 总 站', '#7a1010', '#ff8080');
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.45 });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.8, 8.4), signMat);
  signBoard.position.set(W / 2 + 0.28, H - 3.2, 0);
  g.add(signBoard);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(W + 6, 0.2, 10), new THREE.MeshStandardMaterial({ color: 0x55585e, roughness: 0.95 }));
  pad.position.set(0, 0.1, D / 2 + 6);
  pad.receiveShadow = true;
  g.add(pad);
  solidBoxes.push({ x, z, hw: W / 2 + 0.8, hd: D / 2 + 0.8, rotY: -2.4, disabled: false });
  return g;
}
buildFireStation();

/* ============================================================
★ 维修站（城市岛）
============================================================ */
function buildRepairStation() {
  const x = REPAIR_STATION_X, z = REPAIR_STATION_Z;
  const y = cityIslandHeight(x, z);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = 1.05;
  cityGroup.add(g);
  const W = 18, D = 14, H = 7;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x6a6e74, roughness: 0.9, metalness: 0.15 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xe8a818, roughness: 0.7, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.75, metalness: 0.35 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), wallMat);
  body.position.y = H / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, 0.9, D + 0.3), yellowMat);
  stripe.position.y = H - 1.4;
  g.add(stripe);
  const door = new THREE.Mesh(new THREE.BoxGeometry(8.0, 5.5, 0.3), darkMat);
  door.position.set(0, 2.75, D / 2 + 0.12);
  g.add(door);
  for (let k = 0; k < 6; k++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.18, 0.08), yellowMat);
    bar.position.set(0, 0.6 + k * 0.95, D / 2 + 0.30);
    g.add(bar);
  }
  const signTex = makeSignTexture('维 修 站', '#4a3a08', '#ffe070');
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.4 });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.6, 6.8), signMat);
  signBoard.position.set(W / 2 + 0.26, H - 2.6, 0);
  g.add(signBoard);
  const partsMat = new THREE.MeshStandardMaterial({ color: 0x8a8e94, roughness: 0.6, metalness: 0.7 });
  for (let i = 0; i < 6; i++) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(0.9 + Math.random() * 0.5, 0.7 + Math.random() * 0.4, 0.7 + Math.random() * 0.5), partsMat);
    part.position.set(W / 2 + 1.5 + i * 1.1, 0.4, -2 + (i % 2) * 1.5);
    part.rotation.y = Math.random() * 1.2;
    part.castShadow = true;
    g.add(part);
  }
  const pad = new THREE.Mesh(new THREE.BoxGeometry(W + 10, 0.2, 12), new THREE.MeshStandardMaterial({ color: 0x55585e, roughness: 0.95 }));
  pad.position.set(0, 0.1, D / 2 + 5);
  pad.receiveShadow = true;
  g.add(pad);
  solidBoxes.push({ x, z, hw: W / 2 + 0.8, hd: D / 2 + 0.8, rotY: 1.05, disabled: false });
  return g;
}
buildRepairStation();

/* ============================================================
坦克模型
============================================================ */
function createTank() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x55603f, roughness: 0.86, metalness: 0.34, flatShading: true });
  const armorDark = new THREE.MeshStandardMaterial({ color: 0x3b4630, roughness: 0.9, metalness: 0.28, flatShading: true });
  const trackMat = new THREE.MeshStandardMaterial({ color: 0x1a1a18, roughness: 0.96, metalness: 0.12, flatShading: true });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x2a2e28, roughness: 0.68, metalness: 0.8 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x3a4038, roughness: 0.55, metalness: 0.85 });
  [-1, 1].forEach((s) => {
    const track = new THREE.Mesh(new THREE.BoxGeometry(13.6, 1.9, 1.9), trackMat);
    track.position.set(0, 0.95, s * 2.95);
    track.castShadow = true;
    track.receiveShadow = true;
    body.add(track);
    for (let i = -2; i <= 2; i++) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.6, 14), metalMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(i * 2.5, 0.95, s * 2.95);
      body.add(w);
    }
  });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(13.0, 2.3, 6.7), armorMat);
  hull.position.y = 2.65;
  hull.castShadow = true;
  hull.receiveShadow = true;
  body.add(hull);
  [-1, 1].forEach((s) => {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.7, 0.5), armorDark);
    skirt.position.set(0, 1.9, s * 3.55);
    skirt.castShadow = true;
    body.add(skirt);
  });
  const glacis = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.4, 6.7), armorDark);
  glacis.position.set(6.0, 2.2, 0);
  glacis.rotation.z = -0.28;
  glacis.castShadow = true;
  body.add(glacis);
  const turret = new THREE.Group();
  turret.position.set(-0.9, 3.85, 0);
  body.add(turret);
  const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.6, 2.0, 8), armorMat);
  turretBase.position.y = 1.0;
  turretBase.castShadow = true;
  turretBase.receiveShadow = true;
  turret.add(turretBase);
  const mantlet = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, 2.8), armorDark);
  mantlet.position.set(2.7, 1.05, 0);
  mantlet.castShadow = true;
  turret.add(mantlet);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.52, 8.6, 14), barrelMat);
  barrel.rotation.z = -Math.PI / 2;
  barrel.position.set(6.6, 1.05, 0);
  barrel.castShadow = true;
  turret.add(barrel);
  const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 1.3, 14), metalMat);
  muzzleBrake.rotation.z = -Math.PI / 2;
  muzzleBrake.position.set(10.6, 1.05, 0);
  muzzleBrake.castShadow = true;
  turret.add(muzzleBrake);
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.8, 10), armorDark);
  cupola.position.set(-1.4, 2.3, 0);
  cupola.castShadow = true;
  turret.add(cupola);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 4.5, 6), metalMat);
  antenna.position.set(-2.2, 4.0, 0.8);
  turret.add(antenna);
  g.userData.body = body;
  g.userData.turret = turret;
  return g;
}

function spawnTank() {
  if (tanks.length > 0) return;
  const sx = GA_X - 22;
  const sz = GA_Z - 4;
  const sy = cityIslandHeight(sx, sz);
  const mesh = createTank();
  mesh.position.set(sx, sy, sz);
  scene.add(mesh);
  const tk = { mesh, body: mesh.userData.body, turret: mesh.userData.turret, pos: new THREE.Vector3(sx, sy, sz), yaw: 0.6, speed: 0, fireCd: 2.0, recoil: 0, shotsFired: 0, state: 'combat', homeX: sx, homeZ: sz };
  tanks.push(tk);
  tankRef = tk;
  cameraShake = Math.min(1.4, cameraShake + 0.5);
}

function alertGeneralAffairs() {
  if (gaPhase !== 'idle') return;
  if (gaCooldown > 0) return;
  gaPhase = 'tankDeploying';
  gaTimer = 0;
}

function fireTankShell(tk) {
  const ox = tk.pos.x, oy = tk.pos.y + 4.95, oz = tk.pos.z;
  const aimX = CAR.pos.x, aimY = CAR.pos.y + 0.9, aimZ = CAR.pos.z;
  const dir = new THREE.Vector3(aimX - ox, aimY - oy, aimZ - oz).normalize();
  const origin = new THREE.Vector3(ox, oy, oz).addScaledVector(dir, 11.5);
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10), new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xff8000, emissiveIntensity: 3.5, roughness: 0.4, metalness: 0.6 }));
  g.add(ball);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(glow);
  scene.add(g);
  g.position.copy(origin);
  shells.push({ mesh: g, pos: origin.clone(), vel: dir.multiplyScalar(140), life: 3.2 });
  emitParticles(origin.x, origin.y, origin.z, 30, 1.0, 0.6, 0.15, 2.2);
  emitParticles(origin.x, origin.y, origin.z, 16, 0.9, 0.9, 0.9, 1.4);
  cameraShake = Math.min(1.3, cameraShake + 0.32);
}

function spawnExplosion(x, y, z, radius, dmg) {
  const R = radius || BLAST_RADIUS;
  const flash = new THREE.PointLight(0xffa040, 1100, R * 6, 2);
  flash.position.set(x, y, z);
  scene.add(flash);
  const coreGeo = new THREE.SphereGeometry(1, 16, 12);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.set(x, y, z);
  scene.add(core);
  const ringGeo = new THREE.RingGeometry(1, 1.35, 32);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.95, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.set(x, y + 0.35, z);
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);
  explosions.push({ light: flash, core, ring, t: 0, dur: 1.15, radius: R });
  emitParticles(x, y, z, 110, 1.0, 0.55, 0.12, 2.6);
  emitParticles(x, y, z, 55, 1.0, 0.90, 0.45, 1.7);
  emitParticles(x, y, z, 40, 0.45, 0.42, 0.40, 1.1);
  cameraShake = Math.min(1.9, cameraShake + 0.95);
}

function updateExplosions(dt) {
  for (let i = explosions.length - 1; i >= 0; i--) {
    const e = explosions[i];
    e.t += dt;
    const k = e.t / e.dur;
    if (k >= 1) {
      scene.remove(e.light);
      scene.remove(e.core);
      scene.remove(e.ring);
      e.core.geometry.dispose();
      e.core.material.dispose();
      e.ring.geometry.dispose();
      e.ring.material.dispose();
      explosions.splice(i, 1);
      continue;
    }
    const s = 1 + k * e.radius * 0.55;
    e.core.scale.setScalar(s);
    e.core.material.opacity = 1 - k;
    e.core.material.color.setHex(k < 0.30 ? 0xfff0c0 : (k < 0.62 ? 0xff9040 : 0x662010));
    e.light.intensity = 1100 * (1 - k) * (1 - k);
    e.ring.scale.setScalar(1 + k * e.radius * 0.95);
    e.ring.material.opacity = 0.95 * (1 - k);
  }
}

function launchPlayerCar() {
  if (CAR.launched || CAR.crashed) return;
  CAR.blastCount++;
  const isFirstBlast = (CAR.blastCount === 1);
  if (!isFirstBlast) {
    applyDamage(0.42);
    igniteCar();
    CAR.speed *= 0.3;
    cameraShake = Math.min(1.7, cameraShake + 0.75);
    emitSparkles(CAR.pos.x, CAR.pos.y + 1.0, CAR.pos.z);
    emitParticles(CAR.pos.x, CAR.pos.y + 1.0, CAR.pos.z, 40, 1.0, 0.55, 0.15, 1.8);
    return;
  }
  CAR.launched = true;
  CAR.launchT = 0;
  CAR.crashed = false;
  CAR.crashTimer = 0;
  CAR.speed = 0;
  CAR.boosting = false;
  CAR.stuck = false;
  const tx = RURAL_CX - CAR.pos.x;
  const tz = RURAL_CZ - CAR.pos.z;
  const tl = Math.max(1, Math.hypot(tx, tz));
  const T = 6.0;
  const g = 26;
  const hSpeed = tl / T;
  CAR.launchGravity = g;
  CAR.launchVel.set((tx / tl) * hSpeed, 0.5 * g * T, (tz / tl) * hSpeed);
  CAR.spinX = (Math.random() - 0.5) * 12;
  CAR.spinY = (Math.random() - 0.5) * 10;
  CAR.spinZ = (Math.random() - 0.5) * 12;
  emitSparkles(CAR.pos.x, CAR.pos.y + 1, CAR.pos.z);
  emitParticles(CAR.pos.x, CAR.pos.y + 1, CAR.pos.z, 50, 1.0, 0.55, 0.15, 2.4);
  cameraShake = Math.min(2.0, cameraShake + 1.6);
}

function applyBlast(x, y, z) {
  const dx = CAR.pos.x - x;
  const dy = (CAR.pos.y + 0.9) - y;
  const dz = CAR.pos.z - z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d < BLAST_RADIUS && !CAR.launched && !CAR.crashed) launchPlayerCar();
  for (let i = 0; i < policeCars.length; i++) {
    const pc = policeCars[i];
    if (pc.launched || pc.crashed) continue;
    const pdx = pc.pos.x - x, pdy = pc.pos.y + 0.9 - y, pdz = pc.pos.z - z;
    const pd = Math.sqrt(pdx * pdx + pdy * pdy + pdz * pdz);
    if (pd < BLAST_RADIUS * 1.35) launchPolice(pc);
  }
}

function detonate(x, y, z) {
  spawnExplosion(x, y, z, BLAST_RADIUS, 0);
  applyBlast(x, y, z);
  igniteAround(x, y, z, BLAST_RADIUS * 0.95);
}

function updateShells(dt) {
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i];
    s.life -= dt;
    s.vel.y -= 9.5 * dt;
    s.pos.addScaledVector(s.vel, dt);
    s.mesh.position.copy(s.pos);
    if (Math.random() < 0.85) emitParticles(s.pos.x, s.pos.y, s.pos.z, 1, 1.0, 0.55, 0.15, 0.35);
    const dx = s.pos.x - CAR.pos.x;
    const dy = s.pos.y - (CAR.pos.y + 0.9);
    const dz = s.pos.z - CAR.pos.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 3.4) { detonate(s.pos.x, s.pos.y, s.pos.z); scene.remove(s.mesh); shells.splice(i, 1); continue; }
    const gh = getGroundY(s.pos.x, s.pos.z, s.pos.y);
    if (s.pos.y <= gh + 0.35 || s.life <= 0) { detonate(s.pos.x, Math.max(gh + 0.4, s.pos.y), s.pos.z); scene.remove(s.mesh); shells.splice(i, 1); continue; }
  }
}

/* ============================================================
★ 坦克状态机更新（核心循环）
============================================================ */
function updateTanks(dt) {
  if (gaCooldown > 0) gaCooldown -= dt;
  if (gaPhase === 'tankDeploying') {
    gaTimer += dt;
    if (gaTimer > 1.6) { gaPhase = 'tankCombat'; gaTimer = 0; spawnTank(); }
  }
  if (repairSoldier) updateRepairSoldier(dt);
  for (let i = repairWorkers.length - 1; i >= 0; i--) updateRepairWorker(repairWorkers[i], dt, i);
  for (let i = tanks.length - 1; i >= 0; i--) {
    const tk = tanks[i];
    let moved = false;
    if (tk.state === 'combat') {
      const dx = CAR.pos.x - tk.pos.x;
      const dz = CAR.pos.z - tk.pos.z;
      const dist = Math.hypot(dx, dz);
      const worldAng = Math.atan2(-(CAR.pos.z - tk.pos.z), (CAR.pos.x - tk.pos.x));
      let rel = worldAng - tk.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      tk.turret.rotation.y += clamp(rel - tk.turret.rotation.y, -1.4 * dt, 1.4 * dt);
      let targetSpeed = dist > 28 ? 16 : 0;
      let desiredYaw = Math.atan2(-dz, dx);
      let diff = desiredYaw - tk.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      tk.yaw += clamp(diff, -0.85 * dt, 0.85 * dt);
      if (targetSpeed > tk.speed) tk.speed = Math.min(targetSpeed, tk.speed + 10 * dt);
      else tk.speed = Math.max(targetSpeed, tk.speed - 16 * dt);
      const fx = Math.cos(tk.yaw), fz = -Math.sin(tk.yaw);
      tk.pos.x += fx * tk.speed * dt;
      tk.pos.z += fz * tk.speed * dt;
      tk.pos.x = clamp(tk.pos.x, -830, 1300);
      tk.pos.z = clamp(tk.pos.z, -290, 290);
      moved = true;
      tk.fireCd -= dt;
      if (dist < 110 && tk.fireCd <= 0 && Math.abs(rel) < 0.5) {
        tk.fireCd = 3.4;
        tk.recoil = 1.0;
        fireTankShell(tk);
        tk.shotsFired++;
        if (tk.shotsFired >= 20) { tk.state = 'returning'; }
      }
    } else if (tk.state === 'returning') {
      const tX = REPAIR_STATION_X + 20;
      const tZ = REPAIR_STATION_Z + 10;
      const dx = tX - tk.pos.x;
      const dz = tZ - tk.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 12) { tk.state = 'atStation'; tk.speed = 0; gaPhase = 'tankAtStation'; gaTimer = 0; spawnRepairSoldier(tk); }
      else {
        const desiredYaw = Math.atan2(-dz, dx);
        let diff = desiredYaw - tk.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        tk.yaw += clamp(diff, -1.2 * dt, 1.2 * dt);
        const targetSpeed = Math.min(28, dist * 0.9);
        if (targetSpeed > tk.speed) tk.speed = Math.min(targetSpeed, tk.speed + 14 * dt);
        else tk.speed = Math.max(targetSpeed, tk.speed - 24 * dt);
        const fx = Math.cos(tk.yaw), fz = -Math.sin(tk.yaw);
        tk.pos.x += fx * tk.speed * dt;
        tk.pos.z += fz * tk.speed * dt;
        moved = true;
      }
      tk.turret.rotation.y += (0 - tk.turret.rotation.y) * Math.min(1, dt * 1.5);
    } else if (tk.state === 'atStation') { tk.speed = 0; }
    else if (tk.state === 'goHome') {
      const dx = tk.homeX - tk.pos.x;
      const dz = tk.homeZ - tk.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 9) { scene.remove(tk.mesh); tanks.splice(i, 1); tankRef = null; gaPhase = 'workersToMarket'; spawnRepairWorkers(); continue; }
      const desiredYaw = Math.atan2(-dz, dx);
      let diff = desiredYaw - tk.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      tk.yaw += clamp(diff, -1.0 * dt, 1.0 * dt);
      const targetSpeed = Math.min(24, dist * 0.8);
      if (targetSpeed > tk.speed) tk.speed = Math.min(targetSpeed, tk.speed + 12 * dt);
      else tk.speed = Math.max(targetSpeed, tk.speed - 20 * dt);
      const fx = Math.cos(tk.yaw), fz = -Math.sin(tk.yaw);
      tk.pos.x += fx * tk.speed * dt;
      tk.pos.z += fz * tk.speed * dt;
      moved = true;
    }
    if (moved) {
      let gh = Math.max(islandHeight(tk.pos.x, tk.pos.z), 0.2);
      const pbh = bridgeHeightAt(tk.pos.x, tk.pos.z);
      if (pbh > -Infinity && tk.pos.y > pbh - 1.5) gh = Math.max(gh, pbh);
      const prh = roadHeightAt(tk.pos.x, tk.pos.z);
      if (prh > -Infinity && tk.pos.y > prh - 1.5) gh = Math.max(gh, prh);
      tk.pos.y += (gh - tk.pos.y) * Math.min(1, dt * 6);
      const fx = Math.cos(tk.yaw), fz = -Math.sin(tk.yaw);
      const look = 5;
      const fh2 = islandHeight(tk.pos.x + fx * look, tk.pos.z + fz * look);
      const bh2 = islandHeight(tk.pos.x - fx * look, tk.pos.z - fz * look);
      tk.body.rotation.z = Math.atan2(fh2 - bh2, look * 2) * 0.8;
      tk.mesh.position.copy(tk.pos);
      tk.mesh.rotation.y = tk.yaw;
    }
    if (tk.recoil > 0) { tk.recoil = Math.max(0, tk.recoil - dt * 4); tk.turret.position.x = -0.9 + tk.recoil * 1.6; }
    else tk.turret.position.x = -0.9;
  }
}

/* ============================================================
★ 士兵模型（带步枪）
============================================================ */
function createSoldier() {
  const g = new THREE.Group();
  const camoMat = new THREE.MeshStandardMaterial({ color: 0x4a5a30, roughness: 0.9, flatShading: true });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22241c, roughness: 0.9, flatShading: true });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc8a070, roughness: 0.85, flatShading: true });
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.55, metalness: 0.7, flatShading: true });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.68, 0.32), camoMat);
  torso.position.y = 1.14;
  torso.castShadow = true;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.30, 0.26), skinMat);
  head.position.y = 1.62;
  g.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), camoMat);
  helmet.position.y = 1.68;
  g.add(helmet);
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.84, 0.20), camoMat);
  legL.position.set(-0.13, 0.42, 0);
  legL.castShadow = true;
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.84, 0.20), camoMat);
  legR.position.set(0.13, 0.42, 0);
  legR.castShadow = true;
  g.add(legR);
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.58, 0.15), camoMat);
  armL.position.set(-0.33, 1.12, 0);
  g.add(armL);
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.58, 0.15), camoMat);
  armR.position.set(0.33, 1.12, 0);
  g.add(armR);
  const gunGroup = new THREE.Group();
  const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.88), gunMat);
  gunBody.position.z = 0;
  gunGroup.add(gunBody);
  const gunStock = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.30), darkMat);
  gunStock.position.set(0, -0.04, 0.52);
  gunGroup.add(gunStock);
  const gunMag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.10), gunMat);
  gunMag.position.set(0, -0.11, 0.05);
  gunGroup.add(gunMag);
  gunGroup.position.set(0, 1.32, 0.26);
  gunGroup.rotation.set(0.32, 0, 0.28);
  g.add(gunGroup);
  g.userData.legL = legL;
  g.userData.legR = legR;
  g.userData.armL = armL;
  g.userData.armR = armR;
  return g;
}

function spawnRepairSoldier(tk) {
  if (repairSoldier) return;
  const g = createSoldier();
  const sx = tk.pos.x + 4;
  const sz = tk.pos.z + 3;
  const sy = Math.max(getGroundY(sx, sz, tk.pos.y), 0.6);
  g.position.set(sx, sy, sz);
  scene.add(g);
  repairSoldier = { group: g, x: sx, z: sz, y: sy, state: 'walkIn', timer: 0, targetX: REPAIR_STATION_X, targetZ: REPAIR_STATION_Z + 10, legL: g.userData.legL, legR: g.userData.legR, armL: g.userData.armL, armR: g.userData.armR };
}

function updateRepairSoldier(dt) {
  const s = repairSoldier;
  if (!s) return;
  s.timer += dt;
  const walkAnim = (t) => { const sw = Math.sin(t * 10) * 0.7; s.legL.rotation.x = sw; s.legR.rotation.x = -sw; s.armL.rotation.x = -sw * 0.6; s.armR.rotation.x = sw * 0.6; };
  if (s.state === 'walkIn') {
    const dx = s.targetX - s.group.position.x;
    const dz = s.targetZ - s.group.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 2.0) { s.state = 'inside'; s.timer = 0; s.group.visible = false; }
    else {
      const sp = 6;
      s.group.position.x += (dx / d) * sp * dt;
      s.group.position.z += (dz / d) * sp * dt;
      s.group.position.y = Math.max(getGroundY(s.group.position.x, s.group.position.z, s.group.position.y), 0.5);
      s.group.rotation.y = Math.atan2(dx, dz);
      walkAnim(elapsed);
    }
  } else if (s.state === 'inside') {
    if (s.timer > 2.5) { s.state = 'walkOut'; s.timer = 0; s.group.visible = true; s.group.position.set(REPAIR_STATION_X, Math.max(getGroundY(REPAIR_STATION_X, REPAIR_STATION_Z + 10, 999), 0.6), REPAIR_STATION_Z + 10); }
  } else if (s.state === 'walkOut') {
    const tX = tankRef ? tankRef.pos.x : REPAIR_STATION_X + 20;
    const tZ = tankRef ? tankRef.pos.z : REPAIR_STATION_Z + 10;
    const dx = tX - s.group.position.x;
    const dz = tZ - s.group.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 3.0) {
      scene.remove(s.group);
      repairSoldier = null;
      if (tankRef) { tankRef.state = 'goHome'; gaPhase = 'tankGoHome'; }
      return;
    } else {
      const sp = 6;
      s.group.position.x += (dx / d) * sp * dt;
      s.group.position.z += (dz / d) * sp * dt;
      s.group.position.y = Math.max(getGroundY(s.group.position.x, s.group.position.z, s.group.position.y), 0.5);
      s.group.rotation.y = Math.atan2(dx, dz);
      walkAnim(elapsed);
    }
  }
}

/* ============================================================
★ 维修工人（背着/拉着零件去市场）
============================================================ */
function createRepairWorker() {
  const rng = mulberry32(Math.floor(Math.random() * 1e9));
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.07 + rng() * 0.03, 0.5, 0.42 + rng() * 0.18), roughness: 0.9, flatShading: true });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xd08020, roughness: 0.9, flatShading: true });
  const pantMat = new THREE.MeshStandardMaterial({ color: 0x2a3040, roughness: 0.95, flatShading: true });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xe8a818, roughness: 0.85, flatShading: true });
  const partsMat = new THREE.MeshStandardMaterial({ color: 0x8a8e94, roughness: 0.6, metalness: 0.7, flatShading: true });
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 0.18), pantMat);
  legL.position.set(-0.12, 0.36, 0);
  legL.castShadow = true;
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 0.18), pantMat);
  legR.position.set(0.12, 0.36, 0);
  legR.castShadow = true;
  g.add(legR);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.28), shirtMat);
  torso.position.y = 1.02;
  torso.castShadow = true;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.27, 0.24), skinMat);
  head.position.y = 1.50;
  g.add(head);
  const hat = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), hatMat);
  hat.position.y = 1.56;
  g.add(hat);
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.13), shirtMat);
  armL.position.set(-0.30, 1.02, 0);
  g.add(armL);
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.13), shirtMat);
  armR.position.set(0.30, 1.02, 0);
  g.add(armR);
  const pack = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(0.22 + rng() * 0.2, 0.18 + rng() * 0.2, 0.18 + rng() * 0.2), partsMat);
    part.position.set((rng() - 0.5) * 0.5, 1.1 + i * 0.2, -0.3);
    part.rotation.set(rng() * 0.6, rng() * 0.6, rng() * 0.6);
    part.castShadow = true;
    pack.add(part);
  }
  g.add(pack);
  const handCart = new THREE.Group();
  const cartBed = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.1, 0.7), new THREE.MeshStandardMaterial({ color: 0x6a6e74, roughness: 0.8, metalness: 0.4 }));
  cartBed.position.y = 0.35;
  handCart.add(cartBed);
  for (let i = 0; i < 4; i++) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.4), partsMat);
    part.position.set((i % 2 - 0.5) * 0.45, 0.55 + Math.floor(i / 2) * 0.35, (i % 2 - 0.5) * 0.3);
    part.rotation.y = rng() * 0.7;
    part.castShadow = true;
    handCart.add(part);
  }
  [-1, 1].forEach((s) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 10), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 }));
    w.rotation.z = Math.PI / 2;
    w.position.set(s * 0.45, 0.14, 0.3);
    handCart.add(w);
  });
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.6), new THREE.MeshStandardMaterial({ color: 0x4a4e54, roughness: 0.6, metalness: 0.6 }));
  handle.position.set(0, 0.45, -0.5);
  handCart.add(handle);
  handCart.position.set(0, 0, -0.9);
  g.add(handCart);
  g.userData.legL = legL;
  g.userData.legR = legR;
  g.userData.armL = armL;
  g.userData.armR = armR;
  return g;
}

function spawnRepairWorkers() {
  const count = 3;
  for (let i = 0; i < count; i++) {
    const g = createRepairWorker();
    const sx = REPAIR_STATION_X + (i - 1) * 4.5;
    const sz = REPAIR_STATION_Z + 14;
    const sy = Math.max(getGroundY(sx, sz, 999), 0.6);
    g.position.set(sx, sy, sz);
    scene.add(g);
    repairWorkers.push({ group: g, x: sx, z: sz, state: 'toMarket', timer: 0, legL: g.userData.legL, legR: g.userData.legR, armL: g.userData.armL, armR: g.userData.armR, offset: (i - 1) * 3, repairT: 0, didRepair: false });
  }
}

function updateRepairWorker(w, dt, idx) {
  const walkAnim = () => { const sw = Math.sin(elapsed * 9 + idx) * 0.7; w.legL.rotation.x = sw; w.legR.rotation.x = -sw; w.armL.rotation.x = -sw * 0.5; w.armR.rotation.x = sw * 0.5; };
  if (w.state === 'toMarket') {
    const tX = MARKET_X - 14 + w.offset;
    const tZ = MARKET_Z - 6 + w.offset * 0.5;
    const dx = tX - w.group.position.x;
    const dz = tZ - w.group.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 3.0) { w.state = 'repairing'; w.repairT = 0; w.didRepair = false; }
    else {
      const sp = 24;
      w.group.position.x += (dx / d) * sp * dt;
      w.group.position.z += (dz / d) * sp * dt;
      w.group.position.y = Math.max(getGroundY(w.group.position.x, w.group.position.z, w.group.position.y), 0.5);
      w.group.rotation.y = Math.atan2(dx, dz);
      walkAnim();
    }
  } else if (w.state === 'repairing') {
    w.repairT += dt;
    const a = Math.sin(elapsed * 8 + idx * 2);
    w.armR.rotation.x = -0.8 + a * 0.6;
    w.armL.rotation.x = -0.3 + a * 0.3;
    if (Math.random() < 0.4) emitSparkles(w.group.position.x + (Math.random() - 0.5) * 2, w.group.position.y + 0.8, w.group.position.z + (Math.random() - 0.5) * 2);
    if (w.repairT > 4.0 && !w.didRepair) { w.didRepair = true; restoreMarketStalls(); }
    if (w.repairT > 6.5) { w.state = 'returning'; w.repairT = 0; }
  } else if (w.state === 'returning') {
    const tX = REPAIR_STATION_X + (idx - 1) * 4.5;
    const tZ = REPAIR_STATION_Z + 14;
    const dx = tX - w.group.position.x;
    const dz = tZ - w.group.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 3.0) {
      scene.remove(w.group);
      repairWorkers.splice(idx, 1);
      if (repairWorkers.length === 0) { gaPhase = 'idle'; gaCooldown = 8; }
      return;
    } else {
      const sp = 24;
      w.group.position.x += (dx / d) * sp * dt;
      w.group.position.z += (dz / d) * sp * dt;
      w.group.position.y = Math.max(getGroundY(w.group.position.x, w.group.position.z, w.group.position.y), 0.5);
      w.group.rotation.y = Math.atan2(dx, dz);
      walkAnim();
    }
  }
}

/* ============================================================
地面高度
============================================================ */
function getGroundY(x, z, curY) {
  let g = islandHeight(x, z);
  const bh = bridgeHeightAt(x, z);
  if (bh > -Infinity && (curY === undefined || curY > bh - 1.5)) { if (bh > g) g = bh; }
  const rh = roadHeightAt(x, z);
  if (rh > -Infinity && (curY === undefined || curY > rh - 1.5)) { if (rh > g) g = rh; }
  return g;
}

/* ============================================================
速度表
============================================================ */
const SPEEDO_MAX = 260;
const SPEEDO_START_ANGLE = -135;
const SPEEDO_END_ANGLE = 135;
const SPEEDO_RANGE = SPEEDO_END_ANGLE - SPEEDO_START_ANGLE;
const speedoPointerEl = document.getElementById('speedoPointer');
const speedoValueEl = document.getElementById('speedoValue');
const speedoGearEl = document.getElementById('speedoGear');

function speedToAngleDeg(speed) {
  const kmh = clamp(speed, 0, SPEEDO_MAX);
  return SPEEDO_START_ANGLE + (kmh / SPEEDO_MAX) * SPEEDO_RANGE;
}

(function buildSpeedometer() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const ticksG = document.getElementById('speedoTicks');
  const numbersG = document.getElementById('speedoNumbers');
  const redzoneG = document.getElementById('speedoRedzone');
  if (!ticksG) return;
  const CX = 100, CY = 100;
  const rz1 = speedToAngleDeg(200) * Math.PI / 180;
  const rz2 = speedToAngleDeg(260) * Math.PI / 180;
  const rzR = 92;
  const rzx1 = CX + Math.sin(rz1) * rzR;
  const rzy1 = CY - Math.cos(rz1) * rzR;
  const rzx2 = CX + Math.sin(rz2) * rzR;
  const rzy2 = CY - Math.cos(rz2) * rzR;
  const rzPath = document.createElementNS(svgNS, 'path');
  rzPath.setAttribute('d', `M ${rzx1} ${rzy1} A ${rzR} ${rzR} 0 0 1 ${rzx2} ${rzy2}`);
  rzPath.setAttribute('fill', 'none');
  rzPath.setAttribute('stroke', 'rgba(255,40,40,.72)');
  rzPath.setAttribute('stroke-width', '5');
  rzPath.setAttribute('stroke-linecap', 'round');
  redzoneG.appendChild(rzPath);
  for (let i = 0; i <= 26; i++) {
    const speed = i * 10;
    const angle = speedToAngleDeg(speed) * Math.PI / 180;
    const isMajor = i % 5 === 0;
    const rOuter = 86;
    const rInner = isMajor ? 66 : 78;
    const x1 = CX + Math.sin(angle) * rOuter;
    const y1 = CY - Math.cos(angle) * rOuter;
    const x2 = CX + Math.sin(angle) * rInner;
    const y2 = CY - Math.cos(angle) * rInner;
    const line = document.createElementNS(svgNS, 'line');
    line.setAttribute('x1', x1);
    line.setAttribute('y1', y1);
    line.setAttribute('x2', x2);
    line.setAttribute('y2', y2);
    line.setAttribute('stroke', isMajor ? 'rgba(255,220,150,.95)' : 'rgba(255,220,150,.42)');
    line.setAttribute('stroke-width', isMajor ? '2.6' : '1.2');
    line.setAttribute('stroke-linecap', 'round');
    ticksG.appendChild(line);
    if (isMajor) {
      const rText = 50;
      const tx = CX + Math.sin(angle) * rText;
      const ty = CY - Math.cos(angle) * rText;
      const text = document.createElementNS(svgNS, 'text');
      text.setAttribute('x', tx);
      text.setAttribute('y', ty);
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('dominant-baseline', 'middle');
      text.setAttribute('fill', speed >= 200 ? 'rgba(255,100,80,.95)' : 'rgba(255,225,150,.9)');
      text.setAttribute('font-family', 'Menlo, Consolas, monospace');
      text.setAttribute('font-size', '11.5');
      text.setAttribute('font-weight', '700');
      text.textContent = speed;
      numbersG.appendChild(text);
    }
  }
})();

function updateSpeedoDisplay(kmh, gear) {
  if (speedoPointerEl) speedoPointerEl.setAttribute('transform', `rotate(${speedToAngleDeg(kmh)}, 100, 100)`);
  if (speedoValueEl) {
    const v = Math.round(kmh);
    speedoValueEl.textContent = v;
    if (v >= 200) speedoValueEl.setAttribute('fill', '#ff3030');
    else if (v >= 130) speedoValueEl.setAttribute('fill', '#ffa030');
    else speedoValueEl.setAttribute('fill', '#ffc400');
  }
  if (speedoGearEl) {
    speedoGearEl.textContent = gear;
    if (gear === 'R') speedoGearEl.setAttribute('fill', 'rgba(255,140,100,.95)');
    else if (gear === 'D') speedoGearEl.setAttribute('fill', 'rgba(140,220,255,.95)');
    else if (gear === 'B') speedoGearEl.setAttribute('fill', 'rgba(100,240,255,1)');
    else if (gear === 'F') speedoGearEl.setAttribute('fill', 'rgba(255,120,60,1)');
    else speedoGearEl.setAttribute('fill', 'rgba(200,200,200,.85)');
  }
}

/* ============================================================
方向盘 / 踏板 / 氮气 / 车灯 / 砍树按钮
============================================================ */
const steeringEl = document.getElementById('steering');
const steeringInnerEl = document.getElementById('steeringInner');
let steerAngle = 0;
const STEER_MAX = 2.35;
let steerActiveId = null;
let steerLastAngle = 0;
let steerDragging = false;

function getSteeringCenter() {
  const r = steeringEl.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

steeringEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  const c = getSteeringCenter();
  steerLastAngle = Math.atan2(e.clientY - c.y, e.clientX - c.x);
  steerActiveId = e.pointerId;
  steerDragging = true;
  try { steeringEl.setPointerCapture(e.pointerId); } catch (err) {}
  steeringEl.style.cursor = 'grabbing';
}, { passive: false });

window.addEventListener('pointermove', (e) => {
  if (e.pointerId !== steerActiveId || !steerDragging) return;
  const c = getSteeringCenter();
  const cur = Math.atan2(e.clientY - c.y, e.clientX - c.x);
  let diff = cur - steerLastAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  steerAngle = clamp(steerAngle + diff, -STEER_MAX, STEER_MAX);
  steerLastAngle = cur;
});

function endSteer(e) {
  if (e.pointerId !== steerActiveId) return;
  steerActiveId = null;
  steerDragging = false;
  steeringEl.style.cursor = 'grab';
}
window.addEventListener('pointerup', endSteer);
window.addEventListener('pointercancel', endSteer);

const pedalGasEl = document.getElementById('pedalGas');
const pedalBrakeEl = document.getElementById('pedalBrake');
let gasPressed = false;
let brakePressed = false;

function bindPedal(el, onDown, onUp) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    try { el.setPointerCapture(e.pointerId); } catch (err) {}
    onDown();
  }, { passive: false });
  const up = (e) => { e.stopPropagation(); onUp(); };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

bindPedal(pedalGasEl, () => { gasPressed = true; pedalGasEl.classList.add('pressed'); }, () => { gasPressed = false; pedalGasEl.classList.remove('pressed'); });
bindPedal(pedalBrakeEl, () => { brakePressed = true; pedalBrakeEl.classList.add('pressed'); }, () => { brakePressed = false; pedalBrakeEl.classList.remove('pressed'); });

const btnBoost = document.getElementById('btnBoost');
const boostFuelFill = document.getElementById('boostFuelFill');
const uiBoost = document.getElementById('uiBoost');
let boostPressed = false;
btnBoost.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); boostPressed = true; try { btnBoost.setPointerCapture(e.pointerId); } catch (err) {} }, { passive: false });
btnBoost.addEventListener('pointerup', (e) => { e.stopPropagation(); boostPressed = false; });
btnBoost.addEventListener('pointercancel', () => { boostPressed = false; });
btnBoost.addEventListener('lostpointercapture', () => { boostPressed = false; });
btnBoost.addEventListener('contextmenu', (e) => e.preventDefault());

const lights = { low: false, high: false, left: false, right: false };

function updateLightButtonUI() {
  document.querySelectorAll('.lightBtn').forEach((btn) => {
    const type = btn.dataset.light;
    const on = lights[type];
    btn.classList.toggle('on', on && type !== 'left' && type !== 'right');
    btn.classList.toggle('turnOn', on && (type === 'left' || type === 'right'));
  });
}

document.querySelectorAll('.lightBtn').forEach((btn) => {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const type = btn.dataset.light;
    if (type === 'left') { lights.left = !lights.left; if (lights.left) lights.right = false; }
    else if (type === 'right') { lights.right = !lights.right; if (lights.right) lights.left = false; }
    else { lights[type] = !lights[type]; if (type === 'high' && lights.high) lights.low = true; }
    updateLightButtonUI();
    applyLightState();
  }, { passive: false });
});

function applyLightState() {
  const lowI = lights.low ? 720 : 0;
  lowBeamLights.forEach((l) => { l.intensity = lowI; });
  const highI = lights.high ? 4200 : 0;
  highBeamLights.forEach((l) => { l.intensity = highI; });
  headFill.intensity = lights.high ? 26 : (lights.low ? 14 : 0);
  headFill.color.setHex(lights.high ? 0xfff8e8 : 0xffe4b0);
  headFill.distance = lights.high ? 24 : 16;
  if (lights.high) { MAT.headlight.emissiveIntensity = 14; MAT.headlight.emissive.setHex(0xfff8e8); }
  else if (lights.low) { MAT.headlight.emissiveIntensity = 9; MAT.headlight.emissive.setHex(0xffe8b0); }
  else { MAT.headlight.emissiveIntensity = 5; MAT.headlight.emissive.setHex(0xfff0c0); }
  const glowOp = lights.high ? 0.30 : (lights.low ? 0.16 : 0);
  beamGlows.forEach((g) => { g.material.opacity = glowOp; g.material.color.setHex(lights.high ? 0xfff8e8 : 0xffe8b0); });
  turnSignalMeshes.left.forEach((m) => { m.visible = lights.left; });
  turnSignalMeshes.right.forEach((m) => { m.visible = lights.right; });
}
updateLightButtonUI();
applyLightState();

const btnAxe = document.getElementById('btnAxe');
const uiChop = document.getElementById('uiChop');
btnAxe.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); triggerAxeSwing(); }, { passive: false });

function triggerAxeSwing() {
  if (axeSwingTime > 0) axeSwingTime = 0;
  axeSwingTime = AXE_SWING_DURATION;
  axeHasHit = false;
  btnAxe.classList.add('hit');
  setTimeout(() => btnAxe.classList.remove('hit'), 350);
}

function nearestTreeInRange(range) {
  let best = null, bestD = Infinity;
  for (const tree of trees) {
    if (tree.broken) continue;
    const d = Math.hypot(tree.x - CAR.pos.x, tree.z - CAR.pos.z);
    if (d < bestD) { bestD = d; best = tree; }
  }
  if (best && bestD < range) return { tree: best, dist: bestD };
  return null;
}

const keys = Object.create(null);
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyF') { lights.high = !lights.high; if (lights.high) lights.low = true; updateLightButtonUI(); applyLightState(); }
  if (e.code === 'KeyG') { lights.low = !lights.low; updateLightButtonUI(); applyLightState(); }
  if (e.code === 'KeyQ') { lights.left = !lights.left; if (lights.left) lights.right = false; updateLightButtonUI(); applyLightState(); }
  if (e.code === 'KeyR') { lights.right = !lights.right; if (lights.right) lights.left = false; updateLightButtonUI(); applyLightState(); }
  if (e.code === 'Space') triggerAxeSwing();
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') boostPressed = true;
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') boostPressed = false;
});
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; boostPressed = false; gasPressed = false; brakePressed = false; });

const canvasEl = renderer.domElement;
let cameraYawOffset = 0;
let cameraPitchOffset = 0;
let lookPointerId = null;
let lastLookX = 0, lastLookY = 0;
canvasEl.style.cursor = 'grab';

function onLookDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (lookPointerId === null) { lookPointerId = e.pointerId; lastLookX = e.clientX; lastLookY = e.clientY; }
}
function onLookMove(e) {
  if (e.pointerId !== lookPointerId) return;
  const dx = e.clientX - lastLookX;
  const dy = e.clientY - lastLookY;
  lastLookX = e.clientX;
  lastLookY = e.clientY;
  const sens = (e.pointerType === 'touch' || e.pointerType === 'pen') ? 0.0035 : 0.0024;
  cameraYawOffset -= dx * sens;
  cameraYawOffset = clamp(cameraYawOffset, -1.3, 1.3);
  cameraPitchOffset -= dy * sens;
  cameraPitchOffset = clamp(cameraPitchOffset, -0.7, 0.7);
}
function onLookUp(e) { if (e.pointerId === lookPointerId) lookPointerId = null; }
window.addEventListener('pointerdown', onLookDown, { passive: true });
window.addEventListener('pointermove', onLookMove, { passive: true });
window.addEventListener('pointerup', onLookUp, { passive: true });
window.addEventListener('pointercancel', onLookUp, { passive: true });
window.addEventListener('contextmenu', e => e.preventDefault());

/* ============================================================
损伤 / 修复
============================================================ */
const uiDamage = document.getElementById('uiDamage');
const damageFill = document.getElementById('damageFill');
const btnWrench = document.getElementById('btnWrench');

function applyDamage(amount) {
  if (CAR.damage >= 1) return;
  CAR.damage = clamp(CAR.damage + amount, 0, 1);
  const baseColor = CAR.onFire ? PAINT_ORIGINAL.clone().lerp(PAINT_BURNT, 0.55) : PAINT_ORIGINAL.clone();
  const c = baseColor.lerp(PAINT_DAMAGED, CAR.damage);
  MAT.paint.color.copy(c);
  MAT.paint.roughness = lerp(0.2, 0.75, CAR.damage);
  const visibleDents = Math.floor(CAR.damage * dentMeshes.length);
  dentMeshes.forEach((m, i) => {
    if (i < visibleDents) { m.visible = true; m.scale.setScalar(0.5 + CAR.damage * 0.9); }
    else m.visible = false;
  });
  if (CAR.damage < 0.2) { uiDamage.textContent = '完好'; uiDamage.style.color = '#8fd08f'; }
  else if (CAR.damage < 0.5) { uiDamage.textContent = '轻伤'; uiDamage.style.color = '#ffd070'; }
  else if (CAR.damage < 0.8) { uiDamage.textContent = '重伤'; uiDamage.style.color = '#ff9040'; }
  else if (CAR.damage < 1) { uiDamage.textContent = '濒临报废'; uiDamage.style.color = '#ff3030'; }
  else { uiDamage.textContent = '已报废'; uiDamage.style.color = '#ff1010'; }
  damageFill.style.width = (CAR.damage * 100) + '%';
  if (CAR.damage >= 1) { CAR.stuck = true; }
  if (CAR.damage > 0.05 || CAR.stuck || CAR.onFire) btnWrench.classList.add('show');
}

function repairCar() {
  if (CAR.damage <= 0 && !CAR.stuck && !CAR.crashed && !CAR.launched && !CAR.onFire) return;
  CAR.jumpTimer = 1.0;
  CAR.damage = 0;
  CAR.stuck = false;
  CAR.speed = 0;
  CAR.launched = false;
  CAR.crashed = false;
  CAR.crashTimer = 0;
  carBody.rotation.set(0, 0, 0);
  carBody.scale.set(1, 1, 1);
  carBody.position.y = 0;
  MAT.paint.color.copy(PAINT_ORIGINAL);
  MAT.paint.roughness = 0.2;
  dentMeshes.forEach(m => { m.visible = false; m.scale.setScalar(0.001); });
  extinguishCar();
  uiDamage.textContent = '完好';
  uiDamage.style.color = '#8fd08f';
  damageFill.style.width = '0%';
  btnWrench.classList.remove('show');
  emitSparkles(CAR.pos.x, CAR.pos.y + 0.8, CAR.pos.z);
}
btnWrench.addEventListener('pointerdown', (e) => { e.stopPropagation(); repairCar(); });

/* 探测器 / 挖掘 */
const detectorEl = document.getElementById('detector');
const sigFill = document.getElementById('sigFill');
const detStatus = document.getElementById('detStatus');
const sigHint = document.getElementById('sigHint');
const needleEl = document.getElementById('needle');
const digWrap = document.getElementById('digWrap');
const digFill = document.getElementById('digFill');
const btnDig = document.getElementById('btnDig');
const uiFound = document.getElementById('uiFound');
const uiHint = document.getElementById('uiHint') || { textContent: '' };
const uiCity = document.getElementById('uiCity') || { textContent: '', style: {} };

let nearest = null, nearestDist = Infinity, nearestSignal = 0;
const SIGNAL_RANGE = 78;
const DIG_RANGE = 5.5;

function updateDetector() {
  nearest = null;
  nearestDist = Infinity;
  for (const c of chests) {
    if (c.data.found) continue;
    const dx = c.data.pos.x - CAR.pos.x;
    const dz = c.data.pos.z - CAR.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < nearestDist) { nearestDist = d; nearest = c; }
  }
  if (!nearest) {
    sigFill.style.width = '0%';
    detStatus.textContent = '无信号';
    sigHint.textContent = '所有宝藏已找到';
    detectorEl.classList.remove('hot');
    needleEl.classList.remove('show');
    btnDig.classList.remove('ready');
    return;
  }
  nearestSignal = Math.max(0, 1 - nearestDist / SIGNAL_RANGE);
  sigFill.style.width = (Math.pow(nearestSignal, 1.6) * 100).toFixed(1) + '%';
  if (nearestDist < DIG_RANGE) { detStatus.textContent = '就在附近'; detStatus.style.color = '#ffdc70'; }
  else if (nearestSignal > 0.6) { detStatus.textContent = '非常近'; detStatus.style.color = '#ffcc55'; }
  else if (nearestSignal > 0.3) { detStatus.textContent = '附近'; detStatus.style.color = '#e8c080'; }
  else if (nearestSignal > 0) { detStatus.textContent = '微弱信号'; detStatus.style.color = '#c8b088'; }
  else { detStatus.textContent = '无信号'; detStatus.style.color = '#a89070'; }
  detectorEl.classList.toggle('hot', nearestSignal > 0.5);
  sigHint.textContent = nearestSignal > 0 ? ('约 ' + Math.round(nearestDist) + ' 米') : '开车继续搜索…';
  if (nearestSignal > 0.06) {
    needleEl.classList.add('show');
    const targetAngle = Math.atan2(nearest.data.pos.x - CAR.pos.x, nearest.data.pos.z - CAR.pos.z);
    const camYaw = CAR.yaw + cameraYawOffset;
    needleEl.style.transform = `translateX(-50%) rotate(${(targetAngle - camYaw) * 180 / Math.PI}deg)`;
  } else needleEl.classList.remove('show');
  const canDig = nearestDist < DIG_RANGE && !nearest.revealed && !CAR.stuck;
  btnDig.classList.toggle('ready', canDig);
  if (canDig && (keys['KeyE'] || btnDigPressed) && Math.abs(CAR.speed) < 1.5) startDigging();
  else stopDigging();
}

let diggingActive = false, diggingTarget = null, digProgress = 0;
function startDigging() {
  if (!nearest || nearest.revealed) return;
  if (nearestDist >= DIG_RANGE) return;
  if (Math.abs(CAR.speed) > 1.5) return;
  diggingActive = true;
  diggingTarget = nearest;
}
function stopDigging() {
  if (!diggingActive) return;
  diggingActive = false;
  diggingTarget = null;
  digProgress = 0;
  digWrap.classList.remove('show');
  digFill.style.width = '0%';
}

function updateDigging(dt) {
  if (!diggingActive || !diggingTarget) { digWrap.classList.remove('show'); return; }
  digProgress += dt / 1.8;
  digWrap.classList.add('show');
  digFill.style.width = (digProgress * 100).toFixed(0) + '%';
  if (digProgress >= 1) {
    const c = diggingTarget;
    c.revealed = true;
    c.mesh.visible = true;
    c.liftT = 0;
    diggingActive = false;
    diggingTarget = null;
    digProgress = 0;
    digWrap.classList.remove('show');
  }
}

let btnDigPressed = false;
btnDig.addEventListener('pointerdown', (e) => { e.stopPropagation(); btnDigPressed = true; startDigging(); });
btnDig.addEventListener('pointerup', (e) => { e.stopPropagation(); btnDigPressed = false; stopDigging(); });
btnDig.addEventListener('pointercancel', () => { btnDigPressed = false; stopDigging(); });
btnDig.addEventListener('pointerleave', () => { btnDigPressed = false; stopDigging(); });

const beamGeo = new THREE.CylinderGeometry(0.5, 0.9, 16, 16, 1, true);
const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd870, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
const beam = new THREE.Mesh(beamGeo, beamMat);
beam.visible = false;
scene.add(beam);

function updateChests(dt) {
  for (const c of chests) {
    if (!c.revealed) continue;
    if (c.liftT < 1) {
      c.liftT = Math.min(1, c.liftT + dt * 1.4);
      const e = 1 - Math.pow(1 - c.liftT, 3);
      c.mesh.scale.setScalar(e);
      c.mesh.position.y = c.data.pos.y + (1 - e) * -0.5;
      if (c.liftT >= 1 && !c.data.found) setTimeout(() => openChest(c), 500);
    }
  }
}

function openChest(c) {
  if (c.data.found) return;
  const startY = c.mesh.userData.lid.position.y;
  const startT = performance.now();
  function animLid() {
    const t = Math.min(1, (performance.now() - startT) / 700);
    const e = 1 - Math.pow(1 - t, 3);
    c.mesh.userData.lid.rotation.x = -e * 1.9;
    c.mesh.userData.lid.position.y = startY + e * 0.2;
    c.mesh.userData.lid.position.z = -e * 0.3;
    if (t < 1) requestAnimationFrame(animLid);
  }
  animLid();
  setTimeout(() => {
    beam.position.set(c.data.pos.x, c.data.pos.y + 8, c.data.pos.z);
    beam.visible = true;
    beamMat.opacity = 0.8;
    const t0 = performance.now();
    function animBeam() {
      const t = Math.min(1, (performance.now() - t0) / 1600);
      beam.scale.set(1 + t * 1.5, 0.5 + t * 1.8, 1 + t * 1.5);
      beamMat.opacity = 0.8 * (1 - t);
      if (t < 1) requestAnimationFrame(animBeam);
      else beam.visible = false;
    }
    animBeam();
  }, 700);
  c.data.found = true;
  updateFoundCount();
  setTimeout(() => {
    const s0 = performance.now();
    function shrink() {
      const t = Math.min(1, (performance.now() - s0) / 500);
      c.mesh.scale.setScalar(1 - t);
      if (t < 1) requestAnimationFrame(shrink);
      else c.mesh.visible = false;
    }
    shrink();
  }, 2200);
}

function updateFoundCount() {
  const found = TREASURES.filter(t => t.found).length;
  uiFound.textContent = found;
  if (found >= 5) uiHint.textContent = '所有宝藏已找到！你是真正的寻宝者。';
  else uiHint.textContent = '还有 ' + (5 - found) + ' 个宝藏沉睡在岛上…';
}

function createDust() {
  const COUNT = 900;
  const positions = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    const radius = 25 + Math.random() * 165;
    const angle = Math.random() * Math.PI * 2;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = Math.random() * 46 - 1;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0x9ec8ff, size: 0.08, sizeAttenuation: true, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
  return new THREE.Points(geo, mat);
}
const dust = createDust();
scene.add(dust);

const composer = new EffectComposer(renderer);
composer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.6 : 2));
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.58, 0.55, 0.82);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.6 : 2));
  renderer.setSize(w, h);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.6 : 2));
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

/* ============================================================
主循环
============================================================ */
const clock = new THREE.Clock();
let elapsed = 0;

function collideGuardRails(pos) {
  for (let i = 0; i < guardRails.length; i++) {
    const g = guardRails[i];
    const mdx = pos.x - g.mx;
    const mdz = pos.z - g.mz;
    if (mdx * mdx + mdz * mdz > 90) continue;
    const ex = g.x2 - g.x1, ez = g.z2 - g.z1;
    const len2 = ex * ex + ez * ez;
    if (len2 < 1e-6) continue;
    let t = ((pos.x - g.x1) * ex + (pos.z - g.z1) * ez) / len2;
    t = clamp(t, 0, 1);
    const px = g.x1 + ex * t;
    const pz = g.z1 + ez * t;
    const dx = pos.x - px, dz = pos.z - pz;
    const d = Math.hypot(dx, dz);
    const R = CAR_RADIUS + 0.32;
    if (d < R) {
      if (d < 0.0001) { pos.x += 0.5; pos.z += 0.5; continue; }
      const push = R - d;
      pos.x += (dx / d) * push;
      pos.z += (dz / d) * push;
      if (push > 0.03) {
        const impact = Math.abs(CAR.speed);
        if (impact > 8 && CAR.railHitCooldown <= 0) {
          CAR.railHitCooldown = 0.35;
          applyDamage(clamp(impact * 0.00030, 0.002, 0.010));
          cameraShake = Math.min(0.9, cameraShake + 0.18);
          emitSparkles(pos.x, pos.y + 0.7, pos.z);
        }
      }
    }
  }
}

function collideCrops(pos) {
  for (let i = 0; i < crops.length; i++) {
    const c = crops[i];
    if (c.dead) continue;
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d < c.r + CAR_RADIUS * 0.65) {
      c.dead = true;
      c.mesh.scale.set(c.mesh.scale.x * 1.4, c.mesh.scale.y * 0.10, c.mesh.scale.z * 1.4);
      c.mesh.position.y = 0.06;
      c.mesh.material.color.setHex(0x4a4a20);
      c.mesh.material.roughness = 1.0;
      emitVegChunks(c.x, CAR.pos.y + 0.3, c.z);
      CAR.speed *= 0.985;
    }
  }
}

function collideStatic(pos) {
  for (let t = 0; t < trees.length; t++) {
    const tree = trees[t];
    if (tree.broken) continue;
    const dx = pos.x - tree.x;
    const dz = pos.z - tree.z;
    const d = Math.hypot(dx, dz);
    const hitR = tree.r + CAR_RADIUS;
    if (d < hitR && d > 0.0001) {
      const impactSpeed = Math.abs(CAR.speed);
      const dir = new THREE.Vector3(-dx, 0, -dz).normalize();
      breakTree(tree, dir, impactSpeed);
      const dmg = clamp(impactSpeed * 0.0028 + 0.005, 0.005, 0.038);
      applyDamage(dmg);
      CAR.speed *= 0.65;
      pos.x += dir.x * 0.35;
      pos.z += dir.z * 0.35;
    }
  }
  for (let i = 0; i < pillars.length; i++) {
    const p = pillars[i];
    const dx = pos.x - p.x;
    const dz = pos.z - p.z;
    const d = Math.hypot(dx, dz);
    const minD = p.r + CAR_RADIUS;
    if (d < minD && d > 0.001) {
      const push = minD - d;
      const nx = dx / d, nz = dz / d;
      pos.x += nx * push;
      pos.z += nz * push;
      const impact = Math.abs(CAR.speed);
      if (impact > 4) applyDamage(clamp(impact * 0.0016, 0.004, 0.028));
      CAR.speed *= 0.32;
      cameraShake = Math.min(1.0, cameraShake + 0.25);
      emitSparkles(pos.x, pos.y + 0.8, pos.z);
    }
  }
  collideCrops(pos);
  collideSolidBoxes(pos, CAR_RADIUS);
  collideMarketStalls(pos);
  collideGuardRails(pos);
}

function collideCityTowers(pos) {
  for (let i = 0; i < cityTowers.length; i++) {
    const t = cityTowers[i];
    const dx = pos.x - t.x;
    const dz = pos.z - t.z;
    const d = Math.hypot(dx, dz);
    if (d > t.ro + 6) continue;
    const onRoof = CAR.pos.y > t.roofY - 6;
    if (onRoof) continue;
    const minCore = t.coreR + CAR_RADIUS * 0.6;
    if (d < minCore && d > 0.001) {
      const push = minCore - d;
      pos.x += (dx / d) * push;
      pos.z += (dz / d) * push;
      CAR.speed *= 0.55;
    }
    if (d > t.ri + 0.3 && d < t.ro + 3) {
      const h = towerHeightAt(t, pos.x, pos.z, CAR.pos.y);
      if (h > -Infinity && Math.abs(h - CAR.pos.y) < 5) {
        const maxR = t.ro - CAR_RADIUS * 0.35;
        if (d > maxR) {
          const push = d - maxR;
          pos.x -= (dx / d) * push * 1.4;
          pos.z -= (dz / d) * push * 1.4;
          const impact = Math.abs(CAR.speed);
          CAR.speed *= 0.55;
          if (impact > 5 && CAR.railHitCooldown <= 0) {
            CAR.railHitCooldown = 0.35;
            applyDamage(clamp(impact * 0.0003, 0.002, 0.010));
            cameraShake = Math.min(0.9, cameraShake + 0.16);
            emitSparkles(pos.x, pos.y + 0.7, pos.z);
          }
        }
      }
    }
  }
}

function collidePlayerWithAICars(dt) {
  for (let i = 0; i < aiCars.length; i++) {
    const c = aiCars[i];
    if (c._hitCooldown) c._hitCooldown = Math.max(0, c._hitCooldown - dt);
    const dx = CAR.pos.x - c.mesh.position.x;
    const dz = CAR.pos.z - c.mesh.position.z;
    const d2 = dx * dx + dz * dz;
    const minD = 3.0;
    if (d2 < minD * minD && d2 > 0.0001) {
      const d = Math.sqrt(d2);
      const nx = dx / d, nz = dz / d;
      const push = minD - d;
      CAR.pos.x += nx * push * 0.85;
      CAR.pos.z += nz * push * 0.85;
      const impact = Math.abs(CAR.speed);
      CAR.speed *= 0.55;
      if (impact > 5 && (!c._hitCooldown || c._hitCooldown <= 0)) {
        c._hitCooldown = 0.55;
        applyDamage(clamp(impact * 0.0009, 0.002, 0.014));
        cameraShake = Math.min(0.9, cameraShake + 0.22);
        emitSparkles((CAR.pos.x + c.mesh.position.x) * 0.5, CAR.pos.y + 0.7, (CAR.pos.z + c.mesh.position.z) * 0.5);
      }
    }
  }
}

function checkPotholes() {
  for (let i = 0; i < potholes.length; i++) {
    const p = potholes[i];
    const dx = CAR.pos.x - p.x;
    const dz = CAR.pos.z - p.z;
    const d2 = dx * dx + dz * dz;
    const rr = p.r + CAR_RADIUS * 0.7;
    if (d2 < rr * rr) {
      const strength = clamp(1 - Math.sqrt(d2) / rr, 0, 1);
      const spd = Math.abs(CAR.speed);
      if (spd > 2) {
        CAR.wobble = Math.max(CAR.wobble, 0.055 * strength * clamp(spd / 22, 0.4, 1.6));
        CAR.speed *= 0.985;
      }
    }
  }
}

function updateCar(dt) {
  if (CAR.launched) {
    CAR.launchT += dt;
    CAR.launchVel.y -= CAR.launchGravity * dt;
    CAR.pos.x += CAR.launchVel.x * dt;
    CAR.pos.y += CAR.launchVel.y * dt;
    CAR.pos.z += CAR.launchVel.z * dt;
    carBody.rotation.x += CAR.spinX * dt;
    carBody.rotation.y += CAR.spinY * dt;
    carBody.rotation.z += CAR.spinZ * dt;
    carPivot.position.copy(CAR.pos);
    carPivot.rotation.y = CAR.yaw;
    shadowGroup.position.set(CAR.pos.x, CAR.pos.y + 0.012, CAR.pos.z);
    shadowGroup.rotation.y = CAR.yaw;
    if (Math.random() < 0.55) emitParticles(CAR.pos.x, CAR.pos.y, CAR.pos.z, 2, 0.9, 0.5, 0.15, 0.5);
    const gy = Math.max(islandHeight(CAR.pos.x, CAR.pos.z), 0.2);
    if ((CAR.pos.y <= gy && CAR.launchT > 0.8) || CAR.launchT > 11) {
      CAR.pos.y = gy;
      CAR.launched = false;
      CAR.crashed = true;
      CAR.crashTimer = 6.0;
      CAR.damage = 0.95;
      damageFill.style.width = '95%';
      uiDamage.textContent = '濒临报废';
      uiDamage.style.color = '#ff3030';
      btnWrench.classList.add('show');
      spawnExplosion(CAR.pos.x, CAR.pos.y + 1.2, CAR.pos.z, 12, 0);
      igniteAround(CAR.pos.x, CAR.pos.y + 1.2, CAR.pos.z, 13);
      igniteCar();
      emitParticles(CAR.pos.x, CAR.pos.y + 0.6, CAR.pos.z, 60, 0.5, 0.5, 0.5, 1.7);
      emitParticles(CAR.pos.x, CAR.pos.y + 0.6, CAR.pos.z, 30, 1.0, 0.6, 0.2, 1.4);
      cameraShake = Math.min(2.0, cameraShake + 1.2);
    }
    return;
  }
  if (CAR.crashed) {
    CAR.crashTimer -= dt;
    carBody.rotation.set(0.15, 0, 0.35);
    carBody.scale.set(1.25, 0.35, 1.35);
    carBody.position.y = -0.25;
    if (CAR.crashTimer <= 0) {
      CAR.crashed = false;
      carBody.scale.set(1, 1, 1);
      carBody.rotation.set(0, 0, 0);
      carBody.position.y = 0;
    }
    carPivot.position.set(CAR.pos.x, CAR.pos.y, CAR.pos.z);
    carPivot.rotation.y = CAR.yaw;
    shadowGroup.position.set(CAR.pos.x, CAR.pos.y + 0.012, CAR.pos.z);
    shadowGroup.rotation.y = CAR.yaw;
    return;
  }
  if (CAR.onFire) {
    CAR.fireT -= dt;
    CAR.fireAccum = (CAR.fireAccum || 0) + dt;
    if (CAR.fireAccum > 0.35) { CAR.fireAccum = 0; applyDamage(0.008); }
    carFireLight.intensity = 3.2 + Math.sin(elapsed * 22) * 1.4;
    MAT.paint.color.lerp(PAINT_BURNT, Math.min(1, dt * 0.08));
    if (CAR.fireT <= 0) extinguishCar();
  } else { carFireLight.intensity = 0; }
  CAR.railHitCooldown = Math.max(0, CAR.railHitCooldown - dt);
  let throttle = 0;
  let steerIn = 0;
  if (keys['KeyW'] || keys['ArrowUp']) throttle += 1;
  if (keys['KeyS'] || keys['ArrowDown']) throttle -= 1;
  if (keys['KeyA'] || keys['ArrowLeft']) steerIn -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) steerIn += 1;
  if (gasPressed) throttle += 1;
  if (brakePressed) throttle -= 1;
  steerIn += clamp(steerAngle / STEER_MAX, -1, 1);
  throttle = clamp(throttle, -1, 1);
  steerIn = clamp(steerIn, -1, 1);
  if (CAR.stuck) { throttle = 0; steerIn *= 0.2; }
  const wantBoost = boostPressed && !CAR.stuck && CAR.boostFuel > 0.02 && throttle > 0;
  if (wantBoost) { if (!CAR.boosting) CAR.boosting = true; }
  else CAR.boosting = false;
  if (CAR.boosting) {
    CAR.boostFuel = Math.max(0, CAR.boostFuel - dt / BOOST_MAX_TIME);
    if (CAR.boostFuel <= 0) { CAR.boostFuel = 0; CAR.boosting = false; }
  } else CAR.boostFuel = Math.min(1, CAR.boostFuel + dt * BOOST_RECHARGE);
  const curMaxSpeed = CAR.boosting ? CAR.boostSpeed : CAR.maxSpeed;
  const curAccel = CAR.boosting ? CAR.accel * 2.4 : CAR.accel;
  if (Math.abs(throttle) > 0.05) {
    if (throttle > 0) {
      if (CAR.speed < 0) { CAR.speed += CAR.brakeDecel * dt; if (CAR.speed > 0) CAR.speed = 0; }
      else CAR.speed += curAccel * throttle * dt * (1 - CAR.speed / curMaxSpeed);
    } else {
      if (CAR.speed > 0) { CAR.speed -= CAR.brakeDecel * dt; if (CAR.speed < 0) CAR.speed = 0; }
      else { CAR.speed += CAR.accel * throttle * 0.6 * dt; if (CAR.speed < -CAR.maxReverse) CAR.speed = -CAR.maxReverse; }
    }
  } else {
    if (Math.abs(CAR.speed) > 0.05) CAR.speed -= Math.sign(CAR.speed) * CAR.drag * dt;
    else CAR.speed = 0;
  }
  if (!CAR.boosting && CAR.speed > CAR.maxSpeed) CAR.speed -= (CAR.speed - CAR.maxSpeed) * Math.min(1, dt * 1.2);
  CAR.speed = clamp(CAR.speed, -CAR.maxReverse, CAR.boostSpeed);
  CAR.steerInput += (steerIn - CAR.steerInput) * Math.min(1, dt * 8);
  const speedFactor = clamp(Math.abs(CAR.speed) / 6, 0, 1);
  const targetSteerAngle = CAR.steerInput * 0.55 * speedFactor * (CAR.speed >= 0 ? 1 : -1);
  CAR.steerAngle += (targetSteerAngle - CAR.steerAngle) * Math.min(1, dt * 10);
  CAR.yaw -= CAR.steerAngle * Math.abs(CAR.speed) * 0.14 * dt;
  const fwdX = Math.cos(CAR.yaw);
  const fwdZ = -Math.sin(CAR.yaw);
  const oldY = CAR.pos.y;
  const totalMoveX = fwdX * CAR.speed * dt;
  const totalMoveZ = fwdZ * CAR.speed * dt;
  const totalMove = Math.hypot(totalMoveX, totalMoveZ);
  const subSteps = totalMove > 1.2 ? Math.min(6, Math.ceil(totalMove / 1.2)) : 1;
  const stepX = totalMoveX / subSteps;
  const stepZ = totalMoveZ / subSteps;
  for (let s = 0; s < subSteps; s++) {
    CAR.pos.x += stepX;
    CAR.pos.z += stepZ;
    CAR.pos.x = clamp(CAR.pos.x, -830, 1300);
    CAR.pos.z = clamp(CAR.pos.z, -290, 290);
    collideStatic(CAR.pos);
    collideCityTowers(CAR.pos);
    collidePlayerWithAICars(dt);
  }
  checkPotholes();
  let groundH = islandHeight(CAR.pos.x, CAR.pos.z);
  const bh = bridgeHeightAt(CAR.pos.x, CAR.pos.z);
  if (bh > -Infinity && CAR.pos.y > bh - 1.35) { if (bh > groundH) groundH = bh; }
  const rh = roadHeightAt(CAR.pos.x, CAR.pos.z);
  if (rh > -Infinity && CAR.pos.y > rh - 1.35) { if (rh > groundH) groundH = rh; }
  for (let i = 0; i < cityTowers.length; i++) {
    const th = towerHeightAt(cityTowers[i], CAR.pos.x, CAR.pos.z, CAR.pos.y);
    if (th > -Infinity && th > groundH) groundH = th;
  }
  const targetY = Math.max(groundH, -0.3);
  CAR.pos.y += (targetY - CAR.pos.y) * Math.min(1, dt * 14);
  const heightDrop = oldY - targetY;
  if (heightDrop > 0.02 && Math.abs(CAR.speed) > 6) {
    const dropRate = heightDrop / dt;
    if (dropRate > 8.5) {
      const dmg = clamp((dropRate - 8.5) * 0.0004 * Math.abs(CAR.speed) / CAR.maxSpeed, 0, 0.008);
      if (dmg > 0.0006) applyDamage(dmg);
    }
  }
  for (let i = 0; i < pendulums.length; i++) {
    const p = pendulums[i];
    const dx = CAR.pos.x - p.worldX;
    const dz = CAR.pos.z - p.worldZ;
    const d = Math.hypot(dx, dz);
    const minD = 1.35 + CAR_RADIUS;
    if (d < minD && d > 0.001) {
      const push = minD - d;
      const nx = dx / d, nz = dz / d;
      CAR.pos.x += nx * push;
      CAR.pos.z += nz * push;
      const impact = Math.abs(CAR.speed) + 8;
      applyDamage(clamp(impact * 0.0016, 0.006, 0.032));
      CAR.speed *= 0.35;
      cameraShake = Math.min(1.2, cameraShake + 0.35);
      emitSparkles(CAR.pos.x, CAR.pos.y + 0.9, CAR.pos.z);
    }
  }
  for (let i = 0; i < crushers.length; i++) {
    const c = crushers[i];
    const dx = CAR.pos.x - c.worldX;
    const dz = CAR.pos.z - c.worldZ;
    const d = Math.hypot(dx, dz);
    if (d < 3.2) {
      if (c.curY < 2.0) { applyDamage(dt * 1.1); CAR.speed *= 0.35; cameraShake = Math.min(1.4, cameraShake + 0.10); if (Math.random() < 0.3) emitSparkles(CAR.pos.x, CAR.pos.y + 0.6, CAR.pos.z); }
      if (d > 0.01) { const nx = dx / d, nz = dz / d; const push = Math.max(0, 3.2 - d) * 0.7; CAR.pos.x += nx * push; CAR.pos.z += nz * push; }
    }
  }
  for (let i = 0; i < rollers.length; i++) {
    const r = rollers[i];
    const dx = CAR.pos.x - r.worldX;
    const dz = CAR.pos.z - r.worldZ;
    if (Math.abs(dx) < 2.6 && Math.abs(dz) < 2.6) { applyDamage(dt * 0.7); CAR.speed *= 0.94; cameraShake = Math.min(1.2, cameraShake + 0.12); if (Math.random() < 0.4) emitSparkles(CAR.pos.x, CAR.pos.y + 0.7, CAR.pos.z); }
  }
  carPivot.position.set(CAR.pos.x, CAR.pos.y, CAR.pos.z);
  carPivot.rotation.y = CAR.yaw;
  const lookAhead = 2.5;
  const frontH = islandHeight(CAR.pos.x + fwdX * lookAhead, CAR.pos.z + fwdZ * lookAhead);
  const backH = islandHeight(CAR.pos.x - fwdX * lookAhead, CAR.pos.z - fwdZ * lookAhead);
  carBody.rotation.z = Math.atan2(frontH - backH, lookAhead * 2) * 0.75;
  carBody.rotation.x = CAR.steerAngle * Math.min(Math.abs(CAR.speed) / CAR.maxSpeed, 1) * 0.14;
  carBody.position.y = Math.sin(elapsed * 2.5) * 0.018 * (1 + Math.abs(CAR.speed) * 0.05);
  if (CAR.wobble > 0.0005) {
    carBody.rotation.z += Math.sin(elapsed * 33.0) * CAR.wobble;
    carBody.rotation.x += Math.sin(elapsed * 27.0 + 1.7) * CAR.wobble * 0.75;
    carBody.position.y += Math.sin(elapsed * 41.0) * CAR.wobble * 0.42;
    carPivot.position.y += Math.sin(elapsed * 37.0 + 0.9) * CAR.wobble * 0.22;
    CAR.wobble = Math.max(0, CAR.wobble - dt * 1.9);
  }
  const spinSpeed = CAR.speed * 2.0;
  wheels.forEach((w) => {
    const sg = w.userData.spinGroup;
    if (sg) sg.rotation.z -= spinSpeed * dt;
    if (w.userData.isFront) w.rotation.y = 0.055 - CAR.steerAngle * 0.9;
  });
  underGlow.position.set(CAR.pos.x, CAR.pos.y + 0.4, CAR.pos.z);
  underGlow.intensity = 40 + Math.sin(elapsed * 2.1) * 12;
  shadowGroup.position.set(CAR.pos.x, CAR.pos.y + 0.012, CAR.pos.z);
  shadowGroup.rotation.y = CAR.yaw;
  if (CAR.jumpTimer > 0) {
    CAR.jumpTimer -= dt;
    const t = 1 - CAR.jumpTimer;
    carBody.position.y += Math.sin(t * Math.PI) * 2.2;
    carBody.rotation.x += Math.sin(t * Math.PI * 3) * 0.14;
  }
  const flameTarget = CAR.boosting ? 0.85 : 0;
  boostFlames.forEach((f) => {
    f.material.opacity += (flameTarget - f.material.opacity) * Math.min(1, dt * 12);
    const sc = 1 + Math.sin(elapsed * 40) * 0.15;
    f.scale.set(sc, 1 + (CAR.boosting ? 0.5 : 0), sc);
  });
  const kmh = Math.abs(CAR.speed) * 3.6;
  let gear = 'N';
  if (CAR.onFire && Math.abs(CAR.speed) < 0.5) gear = 'F';
  else if (CAR.stuck) gear = 'P';
  else if (CAR.boosting) gear = 'B';
  else if (CAR.speed < -0.5) gear = 'R';
  else if (CAR.speed > 0.5) gear = 'D';
  updateSpeedoDisplay(kmh, gear);
  if (boostFuelFill) boostFuelFill.style.width = (CAR.boostFuel * 100).toFixed(1) + '%';
  const canBoost = CAR.boostFuel > 0.05 && !CAR.stuck && !CAR.onFire;
  btnBoost.classList.toggle('ready', canBoost && !CAR.boosting);
  btnBoost.classList.toggle('active', CAR.boosting);
  if (uiBoost) {
    if (CAR.boosting) { uiBoost.textContent = '燃烧中'; uiBoost.style.color = '#66ddff'; }
    else if (CAR.boostFuel > 0.95) { uiBoost.textContent = '就绪'; uiBoost.style.color = '#a0f0ff'; }
    else { uiBoost.textContent = Math.round(CAR.boostFuel * 100) + '%'; uiBoost.style.color = '#88aacc'; }
  }
  if (steeringInnerEl) steeringInnerEl.style.transform = `rotate(${steerAngle * 180 / Math.PI}deg)`;
  const blinkPhase = Math.sin(elapsed * 12) > 0;
  turnSignalMeshes.left.forEach((m) => { m.material.emissiveIntensity = lights.left ? (blinkPhase ? 6.0 : 0.4) : 0; });
  turnSignalMeshes.right.forEach((m) => { m.material.emissiveIntensity = lights.right ? (blinkPhase ? 6.0 : 0.4) : 0; });
  if (axeSwingTime > 0) {
    axeSwingTime -= dt;
    const t = 1 - Math.max(0, axeSwingTime) / AXE_SWING_DURATION;
    axeGroup.visible = true;
    axeGroup.rotation.x = -1.2 + Math.sin(t * Math.PI) * 2.8;
    axeGroup.rotation.z = -0.4 - Math.sin(t * Math.PI) * 0.6;
    axeGroup.rotation.y = -0.35 + Math.sin(t * Math.PI) * 0.5;
    axeGroup.position.y = 1.15 + Math.sin(t * Math.PI) * 0.3;
    if (!axeHasHit && t > 0.45 && t < 0.75) {
      axeHasHit = true;
      const hit = nearestTreeInRange(8.5);
      if (hit) {
        const dx = hit.tree.x - CAR.pos.x;
        const dz = hit.tree.z - CAR.pos.z;
        const dir = new THREE.Vector3(dx, 0, dz).normalize();
        breakTree(hit.tree, dir, 12);
        chopCount++;
        uiChop.textContent = chopCount;
        CAR.speed *= 0.85;
      }
    }
    if (axeSwingTime <= 0) {
      axeGroup.visible = false;
      axeGroup.rotation.set(0, -0.35, -0.6);
      axeGroup.position.set(0.2, 1.15, 0.85);
    }
  }
  const nearTree = nearestTreeInRange(8.5);
  btnAxe.classList.toggle('ready', !!nearTree && axeSwingTime <= 0);
  if (uiCity) {
    if (CAR.pos.x > 500 && CAR.pos.x < 800 && CAR.pos.z > -140 && CAR.pos.z < -40) { uiCity.textContent = '城市岛 · 消防总站'; uiCity.style.color = '#ff7070'; }
    else if (CAR.pos.x > 900 && CAR.pos.x < 1100 && CAR.pos.z > -180 && CAR.pos.z < -80) { uiCity.textContent = '城市岛 · 维修站'; uiCity.style.color = '#ffcc55'; }
    else if (CAR.pos.x > 500) { uiCity.textContent = '城市岛 · 菜市场'; uiCity.style.color = '#9ee0a0'; }
    else if (CAR.pos.x > 180) { uiCity.textContent = '跨海大桥'; uiCity.style.color = '#88c8e0'; }
    else if (CAR.pos.x < -500 && CAR.pos.z > 40) { uiCity.textContent = '农村岛 · 护村总部'; uiCity.style.color = '#a0e080'; }
    else if (CAR.pos.x < -320) { uiCity.textContent = '农村岛 · 田庄'; uiCity.style.color = '#c8d060'; }
    else if (CAR.pos.x < -140) { uiCity.textContent = '乡间土路 · 人行道'; uiCity.style.color = '#c0a070'; }
    else { uiCity.textContent = '寻宝岛'; uiCity.style.color = '#9ee0a0'; }
  }
}

function updateSteeringReturn(dt) {
  if (steerDragging) return;
  steerAngle -= steerAngle * Math.min(1, dt * 5.5);
  if (Math.abs(steerAngle) < 0.005) steerAngle = 0;
}

function updateCamera(dt) {
  const camDist = CAR.boosting ? 19 : 15;
  const camHeight = CAR.boosting ? 7.2 : 6.5;
  const camYaw = CAR.yaw + cameraYawOffset;
  const targetX = CAR.pos.x - Math.cos(camYaw) * camDist;
  const targetZ = CAR.pos.z + Math.sin(camYaw) * camDist;
  const targetY = CAR.pos.y + camHeight + cameraPitchOffset * 5;
  camera.position.x += (targetX - camera.position.x) * Math.min(1, dt * 5);
  camera.position.y += (targetY - camera.position.y) * Math.min(1, dt * 5);
  camera.position.z += (targetZ - camera.position.z) * Math.min(1, dt * 5);
  const lookX = CAR.pos.x + Math.cos(CAR.yaw) * 7;
  const lookZ = CAR.pos.z - Math.sin(CAR.yaw) * 7;
  camera.lookAt(lookX, CAR.pos.y + 1.6, lookZ);
  const targetFov = CAR.boosting ? 82 : 68;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4.5);
    camera.updateProjectionMatrix();
  }
  if (cameraShake > 0.002) {
    camera.position.x += (Math.random() - 0.5) * cameraShake * 0.65;
    camera.position.y += (Math.random() - 0.5) * cameraShake * 0.65;
    camera.position.z += (Math.random() - 0.5) * cameraShake * 0.65;
    cameraShake = Math.max(0, cameraShake - dt * 2.2);
  }
  cameraYawOffset *= (1 - Math.min(1, dt * 1.8));
  cameraPitchOffset *= (1 - Math.min(1, dt * 1.8));
}

function updateSun() {
  sun.position.set(CAR.pos.x + 60, CAR.pos.y + 100, CAR.pos.z + 70);
  sun.target.position.set(CAR.pos.x, CAR.pos.y, CAR.pos.z);
  sun.target.updateMatrixWorld();
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  skyMat.uniforms.uTime.value = elapsed;
  waterMat.uniforms.uTime.value = elapsed;
  terrainMat.uniforms.uTime.value = elapsed;
  terrainMat.uniforms.uSunDir.value.copy(sun.position).normalize();
  cityTerrainMat.uniforms.uTime.value = elapsed;
  cityTerrainMat.uniforms.uSunDir.value.copy(sun.position).normalize();
  ruralTerrainMat.uniforms.uTime.value = elapsed;
  ruralTerrainMat.uniforms.uSunDir.value.copy(sun.position).normalize();
  updateSteeringReturn(dt);
  updateCar(dt);
  updatePolice(dt);
  updateTanks(dt);
  updateShells(dt);
  updateExplosions(dt);
  updateFires(dt);
  updateFireTrucks(dt);
  updateDestructibles(dt);
  updateBurningCrops(dt);
  updateVillageProtection(dt);
  updateVillageWorkers(dt);
  updateChoppers(dt);
  updateFarmers(dt);
  updateCartFarmers(dt);
  updateMarketStalls(dt);
  updateWobbleRocks(dt);
  updatePendulums(dt);
  updateCrushers(dt);
  updateRollers(dt);
  updateDetector();
  updateDigging(dt);
  updateChests(dt);
  updateWoodParticles(dt);
  updateCamera(dt);
  updateSun();
  updateSignals();
  updateAICars(dt);
  updatePedestrians(dt);
  sky.position.copy(camera.position);
  dust.rotation.y += dt * 0.01;
  composer.render();
}

updateFoundCount();
uiChop.textContent = '0';
scatterChoppers();
spawnPolice();
spawnRuralPolice();

const loadingEl = document.getElementById('loading');
let started = false;

function start() {
  if (started) return;
  started = true;
  camera.position.set(CAR.pos.x - Math.cos(CAR.yaw) * 15, CAR.pos.y + 6.5, CAR.pos.z + Math.sin(CAR.yaw) * 15);
  animate();
  requestAnimationFrame(() => {
    setTimeout(() => { if (loadingEl) loadingEl.classList.add('hide'); }, 320);
  });
  setTimeout(() => { const hint = document.getElementById('hint'); if (hint) hint.classList.add('hide'); }, 16000);
}

if (document.readyState === 'complete') start();
else { window.addEventListener('load', start); setTimeout(start, 2500); }

console.log('%c黄色赛车 · 三岛世界', 'color:#ffc400;font-size:16px;font-weight:bold;');
console.log('%c消防总站 + 维修站 + 坦克循环维修 + 护村总部', 'color:#a88040;');
