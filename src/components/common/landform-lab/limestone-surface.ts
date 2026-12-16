// World coordinates keep incised grooves continuous across adjoining faces.
// The same stone also lines the inside of the shaft, pit and underground cave.
export const limestone=`
 vec2 runnelUV=vec2(dot(labWorld.xz,vec2(.75,.66)),labWorld.y);
 float staining=texture2D(labNoise,runnelUV*vec2(.00038,.000062)).r;
 float fluting=texture2D(labNoise,runnelUV*vec2(.00158,.000083)+staining*.015).r;
 float seams=texture2D(labNoise,vec2(runnelUV.x*.000046,(labWorld.y+macro*2.8)*.00036)).r;
 float scarp=1.-smoothstep(.38,.83,abs(norm.y));
 float waterTrace=smoothstep(.48,.85,fluting*.59+staining*.41)*scarp;
 float ledge=smoothstep(.62,.84,seams)*(.16+.36*macro);
 vec3 chalk=mix(vec3(.176,.215,.236),vec3(.66,.65,.544),smoothstep(.085,.51,grain+.11*staining));
 chalk*=.83+.38*grain+.12*seams;
 chalk=mix(chalk,vec3(.078,.132,.145),waterTrace*.70+ledge*.43);
 diffuseColor.rgb=chalk;
 grain=grain+.09*seams-.14*waterTrace;
`

// Break the forest into stands. Narrow ravines and very steep walls show
// bare rock, a mixture of moss and low shrubs follows less exposed shelves.
export const hillForest=`
 float slope=clamp(norm.y,0.,1.);
 vec2 valleyUV=labWorld.xz;
 float stand=texture2D(labNoise,valleyUV*.000026).r;
 float twigs=surfaceSample(labNoise,labWorld*.000235,w).r;
 float tufts=surfaceSample(labNoise,labWorld*.00091,w).r;
 vec3 leaves=surfaceSample(labCanopy,labWorld*.0135+vec3(stand*.035,0.,0.),w);
 float canopy=dot(leaves,vec3(.24,.60,.16));
 float pockets=(stand-.48)*.29+(twigs-.45)*.25+(tufts-.50)*.15;
 float cover=smoothstep(.448,.637,slope+pockets-.14*waterTrace);
 float earlySurface=1.-smoothstep(.28,.76,labGeology);
 float soilField=texture2D(labHeight,labWorld.xz*.00047+vec2(.21,.63)).r*.65+texture2D(labHeight,labWorld.xz*.0019+vec2(.57,.19)).r*.35;
 float soilPatches=smoothstep(.50,.74,soilField);
 float soilMargins=smoothstep(.42,.56,soilField)*(1.-smoothstep(.60,.73,soilField));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.19,.115)*(.85+macro*.3),soilMargins*earlySurface*.48);
 cover*=mix(1.,soilPatches*.78,earlySurface);
 float exposed=(1.-smoothstep(55.,110.,length((labWorld.xz-vec2(-100.,0.))*vec2(.8,1.2))))*earlySurface;
 cover*=1.-exposed*.90;
 cover*=mix(1.,smoothstep(35.,46.,length(labWorld.xz-vec2(-145.,145.)))*smoothstep(54.,68.,length(labWorld.xz-vec2(-270.,370.))),smoothstep(.03,.35,labGeology));
 float brush=twigs*.33+tufts*.21+stand*.24+canopy*.49+macro*.15;
 float upland=smoothstep(86.,255.,labWorld.y);
 vec3 forestBase=mix(vec3(.018,.097,.066),vec3(.063,.212,.065),smoothstep(.27,.50,brush));
 vec3 newLeaves=mix(vec3(.16,.315,.058),vec3(.30,.426,.088),smoothstep(.63,.79,brush));
 vec3 foliage=mix(forestBase,newLeaves,smoothstep(.465,.724,brush));
 foliage*=vec3(.94,1.,.96)+upland*vec3(-.12,-.06,.025);
 foliage=mix(foliage,vec3(.089,.20,.057),smoothstep(.65,.9,slope)*earlySurface*.31);
 diffuseColor.rgb=mix(diffuseColor.rgb,foliage,cover);
 // Water-polished limestone and alluvium, with an irregular strip of wet gravel.
 float riverZ=38.*sin((labWorld.x-140.)*.0045)+14.*sin((labWorld.x-140.)*.009);
 float bank=abs(labWorld.z-riverZ);
 float toe=labWorld.y+43.+.04*labWorld.x;
 float shore=smoothstep(200.,260.,labWorld.x)*(1.-smoothstep(27.,42.,bank+tufts*6.))*(1.-smoothstep(2.,7.,toe));
 vec3 shingle=mix(vec3(.083,.145,.126),vec3(.49,.434,.298),smoothstep(.1,2.2,toe+twigs-.5));
 diffuseColor.rgb=mix(diffuseColor.rgb,shingle*(.67+.45*macro+.21*tufts),shore);
 grain=mix(grain,canopy*.72+tufts*.27,cover);
`
