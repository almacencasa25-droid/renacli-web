import {autorizadoEconomia,dbEconomia} from "../../economia"
export const dynamic="force-dynamic"
const headers={"Cache-Control":"private, no-store"}
export async function GET(){
 if(!await autorizadoEconomia())return Response.json({ok:false},{status:401,headers})
 try{
 const db=dbEconomia(),ahora=new Date().toISOString(),limite=new Date(Date.now()-24*60*60*1000).toISOString()
 const [avisos,demorados,pagos,altas,tramites,pdf,certificados,evaluaciones,contabilidad]=await Promise.all([
 db.from("renacli_ordenes_pago").select("id",{count:"exact",head:true}).eq("canal_pago","transferencia").eq("estado","pendiente").not("transferencia_aviso_en","is",null),
 db.from("renacli_ordenes_pago").select("id",{count:"exact",head:true}).eq("estado","pendiente").or("desvinculacion_vence_en.lte."+ahora+",and(desvinculacion_vence_en.is.null,or(transferencia_aviso_en.lt."+limite+",and(transferencia_aviso_en.is.null,creado_en.lt."+limite+")))"),
 db.from("renacli_ordenes_pago").select("id",{count:"exact",head:true}).in("estado",["pendiente","revision"]),
 db.from("renacli_altas_seguimiento").select("matriculado_id",{count:"exact",head:true}).is("cerrado_en",null),
 db.from("consultas_contacto").select("id",{count:"exact",head:true}).is("cerrado_en",null),
 db.from("solicitudes_credencial_pdf").select("matriculado_id",{count:"exact",head:true}).eq("estado","solicitada"),
 db.from("renacli_certificados_acreditacion").select("id",{count:"exact",head:true}).eq("estado","solicitado"),
 db.from("evaluaciones").select("id",{count:"exact",head:true}).neq("estado","finalizada"),
 db.from("renacli_ordenes_pago").select("id",{count:"exact",head:true}).or("and(estado.eq.pagado_manual,importe.is.null),and(estado.in.(aplicado,pagado),orden_mp_id.not.is.null,neto_mp.is.null)")
 ])
 const errores=[avisos,demorados,pagos,altas,tramites,pdf,certificados,evaluaciones,contabilidad].some(r=>r.error||r.count===null)
 if(errores)return Response.json({ok:false},{status:503,headers})
 return Response.json({ok:true,avisos:avisos.count??0,demorados:demorados.count??0,pendientes:{pagos:pagos.count??0,pendientes:altas.count??0,comunicaciones:(tramites.count??0)+(pdf.count??0),certificados:certificados.count??0,evaluaciones:evaluaciones.count??0,contabilidad:contabilidad.count??0}},{headers})
 }catch{return Response.json({ok:false},{status:503,headers})}
}
