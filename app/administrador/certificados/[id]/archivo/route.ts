import {NextResponse} from "next/server"
import {autorizadoEconomia,dbEconomia} from "../../../economia"
export const dynamic="force-dynamic"
export async function GET(_r:Request,{params}:{params:Promise<{id:string}>}){
 if(!await autorizadoEconomia())return new NextResponse(null,{status:403})
 const {id}=await params
 if(!/^[0-9a-f-]{36}$/i.test(id))return new NextResponse(null,{status:404})
 const {data,error}=await dbEconomia().from("renacli_certificados_acreditacion").select("pdf_base64,codigo_documento,matriculado_id").eq("id",id).eq("estado","aprobado").maybeSingle()
 if(error||!data?.pdf_base64)return new NextResponse(null,{status:404})
 const pago=await dbEconomia().rpc("renacli_estado_pago_acceso",{p_id:data.matriculado_id});if(pago.error||typeof pago.data?.pendiente!=="boolean")return NextResponse.json({error:"No se pudo verificar el pago."},{status:503});if(pago.data.pendiente)return NextResponse.json({error:"Pago pendiente de acreditación. Certificado no disponible."},{status:403});
 return new NextResponse(Buffer.from(data.pdf_base64,"base64"),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="Certificado-RENACLI-'+data.codigo_documento+'.pdf"',"Cache-Control":"private, no-store"}})
}
