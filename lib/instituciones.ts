export const TABLA_INSTITUCIONES = "renacli_instituciones"
export const BUCKET_CONVENIOS = "renacli-convenios-instituciones"
export const BASE_INSTITUCIONES = "/administrador/empresas"
export const UUID_INSTITUCION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const ESTADOS_CONVENIO = { en_gestion: "En gestión", vigente: "Vigente", finalizado: "Finalizado" } as const
export type Institucion = {
 id: string; nombre: string; responsable: string; provincia: string; localidad: string
 whatsapp: string; correo: string; sitio: string; descripcion: string; observaciones: string
 descuento: number | null; estado: keyof typeof ESTADOS_CONVENIO; publicada: boolean
 logo_ruta: string | null; convenio_ruta: string | null; convenio_nombre: string | null
 actualizado_en: string
}
export function urlLogo(i: Pick<Institucion,"id"|"logo_ruta">) {
 if (i.logo_ruta === "original:enfriar") return "/identidad/enfriar-logo.jpg"
 if (i.logo_ruta === "original:academia-san-juan") return "/identidad/academia-san-juan-logo.webp"
 return i.logo_ruta ? "/instituciones/logo?id="+encodeURIComponent(i.id) : ""
}
export function sitioValido(v: string) {
 if (!v) return ""
 try {
  const url = new URL(/^https?:\/\//i.test(v) ? v : "https://"+v)
  return ["https:","http:"].includes(url.protocol) && url.hostname.includes(".") && !url.username && !url.password ? url.href : null
 } catch { return null }
}
export function normalizarWhatsApp(v: string) {
 if (!v) return ""
 if (!/^[+\d\s().-]+$/.test(v)) return null
 let n=v.replace(/\D/g,"")
 if(n.startsWith("00")) n=n.slice(2)
 if(n.startsWith("0")) n=n.slice(1)
 if(n.length===10) n="549"+n
 return /^[1-9]\d{9,14}$/.test(n)?n:null
}
export function textoPlanilla(i: Pick<Institucion,"nombre"|"responsable">, plantillaId?: string | null) {
 const saludo="Hola"+(i.responsable?" "+i.responsable:"")+", te contactamos desde RENACLI por "+i.nombre+"."
 return plantillaId ? saludo+"\n\nTe compartimos la planilla Excel de matriculación institucional en blanco para completar los datos de los interesados. Podés descargarla aquí:\nhttps://www.renacli.com.ar/instituciones/planilla?id="+encodeURIComponent(plantillaId)+"\n\nUna vez completada, coordinamos su devolución por el canal indicado. Muchas gracias." : saludo+" ¿Cómo estás?"
}
