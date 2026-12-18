import { NextRequest } from "next/server"
import { dbEconomia } from "@/app/administrador/economia"
import { UUID_INSTITUCION } from "@/lib/instituciones"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"}
export async function GET(req: NextRequest) {
 const id=req.nextUrl.searchParams.get("id")||""
 if(!UUID_INSTITUCION.test(id))return new Response("Planilla no encontrada",{status:404,headers})
 const db=dbEconomia()
 // Únicamente la copia en blanco que el administrador confirmó al cargarla.
 // Las recepciones completas y los convenios jamás se sirven por este endpoint.
 const {data,error}=await db.from("renacli_planillas_institucionales").select("ruta,nombre_archivo").eq("id",id).eq("tipo","plantilla").maybeSingle()
 if(error||!data||!data.ruta.startsWith("plantilla/"))return new Response("Planilla no encontrada",{status:404,headers})
 const archivo=await db.storage.from("renacli-planillas-instituciones").download(data.ruta)
 if(archivo.error||!archivo.data)return new Response("Planilla no encontrada",{status:404,headers})
 return new Response(await archivo.data.arrayBuffer(),{headers:{...headers,"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":"attachment; filename=\"planilla-renacli.xlsx\"; filename*=UTF-8''"+encodeURIComponent(data.nombre_archivo)}})
}
