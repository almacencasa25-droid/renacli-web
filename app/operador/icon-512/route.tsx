import {ImageResponse} from "next/og"
export const dynamic="force-static"
export async function GET(){return new ImageResponse(<div style={{width:"100%",height:"100%",background:"#1b3a6b",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",color:"white",fontFamily:"sans-serif",fontWeight:800}}><div style={{fontSize:215,lineHeight:1}}>R</div><div style={{fontSize:54,marginTop:20}}>RENACLI</div><div style={{fontSize:33,color:"#dbeafe"}}>OPERADOR</div></div>,{width:512,height:512})}
