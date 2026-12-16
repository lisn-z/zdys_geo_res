// Linear RGB. Keep aerial perspective on the distant ridges only. Water,
// forest and rock at the same distance should receive the same haze.
export const valleyMist=`
 float aerial=smoothstep(1550.,7400.,length(vViewPosition))*.32;
 outgoingLight=mix(outgoingLight,vec3(.141,.347,.47),aerial);
`
export const karstMist=`
 float aerial=smoothstep(2350.,8900.,length(vViewPosition))*.125;
 // Cool just the distant range and reduce its contrast without a white veil.
 float ridge=smoothstep(2350.,5200.,length(vViewPosition));
 float value=dot(outgoingLight,vec3(.21,.69,.10));
 outgoingLight=mix(outgoingLight,vec3(.035,.123,.18)+value*vec3(.5,.64,.725),ridge*.85);
 outgoingLight=mix(outgoingLight,vec3(.19,.38,.48),aerial);
`

// Two soft transitions keep rounded hills legible without outlines. A blue
// skylight bounce on shaded faces keeps the cave cross-section readable.
export const paintedLight=`
 float facing=dot(norm,normalize(vec3(-.65,.65,.36)));
 float band=smoothstep(.06,.16,facing);
 float sunlit=smoothstep(.58,.69,facing);
 vec3 dye=diffuseColor.rgb;
 vec3 shade=dye*vec3(.35,.46,.60)+vec3(.015,.031,.055);
 vec3 lightSide=dye*vec3(1.02,1.03,.88)+vec3(.015,.016,.008);
 vec3 painted=mix(shade,lightSide,band)*(1.+.18*sunlit);
 float shadow=clamp(dot(outgoingLight,vec3(.25,.65,.10))/max(.02,dot(dye,vec3(.25,.65,.10))),.0,1.5);
 painted=mix(painted*.63+vec3(.004,.014,.024),painted,smoothstep(.36,.51,shadow));
 outgoingLight=mix(painted,outgoingLight,.25);
`
