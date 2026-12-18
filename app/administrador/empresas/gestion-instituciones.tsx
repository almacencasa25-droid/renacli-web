import { campo, boton } from "../economia"
import { BASE_INSTITUCIONES as BASE, ESTADOS_CONVENIO, type Institucion, urlLogo, textoPlanilla } from "@/lib/instituciones"

const REGISTRO=BASE+"/registro"
const mensajes:Record<string,string>={
 guardado:"Institución guardada correctamente.",
 datos:"Revisá los datos ingresados, el teléfono, el correo y el porcentaje.",
 archivo:"Seleccioná un logo JPG, PNG o WebP de hasta 1 MB o un convenio PDF de hasta 2 MB.",
 duplicado:"Ya existe una institución con ese nombre.",
 conflicto:"La institución fue modificada en otra sesión. Revisá los datos antes de guardar nuevamente.",
 publicacion:"Para publicar una institución, su convenio debe estar marcado como vigente.",
 error:"No se pudo guardar la institución. Reintentá."
}
const provincias=["Buenos Aires","Ciudad Autónoma de Buenos Aires","Catamarca","Chaco","Chubut","Córdoba","Corrientes","Entre Ríos","Formosa","Jujuy","La Pampa","La Rioja","Mendoza","Misiones","Neuquén","Río Negro","Salta","San Juan","San Luis","Santa Cruz","Santa Fe","Santiago del Estero","Tierra del Fuego","Tucumán"]
const linkAzul="inline-flex items-center justify-center rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-800 hover:bg-blue-100"
const linkVerde="inline-flex items-center justify-center rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-800"
const normal=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
export function GestionInstituciones({instituciones,buscar,editar,nueva,resultado,plantillaId,error}:{instituciones:Institucion[];buscar:string;editar?:string;nueva?:string;resultado?:string;plantillaId?:string|null;error:boolean}){
 const seleccion=instituciones.find(i=>i.id===editar)
 const filas=instituciones.filter(i=>!buscar||normal([i.nombre,i.responsable,i.provincia,i.localidad,i.whatsapp,i.correo].join(" ")).includes(normal(buscar)))
 const formulario=nueva==="1"||!!seleccion
 const mensaje=resultado?mensajes[resultado]:""
 return <section id="gestion-instituciones" className="scroll-mt-24 rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-5">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><h2 className="text-xl font-bold text-[#1b3a6b]">Gestión de instituciones y convenios</h2><p className="mt-1 text-sm text-slate-600">Registrá las academias, encontrá sus contactos y compartí la planilla institucional.</p></div>
   {!error&&<a href={BASE+"?nueva=1#gestion-instituciones"} className={boton}>+ Nueva institución</a>}
  </div>
  {mensaje&&<p role="status" className={"mt-4 rounded-lg border p-3 "+(resultado==="guardado"?"bg-emerald-50 text-emerald-800":"bg-red-50 text-red-800")}>{mensaje}</p>}
  {error&&<p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-800">No se pudo consultar el registro de instituciones. Las planillas siguen disponibles abajo.</p>}
  {!error&&formulario&&<form action={REGISTRO} method="post" encType="multipart/form-data" className="mt-5 space-y-4 rounded-xl border border-blue-200 bg-slate-50 p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-bold text-[#1b3a6b]">{seleccion?"Editar institución":"Nueva institución"}</h3><a href={BASE+"#gestion-instituciones"} className="text-sm font-bold text-blue-800 underline">Cancelar</a></div>
   <input type="hidden" name="id" value={seleccion?.id||""}/><input type="hidden" name="version" value={seleccion?.actualizado_en||""}/>
   <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    <label className="font-semibold">Nombre de la institución *<input className={campo} name="nombre" required maxLength={200} defaultValue={seleccion?.nombre}/></label>
    <label className="font-semibold">Responsable / contacto<input className={campo} name="responsable" maxLength={200} defaultValue={seleccion?.responsable}/></label>
    <label className="font-semibold">WhatsApp<input className={campo} type="tel" name="whatsapp" maxLength={30} placeholder="+54 9 11..." defaultValue={seleccion?.whatsapp}/></label>
    <label className="font-semibold">Correo electrónico<input className={campo} type="email" name="correo" maxLength={254} defaultValue={seleccion?.correo}/></label>
    <label className="font-semibold">Provincia<input className={campo} name="provincia" list="provincias-renacli-instituciones" maxLength={100} defaultValue={seleccion?.provincia}/><datalist id="provincias-renacli-instituciones">{provincias.map(p=><option key={p} value={p}/>)}</datalist></label>
    <label className="font-semibold">Localidad<input className={campo} name="localidad" maxLength={100} defaultValue={seleccion?.localidad}/></label>
    <label className="font-semibold">Sitio web<input className={campo} name="sitio" maxLength={500} placeholder="www.academia.com.ar" defaultValue={seleccion?.sitio}/></label>
    <label className="font-semibold">Descuento acordado (%)<input className={campo} name="descuento" type="number" min={0} max={100} step="0.01" defaultValue={seleccion?.descuento??""}/><span className="block text-xs font-normal text-slate-600">Referencia del convenio; no modifica los cobros automáticamente.</span></label>
    <label className="font-semibold">Estado del convenio<select className={campo} name="estado" defaultValue={seleccion?.estado||"en_gestion"}>{Object.entries(ESTADOS_CONVENIO).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <label className="font-semibold sm:col-span-2 lg:col-span-3">Descripción pública<textarea name="descripcion" className={campo} rows={3} maxLength={1500} defaultValue={seleccion?.descripcion} placeholder="Actividad de la academia y colaboración con RENACLI"/></label>
    <label className="font-semibold sm:col-span-2 lg:col-span-3">Observaciones internas<textarea name="observaciones" className={campo} rows={2} maxLength={3000} defaultValue={seleccion?.observaciones}/></label>
    <label className="font-semibold">Logo (JPG, PNG, WebP hasta 1 MB)<input className={campo} name="logo" type="file" accept="image/jpeg,image/png,image/webp"/>{seleccion?.logo_ruta&&<span className="mt-1 block text-sm font-normal text-slate-600">Logo actual guardado. Solo seleccioná un archivo si lo querés reemplazar.</span>}</label>
    <label className="font-semibold">Convenio firmado (PDF hasta 2 MB)<input className={campo} name="convenio" type="file" accept="application/pdf,.pdf"/>{seleccion?.convenio_ruta&&<span className="mt-1 block text-sm font-normal text-slate-600">Convenio actual: {seleccion.convenio_nombre||"PDF guardado"}</span>}</label>
   </div>
   <label className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3"><input className="mt-1 size-5 shrink-0" type="checkbox" name="publicada" defaultChecked={seleccion?.publicada||false}/><span><strong>Publicar en Convenios y alianzas institucionales</strong><span className="block text-sm text-slate-700">Solo se muestra una institución vigente. Nombre, logo, descripción, sitio y localidad/provincia pueden aparecer en la web. Responsable, WhatsApp, correo, descuento, convenio y observaciones son privados.</span></span></label>
   <button type="submit" className={boton}>Guardar institución</button>
  </form>}
  <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
   <form action={BASE+"#gestion-instituciones"} className="flex min-w-0 flex-1 flex-wrap items-end gap-2"><label className="min-w-[220px] flex-1 font-semibold">Buscar institución<input name="buscar" defaultValue={buscar} className={campo} placeholder="Nombre, responsable, provincia, localidad o contacto"/></label><button className={boton}>Buscar</button><a href={BASE+"#gestion-instituciones"} className="p-2 text-sm font-bold text-blue-800 underline">Ver todas</a></form>
   <span className="text-sm text-slate-600">{filas.length} {filas.length===1?"institución":"instituciones"}</span>
  </div>
  {!plantillaId&&<p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Para habilitar «Enviar Excel», <a className="font-bold underline" href="#planilla-institucional">cargá primero la plantilla en blanco</a> en el sector de planillas de abajo.</p>}
  <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
   <table className="w-full min-w-[1040px] text-left text-sm"><thead className="bg-slate-100 text-xs uppercase text-slate-700"><tr>{["Institución","Responsable y contacto","Ubicación","Convenio / publicación","Acciones"].map(h=><th key={h} className="border-b p-3">{h}</th>)}</tr></thead>
    <tbody>{!filas.length?<tr><td colSpan={5} className="p-5 text-slate-600">No hay instituciones para mostrar.</td></tr>:filas.map(i=>{
     const logo=urlLogo(i)
     const mensaje=textoPlanilla(i,plantillaId)
     const wa=i.whatsapp?"https://wa.me/"+i.whatsapp+"?text="+encodeURIComponent(mensaje):""
     const mail=i.correo?"mailto:"+encodeURIComponent(i.correo).replace("%40","@")+"?subject="+encodeURIComponent(plantillaId?"Planilla institucional RENACLI":"Contacto RENACLI")+"&body="+encodeURIComponent(mensaje):""
     return <tr key={i.id} className="border-b border-slate-200 align-top last:border-0">
      <td className="p-3 min-w-[210px]"><div className="flex items-center gap-3">{logo&&<img src={logo} alt="" className="h-12 w-24 shrink-0 rounded border bg-white object-contain p-1"/>}<div><strong>{i.nombre}</strong>{i.sitio&&<a href={i.sitio} target="_blank" rel="noopener noreferrer" className="block text-xs font-semibold text-blue-800 underline">Sitio web</a>}</div></div></td>
      <td className="p-3"><strong>{i.responsable||"Sin responsable"}</strong><div>{i.whatsapp?"+"+i.whatsapp:"Sin WhatsApp"}</div>{i.correo&&<p className="break-all">{i.correo}</p>}</td>
      <td className="p-3">{[i.localidad,i.provincia].filter(Boolean).join(", ")||"Sin informar"}</td>
      <td className="p-3"><span className={"inline-block rounded-full px-2.5 py-1 text-xs font-bold "+(i.estado==="vigente"?"bg-emerald-100 text-emerald-800":i.estado==="en_gestion"?"bg-amber-100 text-amber-800":"bg-slate-200 text-slate-800")}>{ESTADOS_CONVENIO[i.estado]}</span><p className="mt-1 text-xs font-semibold">{i.publicada&&i.estado==="vigente"?"Visible en web":"No publicado"}</p>{i.descuento!==null&&<p className="mt-1 text-xs">Descuento: {i.descuento}%</p>}</td>
      <td className="p-3"><div className="flex max-w-[460px] flex-wrap gap-2"><a className={linkAzul} href={BASE+"?editar="+i.id+"#gestion-instituciones"}>Editar</a>{wa&&<a className={linkVerde} href={wa} target="_blank" rel="noopener noreferrer">{plantillaId?"Enviar Excel por WhatsApp":"WhatsApp"}</a>}{mail&&<a className={linkAzul} href={mail}>{plantillaId?"Enviar Excel por correo":"Correo"}</a>}{i.convenio_ruta&&<a className={linkAzul} href={REGISTRO+"?id="+i.id}>Convenio PDF</a>}<a className={linkAzul} href={BASE+"?institucion="+i.id+"#cargar-planilla"}>Cargar recibido</a><a className={linkAzul} href={BASE+"?q="+encodeURIComponent(i.nombre)+"&institucionFiltro="+i.id+"#planillas-recibidas"}>Ver planillas</a></div></td>
     </tr>
    })}</tbody>
   </table>
  </div>
 </section>
}
