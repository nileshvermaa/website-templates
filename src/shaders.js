// Every body is shaded in world space from its centre and radius, so the same shaders work at any scale.
export const bodyVert = /* glsl */`
varying vec3 vW; varying vec2 vUv;
void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;

const head = /* glsl */`
varying vec3 vW; varying vec2 vUv;
uniform vec3 uCenter, uSun, uAxis; uniform float uRadius, uTime;
const float PI = 3.14159265;
float hash(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+7.1; a*=.5; } return s; }
`;

export const earthFrag = head + /* glsl */`
uniform sampler2D uDay, uNight, uClouds, uOcean, uNormal;
uniform float uCloudShift, uSunPower, uCity, uMoonlight;
float cloud(vec2 uv){ return texture2D(uClouds, uv).r; }
void main(){
  vec3 n = normalize(vW-uCenter), V = normalize(cameraPosition-vW);
  vec3 E = normalize(cross(uAxis,n)), N = cross(n,E);
  float cosLat = max(length(cross(uAxis,n)), .08), mu = dot(n,uSun), nv = max(dot(n,V), .12);
  vec2 perArc = vec2(1./(2.*PI*cosLat), 1./PI);            // radians along the ground -> uv

  vec3 day = texture2D(uDay,vUv).rgb;
  float sea = texture2D(uOcean,vUv).r*(1.-smoothstep(.12,.35,day.r));
  day = mix(pow(day,vec3(1.12))*1.05, day*vec3(.16,.40,.42), sea);
  vec3 t = texture2D(uNormal,vUv).xyz*2.-1.;
  vec3 nb = normalize(E*t.x*.55+N*t.y*.55+n*t.z);

  // clouds float above the ground: parallax toward the viewer, shadow and relief toward the sun
  vec2 cuv = vUv+vec2(uCloudShift,0.);
  vec2 par = vec2(dot(V,E),dot(V,N))*perArc*.004/nv;
  vec2 toSun = vec2(dot(uSun,E),dot(uSun,N))*perArc;
  float c = cloud(cuv+par), cs = cloud(cuv+toSun*.007/max(mu+.25,.25));
  float ahead = cloud(cuv+par+toSun*.0035);
  float cover = smoothstep(.06,.85,c); cover = mix(cover, c, .35);
  // the maps run out of detail in low orbit: add grain, only where it is larger than a pixel
  vec2 px = vUv*vec2(8192.,4096.); float fine = 1.-smoothstep(.25,.9,length(fwidth(px))*.7);
  cover = clamp(cover+(fbm(vec3(cuv*vec2(8192.,4096.)*.32,1.))-.47)*1.5*cover*(1.-cover)*fine, 0., 1.);
  float relief = clamp(1.+(c-ahead)*1.5, .45, 1.5);

  vec3 sunT = exp(-vec3(.035,.10,.21)/(max(mu,0.)+.09));
  vec3 light = sunT*uSunPower*mix(vec3(1.), vec3(1.45,.80,.48), exp(-pow((mu-.05)/.085,2.)));
  float lam = max(dot(nb,uSun),0.)*smoothstep(-.02,.12,mu);
  vec3 col = day*lam*light*(1.-.7*smoothstep(.1,.8,cs));

  // sun glint on water, broken up by swell
  vec3 H = normalize(uSun+V); float nh = max(dot(n,H),0.);
  float fres = .02+.98*pow(1.-max(dot(H,V),0.),5.);
  float swell = .7+.6*noise(vec3(vUv*vec2(2600.,1300.),uTime*.25)), glint = pow(nh,420.)*5.*swell+pow(nh,90.)*1.3*swell+pow(nh,14.)*.2;
  col += light*glint*min(.07+fres*2.,.35)*vec3(1.,.93,.82)*sea*(1.-cover)*smoothstep(0.,.15,mu);

  float cl = smoothstep(-.06,.45,mu)*(.25+.75*max(mu,0.));
  col = mix(col, vec3(.92,.95,1.)*cl*relief*light*.92, cover*.96);

  // night side: warm city light plus its glow through haze, and faint moonlit land and cloud
  float dark = 1.-smoothstep(-.16,.06,mu);
  float lamp = texture2D(uNight,vUv).r, haze = texture2D(uNight,vUv,3.5).r;
  float streets = noise(vec3(px*1.7,3.))*noise(vec3(px*.6,8.)); lamp *= mix(1., .28+2.3*streets, fine);
  vec3 lampCol = mix(vec3(1.,.42,.12), vec3(1.,.80,.50), smoothstep(.1,.9,lamp));
  col += (lampCol*lamp*lamp*3.4+vec3(1.,.45,.16)*haze*.42)*dark*(1.-cover*.88)*uCity;
  col += (day*vec3(.35,.6,1.1)*(1.-cover)+vec3(.30,.48,.85)*cover*(.55+.45*relief))*uMoonlight*(.25+.75*nv)*dark;
  // storms: each cell of the globe fires now and then, lighting its cloud from inside
  if(dark>.01){ vec3 g = n*15., id = floor(g); float beat = floor(uTime*.7+hash(id)*9.), on = step(.86,hash(id+beat*1.7)), k = fract(uTime*.7+hash(id)*9.);
    float flick = exp(-k*16.)+.7*exp(-abs(k-.22)*42.)+.4*exp(-abs(k-.31)*60.); vec3 at = id+.5+(vec3(hash(id+beat),hash(id+beat+3.),hash(id+beat+5.))-.5)*.5; float r2 = dot(g-at,g-at);
    col += vec3(.62,.74,1.)*on*flick*exp(-r2*26.)*smoothstep(.35,.9,cover)*dark*1.5*(.5+relief*.5); }
  gl_FragColor = vec4(col,1.);
}`;

// Single-scattering atmosphere, ray-marched. Sun optical depth uses the analytic Chapman function (Schueler).
export const airFrag = head + /* glsl */`
uniform float uH, uDepth, uSunPower, uAirglow; uniform vec3 uTint;
// Aurora: curtains between two altitudes around the polar ovals, drawn on a few stacked shells
vec3 aurora(vec3 p, float up){
  float s=dot(p,uAxis), lat=asin(clamp(abs(s),0.,1.)), night=smoothstep(.02,-.22,dot(p,uSun)); if(lat<.95||night<=0.) return vec3(0.);
  vec3 e=normalize(p-uAxis*s); float wob=noise(e*2.6+uTime*.03)*.16+noise(e*7.-uTime*.05)*.05, d=(lat-1.05-wob)/.022;
  float curtain=exp(-d*d)+.45*exp(-pow((lat-1.13-wob*.8)/.014,2.)), rays=.35+1.1*pow(noise(e*95.+vec3(0,uTime*.35,0)),2.), patchy=smoothstep(.30,.72,noise(e*3.3+uTime*.045));
  return mix(vec3(.10,1.,.42),vec3(.62,.16,.85),smoothstep(.25,1.,up))*curtain*rays*patchy*night*(1.-.55*up);
}
float chap(float X, float h, float c){
  float s = sqrt(X+h);
  if(c>=0.) return s/(s*c+1.)*exp(-h);
  float x0 = sqrt(max(1.-c*c,0.))*(X+h);
  return 2.*sqrt(x0)*exp(min(X-x0,30.))-s/(1.-s*c)*exp(-h);
}
vec2 hit(vec3 o, vec3 d, float r){ float b=dot(o,d), q=b*b-dot(o,o)+r*r; if(q<0.) return vec2(1e9,-1e9); q=sqrt(q); return vec2(-b-q,-b+q); }
void main(){
  vec3 o=(cameraPosition-uCenter)/uRadius, d=normalize(vW-cameraPosition);
  vec2 top=hit(o,d,1.+uH*9.); if(top.y<top.x) discard;
  vec2 g=hit(o,d,1.);
  float a=max(top.x,0.), b=(g.y>g.x && g.x>0.)?g.x:top.y;
  const int S=18; float ds=(b-a)/float(S), od=0.; vec3 sum=vec3(0.);
  vec3 beta=vec3(.055,.135,.315)*uDepth/uH; float mie=.010*uDepth/uH;
  vec3 sunBeta=vec3(.060,.115,.20)*uDepth;               // gentler than physical so the dawn rim stays blue-white
  float air=0.;
  for(int i=0;i<S;i++){
    vec3 p=o+d*(a+(float(i)+.5)*ds); float r=length(p), h=max(r-1.,0.)/uH, rho=exp(-h);
    od+=rho*ds*.5;
    vec3 Tv=exp(-(beta+mie)*od);
    sum+=rho*ds*Tv*exp(-sunBeta*min(chap(1./uH,h,dot(p/r,uSun)),1e4));
    air+=exp(-h*.45)*ds*Tv.b;
    od+=rho*ds*.5;
  }
  float c=dot(d,uSun), gm=.76;
  float pr=.0597*(1.+c*c), pm=.1194*(1.-gm*gm)*(1.+c*c)/((2.+gm*gm)*pow(1.+gm*gm-2.*gm*c,1.5));
  vec3 col=sum*(beta*pr+mie*pm)*uSunPower*2.3*uTint+air*uAirglow*vec3(.10,.38,1.);
  float range=length(o); if(range<9.){                  // both are too fine to read from further out
    vec3 au=vec3(0.); for(int i=0;i<5;i++){ float up=float(i)/4.; vec2 q=hit(o,d,1.007+.019*up); if(q.y>q.x&&q.x>0.){ vec3 p=normalize(o+d*q.x); float graze=1./max(abs(dot(p,d)),.22); au+=aurora(p,up)*graze; if(g.y<g.x) au+=aurora(normalize(o+d*q.y),up)*graze; } }
    col+=au*.15;
    float tm=-dot(o,d); vec3 near=o+d*tm; float alt=length(near)-1.;               // thin green airglow line above the night limb
    if(g.y<g.x&&tm>0.) col+=vec3(.20,.46,.16)*exp(-pow((alt-.0125)/.0021,2.))*smoothstep(2.6,1.5,range)*smoothstep(.12,-.25,dot(near,uSun))*.32;
  }
  vec3 T=exp(-(beta+mie)*od);
  gl_FragColor=vec4(col,(1.-dot(T,vec3(.3333)))*.85);
}`;

export const moonFrag = head + /* glsl */`
uniform sampler2D uDay, uNormal; uniform float uSunPower, uDetail; uniform mat4 modelMatrix;
void main(){
  vec3 n=normalize(vW-uCenter), V=normalize(cameraPosition-vW), E=normalize(cross(uAxis,n)), N=cross(n,E);
  vec3 t=texture2D(uNormal,vUv).xyz*2.-1.;
  vec3 nb=E*t.x*.7+N*t.y*.7+n*t.z;
  vec3 alb=texture2D(uDay,vUv).rgb;
  if(uDetail>0.){                                          // regolith too fine for the map, only for low orbits
    vec3 q=transpose(mat3(modelMatrix))*(vW-uCenter)/(uRadius*uRadius)*420.; float e=.25;
    float k=fbm(q); vec3 lg=vec3(fbm(q+vec3(e,0,0))-k,fbm(q+vec3(0,e,0))-k,fbm(q+vec3(0,0,e))-k)/e;
    vec3 gr=mat3(modelMatrix)*lg/uRadius; nb-=(gr-n*dot(gr,n))*uDetail; alb*=.86+.28*k;
  }
  nb=normalize(nb);
  float mu=dot(n,uSun), l=max(dot(nb,uSun),0.)*smoothstep(-.05,.06,mu), v=max(dot(n,V),.05);
  float ls=l/(l+v)*1.35;                                   // Lommel-Seeliger: the Moon has almost no limb darkening
  alb=pow(mix(vec3(dot(alb,vec3(.33))),alb,.35),vec3(1.25));
  gl_FragColor=vec4(alb*(mix(l,ls,.55)*uSunPower+vec3(.010,.014,.022)*smoothstep(.0,.9,dot(n,V))),1.);          // the last term is earthshine
}`;

export const planetFrag = head + /* glsl */`
uniform sampler2D uDay, uRing; uniform float uHasRing, uSunPower; uniform vec3 uRim;
void main(){
  vec3 n=normalize(vW-uCenter), V=normalize(cameraPosition-vW); float mu=dot(n,uSun);
  float sh=1.;
  if(uHasRing>.5){ float k=dot(uAxis,uSun), s=-dot(n,uAxis)/k; if(s>0.){ float r=length(n+uSun*s);
    if(r>1.24&&r<2.27) sh=1.-.75*texture2D(uRing,vec2((r-1.24)/1.03,.5)).a; } }
  vec3 col=texture2D(uDay,vUv).rgb*(smoothstep(-.08,1.,mu)*uSunPower*sh+.012);
  float f=pow(1.-max(dot(n,V),0.),3.);
  gl_FragColor=vec4(col+uRim*f*smoothstep(-.25,.6,mu),1.);
}`;

export const ringFrag = head + /* glsl */`
uniform sampler2D uRing; uniform float uSunPower;
void main(){
  vec3 p=(vW-uCenter)/uRadius; float r=length(p); vec4 t=texture2D(uRing,vec2((r-1.24)/1.03,.5));
  float b=dot(p,uSun), q=length(p-uSun*b), sh=b<0.?smoothstep(.96,1.04,q):1.;
  gl_FragColor=vec4(t.rgb*1.5*uSunPower*.55*(sh*.97+.03), t.a);
}`;

export const sunFrag = head + /* glsl */`
uniform sampler2D uDay; uniform float uSunPower;
void main(){
  vec3 n=normalize(vW-uCenter), V=normalize(cameraPosition-vW);
  float a=fbm(n*7.+vec3(0,uTime*.05,0)), b=fbm(n*22.+a*2.-vec3(uTime*.09));
  vec3 tex=texture2D(uDay,vUv+(vec2(a,b)-.45)*.02).rgb;
  float heat=dot(tex,vec3(.5,.4,.1))*.75+b*.55+pow(a,2.)*.5;
  float rim=pow(max(dot(n,V),0.),.45);
  vec3 col=mix(vec3(1.,.20,.02),vec3(1.,.72,.34),smoothstep(.25,1.05,heat*rim+.12));
  gl_FragColor=vec4(col*(.12+heat*heat*1.75)*mix(.55,1.,rim)*uSunPower,1.);
}`;

export const coronaFrag = head + /* glsl */`
void main(){
  vec2 p=(vUv-.5)*2.; float r=length(p)*5., an=atan(p.y,p.x);
  vec3 q=vec3(cos(an),sin(an),0.)*2.2; float s=fbm(q+vec3(0,0,r*.35-uTime*.06))*.7+fbm(q*3.+vec3(0,0,r*.6-uTime*.1))*.5;
  float e=max(r-.98,0.), g=exp(-e*3.2)*(.35+1.5*s)+exp(-e*1.1)*.16*(.4+s);
  gl_FragColor=vec4(mix(vec3(1.,.34,.08),vec3(1.,.68,.34),exp(-e*2.))*g*.95*smoothstep(5.,3.2,r)*step(.98,r),1.);
}`;

export const skyFrag = head + /* glsl */`
uniform sampler2D uDay; uniform float uSky, uWide, uMeteorT; uniform mat4 modelMatrix; uniform vec3 uMeteorA, uMeteorB;
void main(){
  // the planet is shot with a long lens, which would magnify the Milky Way into fog: sample the sky as if through a wide one
  vec3 v=normalize(vW-cameraPosition), f=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); float c=dot(v,f);
  vec3 w=transpose(mat3(modelMatrix))*normalize(f*c/uWide+(v-f*c));
  vec3 mw=textureLod(uDay,vec2(atan(w.z,-w.x)/6.2831853,asin(clamp(w.y,-1.,1.))/3.14159265+.5),0.).rgb; float ml=dot(mw,vec3(.333));
  float dust=pow(noise(w*520.),7.)*5.+pow(noise(w*1100.),9.)*9.;
  vec3 col=mix(vec3(ml),mw,.55)*uSky*(.25+min(ml*7.,1.6)+dust*smoothstep(.01,.10,ml)*1.4)+vec3(.0007,.0012,.0026);
  if(uMeteorT>0.&&uMeteorT<1.){
    vec3 d=normalize(vW-cameraPosition), ab=uMeteorB-uMeteorA; float t=dot(d-uMeteorA,ab)/dot(ab,ab), L=length(ab);
    float off=length(d-uMeteorA-ab*t)/L, back=uMeteorT*1.3-t;
    float tail=back>0.?exp(-back*7.):exp(back*220.);
    col+=vec3(.75,.88,1.)*tail*exp(-off*off*3e4)*6.*sin(uMeteorT*3.14159);
  }
  gl_FragColor=vec4(col,1.);
}`;

export const starVert = /* glsl */`
attribute float aSize, aPhase; attribute vec3 aColor; uniform float uPx, uTime; varying vec3 vC;
void main(){ vC=aColor*(1.+.28*sin(uTime*(.5+fract(aPhase*7.)*1.6)+aPhase*6.283));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=max(aSize*uPx,1.5); }`;
export const starFrag = /* glsl */`
varying vec3 vC; uniform float uStars;
void main(){ vec2 p=gl_PointCoord*2.-1.; float r=dot(p,p); float s=max(vC.r,max(vC.g,vC.b)), x=exp(-abs(p.x*p.y)*90.)*pow(max(0.,1.-length(p)),2.)*smoothstep(1.2,2.2,s); gl_FragColor=vec4(vC*(exp(-r*(s>1.2?16.:4.5))+x*.5)*uStars,1.); }`;

export const orbitVert = /* glsl */`
attribute float aA; varying float vA; void main(){ vA=aA; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
export const orbitFrag = /* glsl */`
varying float vA; uniform float uHead, uGap; void main(){ float b=fract((uHead-vA)/6.2831853); if(min(b,1.-b)*6.2831853<uGap) discard; gl_FragColor=vec4(vec3(.30,.48,.85)*(.09+.65*pow(1.-b,4.)),1.); }`;

export const finalFrag = /* glsl */`
varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uRes, uFlarePos; uniform vec4 uHalo; uniform vec2 uHaloDir; uniform float uFlare, uFlareSize, uTime, uExposure;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
float rnd(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec3 col=texture2D(tDiffuse,vUv).rgb;
  if(uHalo.w>0.){                                          // wide blue scatter just outside the lit limb
    vec2 h=(vUv-uHalo.xy)*uRes/uRes.y; float r=length(h), e=(r-uHalo.z)/uHalo.z;
    float lit=smoothstep(-1.,1.,dot(h/r,uHaloDir)/max(length(uHaloDir),.35)*.9+.1);
    col+=vec3(.05,.25,.85)*uHalo.w*lit*lit*smoothstep(-.012,.012,e)*(exp(-max(e,0.)*22.)*.30+exp(-max(e,0.)*5.)*.055);
  }
  if(uFlare>.001){
    vec2 d=(vUv-uFlarePos)*uRes/min(uRes.x,uRes.y)/uFlareSize; float r=length(d);
    float ray=0.;
    for(int i=0;i<11;i++){ float f=float(i), a=f*.2856+.13*sin(f*2.4)+.12, len=.045+.085*fract(f*.618+.2);
      vec2 u=vec2(cos(a),sin(a)); float along=abs(dot(d,u)), perp=abs(d.x*u.y-d.y*u.x);
      len*=1.+.06*sin(uTime*.7+f*1.9);
      ray+=exp(-perp/(.0016+along*.022))*exp(-along/len*1.7); }
    vec3 fl=vec3(1.,.97,.92)*exp(-r*r*2600.)*9.+vec3(.75,.9,1.)*(.0011/(r*r+.0011))+vec3(.62,.82,1.)*ray*.75+vec3(.10,.32,.75)*exp(-r*4.2)*.20;
    col+=fl*uFlare;
  }
  vec2 q=vUv-.5; col*=1.-dot(q,q)*.45;
  col=aces(col*uExposure);
  col=mix(col*12.92,1.055*pow(max(col,1e-5),vec3(1./2.4))-.055,step(.0031308,col));
  col+=(rnd(gl_FragCoord.xy+fract(uTime))+rnd(gl_FragCoord.yx+7.+fract(uTime))-1.)/255.;   // dither: dark gradients band without it
  gl_FragColor=vec4(col,1.);
}`;
