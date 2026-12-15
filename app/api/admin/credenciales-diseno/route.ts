import { NextResponse } from "next/server"
import { adminCredenciales,dbCredenciales } from "@/lib/admin-credenciales"
import { esAnioCredencial,esColorCredencial } from "@/lib/diseno-credencial"
export const dynamic="force-dynamic"
const headers={"Cache-Control":"private, no-store"}
export async function GET(){
 if(!await adminCredenciales())return NextResponse.json({error:"No autorizado."},{status:401})
 const db=dbCredenciales()
 const [d,m]=await Promise.all([db.from("renacli_diseno_credencial").select("anio,color,version").eq("id",1).single(),db.rpc("renacli_lote_credenciales")])
 if(d.error||m.error)return NextResponse.json({error:"No se pudo consultar el diseño o las matrículas habilitadas."},{status:503})
 return NextResponse.json({diseno:d.data,matriculas:m.data??[]},{headers})
}
export async function POST(request:Request){
 if(!await adminCredenciales())return NextResponse.json({error:"No autorizado."},{status:401})
 if(request.headers.get("x-renacli-confirmar")!=="guardar-diseno")return NextResponse.json({error:"Se requiere confirmación."},{status:400})
 const b=await request.json().catch(()=>null)
 if(!b||!esAnioCredencial(b.anio)||!esColorCredencial(b.color)||!Number.isSafeInteger(b.version)||b.version<0)return NextResponse.json({error:"Diseño inválido."},{status:400})
 const db=dbCredenciales()
 const {data,error}=await db.from("renacli_diseno_credencial").update({anio:b.anio,color:b.color,version:b.version+1,actualizado_en:new Date().toISOString()}).eq("id",1).eq("version",b.version).select("anio,color,version").maybeSingle()
 if(error||!data)return NextResponse.json({error:"El diseño cambió o no pudo guardarse. Actualizá el panel."},{status:409})
 return NextResponse.json({diseno:data},{headers})
}
