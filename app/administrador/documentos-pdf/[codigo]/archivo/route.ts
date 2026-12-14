import {NextResponse} from "next/server"
import {autorizadoEconomia,dbEconomia} from "../../../economia"
export const dynamic="force-dynamic"
export const runtime="nodejs"
export async function GET(_r:Request,{params}:{params:Promise<{codigo:string}>}){
 if(!await autorizadoEconomia())return NextResponse.json({error:"No autorizado."},{status:401})
 const {codigo}=await params
 if(!/^RPDF-[A-F0-9]{16}$/.test(codigo))return NextResponse.json({error:"Código inválido."},{status:400})
 const db=dbEconomia()
 const {data:d,error}=await db.from("documentos_pdf_renacli").select("pdf_path,matriculado_id,activo").eq("codigo_documento",codigo).maybeSingle()
 if(error||!d?.pdf_path)return NextResponse.json({error:"Archivo histórico no disponible."},{status:404})
 const pago=await db.rpc("renacli_estado_pago_acceso",{p_id:d.matriculado_id})
 if(pago.error||typeof pago.data?.pendiente!=="boolean")return new NextResponse("No se pudo comprobar el estado de pago. El PDF no está disponible.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"private, no-store"}})
 const habilitacion=await db.rpc("renacli_documentos_habilitados",{p_id:d.matriculado_id})
 if(habilitacion.error||typeof habilitacion.data!=="boolean")return new NextResponse("No se pudo comprobar la asignación de la matrícula.",{status:503,headers:{"Cache-Control":"private, no-store"}})
 if(!d.activo)return new NextResponse("DOCUMENTO ANULADO. No puede descargarse como credencial válida. Consultá su código en el verificador RENACLI.",{status:403,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"private, no-store"}})
 if(!habilitacion.data||pago.data.pendiente||pago.data.provisorio===true)return new NextResponse(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Documento no válido | RENACLI</title><body style="margin:0;background:#fff1f2;font-family:Arial,sans-serif;color:#172033;padding:24px"><main style="max-width:560px;margin:40px auto;background:white;padding:24px;border-radius:16px;border:2px solid #b91c1c;text-align:center"><h2 style="color:#173b65">RENACLI</h2><h1 style="color:#b91c1c">DOCUMENTO NO VÁLIDO</h1><p style="color:#b91c1c;font-weight:bold">ACREDITACIÓN PENDIENTE</p><p>El PDF histórico no puede descargarse mientras la matrícula no esté acreditada.</p><p>Código: ${codigo}</p><a href="/administrador/documentos-pdf" style="color:#173b65">Volver al historial de PDF</a></main></body></html>`,{status:403,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}})
 const {data,error:e}=await db.storage.from("credenciales-pdf").download(d.pdf_path)
 if(e||!data)return NextResponse.json({error:"No se pudo recuperar el archivo."},{status:404})
 return new NextResponse(Buffer.from(await data.arrayBuffer()),{headers:{"Content-Type":"application/pdf","Content-Disposition":'inline; filename="'+codigo+'.pdf"',"Cache-Control":"private, no-store"}})
}
