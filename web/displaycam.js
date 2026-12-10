// Kamera „Display abgefilmt“ – übernommen aus LZ Display Cam (resolve/LZ_DisplayCam.dctl, larszu/lz-display-cam).
// Gleiches Bildmodell: Panel (Subpixel-Moiré), Fläche (Schwarzwert, Spiegelung, Refresh-Streifen),
// Optik (Perspektive, Verzeichnung, Farbsaum, Schärfe, Fokuspumpen, Bloom, Vignette),
// Kamera (Handwackeln, Rolling Shutter, Belichtung, Rauschen), Raum und Rahmen.
// Für nahtlose Loops werden alle Zeitfrequenzen auf ganze Vielfache von 1/Looplänge gerundet.

export const CAM_FORMATS = [
  { id: 0, name: 'Wie Ausgabe' }, { id: 1, name: '16:9' }, { id: 2, name: '16:10' },
  { id: 3, name: '3:2' }, { id: 4, name: '4:3' }, { id: 5, name: '9:16' },
];

// key, Beschriftung, min, max, Schritt, Standard, Gruppe, Hinweis
export const CAM_PARAMS = [
  ['zoom', 'Zoom', 0.15, 3, 0.01, 1.15, 'Bildausschnitt', 'Anteil der Bildschirmbreite, der das Bild füllt. 1,15 = ganzer Monitor mit Rahmen, 0,4–0,6 = Naheinstellung.'],
  ['cx', 'Mitte X', -0.2, 1.2, 0.005, 0.5, 'Bildausschnitt', 'Punkt des Bildschirms in der Bildmitte, 0 = links, 1 = rechts.'],
  ['cy', 'Mitte Y', -0.2, 1.2, 0.005, 0.5, 'Bildausschnitt', 'Punkt des Bildschirms in der Bildmitte, 0 = oben, 1 = unten.'],
  ['tiltX', 'Kippen horizontal', -2, 2, 0.01, 0.12, 'Aufstellung'],
  ['tiltY', 'Kippen vertikal', -2, 2, 0.01, 0.06, 'Aufstellung'],
  ['roll', 'Drehung', -20, 20, 0.1, -1.2, 'Aufstellung'],
  ['shake', 'Handkamera', 0, 4, 0.05, 1, 'Handkamera', 'Stärke des Wackelns: langsame Drift plus Zittern bei 7–10 Hz.'],
  ['rs', 'Rolling Shutter', 0, 4, 0.05, 1, 'Handkamera', 'Untere Zeilen werden später ausgelesen. Macht aus dem Wackeln das typische Wabern.'],
  ['pump', 'Fokus pumpen', 0, 3, 0.05, 0.5, 'Handkamera', 'Die Kamera sucht ab und zu kurz die Schärfe.'],
  ['moire', 'Moiré', 0, 4, 0.05, 1, 'Display', 'Schwebung zwischen Subpixelraster und Sensor. Erscheint nur bei bestimmten Abständen, wie in echt.'],
  ['panelW', 'Panel-Pixel Breite', 640, 7680, 16, 2560, 'Display', 'Horizontale Auflösung des gefilmten Displays.'],
  ['sensorW', 'Sensor-Pixel Breite', 720, 8192, 16, 3840, 'Display', 'Horizontale Auflösung des Kamerasensors. 3840 = Handy filmt in 4K.'],
  ['black', 'Schwarzwert', 0, 4, 0.05, 1, 'Display'],
  ['angle', 'Blickwinkel', 0, 3, 0.05, 1, 'Display'],
  ['bands', 'Refresh-Streifen', 0, 6, 0.05, 1, 'Display', 'Wandernde dunkle Bänder aus Rolling Shutter und Hintergrundbeleuchtung.'],
  ['glare', 'Spiegelung', 0, 4, 0.05, 1, 'Spiegelung', 'Weiche Spiegelung eines Fensters auf dem matten Panel. Wandert gegen die Kamerabewegung.'],
  ['glareX', 'Spiegelung X', -0.5, 1.5, 0.01, 0.7, 'Spiegelung'],
  ['glareY', 'Spiegelung Y', -0.5, 1.5, 0.01, 0.16, 'Spiegelung'],
  ['soft', 'Fokus weich', 0, 6, 0.05, 1, 'Objektiv'],
  ['bloom', 'Bloom', 0, 4, 0.05, 1, 'Objektiv'],
  ['ca', 'Farbsaum', 0, 6, 0.05, 1, 'Objektiv'],
  ['dist', 'Verzeichnung', -2, 2, 0.01, 0.3, 'Objektiv'],
  ['vig', 'Vignette', 0, 3, 0.05, 1, 'Objektiv'],
  ['exp', 'Belichtung', -3, 3, 0.05, 0, 'Sensor'],
  ['temp', 'Farbtemperatur', -4, 4, 0.05, 1, 'Sensor'],
  ['sat', 'Sättigung', 0, 1.5, 0.01, 0.92, 'Sensor'],
  ['noise', 'Rauschen', 0, 6, 0.05, 1, 'Sensor'],
  ['bezel', 'Rahmen', 0, 6, 0.05, 1, 'Umgebung'],
  ['corner', 'Eckenradius', 0, 6, 0.05, 1, 'Umgebung'],
  ['room', 'Raumlicht', 0, 6, 0.05, 1, 'Umgebung'],
].map(([key, label, min, max, step, def, group, hint]) => ({ key, label, min, max, step, def, group, hint }));

