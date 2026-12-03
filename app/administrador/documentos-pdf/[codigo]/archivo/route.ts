import {NextResponse} from "next/server"
import {autorizadoEconomia,dbEconomia} from "../../../economia"
export const dynamic="force-dynamic"
export const runtime="nodejs"
export async function GET(_r:Request,{params}:{params:Promise<{codigo:string}>}){
 if(!await autorizadoEconomia())return NextResponse.json({error:"No autorizado."},{status:401})
 const {codigo}=await params
 if(!/^RPDF-[A-F0-9]{16}$/.test(codigo))return NextResponse.json({error:"Código inválido."},{status:400})
 const db=dbEconomia()
 const {data:d,error}=await db.from("documentos_pdf_renacli").select("pdf_path").eq("codigo_documento",codigo).maybeSingle()
 if(error||!d?.pdf_path)return NextResponse.json({error:"Archivo histórico no disponible."},{status:404})
 const {data,error:e}=await db.storage.from("credenciales-pdf").download(d.pdf_path)
 if(e||!data)return NextResponse.json({error:"No se pudo recuperar el archivo."},{status:404})
 return new NextResponse(Buffer.from(await data.arrayBuffer()),{headers:{"Content-Type":"application/pdf","Content-Disposition":'inline; filename="'+codigo+'.pdf"',"Cache-Control":"private, no-store"}})
}
