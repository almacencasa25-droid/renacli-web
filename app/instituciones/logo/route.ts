import { NextRequest } from "next/server"
import { dbEconomia, autorizadoEconomia } from "@/app/administrador/economia"
import { TABLA_INSTITUCIONES, BUCKET_CONVENIOS, UUID_INSTITUCION } from "@/lib/instituciones"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"}
export async function GET(req: NextRequest) {
 const id=req.nextUrl.searchParams.get("id")||""
 if(!UUID_INSTITUCION.test(id))return new Response("No encontrado",{status:404,headers})
 const db=dbEconomia()
 const {data,error}=await db.from(TABLA_INSTITUCIONES).select("logo_ruta,publicada,estado").eq("id",id).maybeSingle()
 if(error||!data?.logo_ruta||!data.logo_ruta.startsWith("logos/")||((!data.publicada||data.estado!=="vigente")&&!await autorizadoEconomia()))return new Response("No encontrado",{status:404,headers})
 const logo=await db.storage.from(BUCKET_CONVENIOS).download(data.logo_ruta)
 if(logo.error||!logo.data)return new Response("No encontrado",{status:404,headers})
 return new Response(await logo.data.arrayBuffer(),{headers:{...headers,"Content-Type":"image/webp"}})
}
