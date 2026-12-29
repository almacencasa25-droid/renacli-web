import {operador} from "./sesion"
import "./estilo.css"
import {dbEconomia} from "../administrador/economia"
import ModoPrueba from "./modo-prueba"
import PortalVista from "./portal-vista"
import type {RespuestaRapida} from "../../components/respuestas-rapidas"
import {altaEvaluacion,type EvaluacionOperador,type AltaEvaluacion} from "./evaluaciones-tipos"
export const dynamic="force-dynamic"
export const metadata={title:"Portal de matriculación | RENACLI",robots:{index:false,follow:false}}
export default async function Page({searchParams}:{searchParams:Promise<{nuevo?:string;buscar?:string;pendientes?:string;q?:string;id?:string;paso?:string;resultado?:string;error?:string;pagina?:string;evaluaciones?:string;evaluacion?:string;respuestas?:string}>}){
const p=await searchParams,u=await operador();if(u?.modo_prueba===true){const cfg=await dbEconomia().from("evaluacion_configuraciones").select("intentos_operador").eq("tipo_evaluacion","general").eq("activa",true).maybeSingle();return <ModoPrueba intentosEvaluacion={Number(cfg.data?.intentos_operador)||3} key={u.id} owner={u.id} nombre={u.nombre} usuario={u.usuario} color={u.color_tema} permisos={{alta:u.permiso_alta,editar:u.permiso_editar,acreditar:u.permiso_acreditar,suspender:u.permiso_suspender}}/>}const db=u?dbEconomia():null;let m:any=null,t:any=null,c:any=null,o:any=null,altaOperador=false,error=false,rows:any[]=[],pending:any[]=[],count:number|null=null;
const id=Number(p.id||0),page=Math.max(0,Math.min(10000,Math.floor(Number(p.pagina)||0))),puedePendientes=!!(u&&(u.permiso_alta||u.permiso_acreditar));
if(u&&db&&!id&&!p.nuevo&&(u.permiso_alta||u.permiso_editar||u.permiso_acreditar||u.permiso_suspender)){await db.rpc("renacli_operador_reservar",{p_token:u.token,p_dni:null})}
if(puedePendientes&&db){const q=await db.from("renacli_operador_pendientes").select("matriculado_id",{count:"exact",head:true});count=q.error?null:q.count;if(p.pendientes){const a=await db.from("renacli_operador_pendientes").select("matriculado_id,matricula,apellido_nombre,etapa,estado_pago,importe,condiciones_aceptadas").order("creado_en",{ascending:false}).order("matriculado_id").range(page*30,page*30+29);pending=(a.data||[]).map(item=>item.etapa==="Enviar solicitud de pago"?{...item,etapa:"Pendiente de pago"}:item);error=!!a.error}}
if(u&&db&&Number.isSafeInteger(id)&&id>0){const a=await db.from("matriculados").select("id,numero_matricula,apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,estado,fecha_emision,fecha_vencimiento,foto_url,acepta_reglamento,acepta_privacidad,fecha_aceptacion_terminos").eq("id",id).maybeSingle();m=a.data;error=!!a.error;if(m){const [b,d,e,oa]=await Promise.all([db.from("renacli_altas_seguimiento").select("cerrado_en,disponibilidad_tecnico,mensaje_pago_enviado_en").eq("matriculado_id",id).eq("vencimiento",m.fecha_vencimiento).maybeSingle(),db.from("credenciales_app_tecnico").select("habilitada,dispositivo_id,dispositivo_vinculado_at").eq("matriculado_id",id).maybeSingle(),db.from("renacli_ordenes_pago").select("id,importe,estado,canal_pago,transferencia_token,transferencia_aviso_en,transferencia_referencia,comprobante_numero,solicitud_vence_en,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,procedencia_tramite").eq("matriculado_id",id).eq("matricula_snapshot",m.numero_matricula).eq("vencimiento_snapshot",m.fecha_vencimiento).neq("estado","cancelado").limit(2),db.from("renacli_operador_altas").select("matriculado_id").eq("matriculado_id",id).maybeSingle()]);altaOperador=!!oa.data;error=error||!!oa.error;t=b.data;c=d.data;o=e.data?.length===1?e.data[0]:null;error=error||!!(b.error||d.error||e.error)||!!(e.data&&e.data.length>1)}}
if(u&&db&&p.buscar&&p.q){const q=p.q.trim().slice(0,80);if(/^RNC-\d{6}$/i.test(q)||/^\d{7,8}$/.test(q)){const r=await db.from("matriculados").select("id,numero_matricula,apellido_nombre,estado").eq(/^RNC-/i.test(q)?"numero_matricula":"dni",q.toUpperCase()).limit(10);rows=r.data||[];error=!!r.error}else if(q.length>=3&&/^[\p{L} .'-]+$/u.test(q)){const r=await db.from("matriculados").select("id,numero_matricula,apellido_nombre,estado").ilike("apellido_nombre",q+"%").limit(10);rows=r.data||[];error=!!r.error}}
let respuestas:RespuestaRapida[]=[],errorRespuestas="";
if(u&&db){
 const q=await db.from("renacli_respuestas_manuales").select("codigo,categoria,titulo,texto").order("categoria").order("titulo");
 if(q.error)errorRespuestas="No se pudo consultar el banco de respuestas.";
 else respuestas=await Promise.all((q.data||[]).map(async item=>{
  let renderizado=item.texto;
  if(item.texto.includes("{{")){
   const r=await db.rpc("renacli_renderizar_respuesta",{p_plantilla:item.texto});
   renderizado=r.error||typeof r.data!=="string"?"No se pudo consultar el valor vigente. Administración debe confirmar el importe antes de realizar el pago.":r.data;
  }
  return {codigo:item.codigo,categoria:item.categoria,titulo:item.titulo,renderizado};
 }));
}
let origen:AltaEvaluacion|null=null;
if(u?.permiso_alta&&db&&p.nuevo&&p.evaluacion&&/^\d+$/.test(p.evaluacion)){const q=await db.rpc("renacli_operador_evaluaciones",{p_token:u.token,p_dni:null});const e=(q.data?.registros||[]).find((x:EvaluacionOperador)=>String(x.evaluacion_id)===p.evaluacion&&x.aprobado_final&&!x.matriculado_id);if(!q.error&&e)origen=altaEvaluacion(e)}
return <PortalVista respuestas={respuestas} errorRespuestas={errorRespuestas} altaEvaluacion={origen} p={p} u={u?{nombre:u.nombre,usuario:u.usuario,color_tema:u.color_tema,permiso_alta:u.permiso_alta,permiso_editar:u.permiso_editar,permiso_acreditar:u.permiso_acreditar,permiso_suspender:u.permiso_suspender}:null} id={id} page={page} m={m} t={t} c={c?{habilitada:c.habilitada,dispositivo_id:c.dispositivo_id?"vinculado":null,dispositivo_vinculado_at:c.dispositivo_vinculado_at}:null} o={o?{...o,transferencia_token:o.estado==="pendiente"?o.transferencia_token:null}:null} altaOperador={altaOperador} error={error} rows={rows} pending={pending} count={count}/>
}
