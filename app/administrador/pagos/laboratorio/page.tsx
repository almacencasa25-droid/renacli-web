import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { randomUUID } from "node:crypto"
import { authEconomia, dbEconomia, dinero, fechaCorta, campo } from "../../economia"
import { calcularTransferencia } from "../../comercial"
import LogoRenacli from "../../../../components/logo-renacli"
import CopiarDato from "./copiar-dato"

export const dynamic="force-dynamic"
export const metadata:Metadata={title:"Laboratorio de medios de pago | RENACLI",robots:{index:false,follow:false}}
const BASE="/administrador/pagos/laboratorio", LAB_KEY="RNC-111111", RNC="RNC-447052"
const MEDIOS={mp_transferencia:"Mercado Pago · Transferencia",otra_transferencia:"Otro banco o billetera · Transferencia",debito:"Tarjeta de débito",credito:"Tarjeta de crédito"} as const
type Medio=keyof typeof MEDIOS
const ESTADOS:Record<string,string>={pendiente:"Pendiente de pago",informada:"Transferencia informada · revisar",acreditada:"Acreditado",cancelada:"Cancelado"}
const esMedio=(v:unknown):v is Medio=>typeof v==="string"&&Object.prototype.hasOwnProperty.call(MEDIOS,v)
const uuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const constancia=()=> "LAB-"+randomUUID().slice(0,8).toUpperCase()
const entrada=(f:FormData,k:string)=>String(f.get(k)||"").trim()
const enlace=(vista="matriculado",paso="",medio="",resultado="")=>BASE+"?"+new URLSearchParams({vista,...(paso?{paso}:{}),...(medio?{medio}:{}),...(resultado?{resultado}:{})}).toString()
function vuelta(vista:string,resultado:string,paso="",medio=""):never{redirect(enlace(vista,paso,medio,resultado))}
const btn="block w-full rounded-xl px-4 py-3.5 text-center font-bold text-white transition hover:brightness-95 disabled:opacity-50"
const secundario="block rounded-lg border border-slate-300 bg-white px-4 py-3 text-center font-semibold text-slate-700"
const estadosColor:Record<string,string>={pendiente:"bg-amber-100 text-amber-900",informada:"bg-blue-100 text-blue-900",acreditada:"bg-emerald-100 text-emerald-900",cancelada:"bg-slate-200 text-slate-700"}
const mensajes:Record<string,string>={creada:"Solicitud de laboratorio creada.",duplicada:"Ya hay una solicitud activa. Resolvela o cancelala antes de iniciar otra.",informada:"Se registró el aviso. Administración debe verificarlo.",acreditada:"Acreditación de laboratorio registrada. Sin validez financiera.",rechazada:"El procesador simulado rechazó el pago. Podés elegir otro medio o reintentar.",cancelada:"Solicitud de laboratorio cancelada.",invalida:"Revisá los datos y el estado de la solicitud.",error:"No se pudo completar el paso. Volvé a intentar.",fecha:"No se encontró una tarifa vigente para ese concepto."}
type Pago={id:string;matricula:string;concepto:"alta"|"renovacion";importe:number;arancel:number;descuento:number;estado:string;medio:Medio|null;referencia:string|null;detalle:string|null;comprobante:string|null;creado_en:string;informado_en:string|null;acreditado_en:string|null;transferencia_real:boolean}
const concepto=(v:string)=>v==="renovacion"?"Renovación anual":"Primera matriculación"
const campos="id,matricula,concepto,importe,arancel,descuento,estado,medio,referencia,detalle,comprobante,creado_en,informado_en,acreditado_en,transferencia_real"
async function crear(f:FormData){
 "use server"
 await authEconomia()
 const codigo=entrada(f,"concepto")
 if(!["alta","renovacion"].includes(codigo))vuelta("admin","invalida")
 const real=f.get("modalidad")==="real"
 if(real){
  const {data:cfg,error:ec}=await dbEconomia().from("renacli_transferencia_config").select("alias,titular").eq("id",1).maybeSingle()
  if(ec||!cfg||!/^[A-Za-z0-9.-]{6,20}$/.test(String(cfg.alias||""))||!/claudio/i.test(String(cfg.titular||""))||!/soto/i.test(String(cfg.titular||"")))vuelta("admin","invalida")
  const {error}=await dbEconomia().from("renacli_laboratorio_pagos").insert({matricula:LAB_KEY,concepto:codigo,importe:1,arancel:1,descuento:0,transferencia_real:true,detalle:"Transferencia privada real de $1 a la cuenta recaudadora, sin deuda ni comprobante oficial."})
  vuelta("admin",error?.code==="23505"?"duplicada":error?"error":"creada")
 }
 const calc=await calcularTransferencia(codigo,new FormData())
 if(!calc)vuelta("admin","fecha")
 const {error}=await dbEconomia().from("renacli_laboratorio_pagos").insert({matricula:LAB_KEY,concepto:codigo,importe:calc.total,arancel:calc.campos.arancel_snapshot,descuento:calc.campos.descuento_snapshot,...(calc.bonificado?{estado:"acreditada",detalle:"Bonificación simulada",comprobante:constancia(),acreditado_en:new Date().toISOString()}:{})})
 vuelta("admin",error?.code==="23505"?"duplicada":error?"error":"creada")
}
async function informar(f:FormData){
 "use server"
 await authEconomia()
 const id=entrada(f,"id"),medio=entrada(f,"medio"),ref=entrada(f,"referencia")
 if(!uuid(id)||!["mp_transferencia","otra_transferencia"].includes(medio)||!/^[A-Za-z0-9_-]{4,100}$/.test(ref)||f.get("confirmar")!=="on")vuelta("matriculado","invalida","transferencia",esMedio(medio)?medio:"")
 const {data,error}=await dbEconomia().from("renacli_laboratorio_pagos").update({estado:"informada",medio,referencia:ref,detalle:"Aviso de transferencia de laboratorio. Pendiente de revisión.",informado_en:new Date().toISOString(),actualizado_en:new Date().toISOString()}).eq("id",id).eq("matricula",LAB_KEY).eq("transferencia_real",false).eq("estado","pendiente").select("id")
 vuelta("matriculado",error?"error":data?.length?"informada":"invalida")
}
async function simularTarjeta(f:FormData){
 "use server"
 await authEconomia()
 const id=entrada(f,"id"),medio=entrada(f,"medio"),decision=entrada(f,"decision")
 if(!uuid(id)||!["debito","credito"].includes(medio)||!["aprobar","rechazar"].includes(decision))vuelta("matriculado","invalida")
 const aprobado=decision==="aprobar",ahora=new Date().toISOString()
 // NO se llama a ningún procesador de pagos: solo cambia el registro aislado.
 const {data,error}=await dbEconomia().from("renacli_laboratorio_pagos").update({medio,referencia:"SIM-"+randomUUID().slice(0,8).toUpperCase(),detalle:aprobado?"Respuesta aprobada del procesador (simulación).":"Respuesta rechazada del procesador (simulación).",actualizado_en:ahora,...(aprobado?{estado:"acreditada",comprobante:constancia(),informado_en:ahora,acreditado_en:ahora}:{})}).eq("id",id).eq("matricula",LAB_KEY).eq("transferencia_real",false).eq("estado","pendiente").select("id")
 vuelta("matriculado",error?"error":!data?.length?"invalida":aprobado?"acreditada":"rechazada",aprobado?"":"medios")
}
async function acreditar(f:FormData){
 "use server"
 await authEconomia()
 const id=entrada(f,"id")
 if(!uuid(id)||f.get("confirmar")!=="on")vuelta("admin","invalida")
 const db=dbEconomia()
 const {data:orden,error:lectura}=await db.from("renacli_laboratorio_pagos").select("transferencia_real,estado,referencia,importe").eq("id",id).eq("matricula",LAB_KEY).maybeSingle()
 if(lectura||!orden||orden.estado!=="informada"||!orden.referencia)vuelta("admin","invalida")
 if(orden.transferencia_real&&Number(orden.importe)!==1)vuelta("admin","invalida")
 const ahora=new Date().toISOString()
 const {data,error}=await db.from("renacli_laboratorio_pagos").update({estado:"acreditada",comprobante:constancia(),detalle:orden.transferencia_real?"Administración confirmó haber verificado el ingreso real de $1. Constancia privada, sin cambios en la matrícula ni contabilidad oficial.":"Administración confirmó el ingreso simulado. Sin dinero real.",acreditado_en:ahora,actualizado_en:ahora}).eq("id",id).eq("matricula",LAB_KEY).eq("estado","informada").select("id")
 vuelta("admin",error?"error":data?.length?"acreditada":"invalida")
}
async function cancelar(f:FormData){
 "use server"
 await authEconomia()
 const id=entrada(f,"id")
 if(!uuid(id)||f.get("confirmar")!=="on")vuelta("admin","invalida")
 const {data,error}=await dbEconomia().from("renacli_laboratorio_pagos").update({estado:"cancelada",detalle:"Solicitud de laboratorio cancelada por Administración.",actualizado_en:new Date().toISOString()}).eq("id",id).eq("matricula",LAB_KEY).in("estado",["pendiente","informada"]).select("id")
 vuelta("admin",error?"error":data?.length?"cancelada":"invalida")
}
export default async function Page({searchParams}:{searchParams:Promise<{vista?:string;paso?:string;medio?:string;resultado?:string}>}){
 await authEconomia()
 const params=await searchParams,vista=params.vista==="matriculado"?"matriculado":"admin",paso=params.paso||"",medio=esMedio(params.medio)?params.medio:null
 const db=dbEconomia()
 const [m,r]=await Promise.all([db.from("renacli_laboratorio_matriculados").select("*").eq("matricula",LAB_KEY).maybeSingle(),db.from("renacli_laboratorio_pagos").select(campos).eq("matricula",LAB_KEY).order("creado_en",{ascending:false}).limit(100)])
 const matriculado=m.data,pagos=(r.data||[]) as Pago[],activo=pagos.find(p=>p.estado==="pendiente"||p.estado==="informada"),p=activo||pagos[0]
 if(m.error||r.error||!matriculado||matriculado.titular_matricula!==RNC)return <main className="mx-auto max-w-xl p-6"><p role="alert">No se pudo consultar el laboratorio. Reintentá.</p><a className="underline" href="/administrador/pagos">Volver a Pagos</a></main>
 const cabecera=<header className="rounded-2xl bg-[#173b65] p-5 text-white"><div className="flex justify-center"><LogoRenacli/></div><h1 className="mt-3 text-center text-xl font-bold">{vista==="admin"?"Laboratorio de medios de pago":"Centro de pagos"}</h1></header>
 const aviso=<div className="rounded-lg border border-orange-300 bg-orange-50 px-3 py-2.5 text-center text-sm font-bold text-orange-900">{p?.transferencia_real?"LABORATORIO PRIVADO · Transferencia real de $1":"LABORATORIO · Sin dinero real ni cambios en tu matrícula"}</div>
 const importe=p?<><p className="text-sm text-slate-600">{p.transferencia_real?"Transferencia privada":concepto(p.concepto)}</p>{Number(p.descuento)>0&&<p className="mt-1 text-sm text-slate-500"><s>{dinero(p.arancel)}</s> · {p.descuento}% de descuento</p>}<div className="mt-1 text-3xl font-extrabold text-[#173b65]">{dinero(p.importe)}</div></>:null
 const status=params.resultado&&mensajes[params.resultado]?<p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm font-semibold text-blue-950">{mensajes[params.resultado]}</p>:null
 return <main className="min-h-screen bg-slate-100 px-4 py-5 text-slate-900"><div className={"mx-auto space-y-4 "+(vista==="admin"?"max-w-4xl":"max-w-md")}>
 {cabecera}{aviso}
 <nav className="grid grid-cols-2 gap-2 text-sm"><a href={enlace("admin")} className={"rounded-lg p-3 text-center font-bold "+(vista==="admin"?"bg-[#173b65] text-white":"border bg-white text-[#173b65]")}>Administración</a><a href={enlace("matriculado")} className={"rounded-lg p-3 text-center font-bold "+(vista==="matriculado"?"bg-[#173b65] text-white":"border bg-white text-[#173b65]")}>Vista matriculado</a></nav>
 {status}
 {vista==="admin"?<>
 <section className="rounded-xl border bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold text-slate-500">Matrícula de laboratorio</p><div className="text-xl font-extrabold text-[#173b65]">{matriculado.titular_matricula}</div><h2 className="font-bold">{matriculado.nombre} {matriculado.apellido}</h2></div><span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-bold text-orange-900">Perfil de laboratorio</span></div></section>
 <section className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Solicitud activa</h2>{activo?<><div className="flex items-start justify-between gap-3"><div>{importe}</div><span className={"rounded-full px-3 py-1.5 text-sm font-bold "+estadosColor[activo.estado]}>{ESTADOS[activo.estado]}</span></div>{activo.medio&&<p>Medio: <strong>{MEDIOS[activo.medio]}</strong></p>}{activo.referencia&&<p>Referencia: <strong>{activo.referencia}</strong></p>}{activo.detalle&&<p className="text-sm text-slate-600">{activo.detalle}</p>}
 {activo.estado==="informada"&&<form action={acreditar} className="space-y-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4"><input type="hidden" name="id" value={activo.id}/><p className="font-bold text-emerald-900">{activo.transferencia_real?"Verificar transferencia real de $1":"Verificar transferencia de laboratorio"}</p><label className="flex gap-2 text-sm"><input required name="confirmar" type="checkbox"/>{activo.transferencia_real?"Confirmo que verifiqué en mi cuenta el ingreso real de $1 y su número de operación.":"Confirmo la verificación simulada del importe y la referencia."}</label><button className={btn+" bg-emerald-700"}>Acreditar y generar constancia de laboratorio</button></form>}
 <a href={activo.transferencia_real?"https://credencial.renacli.com.ar/":enlace("matriculado")} className={btn+" bg-[#173b65]"}>{activo.transferencia_real?"Abrir mi credencial para pagar":"Abrir pago como matriculado"}</a>
 <details className="rounded-lg border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-semibold text-slate-600">Cancelar esta solicitud</summary><form action={cancelar} className="mt-3 space-y-3"><input type="hidden" name="id" value={activo.id}/><label className="flex gap-2 text-sm"><input type="checkbox" name="confirmar" required/>Confirmo que cancelo únicamente esta solicitud de laboratorio.</label><button className={btn+" bg-slate-600"}>Cancelar solicitud</button></form></details></>:<form action={crear} className="space-y-3"><label className="font-semibold">Concepto<select name="concepto" defaultValue="renovacion" className={campo}><option value="alta">Primera matriculación</option><option value="renovacion">Renovación anual</option></select></label><label className="block font-semibold">Modalidad<select name="modalidad" defaultValue="real" className={campo}><option value="real">Transferencia real privada de $1</option><option value="simulada">Simulación de todos los medios</option></select></label><p className="text-sm text-slate-600">La transferencia real solo se habilita en tu credencial por $1. La simulación usa el importe vigente en Valores.</p><button className={btn+" bg-[#173b65]"}>Habilitar nuevo pago de laboratorio</button></form>}</section>
 <section className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Historial del laboratorio</h2>{pagos.length?pagos.map(o=><article key={o.id} className="rounded-lg border p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{o.transferencia_real?"Transferencia real privada":concepto(o.concepto)} · {dinero(o.importe)}</strong><span className={"rounded-full px-2.5 py-1 font-bold "+estadosColor[o.estado]}>{ESTADOS[o.estado]}</span></div><p className="mt-1 text-slate-600">{fechaCorta(o.creado_en)}{o.medio?" · "+MEDIOS[o.medio]:""}</p>{o.referencia&&<p>Operación: {o.referencia}</p>}{o.comprobante&&<p className="font-bold text-emerald-800">Constancia: {o.comprobante} · Sin validez</p>}</article>):<p>No hay solicitudes.</p>}</section>
 <a className={secundario} href="/administrador/pagos">Volver a Pagos reales</a>
 </>:<>
 <section className="rounded-2xl border bg-white p-5 text-center"><p className="text-lg font-bold">{matriculado.nombre} {matriculado.apellido}</p><p className="mt-2 text-xs font-bold uppercase text-slate-500">Matrícula</p><p className="text-3xl font-black tracking-wide text-[#173b65]">{RNC}</p></section>
 {p?.transferencia_real&&p.estado!=="cancelada"?<section className="space-y-3 rounded-xl border bg-white p-5 text-center"><h2 className="text-xl font-bold text-[#173b65]">{ESTADOS[p.estado]}</h2>{importe}{p.comprobante&&<p className="font-bold">Constancia privada: {p.comprobante}</p>}<p className="text-sm text-slate-600">Esta solicitud está habilitada en tu propia credencial. Abrí la aplicación para seleccionar el medio, copiar el alias, transferir e informar la operación.</p><a href="https://credencial.renacli.com.ar/" className={btn+" bg-[#173b65]"}>Abrir mi credencial RENACLI</a><a href={enlace("admin")} className={secundario}>Ver gestión de la transferencia</a></section>:!p||p.estado==="cancelada"?<section className="rounded-xl border bg-white p-5 text-center"><p>No hay una solicitud activa.</p><a className={secundario+" mt-3"} href={enlace("admin")}>Ir a Administración</a></section>:p.estado==="informada"?<section className="space-y-3 rounded-xl border border-blue-200 bg-white p-5 text-center"><h2 className="text-xl font-bold text-blue-900">Transferencia informada</h2><div>{importe}</div><p className="font-semibold">Administración verificará el ingreso.</p><p className="text-sm text-slate-600">No vuelvas a transferir. Tu aviso quedó registrado.</p><a href={enlace("matriculado")} className={btn+" bg-[#173b65]"}>Actualizar estado</a></section>:p.estado==="acreditada"?<section className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center"><h2 className="text-xl font-bold text-emerald-800">✓ Pago acreditado</h2>{importe}<p className="font-semibold">Constancia de laboratorio</p><p className="font-mono font-bold">{p.comprobante}</p><p className="text-sm text-slate-600">Sin valor legal ni financiero.</p><a href={enlace("admin")} className={secundario}>Nueva prueba desde Administración</a></section>:paso==="medios"?<section className="space-y-3 rounded-xl border bg-white p-5"><div className="border-b pb-4 text-center">{importe}</div><h2 className="text-lg font-bold">Elegí cómo pagar</h2><a className={btn+" bg-[#0378a9]"} href={enlace("matriculado","transferencia","mp_transferencia")}>Transferir desde Mercado Pago</a><a className={btn+" bg-emerald-700"} href={enlace("matriculado","transferencia","otra_transferencia")}>Transferencia desde otro banco o billetera</a><a className="block rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 font-bold text-[#173b65]" href={enlace("matriculado","tarjeta","debito")}>Tarjeta de débito <span className="block text-xs font-normal text-slate-500">Simulación · proveedor por definir</span></a><a className="block rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 font-bold text-[#173b65]" href={enlace("matriculado","tarjeta","credito")}>Tarjeta de crédito <span className="block text-xs font-normal text-slate-500">Simulación · proveedor por definir</span></a><a className={secundario} href={enlace("matriculado")}>Volver</a></section>:paso==="transferencia"&&medio&&["mp_transferencia","otra_transferencia"].includes(medio)?<section className="space-y-4 rounded-xl border bg-white p-5"><h2 className="text-center text-lg font-bold">{MEDIOS[medio]}</h2><div className="text-center">{importe}</div><div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4"><p className="font-bold text-[#173b65]">Cuenta recaudadora RENACLI</p><p className="text-sm">Alias de demostración (no es una cuenta bancaria)</p><CopiarDato valor="RENACLI / LABORATORIO SIN CUENTA" etiqueta="Copiar alias de demostración"/><p className="text-sm">Titular: <strong>RENACLI · Laboratorio</strong></p><CopiarDato valor={String(p.importe)} etiqueta="Copiar importe"/></div><p className="text-sm text-slate-600">En el sistema real transferirías desde tu banco o billetera. En este laboratorio no abras ni uses tu cuenta bancaria.</p><form action={informar} className="space-y-3 border-t pt-4"><input name="id" type="hidden" value={p.id}/><input name="medio" type="hidden" value={medio}/><h3 className="font-bold">¿Ya realizaste la transferencia?</h3><label className="block font-semibold">Número de operación<input name="referencia" required maxLength={100} defaultValue="PRUEBA123" className={campo}/></label><label className="flex gap-2 text-sm"><input name="confirmar" type="checkbox" required/>Confirmo que estoy informando una transferencia simulada.</label><button className={btn+" bg-emerald-700"}>Informar transferencia realizada</button></form><a href={enlace("matriculado","medios")} className={secundario}>Cambiar medio de pago</a></section>:paso==="tarjeta"&&medio&&["debito","credito"].includes(medio)?<section className="space-y-4 rounded-xl border bg-white p-5"><h2 className="text-center text-lg font-bold">{MEDIOS[medio]}</h2><div className="text-center">{importe}</div><p className="rounded-lg bg-orange-50 p-3 text-sm text-orange-900">Procesador simulado. No ingreses datos de tarjeta. Las comisiones, cuotas y plazos reales se definirán antes de habilitar este medio.</p><form action={simularTarjeta} className="space-y-3"><input type="hidden" name="id" value={p.id}/><input type="hidden" name="medio" value={medio}/><button name="decision" value="aprobar" className={btn+" bg-emerald-700"}>Simular pago aprobado</button><button name="decision" value="rechazar" className={secundario+" w-full"}>Simular pago rechazado</button></form><a href={enlace("matriculado","medios")} className={secundario}>Cambiar medio de pago</a></section>:<section className="space-y-3 rounded-xl border-2 border-orange-400 bg-orange-50 p-5 text-center"><h2 className="font-extrabold text-orange-900">⚠ MATRÍCULA PENDIENTE DE PAGO</h2>{importe}<a className={btn+" bg-[#c2410c]"} href={enlace("matriculado","medios")}>Abonar matrícula</a></section>}
 </>
 }
 </div></main>
}
