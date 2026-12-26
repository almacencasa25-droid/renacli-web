import { authEconomia, dbEconomia, hoy } from "../../economia"
import { CONVENIOS_TABLA, type Convenio, type InstitucionOpcion } from "@/lib/convenios-numerados"
import ConveniosApp from "./convenios-app"
export const dynamic="force-dynamic"
export const metadata={title:"Convenios institucionales | RENACLI",robots:{index:false,follow:false}}
export default async function Page(){
 await authEconomia()
 const db=dbEconomia()
 const [r,i]=await Promise.all([
  db.from(CONVENIOS_TABLA).select("id,numero,modalidad,estado,institucion,institucion_id,fecha_firma,creado_en,firmado_en,cerrado_en,motivo_cierre,archivo_ruta").order("creado_en",{ascending:false}).order("folio",{ascending:false}).limit(500),
  db.from("renacli_instituciones").select("id,nombre,responsable,provincia,localidad,whatsapp,correo,descuento").order("nombre").limit(1000)
 ])
 return <ConveniosApp inicial={(r.data||[]) as Convenio[]} instituciones={(i.data||[]) as InstitucionOpcion[]} fechaHoy={hoy()} errorInicial={!!r.error} errorInstituciones={!!i.error}/>
}
