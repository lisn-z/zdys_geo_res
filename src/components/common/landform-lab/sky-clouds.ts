import * as THREE from 'three'

// Precompute periodic smooth cloud noise. This avoids the sin/hash precision
// artifacts seen in the physical Sky shader on Intel D3D11 drivers.
export function createSkyCloudTexture() {
  const size=512,canvas=document.createElement('canvas');canvas.width=canvas.height=size
  const context=canvas.getContext('2d')!,pixels=context.createImageData(size,size)
  function hash(x:number,y:number,period:number){
    let n=((x%period+period)%period)*374761393+((y%period+period)%period)*668265263
    n=(n^(n>>>13))*1274126177;return ((n^(n>>>16))>>>0)/4294967295
  }
  function sample(x:number,y:number,period:number){
    const ix=Math.floor(x),iy=Math.floor(y);let fx=x-ix,fy=y-iy;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy)
    const a=hash(ix,iy,period),b=hash(ix+1,iy,period),c=hash(ix,iy+1,period),d=hash(ix+1,iy+1,period)
    return (a+(b-a)*fx)*(1-fy)+(c+(d-c)*fx)*fy
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let value=0,weight=.52
    for(let octave=0;octave<5;octave++){const period=4*2**octave;value+=sample(x/size*period,y/size*period,period)*weight;weight*=.48}
    const i=(y*size+x)*4,v=Math.round(value*255);pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;pixels.data[i+3]=255
  }
  context.putImageData(pixels,0,0)
  const texture=new THREE.CanvasTexture(canvas);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=4
  return texture
}