export const CAM_GROUPS = ['Bildausschnitt', 'Aufstellung', 'Handkamera', 'Display', 'Spiegelung', 'Objektiv', 'Sensor', 'Umgebung'];

// Looks wie im Plugin (ofx/gen.py): nur die Abweichungen von der Grundeinstellung
const LOOK_KEYS = ['tiltX', 'tiltY', 'roll', 'shake', 'rs', 'pump', 'moire', 'bands', 'black', 'angle', 'glare', 'soft', 'bloom', 'ca', 'dist', 'vig', 'exp', 'temp', 'sat', 'noise'];
export const CAM_PRESETS = [
  { id: 'handy-dezent', name: 'Handy, dezent', set: {} },
  { id: 'handy-deutlich', name: 'Handy, deutlich', set: { shake: 1.8, rs: 1.5, moire: 2, glare: 1.6, bands: 2, noise: 1.8, tiltX: 0.3, tiltY: 0.15, roll: -2, pump: 1 } },
  { id: 'stativ', name: 'Stativ, sauber', set: { shake: 0, rs: 0, pump: 0, roll: 0, tiltX: 0, tiltY: 0, moire: 0.6, bands: 0.5, noise: 0.6, glare: 0.6 } },
  { id: 'frontal', name: 'Gerade von vorn', set: { roll: 0, tiltX: 0, tiltY: 0 } },
  { id: 'makro', name: 'Makro auf die Pixel', set: { zoom: 0.2, soft: 0.4, moire: 2, shake: 0.6 } },
];

export function camDefaults() {
  const c = { on: false, format: 0, preset: 'handy-dezent', roomColor: '#1b1613' };
  for (const p of CAM_PARAMS) c[p.key] = p.def;
  return c;
}

/** Look anwenden: Look-Regler auf Grundwert + Abweichungen; Bildausschnitt bleibt, außer der Look setzt ihn. */
export function applyCamPreset(cam, id) {
  const preset = CAM_PRESETS.find((p) => p.id === id) || CAM_PRESETS[0];
  const out = { ...cam, preset: preset.id };
  for (const p of CAM_PARAMS) if (LOOK_KEYS.includes(p.key)) out[p.key] = p.def;
  return { ...out, ...preset.set };
}

