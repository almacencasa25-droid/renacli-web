"use client"
import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react"
import { CONVENIOS_API as API, ESTADOS_CONVENIO_NUM, camposConvenio, type Campos, type Convenio, type InstitucionOpcion } from "@/lib/convenios-numerados"
const campo="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-3 text-base font-normal text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
const btn="rounded-lg px-4 py-3 font-bold transition-colors disabled:opacity-50"
const azul=btn+" bg-[#0c456f] text-white hover:bg-[#123553]"
const verde=btn+" bg-emerald-700 text-white hover:bg-emerald-800"
const claro=btn+" border border-slate-300 bg-white text-[#0c456f] hover:bg-blue-50"
const fmt=(s:string|null)=>s?(s.slice(0,10).split("-").reverse().join("/")):"—"
const estadoClase={reservado:"bg-amber-100 text-amber-900",vigente:"bg-emerald-100 text-emerald-800",anulado:"bg-red-100 text-red-800",finalizado:"bg-slate-200 text-slate-800"}

async function call(f:FormData){
 const res=await fetch(API,{method:"POST",body:f,credentials:"same-origin"})
 const data=await res.json().catch(()=>({error:"Respuesta no disponible"}))
 if(!res.ok)throw new Error(data.error||"No se pudo completar la operación")
 return data
}
function fd(action:string,id?:string){const f=new FormData();f.set("accion",action);if(id)f.set("id",id);return f}

