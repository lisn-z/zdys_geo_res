type Point=[number,number,number]
/** Elevated process shots, tested against the same triangles the camera sees. */
export function formationShot(index:number,surface:(x:number,z:number)=>number,progress=0){
 // Keep the same basin-wide framing while the shoreline retreats. Only after
 // complete emergence do we approach the inherited cracks on the lake bed.
 const crackCloseup=index===1&&progress>=.32
 const targets:Point[]=[[-1000,70,-650],crackCloseup?[-56,64,-85]:[-1000,70,-650],[-37,48,-45],[-35,15,-195],[-50,35,-120]]
 const positions:Point[]=[[350,1300,1700],crackCloseup?[80,182,58]:[350,1300,1700],[160,240,300],[265,175,355],[160,180,150]]
 const target=[...(targets[index]??targets[3]!)] as Point,position=[...(positions[index]??positions[3]!)] as Point
 target[1]=Math.max(target[1],surface(target[0],target[2])+2)
 position[1]=Math.max(position[1],surface(position[0],position[2])+75)
 for(let pass=0;pass<12;pass++){
  let blocked=false
  for(let i=1;i<96;i++){const t=i/96,x=target[0]+(position[0]-target[0])*t,z=target[2]+(position[2]-target[2])*t,y=target[1]+(position[1]-target[1])*t;if(y<surface(x,z)+1.5){blocked=true;break}}
  if(!blocked)break
  position[1]+=55
 }
 return {position,target}
}
