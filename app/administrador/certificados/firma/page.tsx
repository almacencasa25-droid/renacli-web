import {authEconomia,dbEconomia} from "../../economia"
import {redirect} from "next/navigation"
import {PDFDocument} from "pdf-lib"
import {obtenerFirmaInstitucional} from "@/lib/certificado-acreditacion"
import Lienzo from "./lienzo"
export const dynamic="force-dynamic"
export const metadata={title:"Firma institucional RENACLI",robots:{index:false,follow:false}}
const BASE="/administrador/certificados/firma"
async function guardar(f:FormData){
 "use server"
 await authEconomia()
 let resultado="error"
 try{
  const actual=await obtenerFirmaInstitucional()
  const nombre=String(f.get("nombre")||"").trim(),cargo=String(f.get("cargo")||"").trim()
  if(nombre.length<3||nombre.length>100||cargo.length<3||cargo.length>100||/[\r\n]/.test(nombre+cargo))throw Error("Datos inválidos")
  const entrada=String(f.get("firma")||"")
  const activa=f.get("activa")==="on"
  let png=actual.nombre===nombre&&actual.cargo===cargo?actual.firma_png_base64:null
  if(f.get("retirar")==="on"){png=null}
  else if(entrada){
   if(!entrada.startsWith("data:image/png;base64,")||entrada.length>700022||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(entrada))throw Error("Imagen inválida")
   png=entrada.slice(22)
   const bytes=Buffer.from(png,"base64")
   if(bytes.length<64||bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a"||bytes.readUInt32BE(16)>1000||bytes.readUInt32BE(20)>500)throw Error("PNG inválido")
   const pdf=await PDFDocument.create();await pdf.embedPng(bytes)
  }
  if(activa&&(!png||f.get("autoriza")!=="on")){resultado="autoriza"}
  else{
   const {data,error}=await dbEconomia().from("renacli_firma_institucional").update({nombre,cargo,firma_png_base64:png,activa,revision:actual.revision+1,actualizado_en:new Date().toISOString()}).eq("id",1).eq("revision",actual.revision).select("id").maybeSingle()
   if(!error&&data)resultado="ok"
  }
 }catch{}
 redirect(BASE+"?resultado="+resultado)
}
export default async function Page({searchParams}:{searchParams:Promise<{resultado?:string}>}){
 await authEconomia()
 const actual=await obtenerFirmaInstitucional(),{resultado}=await searchParams
 return <main className="min-h-screen bg-slate-100 p-4 sm:p-6"><section className="mx-auto max-w-3xl space-y-4"><a href="/administrador/certificados" className="font-bold text-blue-800 underline">Volver a certificados</a><header className="rounded-xl bg-[#173b65] p-5 text-white"><h1 className="text-2xl font-bold">Firma institucional</h1><p>Responsable de los certificados de acreditación RENACLI.</p></header>
 {resultado&&<p role="status" className="rounded-lg bg-white p-3">{resultado==="ok"?"Configuración guardada. Se aplicará a las próximas descargas.":resultado==="autoriza"?"Para activar la firma se requiere la imagen auténtica y la autorización expresa de su titular.":"No se pudo guardar. Revisá los datos, la imagen y volvé a intentar."}</p>}
 <form action={guardar} className="space-y-5 rounded-xl bg-white p-5">
 <label className="block font-bold">Nombre y apellido<input name="nombre" required maxLength={100} defaultValue={actual.nombre} className="mt-1 block w-full rounded-lg border bg-slate-100 p-3"/></label>
 <label className="block font-bold">Cargo<input name="cargo" required maxLength={100} defaultValue={actual.cargo} className="mt-1 block w-full rounded-lg border bg-slate-100 p-3"/></label>
 <section className="rounded-lg border bg-slate-50 p-4 text-center"><p className="font-bold">Vista previa de la configuración guardada</p>{actual.activa&&actual.firma_png_base64?<img src={"data:image/png;base64,"+actual.firma_png_base64} alt="Firma institucional autorizada" className="mx-auto h-24 max-w-full object-contain"/>:<p className="my-5 text-slate-600">Sin firma manuscrita activa</p>}<hr/><strong>{actual.nombre}</strong><p>{actual.cargo}</p><strong>RENACLI</strong></section>
 <Lienzo/>
 <label className="flex items-center gap-2"><input type="checkbox" name="retirar"/> Retirar la imagen guardada (desactivar firma)</label>
 <label className="flex items-center gap-2"><input type="checkbox" name="activa" defaultChecked={actual.activa}/> Incorporar firma manuscrita en los certificados</label>
 <label className="flex items-start gap-2"><input type="checkbox" name="autoriza" className="mt-1"/> Confirmo que el titular autorizó el uso de esta firma institucional en las versiones actuales de los certificados de RENACLI.</label>
 <p className="text-sm text-slate-600">La firma se almacena con acceso restringido. Si cambia el titular o cargo, la imagen anterior no se reutiliza. Los PDF originales y las huellas de versiones anteriores se conservan.</p>
 <button className="rounded-lg bg-[#173b65] px-5 py-3 font-bold text-white">Guardar configuración</button>
 </form></section></main>
}