function Firma({label,change}:{label:string;change:(s:string)=>void}){
 const canvas=useRef<HTMLCanvasElement>(null),pointer=useRef<number|null>(null)
 const [marked,setMarked]=useState(false)
 useEffect(()=>{
  const ctx=canvas.current?.getContext("2d")
  if(ctx){ctx.fillStyle="#fff";ctx.fillRect(0,0,720,240);ctx.strokeStyle="#123553";ctx.lineWidth=4;ctx.lineCap="round";ctx.lineJoin="round"}
 },[])
 const position=(e:ReactPointerEvent<HTMLCanvasElement>)=>{const r=e.currentTarget.getBoundingClientRect();return {x:(e.clientX-r.left)*720/r.width,y:(e.clientY-r.top)*240/r.height}}
 const down=(e:ReactPointerEvent<HTMLCanvasElement>)=>{
  if(pointer.current!==null)return
  e.preventDefault();const ctx=e.currentTarget.getContext("2d");if(!ctx)return
  const p=position(e);pointer.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);ctx.beginPath();ctx.moveTo(p.x,p.y)
 }
 const move=(e:ReactPointerEvent<HTMLCanvasElement>)=>{
  if(pointer.current!==e.pointerId)return
  e.preventDefault();const ctx=e.currentTarget.getContext("2d");if(!ctx)return
  const p=position(e);ctx.lineTo(p.x,p.y);ctx.stroke()
 }
 const up=(e:ReactPointerEvent<HTMLCanvasElement>)=>{
  if(pointer.current!==e.pointerId)return
  pointer.current=null;setMarked(true);change(e.currentTarget.toDataURL("image/png"))
 }
 const clear=()=>{const el=canvas.current,ctx=el?.getContext("2d");if(ctx){ctx.fillStyle="#fff";ctx.fillRect(0,0,720,240)}setMarked(false);change("")}
 return <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
  <div className="mb-2 flex items-center justify-between gap-2"><strong>{label}</strong><button type="button" className="rounded border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-blue-800" onClick={clear}>Borrar firma</button></div>
  <canvas ref={canvas} width={720} height={240} aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} className="block aspect-[3/1] w-full touch-none rounded-md border border-slate-400 bg-white"/>
  <p className="mt-1 text-sm text-slate-600">{marked?"Firma capturada. Revisá que se vea completa.":"Firmá con el dedo o el mouse."}</p>
 </div>
}
const defaultData=(fecha:string):Campos=>Object.fromEntries(camposConvenio.map(c=>[c.key,c.key==="fecha"?fecha:c.key==="renacli_representante"?"José Domingo Rivero":c.key==="descuento"?"15":""])) as Campos
function Terminos(){
 return <div className="space-y-3 text-sm leading-relaxed text-slate-700">
  <p><strong>01 Objeto del convenio.</strong> Promover la formación y la acreditación de técnicos en climatización y refrigeración, facilitando el acceso de los egresados de la institución al registro de RENACLI. La vinculación no exige exclusividad ni afecta otros convenios.</p>
  <p><strong>02 Condiciones económicas.</strong> Se aplicará el descuento más favorable, sin acumular beneficios. El alumno abona su matrícula. El descuento institucional no se aplica a renovaciones ordinarias, salvo acuerdo expreso.</p>
  <p><strong>03 Bonificación del representante.</strong> Podrá acordarse una bonificación de su matrícula personal, sujeta a requisitos de acreditación y a las condiciones específicas consignadas.</p>
  <p><strong>04 Beneficios institucionales y técnicos.</strong> RENACLI podrá difundir a la institución en su página web, con identidad, logo y datos autorizados. Los técnicos matriculados podrán acceder a su credencial digital, certificado verificable y herramientas disponibles de gestión de garantías y cálculo técnico.</p>
  <p><strong>05 Gestión de egresados.</strong> La institución facilitará la presentación de la documentación requerida. Se coordinará la recepción de solicitudes con una anticipación orientativa de 20 días respecto del acto de entrega. La emisión estará sujeta a requisitos, verificaciones y al pago correspondiente.</p>
  <p><strong>06 Desarrollo futuro.</strong> Las partes podrán coordinar iniciativas de colaboración y herramientas adicionales, sujetas a su desarrollo y disponibilidad.</p>
  <p><strong>07 Vigencia y aceptación.</strong> El convenio regirá desde la aceptación de ambas partes y se mantendrá mientras exista una vinculación activa, salvo que se acuerde otro plazo. Las condiciones podrán actualizarse de común acuerdo y cualquiera de las partes podrá solicitar la finalización por escrito.</p>
  <p>El uso de nombres, logos y datos institucionales requiere autorización. La matrícula RENACLI no reemplaza habilitaciones legales que pudieran resultar exigibles para actividades específicas.</p>
 </div>
}
function InstitucionSelect({instituciones,valor,change}:{instituciones:InstitucionOpcion[];valor:string;change:(v:string)=>void}){
 return <label className="block font-semibold">Vincular a institución registrada (opcional)<select className={campo} value={valor} onChange={e=>change(e.target.value)}><option value="">Sin vincular / nueva institución</option>{instituciones.map(i=><option key={i.id} value={i.id}>{i.nombre}</option>)}</select></label>
}
function Digital({registro,instituciones,fechaHoy,onDone,onCancel}:{registro:Convenio;instituciones:InstitucionOpcion[];fechaHoy:string;onDone:(v:Convenio)=>void;onCancel:()=>void}){
 const [datos,setDatos]=useState<Campos>(()=>defaultData(fechaHoy)),[inst,setInst]=useState(""),[revisar,setRevisar]=useState(false)
 const [firma1,setFirma1]=useState(""),[firma2,setFirma2]=useState(""),[acepto,setAcepto]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false)
 const change=(key:keyof Campos,value:string)=>setDatos(d=>({...d,[key]:value}))
 function select(v:string){
  setInst(v);const i=instituciones.find(x=>x.id===v)
  if(i)setDatos(d=>({...d,institucion:i.nombre,representante:i.responsable,localidad_provincia:[i.localidad,i.provincia].filter(Boolean).join(", "),telefono:i.whatsapp,correo:i.correo,descuento:String(i.descuento??15)}))
 }
 function edit(){setRevisar(false);setFirma1("");setFirma2("");setAcepto(false);setError("")}
 async function save(){
  if(busy||!firma1||!firma2||!acepto)return
  setBusy(true);setError("")
  try{
   const f=fd("firmar",registro.id)
   Object.entries(datos).forEach(([k,v])=>f.set(k,v))
   f.set("institucion_id",inst);f.set("firma_renacli",firma1);f.set("firma_institucion",firma2);f.set("confirmar","si")
   const r=await call(f);onDone(r.convenio)
  }catch(e){setError(e instanceof Error?e.message:"Error")}finally{setBusy(false)}
 }
 return <section className="space-y-4 rounded-xl border border-blue-200 bg-white p-4 sm:p-6">
  <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-bold text-[#123553]">Convenio digital</h2><div className="font-bold text-blue-800">{registro.numero}</div></div><button type="button" disabled={busy} className={claro} onClick={onCancel}>Volver</button></div>
  {!revisar?<form className="space-y-4" onSubmit={e=>{e.preventDefault();setRevisar(true);setError("");setTimeout(()=>document.getElementById("revision-convenio")?.scrollIntoView({behavior:"smooth"}),0)}}>
   <InstitucionSelect instituciones={instituciones} valor={inst} change={select}/>
   <div className="grid gap-4 sm:grid-cols-2">{camposConvenio.map(c=>{
    const tipo=c.key==="fecha"?"date":c.key==="correo"?"email":c.key==="descuento"?"number":c.key==="telefono"?"tel":"text"
    return <label key={c.key} className={"block font-semibold "+(c.key==="condiciones"?"sm:col-span-2":"")}>{c.label}{c.required?" *":""}
     {c.key==="condiciones"?<textarea className={campo} maxLength={c.max} rows={3} value={datos[c.key]} onChange={e=>change(c.key,e.target.value)}/>:<input className={campo} type={tipo} readOnly={c.key==="institucion"&&!!inst} required={c.required} maxLength={c.max} max={tipo==="date"?fechaHoy:tipo==="number"?100:undefined} min={tipo==="number"?0:undefined} step={tipo==="number"?0.01:undefined} value={datos[c.key]} onChange={e=>change(c.key,e.target.value)}/>}
    </label>
   })}</div>
   <button className={azul+" w-full"} type="submit">Revisar convenio y firmar</button>
  </form>:<div id="revision-convenio" className="space-y-4">
   <h3 className="text-lg font-bold text-[#123553]">Revisar datos antes de firmar</h3>
   <dl className="grid gap-3 rounded-lg bg-slate-100 p-4 sm:grid-cols-2">{camposConvenio.map(c=><div key={c.key} className="min-w-0"><dt className="text-xs font-bold text-slate-600">{c.label}</dt><dd className="whitespace-pre-wrap break-words">{c.key==="fecha"?fmt(datos[c.key]):datos[c.key]||"—"}{c.key==="descuento"?" %":""}</dd></div>)}</dl>
   <div className="rounded-lg border border-blue-200 p-4"><h4 className="mb-3 font-bold text-[#123553]">Condiciones del convenio</h4><Terminos/></div>
   <button className={claro} type="button" disabled={busy} onClick={edit}>Corregir datos (borra las firmas)</button>
   <fieldset disabled={busy} className={busy?"pointer-events-none space-y-4 opacity-70":"space-y-4"}><Firma label="Firma del representante RENACLI" change={setFirma1}/><Firma label="Firma del representante institucional" change={setFirma2}/></fieldset>
   <label className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3"><input type="checkbox" className="mt-1 size-5 shrink-0" checked={acepto} onChange={e=>setAcepto(e.target.checked)} disabled={busy}/>Confirmo que ambas partes revisaron el convenio y firmaron de conformidad.</label>
   {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
   <button type="button" className={verde+" w-full"} disabled={busy||!acepto||!firma1||!firma2} onClick={save}>{busy?"Guardando documento...":"Finalizar y guardar convenio"}</button>
  </div>}
 </section>
}

async function compactar(f:File):Promise<File>{
 if(f.type==="application/pdf"||f.name.toLowerCase().endsWith(".pdf"))return f
 if(!["image/jpeg","image/png","image/webp"].includes(f.type))throw new Error("Seleccioná fotos JPG, PNG o WebP, o un PDF")
 if(f.size<750000)return f
 const im=await createImageBitmap(f)
 try{
  const c=document.createElement("canvas"),k=Math.min(1,1600/im.width,2200/im.height)
  c.width=Math.max(1,Math.round(im.width*k));c.height=Math.max(1,Math.round(im.height*k))
  const ctx=c.getContext("2d");if(!ctx)throw new Error("No se pudo preparar la foto")
  ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height)
  const b=await new Promise<Blob|null>(res=>c.toBlob(res,"image/jpeg",.78))
  if(!b)throw new Error("No se pudo preparar la foto")
  return new File([b],f.name.replace(/\.[^.]+$/,"")+".jpg",{type:"image/jpeg"})
 }finally{im.close()}
}
function Papel({registro,instituciones,fechaHoy,onDone,onCancel}:{registro:Convenio;instituciones:InstitucionOpcion[];fechaHoy:string;onDone:(v:Convenio)=>void;onCancel:()=>void}){
 const [inst,setInst]=useState(""),[nombre,setNombre]=useState(""),[representante,setRepresentante]=useState("")
 const [error,setError]=useState(""),[busy,setBusy]=useState(false)
 async function save(ev:FormEvent<HTMLFormElement>){
  ev.preventDefault();if(busy)return;setBusy(true);setError("")
  const f=new FormData(ev.currentTarget)
  try{
   const files=f.getAll("archivo").filter((i):i is File=>i instanceof File&&i.size>0)
   if(!files.length||files.length>4)throw new Error("Adjuntá un PDF o hasta 4 fotos")
   if(files.length>1&&files.some(f=>f.type==="application/pdf"||f.name.toLowerCase().endsWith(".pdf")))throw new Error("Adjuntá un solo PDF o varias fotos, no ambos")
   const preparados=await Promise.all(files.map(compactar));if(preparados.reduce((n,f)=>n+f.size,0)>3200000)throw new Error("El tamaño total supera 3,2 MB. Reducí el PDF o las fotos.")
   f.delete("archivo");preparados.forEach(a=>f.append("archivo",a));f.set("accion","adjuntar");f.set("id",registro.id);f.set("institucion_id",inst)
   const r=await call(f);onDone(r.convenio)
  }catch(e){setError(e instanceof Error?e.message:"No se pudo guardar")}finally{setBusy(false)}
 }
 return <form className="space-y-4 rounded-xl border border-blue-200 bg-white p-4 sm:p-6" onSubmit={save}>
  <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-bold text-[#123553]">Registrar convenio impreso</h2><strong className="text-blue-800">{registro.numero}</strong></div><button type="button" disabled={busy} className={claro} onClick={onCancel}>Volver</button></div>
  <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">Verificá que el documento esté firmado por ambas partes y que figure este mismo número en todas las páginas.</p>
  <InstitucionSelect instituciones={instituciones} valor={inst} change={v=>{setInst(v);const i=instituciones.find(x=>x.id===v);if(i){setNombre(i.nombre);setRepresentante(i.responsable)}}}/>
  <label className="block font-semibold">Institución *<input className={campo} name="institucion" required maxLength={200} value={nombre} readOnly={!!inst} onChange={e=>setNombre(e.target.value)}/></label>
  <label className="block font-semibold">Representante *<input className={campo} name="representante" required maxLength={200} value={representante} onChange={e=>setRepresentante(e.target.value)}/></label>
  <label className="block font-semibold">Fecha de firma *<input className={campo} name="fecha" type="date" required max={fechaHoy} defaultValue={fechaHoy}/></label>
  <label className="block font-semibold">Documento firmado *<input className={campo} type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" name="archivo" required/><span className="block text-sm font-normal text-slate-600">Un PDF o hasta 4 fotos, en el orden de las páginas. Las fotos se optimizan antes de enviar.</span></label>
  <label className="block font-semibold">Observaciones internas<textarea className={campo} name="observaciones" rows={3} maxLength={1500}/></label>
  <label className="flex items-start gap-3 bg-emerald-50 rounded-lg p-3"><input className="mt-1 size-5 shrink-0" type="checkbox" name="confirmar" value="si" required/>Confirmo que el número coincide y que adjunto el documento firmado completo.</label>
  {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
  <button className={verde+" w-full"} disabled={busy}>{busy?"Guardando...":"Registrar y guardar convenio firmado"}</button>
 </form>
}
export default function ConveniosApp({inicial,instituciones,fechaHoy,errorInicial,errorInstituciones}:{inicial:Convenio[];instituciones:InstitucionOpcion[];fechaHoy:string;errorInicial:boolean;errorInstituciones:boolean}){
 const [registros,setRegistros]=useState(inicial),[modo,setModo]=useState<""|"imprimir"|"registrar">(""),[selected,setSelected]=useState<Convenio|null>(null),[cantidad,setCantidad]=useState("1")
 const [lote,setLote]=useState<Convenio[]>([]),[busqueda,setBusqueda]=useState(""),[filtro,setFiltro]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(errorInicial?"No fue posible consultar el registro.":"")
 const [done,setDone]=useState<Convenio|null>(null),[cierre,setCierre]=useState<{row:Convenio;estado:"anulado"|"finalizado"}|null>(null),[motivo,setMotivo]=useState("")
 const upd=(n:Convenio[])=>setRegistros(prev=>[...n,...prev.filter(p=>!n.some(x=>x.id===p.id))])
 const jump=()=>setTimeout(()=>document.getElementById("panel-convenio")?.scrollIntoView({behavior:"smooth",block:"start"}),0)
 function open(r:Convenio){setSelected(r);setDone(null);setModo("");setError("");jump()}
 async function reservar(modalidad:"digital"|"papel"){
  if(busy)return;setBusy(true);setError("");setDone(null);setLote([])
  try{const f=fd("reservar");f.set("modalidad",modalidad);f.set("cantidad",modalidad==="papel"?cantidad:"1");const res=await call(f);upd(res.convenios)
   if(modalidad==="digital")open(res.convenios[0]);else{setLote(res.convenios);setModo("imprimir");jump()}
  }catch(e){setError(e instanceof Error?e.message:"No se pudo reservar")}finally{setBusy(false)}
 }
 function complete(r:Convenio){upd([r]);setSelected(null);setModo("");setDone(r);setError("");jump()}
 async function buscar(q=busqueda){
  if(busy)return;setBusy(true);setError("")
  try{const r=await fetch(API+(q?"?q="+encodeURIComponent(q):""),{cache:"no-store"});const j=await r.json();if(!r.ok)throw new Error(j.error);setRegistros(j.convenios)}catch(e){setError(e instanceof Error?e.message:"Error de búsqueda")}finally{setBusy(false)}
 }
 async function share(r:Convenio){
  if(busy)return;setBusy(true);setError("")
  try{
   const res=await fetch(API+"?id="+r.id);if(!res.ok)throw new Error("No se pudo obtener el PDF")
   const file=new File([await res.blob()],r.numero+".pdf",{type:"application/pdf"})
   if(navigator.canShare?.({files:[file]})&&navigator.share){try{await navigator.share({files:[file],title:r.numero});return}catch(e){if(e instanceof Error&&e.name==="AbortError")return}}
   const url=URL.createObjectURL(file),a=document.createElement("a");a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
  }catch(e){setError(e instanceof Error?e.message:"No se pudo compartir")}finally{setBusy(false)}
 }
 async function cerrar(){
  if(!cierre||!motivo.trim()||busy)return;setBusy(true);setError("")
  try{const f=fd("cerrar",cierre.row.id);f.set("estado",cierre.estado);f.set("motivo",motivo);const r=await call(f);upd([r.convenio]);if(done?.id===r.convenio.id)setDone(r.convenio);setCierre(null);setMotivo("")}catch(e){setError(e instanceof Error?e.message:"Error")}finally{setBusy(false)}
 }
 const rows=registros.filter(r=>(!filtro||r.estado===filtro)&&(modo!=="registrar"||(r.estado==="reservado"&&r.modalidad==="papel")))
 return <main className="min-h-screen bg-slate-100 p-3 text-slate-900 sm:p-6"><div className="mx-auto max-w-5xl space-y-4">
  <header className="rounded-xl bg-[#0c456f] p-5 text-white"><a href="/administrador/empresas" className="mb-3 inline-block text-sm font-bold text-white underline">← Empresas e instituciones</a><h1 className="text-2xl font-bold">Convenios institucionales</h1><p className="mt-1 text-sm text-blue-50">Registro privado de RENACLI</p></header>
  {errorInstituciones&&<p className="rounded bg-amber-50 p-3 text-amber-900">No se pudieron consultar las instituciones existentes; podés cargar los datos manualmente.</p>}
  {error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
  <div className="grid gap-3 sm:grid-cols-3">
   <button disabled={busy} className={verde+" text-left"} onClick={()=>reservar("digital")}><span className="block text-lg">Nuevo convenio digital</span><span className="mt-1 block text-sm font-normal">Completar y firmar desde el teléfono.</span></button>
   <button disabled={busy} className={azul+" text-left"} onClick={()=>{setSelected(null);setDone(null);setModo("imprimir");setLote([]);jump()}}><span className="block text-lg">Generar convenio impreso</span><span className="mt-1 block text-sm font-normal">Reservar formularios numerados.</span></button>
   <button disabled={busy} className={claro+" text-left bg-blue-50"} onClick={()=>{setSelected(null);setDone(null);setModo("registrar");setFiltro("");setBusqueda("");buscar("");jump()}}><span className="block text-lg">Registrar convenio firmado</span><span className="mt-1 block text-sm font-normal">Buscar número y adjuntar el original.</span></button>
  </div>
  <div id="panel-convenio" className="scroll-mt-24 space-y-4">
   {selected&&(selected.modalidad==="digital"?<Digital key={selected.id} registro={selected} instituciones={instituciones} fechaHoy={fechaHoy} onDone={complete} onCancel={()=>setSelected(null)}/>:<Papel key={selected.id} registro={selected} instituciones={instituciones} fechaHoy={fechaHoy} onDone={complete} onCancel={()=>setSelected(null)}/>)}
   {modo==="imprimir"&&<section className="space-y-3 rounded-xl border border-blue-200 bg-white p-4"><h2 className="text-lg font-bold text-[#123553]">Generar formularios para imprimir</h2><p className="text-sm text-slate-700">Cada número queda reservado. Completá el descuento acordado en papel. Imprimí dos ejemplares de cada convenio: uno para RENACLI y otro para la institución.</p><div className="flex flex-wrap items-end gap-3"><label className="block font-semibold">Cantidad<select className={campo} value={cantidad} onChange={e=>setCantidad(e.target.value)}>{Array.from({length:10},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label><button className={azul} disabled={busy} onClick={()=>reservar("papel")}>{busy?"Generando...":"Reservar números"}</button><button className={claro} onClick={()=>setModo("")}>Cerrar</button></div>
   {lote.length>0&&<div className="space-y-2 rounded-lg bg-emerald-50 p-3"><p className="font-bold text-emerald-900">Formularios reservados</p>{lote.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-2"><span className="font-bold">{r.numero}</span><a className="font-bold text-blue-800 underline" href={API+"?id="+r.id}>Descargar PDF</a></div>)}{lote.length>1&&<a className={verde+" inline-block"} href={API+"?lote="+lote.map(r=>r.id).join(",")}>Descargar lote completo</a>}</div>}</section>}
   {modo==="registrar"&&<div className="rounded-xl border border-blue-200 bg-blue-50 p-4"><p className="font-bold text-[#123553]">Elegí el número de formulario impreso pendiente que figura en el convenio.</p><p className="text-sm text-slate-700">Podés filtrarlo por número en el registro de abajo.</p><button className="mt-2 text-sm font-bold text-blue-800 underline" onClick={()=>setModo("")}>Ver todos los convenios</button></div>}
   {done&&<section className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-5"><h2 className="text-xl font-bold text-emerald-900">Convenio guardado</h2><p className="font-bold">{done.numero} · {done.institucion}</p><div className="flex flex-wrap gap-2"><a className={azul} href={API+"?id="+done.id}>Descargar PDF</a><button className={verde} disabled={busy} onClick={()=>share(done)}>Compartir PDF</button></div><p className="text-sm text-emerald-900">El documento queda protegido. La publicación de una institución se administra por separado.</p></section>}
  </div>
  <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
   <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold text-[#123553]">Registro de convenios</h2><button className="text-sm font-bold text-blue-800 underline" disabled={busy} onClick={()=>buscar()}>Actualizar</button></div>
   <form className="grid gap-2 sm:grid-cols-[1fr_auto_auto]" onSubmit={e=>{e.preventDefault();buscar()}}><input className={campo} aria-label="Buscar por número o institución" placeholder="Número o institución" value={busqueda} onChange={e=>setBusqueda(e.target.value)}/><select className={campo} aria-label="Estado" value={filtro} onChange={e=>setFiltro(e.target.value)}><option value="">Todos los estados</option>{Object.entries(ESTADOS_CONVENIO_NUM).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><button className={azul} disabled={busy}>Buscar</button></form>
   {!rows.length&&<p className="rounded-lg bg-slate-50 p-4 text-slate-600">No hay convenios para mostrar.</p>}
   {rows.map(r=><article key={r.id} className="space-y-2 rounded-lg border border-slate-200 p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-bold text-[#123553]">{r.numero}</h3><p>{r.institucion||"Institución pendiente de completar"}</p><p className="text-sm text-slate-600">{r.modalidad==="digital"?"Digital":"Impreso"} · Reservado {fmt(r.creado_en)}{r.fecha_firma?" · Firmado "+fmt(r.fecha_firma):""}</p>{r.motivo_cierre&&<p className="text-sm text-slate-600">Motivo: {r.motivo_cierre}</p>}</div><span className={"rounded-full px-3 py-1 text-sm font-bold "+estadoClase[r.estado]}>{ESTADOS_CONVENIO_NUM[r.estado]}</span></div><div className="flex flex-wrap gap-2">
    {r.estado==="reservado"&&<button className={verde} disabled={busy} onClick={()=>open(r)}>{r.modalidad==="digital"?"Completar y firmar":"Registrar firmado"}</button>}
    {r.estado==="reservado"&&r.modalidad==="papel"&&<a className={claro} href={API+"?id="+r.id}>Imprimir PDF</a>}
    {r.archivo_ruta&&<><a className={claro} href={API+"?id="+r.id}>Descargar PDF</a><button className={claro} disabled={busy} onClick={()=>share(r)}>Compartir PDF</button></>}
    {r.estado==="vigente"&&<button className={claro} disabled={busy} onClick={()=>{setCierre({row:r,estado:"finalizado"});setMotivo("")}}>Finalizar vigencia</button>}
    {["reservado","vigente"].includes(r.estado)&&<button className={btn+" border border-red-200 bg-red-50 text-red-800"} disabled={busy} onClick={()=>{setCierre({row:r,estado:"anulado"});setMotivo("")}}>Anular</button>}
   </div></article>)}
   <p className="text-xs text-slate-600">Se muestran hasta 500 registros por búsqueda. Los números anulados nunca se reutilizan.</p>
  </section>
  {cierre&&<div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"><div className="w-full max-w-md space-y-3 rounded-xl bg-white p-5"><h2 className="text-xl font-bold">{cierre.estado==="anulado"?"Anular":"Finalizar vigencia"} {cierre.row.numero}</h2><p>El número y los documentos existentes se conservarán. Esta acción no se puede revertir.</p><label className="block font-semibold">Motivo<textarea className={campo} value={motivo} onChange={e=>setMotivo(e.target.value)} maxLength={500} rows={3}/></label><div className="flex flex-wrap gap-2"><button className={claro} disabled={busy} onClick={()=>setCierre(null)}>Cancelar</button><button className={btn+" bg-red-700 text-white"} disabled={busy||!motivo.trim()} onClick={cerrar}>Confirmar</button></div></div></div>}
 </div></main>
}
