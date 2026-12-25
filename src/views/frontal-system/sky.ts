import * as T from 'three'
import {createCloudDome} from '@/components/common/landform-lab/sky-dome'
import {frontShape,frontAxis,frontalOffset,modes,frontX,warmX,center,type Experiment} from './model'

// 远处云幕延续河谷中可绕行的立体云系。天空底色连续，不用冷暖色划分空气。
export function frontSky(sun:T.Vector3,horizon:T.Color){
  const field=new T.Vector4(),weather=new T.Vector4()
  const pair=new T.Vector4(frontShape.cold,frontShape.warm,frontShape.curve,frontalOffset)
  const dome=createCloudDome(sun,/* glsl */`
    uniform vec3 horizon;
    uniform vec4 field,weather,pair;
    float bell(float d){return exp(-d*d);}
    void main(){
      vec3 ray=normalize(skyDirection);
      float h=max(ray.y,0.);
      float mu=max(0.,dot(ray,sunDirection));
      float t=weather.x;
      vec2 uv=ray.xz/(1.+1.75*h)+vec2(.35-t*.003,.29);
      float broad=texture2D(cloudMap,uv).r;
      float small=texture2D(cloudMap,uv*4.+vec2(.47,.19)).r;
      float wisps=texture2D(cloudMap,ray.xz*vec2(.19,.85)/(h+.24)-vec2(.004*t,0.)).r;
      vec2 point=cameraPosition.xz+ray.xz*173.;
      float x=point.x+23.*(broad-.5)+9.*(small-.5);
      float cold=bell((x-field.x+9.)/30.);
      float warm=bell((x-field.y-24.)/57.);
      float cloud;
      if(field.w<.5)cloud=cold;
      else if(field.w<1.5)cloud=warm;
      else if(field.w<2.5)cloud=bell((x-field.x+5.)/43.);
      else if(field.w<3.5)cloud=bell((x-field.z)/62.);
      else if(field.w<4.5)cloud=.03;
      else {
        // 远处双锋沿实际方位延伸，和近景云带共用锋线参数。pair.w 为带符号的中心偏移。
        float offset=abs(pair.w)+sign(pair.w)*point.y;
        float d=max(0.,offset);
        float rel=x-field.z;
        float coldBand=bell((rel+pair.x*d+9.)/30.);
        float warmBand=bell((rel-(pair.y+pair.z*d)*d-24.)/57.);
        cloud=max(coldBand,warmBand)*smoothstep(-9.,7.,offset);
      }
      // 从观测点向云底投射视线。锋面临近时云底铺到头顶，过境后从背风侧逐渐透出天光。
      if(field.w<2.5){
        float path=clamp((25.-cameraPosition.y)/max(.045,h),1.,175.);
        vec2 samplePos=cameraPosition.xz+ray.xz*path;
        vec2 drift=(samplePos-vec2(field.x,0.))*.004;
        float billow=texture2D(cloudMap,drift+vec2(t*.003,.23)).r;
        float detail=texture2D(cloudMap,drift*4.+vec2(-t*.004,.46)).r;
        float d=samplePos.x-field.x+16.*(billow-.5)+5.*(detail-.5);
        float base=field.w<.5?bell((d+10.)/39.):field.w<1.5?bell((d-24.)/59.):bell(d/43.);
        float layer=(1.-smoothstep(13.,26.,cameraPosition.y))*smoothstep(.0,.12,h);
        cloud=mix(cloud,max(.55*cloud,base),layer);
        broad=mix(broad,billow,layer*base);
        small=mix(small,detail,layer*base);
      }
      cloud*=weather.y*(.17+.83*weather.z)*(.61+.46*weather.w);
      vec3 day=mix(horizon,vec3(.017,.235,.685),1.-exp(-10.*h));
      day+=vec3(.28,.18,.09)*pow(mu,6.);
      day.g+=.085*(1.-exp(-28.*h))*exp(-4.*h);
      float thin=smoothstep(.515,.735,wisps)*smoothstep(.005,.16,h);
      day=mix(day,vec3(.91,.96,1.),thin*weather.y*(.14+.23*weather.z));
      float shape=.69*broad+.31*small-.064*smoothstep(.18,.6,h);
      float cover=smoothstep(.526,.545,shape+.132*cloud-.09*(1.-weather.z));
      float above=texture2D(cloudMap,uv-.042*ray.xz+.015*sunDirection.xz).r;
      float light=broad-above+.19*(small-.5)+min(h,.23)*.43;
      vec3 snow=mix(vec3(.32,.53,.79),vec3(.81,.89,1.),smoothstep(-.04,.035,light));
      snow=mix(snow,vec3(1.,.97,.87),smoothstep(.052,.105,light));
      vec3 slate=mix(vec3(.022,.04,.075),vec3(.25,.34,.46),smoothstep(-.27,.37,light+small-.55));
      vec3 paint=mix(snow,slate,smoothstep(.09,.83,cloud));
      float edge=smoothstep(.002,.072,h)*weather.y;
      day=mix(day,paint,edge*mix(cover,1.,smoothstep(.12,.86,cloud)));
      day+=vec3(1.,.79,.48)*(.4*pow(mu,47.)+.95*smoothstep(.9996,.99995,mu))*(1.-cloud);
      gl_FragColor=vec4(day,1.);
      #include <colorspace_fragment>
    }
  `,{toneMapped:false,uniforms:{horizon:{value:horizon},field:{value:field},weather:{value:weather},pair:{value:pair}}})
  dome.object.renderOrder=900
  return {...dome,update(s:Experiment,time:number){
    pair.w=frontalOffset*frontAxis(s)
    field.set(frontX(s),warmX(s),center(s).x,modes.indexOf(s.mode))
    weather.set(time,Number(s.clouds),s.humidity,s.strength)
  }}
}
