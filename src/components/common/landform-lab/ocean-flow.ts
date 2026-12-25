// 地球图与局部三维场景共用的洋流纹理。st.x 为顺流弧长比例，st.y 为横向位置。
// 输出为屏幕色，与地球图的叠加层使用同一色值。
export const currentSurface = /* glsl */`
  const float TAU = 6.2831853;
  float sq(float x){return x*x;}
  float stream(float u,float lane,float q,float center,float width,float start,float end,float strength){
    float progress = clamp((u-start)/(end-start),0.,1.);
    float swell = pow(max(0.,sin(3.14159*progress)),.68);
    float thickness = width*(.24+.76*swell);
    float edge = .035*sin(TAU*5.*q+lane*3.)+.025*sin(TAU*11.*q-lane*6.);
    float transverse = exp(-.5*sq((lane-center-edge)/max(.025,thickness)));
    return transverse*smoothstep(start,start+.16,u)*(1.-smoothstep(end-.22,end,u))*strength;
  }
  vec4 currentSurface(vec2 st, float time, float warm, float activeBand, float ice){
    vec3 deep = mix(vec3(0.,65.,173.),vec3(199.,58.,2.),warm)/255.;
    vec3 mid = mix(vec3(0.,164.,239.),vec3(255.,132.,8.),warm)/255.;
    vec3 foam = mix(vec3(139.,237.,255.),vec3(255.,222.,123.),warm)/255.;
    float u=st.x, v=(st.y-.5)*3.4, phase=time*.075, q=u-phase;
    float center=.19*sin(TAU*1.2*u)+.1*sin(TAU*2.5*u+.8)+.035*sin(TAU*(4.*u-phase));
    float lane=v-center, sx=q, sy=lane;
    for(int i=0;i<5;i++){
      float f=float(i), c=.13+f*.193, bank=sin(f*2.3)*.46, spin=sin(f*3.7+1.)*1.9;
      vec2 n=vec2((mod(sx-c+.5,1.)-.5)/.105,(sy-bank)/.72);
      float a=spin*exp(-dot(n,n)*1.25), ca=cos(a), sa=sin(a);
      vec2 rot=vec2(n.x*ca-n.y*sa,n.x*sa+n.y*ca);
      sx+=(rot.x-n.x)*.105; sy+=(rot.y-n.y)*.72;
    }
    float density=0.;
    for(int i=0;i<7;i++){
      float f=float(i);
      density+=sin(TAU*(2.+f*1.47)*sx+(1.+f*.41)*sy+f*2.7)/(2.+f);
    }
    density*=.32;
    float folds=8.*sy+1.4*sin(TAU*3.*sx)+.7*sin(TAU*7.*sx+2.*sy);
    float irregular=sin(folds)+.25*sin(2.7*folds+TAU*4.*sx);
    float ridge=exp(-sq(irregular)/.12), detail=exp(-sq(sin(39.*sy+2.8*sin(TAU*5.*sx-1.6*sy)))/.05);
    float glints=.5+.5*sin(TAU*8.*sx+2.4*sy);
    float foamValue=clamp((.92*ridge+.18*detail)*(.45+.55*glints)*(.9+1.1*density),0.,1.);
    float width=(.29+.11*sq(sin(TAU*1.65*u))+.11*exp(-sq((u-.52)/.19)))*(1.+.12*sin(TAU*(3.*u-phase)));
    float left=-.7*sq(sin(3.14159*clamp((u-.06)/.91,0.,1.)));
    float right=.77*sq(sin(3.14159*clamp((u+.12)/1.02,0.,1.)));
    float loose=1.04*exp(-sq((u-.68)/.17))-.1;
    float a=stream(u,lane,q,0.,width,-.075,1.04,.92);
    float b=stream(u,lane,q,left,.18+.055*sq(sin(TAU*u)),.04,.97,.72);
    float c=stream(u,lane,q,right,.16+.06*sq(sin(TAU*u+.8)),-.12,.9,.65);
    float d=stream(u,lane,q,loose,.085,.3,1.1,.5);
    float envelope=1.-(1.-a)*(1.-b)*(1.-c)*(1.-d);
    envelope*=clamp(.82+density*.7+.08*sin(TAU*9.*sx-5.*sy),.42,1.)+.14*envelope;
    float nx=0., ny=0., height=0.;
    for(int i=0;i<24;i++){
      float f=float(i),af=3.+mod(f*2.71,19.),cf=4.+mod(f*7.13,34.);
      float w=TAU*af*sx+cf*sy+f*1.83,amp=inversesqrt(af*af+cf*cf);
      nx+=cos(w)*(TAU*af/11.)*amp;
      ny+=cos(w)*(cf/3.2)*amp;
      height+=sin(w)*amp;
    }
    nx*=3.8; ny*=3.8;
    float reflection=clamp((.3*nx-.35*ny+.86)/sqrt(nx*nx+ny*ny+1.),0.,1.);
    float rough=clamp(.4+height*1.1+density*.55,0.,1.);
    float shine=clamp(pow(reflection,16.)*1.15+foamValue*.22,0.,.95);
    vec3 rgb=mix(mix(deep,mid,rough),foam,shine);
    rgb=mix(rgb,rgb*vec3(.74,.83,.97),ice);
    float alpha=envelope*(.39+.14*rough+.32*shine)*(1.+.3*a*a)+.3*a*a*envelope;
    alpha*=smoothstep(0.,.045,u)*(1.-smoothstep(.955,1.,u));
    return vec4(rgb,clamp(alpha*(1.12+activeBand*.22),0.,.95));
  }
`
