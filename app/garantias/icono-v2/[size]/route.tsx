import { ImageResponse } from "next/og"

export const dynamic = "force-static"
export function generateStaticParams(){return [{size:"192"},{size:"512"}]}

export async function GET(_request:Request,{params}:{params:Promise<{size:string}>}){
 const {size}=await params
 if(size!=="192"&&size!=="512")return new Response("Icono no encontrado",{status:404})
 const n=Number(size), k=n/512
 return new ImageResponse(
 <div style={{width:"100%",height:"100%",background:"#1b3a6b",color:"white",display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",fontFamily:"sans-serif"}}>
  <svg width={n} height={n} viewBox="0 0 512 512" style={{position:"absolute",top:0,left:0}}>
   <rect x="22" y="22" width="468" height="468" rx="74" fill="none" stroke="#416291" strokeWidth="4"/>
   <path d="M151 110 H291 L361 180 V321 Q361 339 343 339 H151 Q133 339 133 321 V128 Q133 110 151 110Z" fill="#ffffff"/>
   <path d="M291 110 V180 H361" fill="#D7E5F5" stroke="#B4C7E1" strokeWidth="3" strokeLinejoin="round"/>
   <path d="M172 201 H295 M172 232 H295 M172 263 H248" stroke="#1b3a6b" strokeWidth="9" strokeLinecap="round"/>
   <path d="M299 301 L284 353 L307 341 L325 364 L339 311" fill="#D99B35" stroke="#ffffff" strokeWidth="3" strokeLinejoin="round"/>
   <path d="M333 302 L351 352 L367 331 L389 340 L371 292" fill="#D99B35" stroke="#ffffff" strokeWidth="3" strokeLinejoin="round"/>
   <circle cx="337" cy="285" r="48" fill="#E5A83C" stroke="#ffffff" strokeWidth="5"/>
   <path d="M315 285 L330 300 L358 269" fill="none" stroke="#1b3a6b" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
  <div style={{position:"absolute",top:49*k,fontSize:42*k,fontWeight:800,letterSpacing:2*k,display:"flex",alignItems:"center",justifyContent:"center"}}>RENACLI</div>
  <div style={{position:"absolute",top:378*k,fontSize:44*k,fontWeight:800,letterSpacing:1*k,display:"flex",alignItems:"center",justifyContent:"center"}}>GARANTÍAS</div>
  <div style={{position:"absolute",top:437*k,fontSize:19*k,fontWeight:500,color:"#C9DDF6",display:"flex",alignItems:"center",justifyContent:"center"}}>CERTIFICADOS DE INSTALACIÓN</div>
 </div>,
 {width:n,height:n,headers:{"Cache-Control":"public, max-age=86400"}}
 )
}
