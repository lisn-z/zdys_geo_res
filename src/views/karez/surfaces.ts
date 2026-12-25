import * as T from 'three'

// 与实际坐标绑定，井壁、土圈、山脊在镜头移动或切换时保持同一纹理。
// 像素足迹超过纹理周期时逐级淡出，避免斜视和远景的高频闪烁。
export function surface(kind: 'land' | 'tunnel' | 'village') {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: { irrigation: { value:1 }, extent: { value:100 }, reveal: { value: 1 } },
    defines: { [kind.toUpperCase()]: 1 },
    vertexShader: `
      varying vec3 point, tint;
      void main(){
        point=position;
        tint=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform float reveal, extent, irrigation;
      varying vec3 point, tint;
      float hash(vec2 cell) {
        vec3 p = fract(cell.xyx*vec3(.1031,.11369,.13787));
        p += dot(p,p.yzx+19.19);
        return fract((p.x+p.y)*p.z);
      }
      float mottled(vec2 uv) {
        vec2 p=floor(uv), f=fract(uv);
        f=f*f*(3.-2.*f);
        float a=mix(hash(p),hash(p+vec2(1.,0.)),f.x);
        float b=mix(hash(p+vec2(0.,1.)),hash(p+1.),f.x);
        return (mix(a,b,f.y)-.5)*(1.-smoothstep(.7,2.4,length(fwidth(uv))));
      }
      float chip(vec2 uv){
        vec2 c=floor(uv), f=fract(uv)-.5;
        float rnd=hash(c);
        f+=.2*vec2(hash(c+2.)-.5,rnd-.5);
        float radius=hash(c+113.)*.33;
        float dist=length(f*vec2(.9,1.23))-.067*sin(atan(f.y,f.x)*3.+rnd*3.);
        float w=length(fwidth(uv));
        float alpha=1.-smoothstep(radius-.01-.3*w,radius+.01+.3*w,dist);
        return (.53-rnd+1.2*f.y)*alpha*(1.-smoothstep(.7,1.8,w));
      }
      void main() {
        vec2 uv=point.xz+vec2(.26,-.81)*point.y;
        #ifdef TUNNEL
          if (point.x>extent) discard;
          uv=vec2(point.x-.79*point.z,point.y+.11*point.z);
        #endif
        float wide=mottled(uv*.83);
        float fine=mottled(uv*6.4);
        float grit=mottled(uv*19.)+.73*mottled(uv*46.);
        float variation=.21*wide+.33*fine+.42*grit;
        vec3 col=tint;
        #ifdef LAND
          // 明渠成形后至通水前，扇缘仍是干旱地表。
          float oasis=smoothstep(22.,38.,point.x)*smoothstep(-34.,-21.,point.z);
          vec3 bare=vec3(.81,.55,.273)*(.98+wide*.21);
          col=mix(col,bare,oasis*(1.-irrigation));
          float high=smoothstep(22.,33.,point.y+1.2*wide);
          float rill=mottled(uv*vec2(2.5,.57)+.6*fine);
          float n=mottled(uv*vec2(.87,.21)+.5*wide);
          float bands=mottled(vec2(uv.x*.43,point.y*2.84+uv.x*.76+.32*fine));
          float rock=(.43-abs(rill)*1.62)+n*.39+bands*.22;
          float sand=.38*chip(uv*vec2(3.,3.76))+.48*chip(uv*8.);
          variation+=mix(sand,rock*.85-.11,high);
          col=mix(col,vec3(.33,.401,.47),high*smoothstep(.13,.43,rill)*.47);
        #endif
        #ifdef TUNNEL
          float layer=mottled(uv*vec2(.88,7.8)+.34*wide+.28*fine);
          variation+=.7*chip(uv*vec2(2.16,3.4))+.44*layer+.43*wide;
          col*=1.22;
        #endif
        #ifdef VILLAGE
          float leaf=smoothstep(.87,1.23,col.g/max(col.r,.005))*smoothstep(1.7,2.5,col.g/max(col.b,.005));
          float foliage=mottled(uv*10.+fine)+mottled(uv*23.);
          col*=mix(.98,1.04+foliage*.69,leaf);
          variation+=.37*chip(uv*vec2(6.6,8.2));
        #endif
        gl_FragColor=vec4(clamp(col*max(.18,1.+variation),0.,1.),reveal);
        #include <colorspace_fragment>
      }
    `,
  })
}