export function sanitizeCam(raw) {
  const d = camDefaults();
  const c = { ...d, ...(raw && typeof raw === 'object' ? raw : {}) };
  c.on = !!c.on;
  c.format = CAM_FORMATS.some((f) => f.id === Number(c.format)) ? Number(c.format) : 0;
  for (const p of CAM_PARAMS) {
    const v = Number(c[p.key]);
    c[p.key] = Number.isFinite(v) ? Math.min(p.max, Math.max(p.min, v)) : p.def;
  }
  if (!/^#[0-9a-f]{6}$/i.test(c.roomColor)) c.roomColor = d.roomColor;
  return c;
}

export function camAspect(cam, w, h) {
  return [w / h, 16 / 9, 1.6, 1.5, 4 / 3, 9 / 16][cam.format] || w / h;
}

export const CAM_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_src;      // Bildschirminhalt, cw × ch, Zeile 0 unten
uniform vec2 u_res;           // Ausgabe W × H
uniform vec2 u_srcRes;        // cw × ch
uniform float u_t, u_dur, u_frame, u_seed, u_asp;
uniform float u_zoom, u_cx, u_cy, u_tiltX, u_tiltY, u_roll, u_shake, u_rs, u_pump, u_moire, u_panelW, u_sensorW;
uniform float u_black, u_angle, u_bands, u_glare, u_glareX, u_glareY, u_soft, u_bloom, u_ca, u_dist, u_vig;
uniform float u_exp, u_temp, u_sat, u_noise, u_bezel, u_corner, u_room;
uniform vec3 u_roomCol;
uniform sampler2D u_text;
uniform float u_hastext;
out vec4 o;
#define PI 3.14159265
#define TAU 6.28318531

float fr(float x){ return x-floor(x); }
float hash2(float x, float y){
  float ax=fr(x*0.1031), ay=fr(y*0.1031), az=fr(x*0.0973);
  float d=ax*(ay+33.33)+ay*(az+33.33)+az*(ax+33.33);
  ax+=d; ay+=d; az+=d;
  return fr((ax+ay)*az);
}
float sstep(float a, float b, float x){ float t=clamp((x-a)/(b-a),0.0,1.0); return t*t*(3.0-2.0*t); }
float pulse(float x, float s, float w){ float f=floor(x); return f*w+clamp(x-f-s,0.0,w); }
float sinc(float x){ float a=PI*x; return abs(a)<0.0001?1.0:sin(a)/a; }
// Frequenz auf ganze Umläufe je Loop runden, damit Bild N wieder Bild 0 ist
float q(float f){ return max(1.0, floor(f*u_dur+0.5))/u_dur; }
float shake(float t, float seed, float k){
  float r=0.0;
  r+=1.000*sin(TAU*(q(0.23*k)*t+hash2(seed,1.0)));
  r+=0.514*sin(TAU*(q(0.41*k)*t+hash2(seed,2.0)));
  r+=0.265*sin(TAU*(q(0.73*k)*t+hash2(seed,3.0)));
  r+=0.151*sin(TAU*(q(1.19*k)*t+hash2(seed,4.0)));
  r+=0.090*sin(TAU*(q(1.87*k)*t+hash2(seed,5.0)));
  r+=0.054*sin(TAU*(q(2.90*k)*t+hash2(seed,6.0)));
  r+=0.035*sin(TAU*(q(4.30*k)*t+hash2(seed,7.0)));
  r+=0.031*sin(TAU*(q(7.10*k)*t+hash2(seed,8.0)));
  r+=0.022*sin(TAU*(q(9.40*k)*t+hash2(seed,9.0)));
  return r;
}
float lin(float c){ return pow(max(c,0.0),2.2); }
vec3 lin3(vec3 c){ return pow(max(c,vec3(0.0)),vec3(2.2)); }
// Quellpixel (x nach rechts, y nach unten, wie im DCTL) holen
vec3 src(vec2 p){
  p=clamp(p, vec2(0.0), u_srcRes-1.0);
  return texture(u_src, vec2((p.x+0.5)/u_srcRes.x, 1.0-(p.y+0.5)/u_srcRes.y)).rgb;
}

void main(){
  float W=u_res.x, H=u_res.y;
  float px=gl_FragCoord.x, py=H-gl_FragCoord.y;   // Zeile 0 oben
  float unit=W/1080.0;
  float seed=u_seed*7.13;
  float asp=u_asp;
  float cw=u_srcRes.x, chh=u_srcRes.y;
  float t=u_t;
  float tr=t+u_rs*0.012*(py/H);
  float jx=7.0*unit*u_shake*shake(tr,seed,1.0);
  float jy=7.0*unit*u_shake*shake(tr,seed+11.0,0.93);
  float jr=0.22*u_shake*shake(tr,seed+23.0,1.07);

  float qx=px-0.5*W-jx, qy=py-0.5*H-jy;
  float rn2=(qx*qx+qy*qy)/(0.25*(W*W+H*H));
  float rn=sqrt(rn2);
  float ds=1.0+u_dist*0.08*rn2;
  qx*=ds; qy*=ds;
  float rot=(u_roll+jr)*0.0174533;
  float cs=cos(rot), sn=sin(rot);
  float zoom=u_zoom*(1.0+0.012*u_shake*sin(TAU*q(0.7/TAU)*t+seed));
  float ax=(cs*qx+sn*qy)/W*zoom;
  float ay=(-sn*qx+cs*qy)/W*zoom;
  float pcx=u_cx-0.5+ax;
  float pcy=(u_cy-0.5)/asp+ay;
  float dd=max(1.0+0.3*u_tiltX*pcx+0.3*u_tiltY*pcy,0.2);
  float sx=pcx/dd, sy=pcy/dd;
  float u=sx+0.5, v=sy*asp+0.5;
  float pxs=zoom/(W*dd);
  float fsrc=cw*pxs;

  float hx=0.5, hy=0.5/asp;
  float rs=0.004*u_corner;
  float bxd=abs(sx)-hx+rs, byd=abs(sy)-hy+rs;
  float sd=min(max(bxd,byd),0.0)+length(vec2(max(bxd,0.0),max(byd,0.0)))-rs;
  float mask=1.0-sstep(-pxs,pxs,sd);
  float bz=0.018*u_bezel;

  float per=u_dur/max(1.0,floor(u_dur/4.7+0.5));
  float pph=fr(t/per+hash2(seed,31.0));
  float pump=pph<0.09?sin(PI*pph/0.09):0.0;
  float bo=unit*(0.45*u_soft+1.6*u_soft*sstep(0.55,1.25,rn)+3.0*u_pump*pump);
  float rsrc=sqrt(0.16+0.25*fsrc*fsrc+bo*bo*fsrc*fsrc);
  float caK=u_ca*1.4*unit*fsrc/(0.5*sqrt(W*W+H*H));
  vec2 cad=vec2(caK*qx, caK*qy);
  vec2 f0=vec2(clamp(u,0.0,1.0)*cw, clamp(v,0.0,1.0)*chh);

  vec3 l=vec3(0.0);
  if(mask>0.0){
    for(int i=0;i<12;i++){
      float rr=rsrc*sqrt((float(i)+0.5)/12.0);
      float an=float(i)*2.39996;
      vec2 off=rr*vec2(cos(an),sin(an));
      l.r+=lin(src(f0+off+cad).r);
      l.g+=lin(src(f0+off).g);
      l.b+=lin(src(f0+off-cad).b);
    }
    l/=12.0;
    float edge=min(min(u,1.0-u),min(v,1.0-v)/asp);
    float grad=1.0-u_angle*(0.03+0.07*u+0.04*v-0.03*cos((u-0.35)*3.0));
    grad*=1.0-0.10*u_angle*exp(-max(edge,0.0)/0.023);
    l*=grad;

    if(u_moire>0.0){
      float NX=u_panelW;
      float X=u*NX, Y=v*NX/asp;
      float K=u_sensorW/W;
      float s=1.0/(pxs*NX);
      float pc=1.0/(s*K);
      float str=0.35*u_moire;
      float lsig=0.45+0.5*K*(bo/unit-0.45*u_soft);
      vec3 m=vec3(1.0);
      if(pc<0.5){
        float f=0.9/s;
        float sg=0.3/s+(bo/unit-0.45*u_soft)/s;
        float damp=min(str*2.857*exp(-2.0*PI*PI*sg*sg),1.0);
        float cy=(pulse(Y+0.5*f,0.07,0.86)-pulse(Y-0.5*f,0.07,0.86))/(f*0.86);
        float cr=(pulse(X+0.5*f,0.020,0.29)-pulse(X-0.5*f,0.020,0.29))/(f*0.29);
        float cg=(pulse(X+0.5*f,0.353,0.29)-pulse(X-0.5*f,0.353,0.29))/(f*0.29);
        float cb=(pulse(X+0.5*f,0.687,0.29)-pulse(X-0.5*f,0.687,0.29))/(f*0.29);
        m=1.0+(vec3(cr,cg,cb)*cy-1.0)*damp;
      } else {
        float pb=2.0*pc;
        float mm=floor(pb+0.5);
        float lens=exp(-2.0*PI*PI*lsig*lsig*pc*pc);
        float ap=abs(sinc(0.8*pc));
        float fo=(pb-mm)*K*0.5;
        float of=exp(-(fo*fo)/0.1225);
        float amx=str*1.732*lens*ap*of;
        float amy=str*0.305*lens*ap*of;
        float bxp=X-mm*(px*K*0.5);
        float gyv=1.0+amy*cos(TAU*(Y-mm*(py*K*0.5)));
        m=vec3(1.0+amx*cos(TAU*(bxp-0.165)), 1.0+amx*cos(TAU*(bxp-0.498+0.25*mm)), 1.0+amx*cos(TAU*(bxp-0.832+0.50*mm)))*gyv;
      }
      l*=m;
    }

    float gu=(u-(u_glareX-0.9*jx/W))/0.20;
    float gv=(v-(u_glareY-0.9*jy/H))/0.30;
    float box=exp(-(pow(abs(gu),2.6)+pow(abs(gv),2.6)));
    float sdg=u*0.8+v*0.6-0.60;
    float streak=exp(-(sdg*sdg)/0.0098);
    float refl=0.004*u_black+u_glare*(0.004+0.030*box+0.010*streak);
    l+=refl*vec3(0.94,1.0,1.06);

    float band=1.0-0.045*u_bands*(0.5+0.5*cos(TAU*(py/H*2.3+q(0.37)*t)))
                  -0.020*u_bands*(0.5+0.5*cos(TAU*(py/H*5.1-q(0.61)*t+0.3)));
    l*=band;
  }

  float roomV=u_room*(0.55+0.75*(1.0-py/H))*(1.0-0.35*rn);
  vec3 e=lin3(u_roomCol)*roomV;
  if(bz>0.0){
    float inb=1.0-sstep(bz-pxs,bz+pxs,sd);
    float rim=0.012*exp(-abs(sd-bz)/(1.5*pxs))+0.006*exp(-abs(sd)/(1.5*pxs));
    float bzc=0.0028+0.002*(0.5-sy*asp);
    e=mix(e, vec3(bzc+rim, bzc+rim, bzc+rim*1.05), inb);
  }
  vec3 c=mix(e,l,mask);

  if(u_bloom>0.0){
    vec2 fb=vec2(u*cw, v*chh);
    float a0=TAU*hash2(px+17.0*u_frame, py+0.37);
    vec3 vs=vec3(0.0), hs=vec3(0.0);
    for(int k=0;k<14;k++){
      float rr=60.0*unit*fsrc*sqrt((float(k)+0.5)/14.0);
      float an=a0+float(k)*2.39996;
      vec2 tp=fb+rr*vec2(cos(an),sin(an));
      if(tp.x>=0.0 && tp.x<=cw-1.0 && tp.y>=0.0 && tp.y<=chh-1.0){
        vec3 cc=lin3(src(tp));
        vs+=cc; hs+=max(cc-0.55,0.0);
      }
    }
    c+=u_bloom*(0.045*vs+0.22*hs)/14.0;
  }

  float vig=1.0-0.30*u_vig*pow(clamp(rn-0.40,0.0,1.0),1.6);
  float flick=1.0+u_shake*(0.012*sin(TAU*q(0.8)*t+seed)+0.006*sin(TAU*q(2.3)*t));
  c*=1.04*exp2(u_exp)*vig*flick;
  c=mix(c, 0.8+0.2*tanh((c-0.8)/0.2), step(0.8,c));
  float gray=(c.r+c.g+c.b)/3.0;
  c=gray+(c-gray)*u_sat;
  c.r*=1.0-0.035*u_temp;
  c.b*=1.0+0.035*u_temp;

  if(u_noise>0.0){
    float f=u_frame;
    float n0=hash2(px+31.7*f,py+11.3*f)+hash2(px+5.1*f+91.0,py+47.9*f)+hash2(px+73.3*f,py+3.7*f+57.0)-1.5;
    float n1=hash2(px+13.9*f+7.0,py+29.1*f)+hash2(px+61.3*f,py+17.7*f+5.0)-1.0;
    float n2=hash2(px+43.1*f+3.0,py+71.9*f)+hash2(px+19.7*f,py+83.3*f+9.0)-1.0;
    float n3=hash2(px+97.3*f+1.0,py+23.3*f)+hash2(px+37.9*f,py+59.1*f+2.0)-1.0;
    c+=u_noise*(1.6*n0+1.5*vec3(n1,n2,n3))*sqrt(0.00022*clamp(c,0.0,1.0)+0.000004);
  }
  c=pow(clamp(c,0.0,1.0),vec3(0.4545));
  if(u_hastext>0.5){
    vec4 tx=texture(u_text, vec2(gl_FragCoord.x/W, 1.0-gl_FragCoord.y/H));
    c=c*(1.0-tx.a)+tx.rgb;
  }
  o=vec4(c,1.0);
}
`;
