"use client"
import {useEffect,useState,useRef} from "react"
import {abrirBase,guardarLocal,restaurarEjemplos,nuevoRegistro,guardarEvaluacionLocal,matricularEvaluacionLocal,restaurarEvaluaciones,buscarCrearAspirante,avanzarSimulaciones,demoraSimulada,type RegistroPrueba,type Datos,type Paso} from "./base-local-prueba"
import {estadoEvaluacion,altaEvaluacion,type EvaluacionOperador} from "./evaluaciones-tipos"
import PortalVista,{type Parametros,type OperadorVista,type AdaptadorPrueba} from "./portal-vista"
type Permisos={alta:boolean;editar:boolean;acreditar:boolean;suspender:boolean}
const pasos: Paso[]=["datos","revisar","foto","disponibilidad","clave","entrega","vincular","solicitud","enviar","pago","aceptacion","bienvenida","final"]
const desde=(r:RegistroPrueba,p:Paso)=>pasos.indexOf(r.paso)>=pasos.indexOf(p)
const fechaHoy=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
function vencimiento(){const f=fechaHoy(),d=new Date(f+"T12:00:00Z");d.setUTCFullYear(d.getUTCFullYear()+1);return d.toISOString().slice(0,10)}
const urlFicha=(id:string)=>({id})
const pagoCreado=(r:RegistroPrueba)=>desde(r,"enviar")
const pagoAcreditado=(r:RegistroPrueba)=>desde(r,"aceptacion")
const condiciones=(r:RegistroPrueba)=>desde(r,"bienvenida")
function etapa(r:RegistroPrueba){if(r.suspendida)return "Suspendida";switch(r.paso){case "foto":return "Fotografía pendiente";case "disponibilidad":return "Consultar disponibilidad";case "clave":return "Generar clave";case "entrega":case "vincular":return "Vincular credencial";case "solicitud":return "Generar solicitud de pago";case "enviar":return "Enviar solicitud";case "pago":return "Pendiente de pago";case "aceptacion":return "Aceptación de condiciones";case "bienvenida":return "Enviar bienvenida";case "final":return "Finalizado";default:return "Datos pendientes"}}
const valor=(f:FormData,k:string)=>String(f.get(k)||"").trim()
const claves=["nombre","dni","telefono","email","domicilio","localidad","provincia"]
const datosValidos=(d:Datos)=>/^[0-9]{7,8}$/.test(d.dni||"")&&(d.nombre||"").length>=3&&(d.telefono||"").length>=6&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email||"")&&(d.domicilio||"").length>=3&&(d.localidad||"").length>=2&&(d.provincia||"").length>=2
export default function ModoPrueba({owner,nombre,usuario,color,permisos,intentosEvaluacion=3}:{owner:string;nombre:string;usuario:string;color:number|null;permisos:Permisos;intentosEvaluacion?:number}){
 const [p,setP]=useState<Parametros>({}),[registros,setRegistros]=useState<RegistroPrueba[]>([]),[lista,setLista]=useState(false),[evaluaciones,setEvaluaciones]=useState<EvaluacionOperador[]>([]),[aviso,setAviso]=useState("")
 const db=useRef<IDBDatabase|null>(null),busy=useRef(false),rowsRef=useRef<RegistroPrueba[]>([]),evalRef=useRef<EvaluacionOperador[]>([])
 useEffect(()=>{let activo=true;let abierta:IDBDatabase|null=null;abrirBase(owner).then(x=>{abierta=x.db;if(!activo){x.db.close();return}db.current=x.db;rowsRef.current=x.registros;setRegistros(x.registros);evalRef.current=x.evaluaciones;setEvaluaciones(x.evaluaciones);setLista(true)}).catch(()=>{if(activo)setAviso("No se pudo abrir la base local. Revisá el almacenamiento del navegador y recargá.")});return()=>{activo=false;abierta?.close();db.current=null}},[owner])
 useEffect(()=>{const check=()=>{if(document.visibilityState!=="visible")return;fetch("/operador/estado-sesion",{cache:"no-store",credentials:"same-origin"}).then(async r=>{if(!r.ok||(await r.json()).modo_prueba!==true)window.location.replace("/operador")}).catch(()=>{})};check();const timer=setInterval(check,30000);document.addEventListener("visibilitychange",check);return()=>{clearInterval(timer);document.removeEventListener("visibilitychange",check)}},[])
 useEffect(()=>{if(!lista)return;let activo=true;const tick=async()=>{if(!db.current||busy.current||!permisos.alta)return;busy.current=true;try{const rows=await avanzarSimulaciones(db.current);if(activo){evalRef.current=rows;setEvaluaciones(rows)}}catch{if(activo)setAviso("No se pudo actualizar la evaluación de prueba.")}finally{busy.current=false}};const timer=setInterval(tick,1000);tick();return()=>{activo=false;clearInterval(timer)}},[lista,permisos.alta])
 function navegarA(next:Parametros){setAviso("");setP(next);window.scrollTo(0,0)}
 async function guardar(r:RegistroPrueba,next?:Parametros){
  if(!db.current||busy.current)return false
  busy.current=true
  try{await guardarLocal(db.current,r);const items=[...rowsRef.current.filter(x=>x.id!==r.id),r];rowsRef.current=items;setRegistros(items);if(next)navegarA(next);return true}catch{setAviso("No se pudo guardar en la base local de esta PC. No se modificó el registro oficial.");return false}finally{busy.current=false}
 }
 function rechazar(msg:string){setAviso(msg);return false}
 function vigente(r:RegistroPrueba){return r.numerada&&!r.suspendida}
 function actual(id:string|number){return rowsRef.current.find(r=>r.id===String(id))}
 async function alta(d:Datos){
  if(!permisos.alta||!datosValidos(d))return rechazar("Completá los datos correctamente.")
  const datos=Object.fromEntries(claves.map(k=>[k,(d[k]||"").trim()]))
  if(rowsRef.current.some(r=>r.numerada&&r.datos.dni===datos.dni))return rechazar("Ese DNI ya está registrado. Revisá los datos.")
  const r={...nuevoRegistro(),datos,vence:vencimiento(),numerada:true,paso:"foto" as Paso}
  const e=evalRef.current.find(x=>String(x.evaluacion_id)===p.evaluacion&&x.aprobado_final&&!x.matriculado_id)
  if(p.evaluacion||evalRef.current.some(x=>x.dni===datos.dni)){if(!e||e.dni!==datos.dni)return rechazar("Evaluación pendiente: ingresá por Evaluaciones.")
   if(!db.current||busy.current)return false;busy.current=true;try{const nuevo={...r,evaluacion_id:String(e.evaluacion_id)};await matricularEvaluacionLocal(db.current,nuevo,e);rowsRef.current=[...rowsRef.current,nuevo];setRegistros(rowsRef.current);evalRef.current=evalRef.current.map(x=>x.consulta_id===e.consulta_id?{...x,matriculado_id:nuevo.id}:x);setEvaluaciones(evalRef.current);navegarA({...urlFicha(nuevo.id),resultado:"guardado"});return true}catch{return rechazar("No se pudo guardar la matriculación de prueba.")}finally{busy.current=false}}
  return guardar(r,{...urlFicha(r.id),resultado:"guardado"})
 }
 async function generarClave(id:string|number){
  const r=actual(id);if(!r||!permisos.alta||!vigente(r)||!["clave","vincular","entrega"].includes(r.paso))return rechazar("No se puede generar la clave en esta etapa.")
  return guardar({...r,paso:"entrega"})
 }
 async function continuarClave(id:string|number){
  const r=actual(id);if(r&&permisos.alta&&vigente(r)&&r.paso==="entrega")await guardar({...r,paso:"vincular"},urlFicha(r.id))
 }
 async function navegar(href:string,texto:string){
  if(busy.current)return
  if(href==="https://credencial.renacli.com.ar/instalar"){window.open("https://test.renacli.com.ar/","_blank","noopener,noreferrer");return}
  const url=new URL(href,window.location.origin)
  if(url.origin!==window.location.origin||url.pathname!=="/operador")return
  const q=Object.fromEntries(url.searchParams.entries()) as Parametros
  const r=q.id?actual(q.id):undefined
  if(r&&vigente(r)&&texto==="Verificar vinculación"&&r.paso==="vincular"){await guardar({...r,paso:"solicitud"},q);return}
  if(r&&vigente(r)&&texto==="Verificar aceptación"&&r.paso==="aceptacion"){await guardar({...r,paso:"bienvenida"},q);return}
  if(q.pendientes&&texto==="Actualizar estados"){
   const pendiente=rowsRef.current.find(x=>vigente(x)&&x.paso==="pago")
   if(pendiente&&!permisos.acreditar&&window.confirm("MODO PRUEBA: ¿simular que Administración acreditó el pago de "+pendiente.datos.nombre+"?")){
    await guardar({...pendiente,paso:"aceptacion",operacion:"PRUEBA-XXXXXXXX",fechaPago:fechaHoy()},q);return
   }
  }
  navegarA(q)
 }
 async function formulario(tipo:"mutar"|"foto"|"buscar",f:FormData){
  if(busy.current)return
  if(tipo==="buscar"){navegarA({buscar:"1",q:valor(f,"q")});return}
  const r=actual(valor(f,"id"))
  if(!r||r.id!==p.id||!r.numerada){rechazar("No se encontró el registro local.");return}
  const next={...urlFicha(r.id),resultado:"guardado"}
  if(tipo==="foto"){
   const file=f.get("foto")
   if(!permisos.alta||!vigente(r)||r.paso!=="foto"||valor(f,"confirmar")!=="si"||!(file instanceof File)||file.size<32||file.size>3*1024*1024){rechazar("No se pudo guardar la foto. Usá JPG, PNG o WEBP de hasta 3 MB.");return}
   const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer())
   const mime=bytes[0]===255&&bytes[1]===216&&bytes[2]===255?"image/jpeg":bytes.slice(0,8).every((v,i)=>v===[137,80,78,71,13,10,26,10][i])&&bytes.length>=8?"image/png":String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP"?"image/webp":""
   if(!mime||mime!==file.type){rechazar("El formato de la fotografía no es válido.");return}
   await guardar({...r,foto:file,paso:"disponibilidad"},next);return
  }
  const accion=valor(f,"accion")
  if(accion!=="disponibilidad"&&valor(f,"confirmar")!=="si"){rechazar("Confirmá la operación antes de continuar.");return}
  if(accion==="editar"&&permisos.editar){
   const d=Object.fromEntries(claves.map(k=>[k,valor(f,k)]))
   if(!datosValidos(d)||valor(f,"motivo").length<5){rechazar("Completá los datos y el motivo de la corrección.");return}
   if(rowsRef.current.some(x=>x.id!==r.id&&x.numerada&&x.datos.dni===d.dni)){rechazar("Ese DNI ya está registrado. Revisá los datos.");return}
   await guardar({...r,datos:d},{...next,paso:"datos"});return
  }
  if(accion==="suspender"&&permisos.suspender&&vigente(r)&&valor(f,"motivo").length>=5){await guardar({...r,suspendida:true},{...next,paso:"datos"});return}
  if(!vigente(r)){rechazar("La matrícula no está vigente.");return}
  if(accion==="disponibilidad"&&permisos.alta&&r.paso==="disponibilidad"){
   if(valor(f,"disponible")==="si")await guardar({...r,paso:"clave"},next)
   else if(valor(f,"disponible")==="no")navegarA({pendientes:"1"})
   return
  }
  if(accion==="solicitud"&&permisos.alta&&r.paso==="solicitud"){await guardar({...r,paso:"enviar",importe:"52500",enfriar:valor(f,"enfriar")==="si"},next);return}
  if(accion==="envio"&&permisos.alta&&r.paso==="enviar"){await guardar({...r,paso:"pago"},next);return}
  if(accion==="acreditar"&&permisos.acreditar&&["enviar","pago"].includes(r.paso)){
   const op=valor(f,"operacion"),importe=Number(valor(f,"importe").replace(",",".")),fecha=valor(f,"fecha")
   if(!/^[A-Za-z0-9_-]{4,100}$/.test(op)||importe!==Number(r.importe)||!/^\d{4}-\d{2}-\d{2}$/.test(fecha)||fecha>fechaHoy()){rechazar("No se pudo acreditar la transferencia. Revisá importe, fecha y operación.");return}
   if(rowsRef.current.some(x=>x.id!==r.id&&x.operacion===op)){rechazar("Ese número de operación ya fue registrado.");return}
   await guardar({...r,paso:"aceptacion",operacion:op,fechaPago:fecha},next);return
  }
  if(accion==="cierre"&&permisos.alta&&r.paso==="bienvenida"){await guardar({...r,paso:"final"},next);return}
  rechazar("No tenés permiso para realizar esta operación o la etapa no corresponde.")
 }
 async function reiniciar(){
  if(!db.current||busy.current||!window.confirm("¿Borrar los ejercicios de esta PC y restaurar los dos técnicos ficticios? No se modifica RENACLI real."))return
  busy.current=true
  try{const items=await restaurarEjemplos(db.current);rowsRef.current=items;setRegistros(items);const ev=await restaurarEvaluaciones(db.current);evalRef.current=ev;setEvaluaciones(ev);navegarA({})}catch{rechazar("No se pudo reiniciar la base local.")}finally{busy.current=false}
 }
 const u:OperadorVista={nombre,usuario,color_tema:color,permiso_alta:permisos.alta,permiso_editar:permisos.editar,permiso_acreditar:permisos.acreditar,permiso_suspender:permisos.suspender}
 const id=p.id||"",r=registros.find(x=>x.id===id&&x.numerada)
 const m=r?{...r.datos,id:r.id,apellido_nombre:r.datos.nombre,numero_matricula:r.matricula,estado:r.suspendida?"suspendida":"vigente",fecha_vencimiento:r.vence||vencimiento(),foto_url:r.foto||r.fotoDemo||desde(r,"disponibilidad")?"local":null,acepta_reglamento:condiciones(r),acepta_privacidad:condiciones(r),fecha_aceptacion_terminos:condiciones(r)?fechaHoy():null}:null
 const t=r?{cerrado_en:r.paso==="final"?fechaHoy():null,disponibilidad_tecnico:desde(r,"clave"),mensaje_pago_enviado_en:desde(r,"pago")?fechaHoy():null}:null
 const c=r&&desde(r,"vincular")?{habilitada:true,dispositivo_id:desde(r,"solicitud")?"vinculado":null,dispositivo_vinculado_at:desde(r,"solicitud")?fechaHoy():null}:null
 const o=r&&pagoCreado(r)?{id:r.id,importe:Number(r.importe),estado:pagoAcreditado(r)?"pagado_manual":"pendiente",canal_pago:"transferencia",transferencia_token:"PRUEBA-"+r.id,transferencia_aviso_en:null,transferencia_referencia:null,comprobante_numero:pagoAcreditado(r)?"PRUEBA-XXXXXXXX":null,solicitud_vence_en:null,arancel_snapshot:70000,descuento_snapshot:25,beneficio_snapshot:"promocion",promocion_snapshot:"Promoción de ejemplo",procedencia_tramite:r.enfriar?"enfriar":null}:null
 const q=(p.q||"").trim().toLocaleLowerCase("es-AR"),rows=p.buscar&&q.length>=3?registros.filter(x=>x.numerada&&[x.datos.nombre,x.datos.dni,x.matricula].some(v=>String(v||"").toLocaleLowerCase("es-AR").includes(q))).slice(0,10).map(x=>({id:x.id,numero_matricula:x.matricula,apellido_nombre:x.datos.nombre,estado:x.suspendida?"suspendida":"vigente"})):[]
 const pendientes=registros.filter(x=>x.numerada&&x.paso!=="final"&&!x.suspendida),page=Math.max(0,Math.min(10000,Math.floor(Number(p.pagina)||0)))
 const pending=p.pendientes?pendientes.slice(page*30,page*30+30).map(x=>({matriculado_id:x.id,matricula:x.matricula,apellido_nombre:x.datos.nombre,etapa:etapa(x),estado_pago:pagoAcreditado(x)?"pagado_manual":pagoCreado(x)?"pendiente":"sin_orden",importe:pagoCreado(x)?Number(x.importe):null,condiciones_aceptadas:condiciones(x)})):[]
 async function guardarExamen(e:EvaluacionOperador){if(!db.current||busy.current)return false;busy.current=true;try{await guardarEvaluacionLocal(db.current,e);evalRef.current=evalRef.current.map(x=>x.consulta_id===e.consulta_id?e:x);setEvaluaciones(evalRef.current);return true}catch{return rechazar("No se pudo guardar la evaluación local.")}finally{busy.current=false}}
 async function habilitarExamen(id:string){const e=evalRef.current.find(x=>String(x.consulta_id)===id);if(!permisos.alta||!e||estadoEvaluacion(e)!=="sin_habilitar")return false;return guardarExamen({...e,evaluacion_id:"EVAL-"+crypto.randomUUID(),codigo:"RNC-EVAL-XXXXXX",habilitada:true,estado_examen:"generada",maximos:intentosEvaluacion,simulacion_hasta:Date.now()+demoraSimulada()})}
 async function buscarExamen(dni:string){if(!db.current||busy.current||!permisos.alta)return false;busy.current=true;try{const rows=await buscarCrearAspirante(db.current,dni,intentosEvaluacion);evalRef.current=rows;setEvaluaciones(rows);return true}catch(e){return rechazar(e instanceof Error?e.message:"No se pudo crear el trámite ficticio.")}finally{busy.current=false}}
 const elegida=evaluaciones.find(e=>String(e.evaluacion_id)===p.evaluacion&&e.aprobado_final&&!e.matriculado_id)
 const prueba:AdaptadorPrueba={navegar,formulario,alta,evaluaciones:{datos:{registros:evaluaciones,intentos:intentosEvaluacion},habilitar:habilitarExamen,buscar:buscarExamen},clave:generarClave,continuarClave,claveInicial:r?.paso==="entrega"?"XXXXXXXX":undefined,reiniciar,abrirPago:()=>window.alert("MODO PRUEBA. Enlace de pago ficticio: no contiene cuentas bancarias ni permite realizar pagos."),listo:lista,aviso}
 return <PortalVista altaEvaluacion={elegida?altaEvaluacion(elegida):null} p={p} u={u} id={id} page={page} m={m} t={t} c={c} o={o} altaOperador={!!r} error={false} rows={rows} pending={pending} count={lista?pendientes.length:null} prueba={prueba}/>
}
