export const CONVENIOS_TABLA = "renacli_convenios_numerados"
export const CONVENIOS_BUCKET = "renacli-convenios-numerados"
export const CONVENIOS_BASE = "/administrador/empresas/convenios"
export const CONVENIOS_API = CONVENIOS_BASE + "/api"
export const UUID_CONVENIO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const ESTADOS_CONVENIO_NUM = {reservado:"Pendiente de firma",vigente:"Vigente",finalizado:"Finalizado",anulado:"Anulado"} as const
export type EstadoConvenio = keyof typeof ESTADOS_CONVENIO_NUM
export type Convenio = {
 id:string; numero:string; modalidad:"papel"|"digital"; estado:EstadoConvenio; institucion:string; institucion_id:string|null;
 fecha_firma:string|null; creado_en:string; firmado_en:string|null; cerrado_en:string|null; motivo_cierre:string|null;
 archivo_ruta:string|null
}
export type InstitucionOpcion={id:string;nombre:string;responsable:string;provincia:string;localidad:string;whatsapp:string;correo:string;descuento:number|null}
export const camposConvenio=[
 {key:"institucion",label:"Nombre o razón social",max:100,required:true},
 {key:"cuit",label:"CUIT (si corresponde)",max:15,required:false},
 {key:"representante",label:"Representante y cargo de la institución",max:100,required:true},
 {key:"dni",label:"DNI del representante",max:14,required:true},
 {key:"domicilio",label:"Domicilio de la institución",max:100,required:true},
 {key:"localidad_provincia",label:"Localidad y provincia",max:55,required:true},
 {key:"telefono",label:"Teléfono / WhatsApp",max:30,required:false},
 {key:"correo",label:"Correo electrónico",max:100,required:false},
 {key:"renacli_representante",label:"Representante autorizado de RENACLI",max:100,required:true},
 {key:"descuento",label:"Descuento acordado (%)",max:6,required:true},
 {key:"bonificacion",label:"Bonificación del representante (indicar si no corresponde)",max:110,required:true},
 {key:"condiciones",label:"Condiciones particulares",max:350,required:false},
 {key:"lugar",label:"Lugar de formalización",max:80,required:true},
 {key:"fecha",label:"Fecha de formalización",max:10,required:true},
 {key:"firma_renacli_aclaracion",label:"Aclaración y DNI (RENACLI)",max:80,required:true},
 {key:"firma_institucion_aclaracion",label:"Aclaración, DNI y cargo (institución)",max:80,required:true},
] as const
export type Campos = Record<typeof camposConvenio[number]["key"],string>
