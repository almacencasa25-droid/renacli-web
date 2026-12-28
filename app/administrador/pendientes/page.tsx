import {authEconomia,dbEconomia,dinero,hoy,fechaCorta,fechaValida,campo,boton} from "../economia"
import {redirect} from "next/navigation"
import {randomUUID} from "node:crypto"
import ClaveAppTecnico from "../../../components/clave-app-tecnico"
import {calcularTransferencia,leyendaBeneficios} from "../comercial"
import EnlacePago from "../pagos/enlace-pago"
import OtroMedio from "../pagos/otro-medio"
import ActualizarPagos from "../pagos/actualizar-pagos"
import CopiarBienvenida from "./copiar-bienvenida"
import LiberarMatricula from "./liberar-matricula"
import BancoContextualAdmin from "../../../components/banco-contextual-admin"
export const dynamic="force-dynamic"
export const metadata={title:"Matriculaciones pendientes | RENACLI",robots:{index:false,follow:false}}
const BASE="/administrador/pendientes"
const ALTA="/administrador?nuevo=1"
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PAGADOS=["aplicado","pagado","pagado_manual","bonificado"]
function destino(id:number,r:string){return BASE+"?id="+id+"&resultado="+encodeURIComponent(r)}
function volver(id:number,r:string):never{redirect(destino(id,r))}
const matCampos="id,numero_matricula,apellido_nombre,estado,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,registro_provisorio,registro_cancelado_en"
const ordenCampos="id,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,tipo,estado,importe,canal_pago,transferencia_token,transferencia_aviso_en,transferencia_referencia,enlace,comprobante_numero,creado_en,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,desvinculacion_vence_en,desvinculado_impago_en"
function idForm(f:FormData){const id=Number(f.get("id"));return Number.isSafeInteger(id)&&id>0?id:0}
function vigente(m:any){return !!m&&m.estado==="vigente"&&/^RNC-\d{6}$/.test(m.numero_matricula||"")&&typeof m.fecha_vencimiento==="string"&&m.fecha_vencimiento>=hoy()}
function coincide(m:any,t:any){return !!m&&!!t&&m.id===t.matriculado_id&&m.numero_matricula===t.matricula&&m.fecha_vencimiento===t.vencimiento}
async function contexto(id:number){
 const db=dbEconomia()
 const {data:m,error:em}=await db.from("matriculados").select(matCampos).eq("id",id).maybeSingle()
 if(em||!m)return null
 const [tr,cr,or]=await Promise.all([
 db.from("renacli_altas_seguimiento").select("*").eq("matriculado_id",id).eq("vencimiento",m.fecha_vencimiento).maybeSingle(),
 db.from("credenciales_app_tecnico").select("habilitada,dispositivo_id,dispositivo_vinculado_at").eq("matriculado_id",id).maybeSingle(),
 db.from("renacli_ordenes_pago").select(ordenCampos).eq("matriculado_id",id).eq("matricula_snapshot",m.numero_matricula).eq("vencimiento_snapshot",m.fecha_vencimiento).neq("estado","cancelado").order("creado_en",{ascending:false})
 ])
 if(tr.error||cr.error||or.error)return null
 return {db,m,t:tr.data,c:cr.data,ordenes:or.data||[]}
}
function vinculada(c:any){return c?.habilitada===true&&!!c.dispositivo_id&&!!c.dispositivo_vinculado_at}
function ordenUnica(ordenes:any[]){return ordenes.length===1?ordenes[0]:null}
function requiereDisponibilidad(c:any,ordenes:any[]){return !c&&ordenes.length===0}
async function guardarDisponibilidad(f:FormData){
 "use server"
 await authEconomia()
 const id=idForm(f),respuesta=String(f.get("respuesta")||"")
 if(!id||!["si","no"].includes(respuesta))volver(id,"datos")
 const x=await contexto(id)
 if(!x||!vigente(x.m)||!coincide(x.m,x.t)||x.t?.cerrado_en||!requiereDisponibilidad(x.c,x.ordenes))volver(id,"datos")
 const {data,error}=await x.db.from("renacli_altas_seguimiento").update({disponibilidad_tecnico:respuesta==="si",disponibilidad_registrada_en:new Date().toISOString()}).eq("matriculado_id",id).eq("vencimiento",x.m.fecha_vencimiento).eq("matricula",x.m.numero_matricula).is("cerrado_en",null).select("matriculado_id")
 if(error||!data?.length)volver(id,"error")
 if(respuesta==="no")redirect(BASE+"?resultado=en_espera")
 volver(id,"disponible")
}
async function registrar(f:FormData){
 "use server"
 await authEconomia()
 const id=idForm(f)
 if(!id||f.get("confirmar")!=="on")redirect(BASE)
 const x=await contexto(id)
 if(!x||!vigente(x.m))volver(id,"datos")
 const {error}=await x.db.from("renacli_altas_seguimiento").upsert({matriculado_id:id,matricula:x.m.numero_matricula,vencimiento:x.m.fecha_vencimiento},{onConflict:"matriculado_id,vencimiento",ignoreDuplicates:true})
 volver(id,error?"error":"registrado")
}
type EstadoClave={ok:boolean;mensaje:string}
async function guardarClave(_prev:EstadoClave,f:FormData):Promise<EstadoClave>{
 "use server"
 await authEconomia()
 const id=Number(f.get("matriculado_id")),clave=String(f.get("clave")||"")
 if(!Number.isSafeInteger(id)||id<=0||clave.length<6||clave.length>128)return {ok:false,mensaje:"Datos de acceso inválidos."}
 const x=await contexto(id)
 if(!x||!vigente(x.m)||!coincide(x.m,x.t)||x.t?.cerrado_en||x.c)return {ok:false,mensaje:"No se generó otra clave. Si ya existe una clave, revisá el acceso desde Matriculados."}
 if(requiereDisponibilidad(x.c,x.ordenes)&&x.t.disponibilidad_tecnico!==true)return {ok:false,mensaje:"Primero confirmá que el técnico está disponible para realizar la vinculación."}
 const {error}=await x.db.rpc("guardar_clave_app_tecnico",{p_matriculado_id:id,p_clave:clave})
 if(error)return {ok:false,mensaje:"No se pudo guardar la clave."}
 const {data,error:e}=await x.db.from("credenciales_app_tecnico").select("habilitada").eq("matriculado_id",id).maybeSingle()
 return e||data?.habilitada!==true?{ok:false,mensaje:"No se confirmó el guardado. No entregues la clave."}:{ok:true,mensaje:"Clave guardada. Copiala y enviala al técnico junto con el enlace de instalación."}
}
async function crearTransferencia(f:FormData){
 "use server"
 await authEconomia()
 const id=idForm(f)
 if(!id||f.get("confirmar")!=="on")volver(id,"datos")
 const x=await contexto(id)
 if(!x||!vigente(x.m)||!coincide(x.m,x.t)||x.t?.cerrado_en||!vinculada(x.c)||x.ordenes.length)volver(id,"datos")
 const codigo=x.m.fecha_emision&&x.m.fecha_ultima_acreditacion>x.m.fecha_emision?"renovacion":"alta"
 const [cfg,calc]=await Promise.all([x.db.from("renacli_transferencia_config").select("alias,titular").eq("id",1).maybeSingle(),calcularTransferencia(codigo,f,id)])
 if(cfg.error||!cfg.data||!calc)volver(id,"config")
 const total=calc.total
 const {error}=await x.db.from("renacli_ordenes_pago").insert({tipo:"regularizacion",matriculado_id:id,matricula_snapshot:x.m.numero_matricula,vencimiento_snapshot:x.m.fecha_vencimiento,acreditacion_snapshot:x.m.fecha_ultima_acreditacion,importe:total,canal_pago:"transferencia",...calc.campos,...(calc.bonificado?{estado:"bonificado",aplicado_en:new Date().toISOString(),detalle:"Bonificación autorizada: "+(calc.campos.bonificacion_motivo||"Promoción vigente")}:{transferencia_token:randomUUID(),transferencia_alias:cfg.data.alias,transferencia_titular:cfg.data.titular})})
 volver(id,error?(error.code==="23505"?"duplicado":"error"):"orden")
}
async function marcarEnvio(f:FormData){
 "use server"
 await authEconomia()
 const id=idForm(f)
 if(!id||f.get("confirmar")!=="on")volver(id,"datos")
 const x=await contexto(id)
 if(!x||!vigente(x.m)||!coincide(x.m,x.t)||x.t?.cerrado_en||!vinculada(x.c))volver(id,"datos")
 const o=ordenUnica(x.ordenes)
 if(!o||o.estado!=="pendiente"||o.canal_pago!=="transferencia"||!o.transferencia_token)volver(id,"datos")
 const {error}=await x.db.from("renacli_altas_seguimiento").update({mensaje_pago_enviado_en:new Date().toISOString()}).eq("matriculado_id",id).eq("vencimiento",x.m.fecha_vencimiento).is("cerrado_en",null)
 volver(id,error?"error":"enviado")
}
async function acreditar(f:FormData){
 "use server"
 await authEconomia()
 const id=idForm(f),orden=String(f.get("orden")||""),operacion=String(f.get("operacion")||"").trim(),fecha=String(f.get("fecha")||""),raw=String(f.get("monto")||"").trim().replace(",",".")
 if(!id||!UUID.test(orden)||!/^[A-Za-z0-9_-]{4,100}$/.test(operacion)||!fechaValida(fecha)||fecha>hoy()||!/^\d{1,10}(\.\d{1,2})?$/.test(raw)||f.get("confirmar")!=="on")volver(id,"datos")
 const x=await contexto(id)
 if(!x||!coincide(x.m,x.t)||x.t?.cerrado_en||!vigente(x.m))volver(id,"datos")
 const o=ordenUnica(x.ordenes)
 if(!o||o.id!==orden||o.canal_pago!=="transferencia"||o.estado!=="pendiente")volver(id,"datos")
 const {data,error}=await x.db.rpc("renacli_confirmar_transferencia",{p_id:orden,p_operacion:operacion,p_importe:Number(raw),p_fecha:fecha})
 volver(id,error?"error":String(data))
}
async function cancelarReserva(f:FormData){
 "use server"
 await authEconomia()
 const id=idForm(f)
 if(!id||f.get("confirmar")!=="on")volver(id,"datos")
 const db=dbEconomia()
 const {data:actual,error:consulta}=await db.from("matriculados").select("numero_matricula,registro_provisorio").eq("id",id).maybeSingle()
 if(consulta||!actual?.registro_provisorio||!actual.numero_matricula||actual.numero_matricula!==f.get("matricula"))volver(id,"reserva_revision")
 const {data,error}=await db.rpc("renacli_cancelar_alta_provisoria",{p_id:id})
 if(error||data!==true)volver(id,"reserva_revision")
 redirect(BASE+"?archivo=1&resultado=reserva_cancelada")
}
async function recuperarReserva(f:FormData){
 "use server"
 await authEconomia()
 const id=idForm(f)
 if(!id||f.get("confirmar")!=="on")volver(id,"datos")
 const {data,error}=await dbEconomia().rpc("renacli_reactivar_alta_provisoria",{p_id:id})
 if(error||!data)volver(id,"reserva_revision")
 volver(id,"reserva_recuperada")
}
async function cerrar(f:FormData){
 "use server"
 await authEconomia()
 const id=idForm(f)
 if(!id||f.get("confirmar")!=="on")volver(id,"datos")
 const x=await contexto(id)
 if(!x||!vigente(x.m)||!coincide(x.m,x.t)||x.t?.cerrado_en||!vinculada(x.c))volver(id,"datos")
 const o=ordenUnica(x.ordenes)
 if(!o||!PAGADOS.includes(o.estado)||!o.comprobante_numero)volver(id,"datos")
 const ahora=new Date().toISOString()
 const {error,data}=await x.db.from("renacli_altas_seguimiento").update({bienvenida_enviada_en:ahora,cerrado_en:ahora}).eq("matriculado_id",id).eq("vencimiento",x.m.fecha_vencimiento).eq("matricula",x.m.numero_matricula).is("cerrado_en",null).select("matriculado_id")
 if(error||!data?.length)volver(id,"error")
 redirect(f.get("siguiente")==="nueva"?ALTA:BASE+"?resultado=cerrado")
}
function etapa(m:any,t:any,c:any,ordenes:any[]){
 if(m?.registro_cancelado_en&&!m.numero_matricula)return "Reserva cancelada"
 if(t?.cerrado_en)return "Cerrado"
 if(!coincide(m,t)||!vigente(m))return "Revisar matrícula"
 if(requiereDisponibilidad(c,ordenes)&&t.disponibilidad_tecnico!==true)return t.disponibilidad_tecnico===false?"En espera del técnico":"Consultar disponibilidad del técnico"
 if(ordenes.some(o=>o.desvinculado_impago_en)&&!vinculada(c))return "Desvinculado por falta de pago"
 if(!ordenes.length&&!c?.habilitada)return c?"Revisar acceso":"Generar clave"
 if(!ordenes.length&&!vinculada(c))return "Pendiente de vinculación"
 if(ordenes.length>1)return "Revisar órdenes"
 const o=ordenUnica(ordenes)
 if(!o)return "Generar solicitud de pago"
 if(PAGADOS.includes(o.estado))return o.comprobante_numero?"Pendiente de cierre":"Comprobante pendiente"
 if(o.estado==="revision")return "Pago en revisión"
 if(o.estado==="pendiente")return o.transferencia_aviso_en?"Verificar transferencia":t.mensaje_pago_enviado_en?"Pendiente de pago":"Enviar solicitud de pago"
 return "Revisar pago"
}
const mensajes:Record<string,string>={reserva_cancelada:"Matrícula liberada correctamente. Trámite cerrado y trasladado a Terminados. El acceso anterior quedó invalidado y el legajo se conserva.",reserva_recuperada:"Solicitud recuperada con una nueva reserva. Generá una nueva clave de vinculación.",reserva_revision:"No se pudo cancelar o recuperar: verificá que no existan pagos, avisos de transferencia ni órdenes de Mercado Pago pendientes.",en_espera:"El trámite quedó en espera del técnico. Podés continuar con otra matrícula y retomarlo cuando esté disponible.",disponible:"Disponibilidad confirmada. Continuá con la clave y las indicaciones de instalación.",registrado:"Matriculación incorporada al seguimiento.",orden:"Solicitud de transferencia creada.",enviado:"Envío registrado. Podés continuar con otra matrícula.",confirmado:"Pago acreditado. Descargá el comprobante y prepará la bienvenida.",cerrado:"Trámite interno finalizado.",datos:"Revisá el estado de la matrícula, los datos y la confirmación.",error:"No se pudo guardar o leer la operación. No se avanzó de etapa.",config:"Configurá la cuenta receptora y verificá Valores.",valor:"La tarifa no permite generar un cobro. Revisá Valores o la bonificación.",duplicado:"Ya existe una orden para ese período u operación. Revisá Pagos.",revision:"La matrícula o el pago requieren revisión.",seguimiento:"La matrícula fue creada, pero no se pudo guardar el seguimiento. Incorporala desde aquí."}
export default async function Page({searchParams}:{searchParams:Promise<{id?:string;resultado?:string;archivo?:string;disponibles?:string;espera?:string}>}){
 await authEconomia()
 const {id:raw,resultado,archivo,disponibles,espera}=await searchParams
 const id=Number(raw||0),seleccion=Number.isSafeInteger(id)&&id>0?id:0
 const db=dbEconomia()
 const lista:any[]=[]
 let error=false
 for(let offset=0;;offset+=300){
  let q=db.from("renacli_altas_seguimiento").select("*").order("creado_en",{ascending:false}).order("matriculado_id").range(offset,offset+299)
  q=archivo==="1"?q.not("cerrado_en","is",null):q.is("cerrado_en",null)
  const {data,error:e}=await q
  if(e){error=true;break}lista.push(...(data||[]));if(!data||data.length<300)break
 }
 const ids=Array.from(new Set(lista.map(t=>Number(t.matriculado_id))))
 const mats=new Map<number,any>(),cred=new Map<number,any>(),ordenes=new Map<string,any[]>()
 for(let i=0;i<ids.length;i+=100){
  const lote=ids.slice(i,i+100)
  const [a,b,c]=await Promise.all([db.from("matriculados").select(matCampos).in("id",lote),db.from("credenciales_app_tecnico").select("matriculado_id,habilitada,dispositivo_id,dispositivo_vinculado_at").in("matriculado_id",lote),db.from("renacli_ordenes_pago").select(ordenCampos).in("matriculado_id",lote).neq("estado","cancelado")])
  if(a.error||b.error||c.error){error=true;break}
  for(const m of a.data||[])mats.set(Number(m.id),m)
  for(const x of b.data||[])cred.set(Number(x.matriculado_id),x)
  for(const o of c.data||[]){const k=o.matriculado_id+":"+o.vencimiento_snapshot+":"+o.matricula_snapshot;ordenes.set(k,[...(ordenes.get(k)||[]),o])}
 }
 const filas=lista.map(t=>({t,m:mats.get(Number(t.matriculado_id)),c:cred.get(Number(t.matriculado_id)),os:ordenes.get(t.matriculado_id+":"+t.vencimiento+":"+t.matricula)||[]}))
 const enEspera=filas.filter(({m,t,c,os})=>etapa(m,t,c,os)==="En espera del técnico")
 const visibles=espera==="1"&&archivo!=="1"?enEspera:filas
 const x=seleccion?await contexto(seleccion):null
 const m=x?.m,t=x?.t,c=x?.c,os=x?.ordenes||[],o=ordenUnica(os)
 const paso=m&&t?etapa(m,t,c,os):""
 const etapaRespuestas=t?.cerrado_en?"beneficios":o&&PAGADOS.includes(o.estado)?"acreditacion":o?.estado==="pendiente"?"pago":m&&!vinculada(c)?"vinculacion":m?"pago":"atencion"
 const consultarTiempo=!!m&&!!t&&requiereDisponibilidad(c,os)
 const mensajeDisponibilidad=m?m.apellido_nombre+", ¿tenés un momento libre para realizar la instalación de la aplicación RENACLI y activar tu matrícula digital? Así te guiamos paso a paso. Si ahora no podés, avisame cuando tengas disponibilidad y continuamos. ¡Gracias!":""
 const mensaje=m&&o?["*RENACLI | Bienvenida*","","¡Bienvenido a RENACLI, "+m.apellido_nombre+"!","Tu matriculación ha sido completada. Gracias por formar parte del Registro Nacional de Climatización y Refrigeración.","","*Matrícula:* "+m.numero_matricula,"*Comprobante:* "+(o.comprobante_numero||""),"*Constancia:* https://www.renacli.com.ar/verificar-pago/"+o.id,"","Credencial digital: https://credencial.renacli.com.ar/instalar","Garantías: https://www.renacli.com.ar/garantias","","Te damos la bienvenida a RENACLI. Estamos a disposición para acompañarte en tu actividad profesional.","www.renacli.com.ar"].join("\n"):""
 return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 sm:p-6"><div className="mx-auto max-w-6xl space-y-4">
 <header className="rounded-xl bg-[#1b3a6b] p-5 text-white"><h1 className="text-2xl font-bold">Matriculaciones pendientes de cierre</h1><p className="mt-1 text-sm">Alta validada → disponibilidad → vinculación → transferencia → acreditación → comprobante → bienvenida y cierre.</p></header>
 <div className="flex flex-wrap gap-3"><a href={ALTA} className="rounded-lg bg-emerald-700 px-4 py-3 font-bold text-white">+ Cargar otra matrícula</a><a href={BASE} className={boton}>Pendientes</a><a href={BASE+"?espera=1"} className={"rounded-lg border border-amber-400 px-4 py-3 font-bold "+(espera==="1"?"bg-amber-600 text-white":"bg-amber-100 text-amber-900")}>En espera del técnico ({enEspera.length})</a><a href={BASE+"?archivo=1"} className="rounded-lg border bg-white px-4 py-3 font-bold">Terminados</a><ActualizarPagos/></div>
 {disponibles!=null&&/^\d+$/.test(disponibles)&&Number(disponibles)<=100&&<p className="rounded-lg border border-amber-300 bg-amber-50 p-3 font-bold text-amber-900">Atención: quedan {disponibles} matrículas RNC disponibles.</p>}
 {resultado&&<p role="status" className="rounded-lg border bg-white p-3">{mensajes[resultado]||"Revisá el resultado."}</p>}
 {seleccion&&!x&&<p className="rounded bg-red-50 p-4 text-red-800">No se pudo recuperar esta matrícula. Actualizá y revisá su estado.</p>}
 <BancoContextualAdmin etapa={etapaRespuestas} contexto={m?.numero_matricula||""} barra={!!m}/>
 {x&&m&&<section className="space-y-4 rounded-xl border bg-white p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold text-blue-800">{m.numero_matricula}</p><h2 className="text-xl font-bold">{m.apellido_nombre}</h2><p className="text-sm text-slate-600">{m.registro_provisorio?"REGISTRO PROVISORIO · Vigencia desde el pago":m.registro_cancelado_en&&!m.numero_matricula?"Reserva cancelada": "Vencimiento: "+fechaCorta(m.fecha_vencimiento)}</p></div>{paso&&<span className="rounded-lg bg-blue-100 px-3 py-2 font-bold text-blue-950">{paso}</span>}</div>
 {m.registro_provisorio&&m.numero_matricula&&<LiberarMatricula id={m.id} matricula={m.numero_matricula} nombre={m.apellido_nombre||"Sin nombre"} action={cancelarReserva}/>}
 {m.registro_cancelado_en&&!m.numero_matricula?<form action={recuperarReserva} className="space-y-3 rounded-lg border bg-amber-50 p-4"><input type="hidden" name="id" value={m.id}/><p>Se conserva el legajo. El nuevo registro requerirá nueva vinculación y un nuevo QR.</p><label className="block"><input type="checkbox" name="confirmar" required/> Confirmo recuperar esta solicitud.</label><button className={boton}>Recuperar registro provisorio</button></form>:!t?<form action={registrar} className="space-y-3"><input type="hidden" name="id" value={m.id}/><label className="block"><input type="checkbox" name="confirmar" required/> Incorporar esta matrícula al circuito de seguimiento.</label><button className={boton} disabled={!vigente(m)}>Iniciar seguimiento</button></form>:!vigente(m)||!coincide(m,t)?<p className="rounded bg-red-50 p-3">La matrícula o el período cambiaron. Revisá en Matriculados.</p>:t.cerrado_en?<p className="rounded bg-green-50 p-3 text-green-900">Trámite cerrado el {fechaCorta(t.cerrado_en)}.</p>:<>
 <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5 text-sm">{["1 · Alta validada","2 · Teléfono","3 · Pago","4 · Comprobante","5 · Cierre"].map((s,i)=><li key={s} className={"rounded-lg p-2 font-semibold "+([true,vinculada(c),!!o&&PAGADOS.includes(o.estado),!!o&&PAGADOS.includes(o.estado)&&!!o.comprobante_numero,false][i]?"bg-green-100 text-green-900":"bg-slate-100 text-slate-700")}>{s}</li>)}</ol>
 {o?.desvinculado_impago_en&&!vinculada(c)&&<div role="status" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-900"><strong>Teléfono desvinculado por vencimiento del plazo de pago.</strong> Conservamos la orden y el legajo. Si se acredita el pago, verificá el ingreso y generá una nueva vinculación desde <a href={"/administrador?buscar=1&q="+encodeURIComponent(m.numero_matricula)} className="font-bold underline">Matriculados</a>.</div>}
 {consultarTiempo&&<section className="space-y-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-4"><h3 className="text-lg font-bold text-amber-900">Consultar disponibilidad del técnico</h3><p className="text-sm text-amber-900">{t.disponibilidad_tecnico===false?"En espera: el técnico indicó que no puede por el momento. Retomá cuando te avise.":t.disponibilidad_tecnico===true?"El técnico confirmó que puede continuar. Si cambia su disponibilidad, podés dejarlo en espera antes de generar la clave.":"Copiá este mensaje y envialo antes de iniciar la vinculación. Registrá la respuesta que recibas."}</p><CopiarBienvenida key={"disponibilidad-"+m.id} mensaje={mensajeDisponibilidad} etiqueta="Copiar consulta para WhatsApp" filas={4}/><form action={guardarDisponibilidad} className="flex flex-wrap gap-3"><input type="hidden" name="id" value={m.id}/>{t.disponibilidad_tecnico!==true&&<button name="respuesta" value="si" className="rounded-lg bg-green-700 px-4 py-3 font-bold text-white">✓ Sí, puede · Continuar</button>}<button name="respuesta" value="no" className="rounded-lg bg-amber-600 px-4 py-3 font-bold text-white">No puede · Dejar en espera</button></form>{t.disponibilidad_registrada_en&&<p className="text-xs text-slate-600">Última respuesta: {fechaCorta(t.disponibilidad_registrada_en)}</p>}</section>}
 {consultarTiempo&&t.disponibilidad_tecnico!==true?<p className="text-sm text-slate-600">La matrícula queda guardada. La generación de la clave se habilita al confirmar que puede continuar.</p>:!vinculada(c)&&!os.length?<><ClaveAppTecnico key={m.id} matriculadoId={m.id} numeroMatricula={m.numero_matricula} estadoAcceso={!c?"sin_clave":c.habilitada?"sin_vincular":"deshabilitada"} action={guardarClave} soloInicial/><p>Enlace de instalación: <a className="font-bold text-blue-800 underline" href="https://credencial.renacli.com.ar/instalar" target="_blank" rel="noreferrer">Credencial digital RENACLI</a></p><div className="rounded-lg bg-amber-50 p-4"><strong>{!c?"Generá y guardá la clave inicial":c.habilitada?"Esperando vinculación del teléfono":"Acceso deshabilitado"}</strong><p className="mt-1 text-sm">Al detectar la vinculación, se mostrará automáticamente el paso de pago. Podés iniciar otra matrícula mientras tanto.</p>{c&&<a href={"/administrador?buscar=1&q="+encodeURIComponent(m.numero_matricula)} className="font-bold text-blue-800 underline">Revisar acceso en Matriculados</a>}</div></>:os.length>1?<p className="rounded bg-amber-50 p-3">Hay más de una orden activa para este período. Revisá Pagos antes de continuar.</p>:!o?<div className="space-y-3"><form action={crearTransferencia} className="space-y-3 rounded-xl border border-teal-200 bg-teal-50 p-4"><input type="hidden" name="id" value={m.id}/><h3 className="text-lg font-bold">Generar pago por transferencia</h3><label>Matrícula<input readOnly value={m.numero_matricula} className={campo}/></label><p className="text-sm">Importe automático según Valores.</p><label className="block"><input name="enfriar" type="checkbox"/> Trámite gestionado a través de ENFRI.AR</label><p className="text-xs text-slate-600">{leyendaBeneficios}</p><details className="rounded-lg border bg-white p-3"><summary className="cursor-pointer font-semibold">Bonificación excepcional (solo alta)</summary><label className="block">Porcentaje<input type="number" name="bonificacion" min="0.01" max="100" step=".01" className={campo}/></label><label className="block">Motivo interno<input name="motivo_bonificacion" maxLength={300} className={campo}/></label><label className="block"><input name="autorizar_bonificacion" type="checkbox"/> Autorizo la bonificación en reemplazo de los demás descuentos.</label></details><label className="block"><input name="confirmar" type="checkbox" required/> Confirmo que corresponde solicitar el pago.</label><button className="rounded-lg bg-teal-700 px-4 py-3 font-bold text-white">Generar enlace de transferencia</button><a href="/administrador/pagos/transferencias" className="ml-3 text-sm font-bold text-blue-800 underline">Configurar cuenta</a></form><OtroMedio><p className="text-sm text-slate-700">Link de pago Mercado Pago. La integración existente conserva sus notificaciones automáticas y las restricciones de habilitación.</p><a href={"/administrador/pagos?otro=1&matricula="+encodeURIComponent(m.numero_matricula)} className="inline-block rounded-lg bg-blue-800 px-4 py-3 font-bold text-white">Gestionar link de pago</a></OtroMedio></div>:o.estado==="pendiente"?<div className="space-y-4">
 <p className="rounded-lg bg-amber-50 p-3 font-bold text-amber-900">{o.transferencia_aviso_en?"Transferencia informada · verificar ingreso":t.mensaje_pago_enviado_en?"Matrícula pendiente de pago":"Preparar envío de la solicitud"} · {dinero(o.importe)}</p>
 {o.canal_pago==="transferencia"&&o.transferencia_token?<>{o.solicitud_vence_en&&Date.parse(o.solicitud_vence_en)<Date.now()?<p className="rounded-lg bg-amber-50 p-3 font-bold text-amber-900">Solicitud vencida. Si no se recibió el pago, gestioná una nueva desde <a href="/administrador/pagos/transferencias" className="underline">Transferencias</a>. Si ya transfirió, acreditá el ingreso verificado abajo.</p>:<EnlacePago enlace={"https://www.renacli.com.ar/pagar-transferencia/"+o.transferencia_token} matricula={m.numero_matricula} titular={m.apellido_nombre} importe={dinero(o.importe)} concepto="Pago por transferencia" transferencia comercial={o}/>}
 {!t.mensaje_pago_enviado_en&&!o.transferencia_aviso_en&&<form action={marcarEnvio} className="space-y-2"><input type="hidden" name="id" value={m.id}/><label className="block"><input type="checkbox" name="confirmar" required/> Ya envié el enlace al técnico por WhatsApp.</label><button className={boton}>Registrar envío · pendiente de pago</button></form>}
 {o.transferencia_aviso_en&&<p className="text-sm">Referencia declarada: {o.transferencia_referencia||"Sin informar"}. No acredita el pago por sí sola.</p>}
 <details className="rounded-lg border bg-slate-50 p-3"><summary className="cursor-pointer text-sm font-semibold text-slate-700">Consulta de reporte (opcional)</summary><a href={"/administrador/pagos/transferencias/reportes?id="+o.id} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-bold text-blue-800 underline">Buscar transferencia en Mercado Pago</a></details>
 <section className="rounded-xl border-2 border-emerald-300 bg-emerald-50 p-4"><h3 className="text-lg font-bold text-green-900">Acreditación manual · dinero recibido</h3><p className="mt-1 text-sm text-green-900">Si ya ves el ingreso en tu cuenta, confirmalo aquí sin esperar la consulta de Mercado Pago. Verificá el número de operación, importe y fecha reales.</p><form action={acreditar} className="mt-3 grid gap-3"><input type="hidden" name="id" value={m.id}/><input type="hidden" name="orden" value={o.id}/><label>ID real de la operación bancaria<input required name="operacion" defaultValue={/^[A-Za-z0-9_-]{4,100}$/.test(o.transferencia_referencia||"")?o.transferencia_referencia:""} className={campo} maxLength={100}/></label><label>Importe recibido<input required name="monto" defaultValue={String(o.importe)} inputMode="decimal" className={campo}/></label><label>Fecha de ingreso<input required type="date" name="fecha" max={hoy()} defaultValue={hoy()} className={campo}/></label><label className="flex cursor-pointer items-start gap-3 rounded-lg border border-emerald-400 bg-white p-4 font-bold text-green-900"><input type="checkbox" name="confirmar" required className="mt-0.5 h-5 w-5 shrink-0 accent-green-700"/> Confirmo que el dinero ingresó en nuestra cuenta y verifiqué que el importe, la fecha y el número de operación corresponden a esta matrícula.</label><button className="rounded-lg bg-green-700 p-3 font-bold text-white">Acreditar manualmente y emitir comprobante</button></form></section></>:<OtroMedio etiqueta="Otro medio de pago · Link Mercado Pago"><p className="text-sm">Ya existe una orden de pago para esta matrícula. No generes otra hasta resolver la existente.</p><a href={"/administrador/pagos?otro=1&matricula="+encodeURIComponent(m.numero_matricula)} className="font-bold text-blue-800 underline">Gestionar orden de pago existente</a></OtroMedio>}</div>:PAGADOS.includes(o.estado)?<div className="space-y-4"><p className="rounded-lg bg-green-100 p-3 font-bold text-green-900">{o.estado==="bonificado"?"Bonificación registrada":"Pago acreditado"} · {dinero(o.importe)}</p>{o.comprobante_numero?<><div className="flex flex-wrap gap-3"><a className={boton} href={"/administrador/comprobantes/"+o.id+"/pdf"} target="_blank" rel="noreferrer">Descargar comprobante {o.comprobante_numero}</a><a href={"/administrador/comprobantes?q="+encodeURIComponent(m.numero_matricula)} target="_blank" rel="noreferrer" className="rounded-lg border p-2 font-bold text-blue-800">Ver comprobantes</a></div><h3 className="font-bold">Mensaje de bienvenida para WhatsApp</h3><CopiarBienvenida key={o.id} mensaje={mensaje} comprobante={{id:o.id,numero:o.comprobante_numero}}/><form action={cerrar} className="space-y-3 border-t pt-3"><input type="hidden" name="id" value={m.id}/><label className="block"><input type="checkbox" required name="confirmar"/> Confirmo que entregué el comprobante y envié el mensaje de bienvenida.</label><div className="flex flex-wrap gap-3"><button name="siguiente" value="lista" className={boton}>Cerrar trámite</button><button name="siguiente" value="nueva" className="rounded-lg bg-green-700 px-4 py-3 font-bold text-white">Cerrar y cargar otra matrícula</button></div></form></>:<p className="rounded bg-amber-50 p-3">Pago registrado, pero falta el número de comprobante. Revisá Comprobantes antes de cerrar.</p>}</div>:<p className="rounded bg-amber-50 p-3">Pago en revisión. <a href="/administrador/pagos" className="font-bold underline">Revisar orden</a></p>}
 </>}
 <div className="flex flex-wrap gap-3 border-t pt-3"><a href={ALTA} className="rounded-lg border border-green-300 bg-green-50 px-4 py-2 font-bold text-green-900">Guardar pendiente y cargar otra matrícula</a><a href={BASE} className="rounded-lg border px-4 py-2 font-bold text-blue-800">Volver a pendientes</a></div>
 </section>}
 <section className="space-y-3"><h2 className="text-lg font-bold">{archivo==="1"?"Trámites internos terminados":espera==="1"?"En espera del técnico":"Pendientes de cierre"} ({visibles.length})</h2>{error?<p className="rounded bg-red-50 p-3 text-red-800">No se pudieron consultar todos los datos. Actualizá la página.</p>:visibles.length?visibles.map(({m,t,c,os})=><article key={t.matriculado_id+":"+t.vencimiento} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4"><div><strong>{m?.apellido_nombre||"Matriculado no disponible"}</strong><p className="text-sm">{t.matricula} · Período hasta {fechaCorta(t.vencimiento)}</p><p className="text-sm font-semibold text-blue-800">{etapa(m,t,c,os)}</p></div>{archivo==="1"?<span className="text-sm text-green-800">Cerrado el {fechaCorta(t.cerrado_en)}</span>:coincide(m,t)?<a className={boton} href={BASE+"?id="+t.matriculado_id}>Retomar trámite</a>:<a className={boton} href={"/administrador?buscar=1&q="+encodeURIComponent(t.matricula)}>Revisar matrícula</a>}</article>):<p className="rounded bg-white p-4 text-slate-600">No hay trámites en esta bandeja.</p>}</section>
 <p className="text-sm text-slate-600">El seguimiento es interno por matrícula y período. El cierre no modifica la matrícula ni cierra automáticamente conversaciones públicas que no estén asociadas de forma inequívoca. Los envíos de WhatsApp se confirman manualmente.</p>
 </div></main>
}
