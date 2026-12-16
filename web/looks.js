// LZ Loops – Look-Bibliothek. Jeder Look ist ein Fragment-Shader-Rumpf.
// Nahtlosigkeit: die Zeit steckt nur in u_phase (0…1) und geht ausschließlich als
// Kreis cos/sin(TAU·phase·k) mit ganzzahligem k ein – Bild N gleicht Bild 0.

export const COMMON = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform float u_phase, u_seed;
uniform float u_scale, u_motion, u_detail, u_warp, u_soft;
uniform float u_bright, u_contrast, u_sat, u_vignette, u_grain;
uniform vec3 u_col[5];
uniform int u_ncol;
out vec4 o;
#define TAU 6.28318530718

// 4D-Simplex-Rauschen nach Stefan Gustavson / Ashima Arts (MIT, siehe THIRD_PARTY_NOTICES.md)
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
float mod289(float x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
float permute(float x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float taylorInvSqrt(float r){return 1.79284291400159-0.85373472095314*r;}
vec4 grad4(float j, vec4 ip){
  const vec4 ones=vec4(1.0,1.0,1.0,-1.0);
  vec4 p,s;
  p.xyz=floor(fract(vec3(j)*ip.xyz)*7.0)*ip.z-1.0;
  p.w=1.5-dot(abs(p.xyz),ones.xyz);
  s=vec4(lessThan(p,vec4(0.0)));
  p.xyz=p.xyz+(s.xyz*2.0-1.0)*s.www;
  return p;
}
float snoise(vec4 v){
  const vec4 C=vec4(0.138196601125011,0.276393202250021,0.414589803375032,-0.447213595499958);
  vec4 i=floor(v+dot(v,vec4(0.309016994374947451)));
  vec4 x0=v-i+dot(i,C.xxxx);
  vec4 i0;
  vec3 isX=step(x0.yzw,x0.xxx);
  vec3 isYZ=step(x0.zww,x0.yyz);
  i0.x=isX.x+isX.y+isX.z;
  i0.yzw=1.0-isX;
  i0.y+=isYZ.x+isYZ.y;
  i0.zw+=1.0-isYZ.xy;
  i0.z+=isYZ.z;
  i0.w+=1.0-isYZ.z;
  vec4 i3=clamp(i0,0.0,1.0);
  vec4 i2=clamp(i0-1.0,0.0,1.0);
  vec4 i1=clamp(i0-2.0,0.0,1.0);
  vec4 x1=x0-i1+C.xxxx;
  vec4 x2=x0-i2+C.yyyy;
  vec4 x3=x0-i3+C.zzzz;
  vec4 x4=x0+C.wwww;
  i=mod289(i);
  float j0=permute(permute(permute(permute(i.w)+i.z)+i.y)+i.x);
  vec4 j1=permute(permute(permute(permute(
    i.w+vec4(i1.w,i2.w,i3.w,1.0))+i.z+vec4(i1.z,i2.z,i3.z,1.0))
    +i.y+vec4(i1.y,i2.y,i3.y,1.0))+i.x+vec4(i1.x,i2.x,i3.x,1.0));
  vec4 ip=vec4(1.0/294.0,1.0/49.0,1.0/7.0,0.0);
  vec4 p0=grad4(j0,ip), p1=grad4(j1.x,ip), p2=grad4(j1.y,ip), p3=grad4(j1.z,ip), p4=grad4(j1.w,ip);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  p4*=taylorInvSqrt(dot(p4,p4));
  vec3 m0=max(0.6-vec3(dot(x0,x0),dot(x1,x1),dot(x2,x2)),0.0);
  vec2 m1=max(0.6-vec2(dot(x3,x3),dot(x4,x4)),0.0);
  m0=m0*m0; m1=m1*m1;
  return 49.0*(dot(m0*m0,vec3(dot(p0,x0),dot(p1,x1),dot(p2,x2)))+dot(m1*m1,vec2(dot(p3,x3),dot(p4,x4))));
}

// Rauschen, das sich mit der Phase im Kreis bewegt (Radius r = Bewegung)
float ln(vec2 p, float r, float off){
  vec2 c=vec2(cos(TAU*u_phase),sin(TAU*u_phase))*r;
  return snoise(vec4(p, c+vec2(off+u_seed*1.731, off*0.37-u_seed*0.917)));
}
float fbm(vec2 p, float r, float off){
  float a=0.5, s=0.0, n=0.0;
  for(int k=0;k<7;k++){
    if(float(k)>=u_detail) break;
    s+=a*ln(p, r, off+float(k)*13.1);
    n+=a; p=p*2.03+vec2(1.7,9.2); a*=0.5;
  }
  return s/max(n,1e-4);
}
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float h1(float n){ return fract(sin(n*12.9898+u_seed*78.233)*43758.5453); }

vec3 ramp(float t){
  float n=float(u_ncol-1);
  t=clamp(t,0.0,1.0)*n;
  float i=min(floor(t),n-1.0);
  float f=smoothstep(0.0,1.0,t-i);
  int k=int(i);
  return mix(u_col[k],u_col[k+1],f);
}
// Weiche Sättigung für additive Lichter
vec3 tone(vec3 c){ return 1.0-exp(-c*1.4); }

vec3 look(vec2 p, vec2 uv);
uniform int u_finish;
uniform float u_famount;
uniform sampler2D u_text;
uniform float u_hastext;
uniform sampler2D u_media;
uniform vec2 u_mediaRes;

vec3 shade(vec2 fc){ return look((fc-0.5*u_res)/u_res.y, fc/u_res); }

void main(){
  vec2 fc=gl_FragCoord.xy;
  vec2 uv=fc/u_res;
  float px=u_res.y/1080.0;
  vec3 c;
  if(u_finish==1){            // Prisma: Farbsäume zum Rand hin
    vec2 d=(fc-0.5*u_res)/u_res.y*u_famount*14.0*px;
    c=vec3(shade(fc+d).r, shade(fc).g, shade(fc-d).b);
  } else if(u_finish==4){     // LED: runde Bildpunkte
    float cell=max(3.0,(4.0+u_famount*26.0)*px);
    vec2 cc=(floor(fc/cell)+0.5)*cell;
    c=shade(cc);
    vec2 f=fract(fc/cell)-0.5;
    c*=smoothstep(0.5,0.3,length(f));
  } else {
    c=shade(fc);
  }
  c=(c-0.5)*u_contrast+0.5+u_bright;
  float l=dot(c,vec3(0.2126,0.7152,0.0722));
  c=mix(vec3(l),c,u_sat);
  if(u_finish==2){            // Glühen
    c+=pow(max(c,0.0),vec3(3.0))*u_famount*1.4;
  } else if(u_finish==3){     // Raster (Halbton)
    float cell=(5.0+u_famount*18.0)*px;
    mat2 r=mat2(0.7071,-0.7071,0.7071,0.7071);
    vec2 q=r*fc/cell; vec2 f=fract(q)-0.5;
    float lum=dot(c,vec3(0.2126,0.7152,0.0722));
    float dot_=1.0-smoothstep(sqrt(lum)*0.62-0.04,sqrt(lum)*0.62+0.04,length(f));
    c=mix(u_col[0], c*1.25, dot_);
  } else if(u_finish==5){     // Zeilen
    float per=(3.0+u_famount*9.0)*px;
    c*=0.62+0.38*smoothstep(0.0,0.5,abs(fract(fc.y/per)-0.5)*2.0);
  } else if(u_finish==6){     // Stufen (Posterize)
    float n=2.0+floor((1.0-u_famount)*10.0);
    c=floor(c*n+0.5)/n;
  } else if(u_finish==7){     // Duoton aus erster und letzter Farbe
    float lum=dot(c,vec3(0.2126,0.7152,0.0722));
    c=mix(c, mix(u_col[0],u_col[u_ncol-1],smoothstep(0.0,1.0,lum)), u_famount);
  } else if(u_finish==8){     // Film: warm, gehobene Tiefen, mehr Korn
    c=mix(c, c*vec3(1.06,1.0,0.9)+vec3(0.03,0.02,0.04), u_famount);
  }
  vec2 q=uv-0.5; q.x*=u_res.x/u_res.y;
  c*=1.0-u_vignette*smoothstep(0.25,1.05,length(q));
  float grain=u_grain+(u_finish==8?u_famount*0.5:0.0);
  float g=hash(fc+fract(u_phase*97.0)*1000.0)-0.5;
  c+=g*grain*0.14;
  if(u_hastext>0.5){
    vec4 t=texture(u_text, vec2(uv.x,1.0-uv.y));
    c=c*(1.0-t.a)+t.rgb;      // vormultipliziert
  }
  c+=(hash(fc.yx*1.37+fract(u_phase*311.0)*500.0)-0.5)/255.0; // Dither gegen Banding
  o=vec4(clamp(c,0.0,1.0),1.0);
}
`;

// Eigenes Bild oder Video als Quelle (füllend eingepasst); Finishes und Bildregler wirken weiter.
export const MEDIA_BODY = /* glsl */ `
uniform float u_drift;
vec3 look(vec2 p, vec2 uv){
  float a=u_res.x/u_res.y, m=u_mediaRes.x/max(u_mediaRes.y,1.0);
  vec2 s=a>m?vec2(1.0,m/a):vec2(a/m,1.0);
  float t=TAU*fract(u_phase);
  vec2 d=vec2(sin(t+uv.y*3.0),cos(t+uv.x*2.0));
  vec2 c=((uv-0.5)*(1.0-0.11*u_drift)+0.048*u_drift*d)*s+0.5;
  return texture(u_media, vec2(c.x,1.0-c.y)).rgb;
}`;

export const LOOKS = [
  {
    id: 'strom', name: 'Strom', hint: 'Fließende, verwirbelte Farbflächen',
    defaults: { scale: 0.75, motion: 0.5, detail: 3, warp: 0.75, soft: 0.8 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  float r=u_motion;
  vec2 q=p*u_scale;
  vec2 w=vec2(fbm(q,r,0.0), fbm(q+vec2(5.2,1.3),r,3.0));
  float n=fbm(q+u_warp*1.6*w, r, 7.0);
  float t=0.5+0.6*n;
  t=mix(smoothstep(0.25,0.75,t), t, u_soft);
  return ramp(t);
}`,
  },
  {
    id: 'schleier', name: 'Schleier', hint: 'Lichtbänder wie Polarlicht',
    defaults: { scale: 1.0, motion: 0.5, detail: 4, warp: 0.8, soft: 0.3 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  float r=u_motion;
  vec3 acc=vec3(0.0);
  vec3 base=mix(u_col[0], ramp(0.18), uv.y*0.8);
  for(int k=0;k<3;k++){
    float fk=float(k);
    float yc=(fk-1.0)*0.26 + 0.28*u_warp*fbm(vec2(p.x*u_scale*0.55, fk*3.1), r, fk*5.0);
    float width=0.035+0.11*u_soft;
    float d=(p.y-yc)/width;
    float band=exp(-d*d);
    float streak=0.55+0.45*fbm(vec2(p.x*u_scale*6.0, fk), r*1.5, 20.0+fk);
    float tail=exp(-max(d,0.0)*0.35)*0.35*smoothstep(-0.5,2.0,d); // Schein nach oben
    acc+=ramp(0.35+0.65*(fk+1.0)/3.0)*(band*streak+tail*streak)*0.9;
  }
  return base+tone(acc);
}`,
  },
  {
    id: 'lichter', name: 'Lichter', hint: 'Weiche Lichtkreise, die schweben',
    defaults: { scale: 1.0, motion: 0.6, detail: 4, warp: 0.5, soft: 0.6 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  float aspect=u_res.x/u_res.y;
  vec3 bg=mix(u_col[0], ramp(0.22), smoothstep(-0.6,0.8,p.y+0.15*fbm(p*1.2,u_motion*0.5,2.0)*u_warp));
  vec3 acc=vec3(0.0);
  int count=int(10.0+u_detail*7.0);
  for(int i=0;i<52;i++){
    if(i>=count) break;
    float fi=float(i);
    vec2 base=vec2((h1(fi)*2.0-1.0)*aspect*0.55, h1(fi+17.0)*1.2-0.6);
    float k=1.0+floor(h1(fi+3.0)*2.0);
    float dir=h1(fi+5.0)<0.5?-1.0:1.0;
    float ang=TAU*u_phase*k*dir+h1(fi+7.0)*TAU;
    vec2 pos=base+vec2(cos(ang),sin(ang)*0.6)*0.12*u_motion*(0.5+h1(fi+9.0));
    float size=mix(0.025,0.16,h1(fi+11.0)*h1(fi+11.0))/u_scale;
    float d=length(p-pos);
    float edge=size*(0.04+0.9*u_soft);
    float disc=1.0-smoothstep(size-edge, size, d);
    float rim=disc*smoothstep(size-edge*1.5, size, d)*0.35;
    float tw=0.65+0.35*sin(TAU*u_phase*(1.0+floor(h1(fi+13.0)*3.0))+h1(fi+15.0)*TAU);
    acc+=ramp(0.45+0.55*h1(fi+19.0))*(disc*0.32+rim)*tw*(0.4+0.6*h1(fi+21.0));
  }
  return bg+tone(acc);
}`,
  },
  {
    id: 'strahlen', name: 'Strahlen', hint: 'Lichtstrahlen von oben durch Dunst',
    defaults: { scale: 1.0, motion: 0.45, detail: 3, warp: 0.0, soft: 0.5 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  vec2 o=vec2(u_warp*0.6, 0.85);
  float a=atan(p.x-o.x, o.y-p.y);
  float d=length(p-o);
  float rays=0.5+0.5*fbm(vec2(a*u_scale*4.0, 0.0), u_motion, 1.0);
  rays=pow(rays, 3.2-2.4*u_soft);
  float haze=0.5+0.5*fbm(p*1.5*u_scale, u_motion*0.7, 9.0);
  float fall=exp(-d*1.1);
  vec3 c=mix(u_col[0], ramp(0.3), haze*0.6+uv.y*0.3);
  c+=tone(ramp(0.75+0.25*rays)*rays*fall*(0.8+0.6*haze)*1.4);
  return c;
}`,
  },
  {
    id: 'wellen', name: 'Wellen', hint: 'Leuchtende Linien, die sich wiegen',
    defaults: { scale: 1.0, motion: 0.5, detail: 4, warp: 0.6, soft: 0.35 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  vec3 bg=mix(u_col[0], ramp(0.2), uv.y);
  vec3 acc=vec3(0.0);
  int n=int(3.0+u_detail*2.0);
  for(int i=0;i<16;i++){
    if(i>=n) break;
    float f=float(i)/float(max(n-1,1));
    float k=1.0+mod(float(i),2.0);
    float dir=mod(float(i),3.0)<1.0?-1.0:1.0;
    float y=(f-0.5)*0.55
      +0.16*sin(p.x*u_scale*2.2+TAU*u_phase*k*dir+h1(float(i))*TAU)*(0.4+u_motion)
      +0.12*u_warp*ln(vec2(p.x*u_scale*0.9, f*4.0), u_motion, float(i));
    float w=0.0015+0.018*u_soft;
    float g=w/(abs(p.y-y)+w);
    acc+=ramp(0.35+0.65*f)*g*g*0.55;
  }
  return bg+tone(acc);
}`,
  },
  {
    id: 'nebel', name: 'Nebel', hint: 'Ruhige Wolken, viel Raum für Text',
    defaults: { scale: 0.8, motion: 0.4, detail: 5, warp: 0.6, soft: 0.8 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  vec2 q=p*u_scale;
  float n=fbm(q*0.7, u_motion, 0.0);
  float n2=fbm(q*1.6+u_warp*vec2(n), u_motion*0.8, 4.0);
  float t=0.5+0.45*(0.7*n+0.3*n2);
  t=mix(t*0.85, t, u_soft);
  vec3 c=ramp(t*0.8);
  c+=u_col[u_ncol-1]*pow(max(n2,0.0),3.0-u_soft)*0.45;
  return c;
}`,
  },
  {
    id: 'glas', name: 'Glas', hint: 'Facetten wie Buntglas, leise bewegt',
    defaults: { scale: 1.2, motion: 0.5, detail: 3, warp: 0.3, soft: 0.4 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  vec2 q=p*u_scale*3.0+u_warp*0.4*vec2(ln(p*1.5,u_motion*0.5,1.0), ln(p*1.5,u_motion*0.5,2.0));
  vec2 cell=floor(q), fr=fract(q);
  float f1=9.0, f2=9.0; vec2 id1=vec2(0.0);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y));
    vec2 c=cell+g;
    float h=hash(c+u_seed);
    float k=1.0+floor(hash(c*1.7+3.1)*2.0);
    vec2 pt=g+0.5+0.3*u_motion*vec2(cos(TAU*u_phase*k+h*TAU), sin(TAU*u_phase*k+h*TAU*1.3))
           +0.2*(vec2(hash(c+7.7),hash(c+3.3))-0.5);
    float d=length(pt-fr);
    if(d<f1){ f2=f1; f1=d; id1=c; } else if(d<f2){ f2=d; }
  }
  float edge=f2-f1;
  float t=hash(id1+u_seed*0.1);
  vec3 c=ramp(0.1+0.7*t)*(0.75+0.25*(1.0-f1));
  float line=1.0-smoothstep(0.0, 0.03+0.12*u_soft, edge);
  c=mix(c, u_col[0]*0.6, line*0.85);
  c+=ramp(1.0)*pow(1.0-f1,6.0)*0.25*(float(u_detail)/4.0);
  return c;
}`,
  },
  {
    id: 'verlauf', name: 'Verlauf', hint: 'Weich ineinanderfließende Farben',
    defaults: { scale: 1.0, motion: 0.6, detail: 3, warp: 0.5, soft: 0.6 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  float aspect=u_res.x/u_res.y;
  p+=u_warp*0.18*vec2(fbm(p*1.3*u_scale,u_motion*0.6,1.0), fbm(p*1.3*u_scale,u_motion*0.6,4.0));
  vec3 sum=vec3(0.0); float ws=0.0;
  for(int i=0;i<5;i++){
    if(i>=u_ncol) break;
    float fi=float(i);
    float kx=1.0+floor(h1(fi+1.0)*2.0), ky=1.0+floor(h1(fi+2.0)*2.0);
    vec2 base=vec2((h1(fi+3.0)-0.5)*aspect*0.9, h1(fi+4.0)-0.5);
    vec2 pos=base+0.35*u_motion*vec2(cos(TAU*u_phase*kx+h1(fi+5.0)*TAU)*aspect*0.5, sin(TAU*u_phase*ky+h1(fi+6.0)*TAU)*0.5);
    float d=length((p-pos)*u_scale);
    float w=exp(-d*d/(0.04+0.25*u_soft));
    w=w*w+1e-4;
    sum+=u_col[i]*w; ws+=w;
  }
  return sum/ws;
}`,
  },
  {
    id: 'bodenschein', name: 'Bodenschein', hint: 'Licht steigt vom unteren Rand auf',
    defaults: { scale: 1.0, motion: 0.5, detail: 4, warp: 0.8, soft: 0.5 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  float y=p.y+0.5;
  float n=fbm(vec2(p.x*u_scale*1.3, y*0.9*u_scale), u_motion, 1.0);
  float reach=(0.14+0.4*u_soft)*(1.0+0.6*u_warp*n);
  float g=exp(-max(y,0.0)/max(reach,0.02));
  float flick=0.8+0.2*fbm(vec2(p.x*u_scale*4.0, 0.0), u_motion*1.3, 6.0);
  vec3 c=mix(u_col[0], ramp(0.12), uv.y*0.4);
  return c+tone(ramp(0.4+0.6*g)*g*flick*1.8);
}`,
  },
  {
    id: 'kantenlicht', name: 'Kantenlicht', hint: 'Lichter von links und rechts, Mitte frei',
    defaults: { scale: 1.0, motion: 0.5, detail: 4, warp: 0.7, soft: 0.5 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  float aspect=u_res.x/u_res.y;
  float dl=p.x+0.5*aspect, dr=0.5*aspect-p.x;
  float nl=fbm(vec2(p.y*u_scale*1.4, 0.0), u_motion, 1.0);
  float nr=fbm(vec2(p.y*u_scale*1.4, 7.0), u_motion, 3.0);
  float w=0.04+0.22*u_soft;
  float gl=exp(-dl/(w*(1.0+0.7*u_warp*nl)));
  float gr=exp(-dr/(w*(1.0+0.7*u_warp*nr)));
  vec3 c=mix(u_col[0], ramp(0.08), 0.5+0.5*p.y);
  return c+tone(ramp(0.55+0.3*nl)*gl*1.6 + ramp(0.75+0.25*nr)*gr*1.6);
}`,
  },
  {
    id: 'lichtbalken', name: 'Lichtbalken', hint: 'Senkrechte Balken, die nacheinander aufleuchten',
    defaults: { scale: 1.0, motion: 0.6, detail: 3, warp: 0.4, soft: 0.5 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  float n=floor(5.0+u_detail*3.0*u_scale);
  float x=uv.x*n;
  float i=floor(x), f=fract(x)-0.5;
  float gap=0.08+0.3*(1.0-u_soft);
  float bar=1.0-smoothstep(0.5-gap-0.08*u_soft, 0.5-gap+0.02, abs(f));
  float k=1.0+floor(h1(i)*2.0);
  float pulse=0.5+0.5*sin(TAU*u_phase*k+h1(i+5.0)*TAU+i*0.6*u_warp);
  pulse=mix(pulse, pulse*pulse*pulse, 1.0-u_motion*0.5);
  float vert=smoothstep(-0.1,0.9,1.0-abs(uv.y-0.5)*2.0*(0.6+0.4*h1(i+9.0)));
  vec3 c=u_col[0]*0.9;
  return c+tone(ramp(0.3+0.7*(i/n))*bar*vert*(0.15+pulse)*1.5);
}`,
  },
  {
    id: 'spektral', name: 'Spektral', hint: 'Viele schmale Balken im Farbverlauf',
    defaults: { scale: 1.0, motion: 0.6, detail: 5, warp: 0.5, soft: 0.4 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  float n=floor(18.0+u_detail*10.0*u_scale);
  float x=uv.x*n;
  float i=floor(x), f=fract(x)-0.5;
  float hgt=0.25+0.5*(0.5+0.5*ln(vec2(i*0.08*(1.0+u_warp), 0.0), u_motion, 2.0));
  float edge=0.02+0.25*u_soft;
  float fill=1.0-smoothstep(hgt-edge, hgt+edge, abs(uv.y-0.5)*2.0);
  float bar=1.0-smoothstep(0.3,0.5,abs(f));
  vec3 c=u_col[0]*0.85;
  return c+tone(ramp(i/n)*bar*fill*1.3+ramp(i/n)*fill*0.15);
}`,
  },
  {
    id: 'raum', name: 'Raum', hint: 'Lichtrahmen, die in die Tiefe ziehen',
    defaults: { scale: 1.0, motion: 0.5, detail: 4, warp: 0.3, soft: 0.4 },
    body: /* glsl */ `
vec3 look(vec2 p, vec2 uv){
  float aspect=u_res.x/u_res.y;
  p+=u_warp*0.06*vec2(ln(p*1.2,0.4,1.0), ln(p*1.2,0.4,2.0));
  vec3 acc=vec3(0.0);
  int n=int(3.0+u_detail*2.0);
  float speed=max(1.0, floor(u_motion*2.0+0.5));
  for(int i=0;i<16;i++){
    if(i>=n) break;
    float z=fract(u_phase*speed + float(i)/float(n)); // 0 = weit, 1 = vorn
    float s=mix(0.06, 1.6, z*z)/u_scale;
    vec2 b=vec2(s*aspect*0.5, s*0.5);
    vec2 d=abs(p)-b;
    float dist=abs(max(d.x,d.y));
    float w=(0.002+0.012*u_soft)*(0.3+z*1.7);
    float line=w/(dist+w);
    float fade=smoothstep(0.0,0.25,z)*smoothstep(1.0,0.75,z);
    acc+=ramp(0.4+0.6*z)*line*line*fade*0.8;
  }
  vec3 c=mix(u_col[0], ramp(0.15), 1.0-length(p));
  return c+tone(acc);
}`,
  },
];

// Finish = Nachbearbeitung über jedem Look (Zahl = u_finish im Shader)
export const FINISHES = [
  { id: 0, name: 'Klar' },
  { id: 2, name: 'Glühen' },
  { id: 8, name: 'Film' },
  { id: 1, name: 'Prisma' },
  { id: 3, name: 'Raster' },
  { id: 4, name: 'LED' },
  { id: 5, name: 'Zeilen' },
  { id: 6, name: 'Stufen' },
  { id: 7, name: 'Duoton' },
];

// Text-Behandlungen für den Titel (gezeichnet in Canvas 2D, als Textur eingeblendet)
export const TEXTSTYLES = [
  { id: 'klar', name: 'Klar' },
  { id: 'schein', name: 'Schein' },
  { id: 'kontur', name: 'Kontur' },
  { id: 'gesperrt', name: 'Gesperrt' },
  { id: 'schatten', name: 'Schatten' },
  { id: 'band', name: 'Band' },
];

export const PALETTES = [
  { name: 'Abendrot', colors: ['#1a0b2e', '#5b1e5f', '#c0396b', '#f28a5b', '#ffd6a0'] },
  { name: 'Tiefsee', colors: ['#03121f', '#0a3d5c', '#1d7a8c', '#5fc2c0', '#d9f4ee'] },
  { name: 'Advent', colors: ['#0d0a1f', '#2a1b4d', '#5b3a8c', '#c79bd9', '#f4e6ff'] },
  { name: 'Morgenlicht', colors: ['#1b1410', '#6b3f1d', '#d98b3a', '#f6d28b', '#fff6e0'] },
  { name: 'Feuer', colors: ['#200404', '#6e0e0a', '#c2361b', '#f07a2a', '#ffd166'] },
  { name: 'Wald', colors: ['#07140d', '#123d26', '#2f7a4b', '#8cc084', '#e8f3d6'] },
  { name: 'Schnee', colors: ['#9aa6b4', '#c2ccd7', '#dde3ea', '#eef2f6', '#ffffff'] },
  { name: 'Grau', colors: ['#050505', '#1c1c1c', '#444444', '#9a9a9a', '#f0f0f0'] },
  { name: 'Navy', colors: ['#0b1426', '#132040', '#1d324f', '#8c9cb3', '#e1ecef'] },
];

// Regler: Schlüssel, Beschriftung, Bereich. Look-Regler übernehmen Look-Voreinstellungen.
export const PARAMS = [
  { key: 'scale', label: 'Größe', min: 0.3, max: 4, step: 0.01, look: true },
  { key: 'motion', label: 'Bewegung', min: 0, max: 2, step: 0.01, look: true },
  { key: 'detail', label: 'Details', min: 1, max: 6, step: 1, look: true },
  { key: 'warp', label: 'Verwirbelung', min: 0, max: 2, step: 0.01, look: true },
  { key: 'soft', label: 'Weichheit', min: 0, max: 1, step: 0.01, look: true },
  { key: 'bright', label: 'Helligkeit', min: -0.4, max: 0.4, step: 0.01, def: 0 },
  { key: 'contrast', label: 'Kontrast', min: 0.4, max: 1.8, step: 0.01, def: 1 },
  { key: 'sat', label: 'Sättigung', min: 0, max: 1.6, step: 0.01, def: 1 },
  { key: 'vignette', label: 'Vignette', min: 0, max: 1, step: 0.01, def: 0.35 },
  { key: 'grain', label: 'Korn', min: 0, max: 1, step: 0.01, def: 0.12 },
];
