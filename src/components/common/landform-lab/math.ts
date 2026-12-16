export const clamp=(n:number,a=0,b=1)=>Math.max(a,Math.min(b,n))
export const smooth=(a:number,b:number,n:number)=>{const t=clamp((n-a)/(b-a));return t*t*(3-2*t)}
export const mix=(a:number,b:number,t:number)=>a+(b-a)*t
export function hash(n:number){const q=Math.sin(n*127.1+311.7)*43758.5453;return q-Math.floor(q)}
export function noise(x:number,z:number){const a=Math.floor(x),b=Math.floor(z),u=smooth(0,1,x-a),v=smooth(0,1,z-b);return mix(mix(hash(a+b*97),hash(a+1+b*97),u),mix(hash(a+(b+1)*97),hash(a+1+(b+1)*97),u),v)}
export function fbm(x:number,z:number){return noise(x,z)*.58+noise(x*2.13,z*2.13)*.27+noise(x*4.19,z*4.19)*.15}
export function validConditions(value:unknown,parameters:{id:string;values:string[]}[]):value is Record<string,number>{if(!value||typeof value!=='object')return false;return parameters.every(p=>Number.isInteger((value as Record<string,number>)[p.id])&&(value as Record<string,number>)[p.id]!>=0&&(value as Record<string,number>)[p.id]!<p.values.length)}
