import { createClient } from "@supabase/supabase-js"
import { createHash, createHmac, timingSafeEqual } from "node:crypto"
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib"
import QRCode from "qrcode"
import { NextRequest } from "next/server"

export const TABLE = "garantias_instalacion"
export const COOKIE = "renacli_garantias_session"
export const SITE = "https://www.renacli.com.ar"
export const META = "id,codigo,token,matriculado_id,matricula,tecnico,modalidad,estado,datos,fecha_instalacion,vence,creado_en,registrado_en,motivo_anulacion,detalle_anulacion,anulado_en,anulado_por"
export const campos = [
 ["cliente","Nombre y apellido del cliente",100],["domicilio","Domicilio de instalación",120],["localidad","Localidad / provincia",70],["contacto","Contacto del cliente (opcional)",60],
 ["marca","Marca",50],["modelo","Modelo",70],["serieInterior","Serie unidad interior",60],["serieExterior","Serie unidad exterior",60],
 ["tipo","Tipo de equipo",50],["tecnologia","Tecnología",20],["capacidad","Capacidad (frigorías/h)",35],["refrigerante","Refrigerante",25],
 ["preinstalacion","Preinstalación (Sí / No)",10],["diametroLiquido","Diám. líquido / expansión (pulg.)",30],["diametroSuccion","Diám. succión / gas (pulg.)",30],["compatibilidad","Conformes (Sí / No / No verif.)",20],["longitud","Longitud cañerías (m)",20],["nitrogeno","Hermeticidad (PSI / tiempo)",40],["vacio","Vacío (micrones / tiempo)",40],
 ["estabilidad","Estab. vacío (inic./final micrones y min)",80],["adicional","Carga adicional (g)",25],["tension","Tensión (V)",20],["consumo","Consumo (A)",20],
 ["retorno","Temp. aire entrada (°C)",20],["impulsion","Temp. aire salida (°C)",20],["presion","Presión de trabajo (PSI / modo)",40],
 ["observaciones","Observaciones / condiciones de instalación",300]
] as const
export const controles = ["Alimentación eléctrica y protección", "Hermeticidad / ausencia de fugas", "Vacío según fabricante", "Aislación de cañerías", "Nivelación / fijación", "Drenaje de condensado", "Prueba de funcionamiento"]
export function db() {
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.SUPABASE_SECRET_KEY
 if(!url || !key) throw new Error("Configuración incompleta")
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
}
export function hoy() { const p=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const get=(k:string)=>p.find(v=>v.type===k)?.value||"";return get("year")+"-"+get("month")+"-"+get("day") }
export function fecha(d: unknown) {const s=String(d||"").slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(s)?s.split("-").reverse().join("/"):""}
export function fechaValida(d:unknown):d is string {
 if(typeof d!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false
 const v=new Date(d+"T00:00:00Z")
 return Number.isFinite(v.valueOf())&&v.toISOString().slice(0,10)===d&&d<=hoy()
}
export function vencimiento(d:string) {
 const [y,m,day]=d.split("-").map(Number);const last=new Date(Date.UTC(y+1,m,0)).getUTCDate()
 return String(y+1)+"-"+String(m).padStart(2,"0")+"-"+String(Math.min(day,last)).padStart(2,"0")
}
export function categoria(c:unknown) { return c==="base"?"Técnico acreditado":c==="inverter"?"Técnico avanzado":c==="superior"?"Técnico superior":String(c||"") }
export function texto(v:unknown,max:number) {return typeof v==="string"?v.trim().slice(0,max):""}
function mac(s:string) {const secret=process.env.SUPABASE_SECRET_KEY;if(!secret)throw new Error("Configuración incompleta");return createHmac("sha256",secret).update("garantias-v1:"+s).digest("hex")}
export function iguales(a:string,b:string) {const aa=Buffer.from(a),bb=Buffer.from(b);return aa.length===bb.length&&timingSafeEqual(aa,bb)}
export function tokenSesion(id:number,matricula:string) {
 const s=Buffer.from(JSON.stringify({id,matricula,exp:Date.now()+7200000})).toString("base64url")
 return s+"."+mac(s)
}
export function sesion(req:NextRequest):{id:number,matricula:string}|null{
 try {const [s,f,...rest]=(req.cookies.get(COOKIE)?.value||"").split(".");if(!s||!f||rest.length||!iguales(mac(s),f))return null
 const p=JSON.parse(Buffer.from(s,"base64url").toString("utf8"));if(!Number.isSafeInteger(p.id)||typeof p.matricula!=="string"||p.exp<Date.now())return null;return p
 }catch{return null}
}
export function admin(req:NextRequest){const pw=process.env.RENACLI_ADMIN_PASSWORD;const cookie=req.cookies.get("renacli_admin_session")?.value;return Boolean(pw&&cookie&&iguales(createHash("sha256").update(pw).digest("hex"),cookie))}
export function vigencia(t:any){return t?.estado==="vigente"&&typeof t.fecha_vencimiento==="string"&&t.fecha_vencimiento>=hoy()&&typeof t.fecha_emision==="string"&&t.fecha_emision<=hoy()}
export function ficha(t:any){return {firmaId:String(t.id)+"-"+String(t.numero_matricula),nombre:t.apellido_nombre||"",matricula:t.numero_matricula,categoria:categoria(t.categoria_tecnica),telefono:t.telefono||"",localidad:[t.localidad,t.provincia].filter(Boolean).join(", "),vencimiento:t.fecha_vencimiento}}
export const TEC="id,numero_matricula,apellido_nombre,dni,estado,fecha_emision,fecha_vencimiento,categoria_tecnica,telefono,localidad,provincia"
export async function tecnicoSesion(req:NextRequest){
 const s=sesion(req);if(!s)return null
 const {data,error}=await db().from("matriculados").select(TEC).eq("id",s.id).eq("numero_matricula",s.matricula).maybeSingle()
 if(error)throw error
 if(!vigencia(data))return null;
 const pago=await db().rpc("renacli_estado_pago_acceso",{p_id:data!.id});if(pago.error||typeof pago.data?.bloqueado!=="boolean")throw Error("No se pudo comprobar el pago");
 return pago.data.bloqueado?null:data
}
export function estadoPublico(r:any){return r.estado==="anulada"?"Certificado anulado":r.estado==="pendiente"?"Pendiente de registro":r.vence>=hoy()?"Garantía vigente":"Garantía vencida"}
export function esToken(t:unknown):t is string{return typeof t==="string"&&/^[a-f0-9]{64}$/.test(t)}
export function pdfResponse(bytes:Uint8Array,filename:string){
 return new Response(Uint8Array.from(bytes).buffer,{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="'+filename+'"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}})
}
function limpio(s:unknown){return String(s??"").replace(/[\r\n\t]/g," ").replace(/[^\u0020-\u007e\u00a0-\u00ff]/g,"-")}
export async function logoPdf(pdf:PDFDocument){
 try {
 const s=db();const {data}=await s.storage.from("fotos-matriculados").list("identidad-visual",{limit:100,sortBy:{column:"name",order:"desc"}})
 const file=data?.find(a=>a.name.startsWith("logo-")&&a.name.endsWith(".png")&&a.name!=="logo-actual.png")
 const {data:logo}=await s.storage.from("fotos-matriculados").download("identidad-visual/"+(file?.name||"logo-actual.png"))
 return logo?await pdf.embedPng(await logo.arrayBuffer()):null
 }catch{return null}
}
export async function certificadoPdf(r:any, firmaT?:string,firmaC?:string) {
 const pdf=await PDFDocument.create(), p=pdf.addPage([595.28,841.89]), font=await pdf.embedFont(StandardFonts.Helvetica), bold=await pdf.embedFont(StandardFonts.HelveticaBold)
 const navy=rgb(.105,.227,.42), ink=rgb(.12,.16,.21), gray=rgb(.78,.82,.87)
 const manual=r.modalidad==="manual"&&r.estado==="pendiente"
 function fit(s:unknown,max:number,size:number,f=font){let a=limpio(s);if(f.widthOfTextAtSize(a,size)<=max)return a;while(a.length&&f.widthOfTextAtSize(a+"...",size)>max)a=a.slice(0,-1);return a+"..."}
 function text(s:unknown,x:number,y:number,size=9,weight=false,color=ink,w=530){const f=weight?bold:font;p.drawText(fit(s,w,size,f),{x,y,size,font:f,color})}
 function bar(s:string,y:number){p.drawRectangle({x:28,y:y-4,width:539,height:18,color:navy});text(s,35,y+1,10,true,rgb(1,1,1))}
 function field(label:string,value:unknown,x:number,y:number,w=255){
 text(label,x,y,7,true,navy,w);text(manual?"":value,x,y-12,9,false,ink,w);p.drawLine({start:{x,y:y-16},end:{x:x+w,y:y-16},thickness:.55,color:gray})
 }
 function fixed(label:string,value:unknown,x:number,y:number,w=255){
 text(label,x,y,7,true,navy,w);text(value,x,y-12,9,false,ink,w);p.drawLine({start:{x,y:y-16},end:{x:x+w,y:y-16},thickness:.55,color:gray})
 }
 p.drawRectangle({x:28,y:761,width:461,height:73,color:navy})
 const logo=await logoPdf(pdf)
 if(logo){const sc=Math.min(250/logo.width,47/logo.height);p.drawImage(logo,{x:33,y:774,width:logo.width*sc,height:logo.height*sc})}
 else text("RENACLI",33,790,25,true,rgb(1,1,1))
 const qr=await pdf.embedPng(await QRCode.toDataURL(SITE+"/garantias/verificar/"+r.token,{width:240,margin:2,errorCorrectionLevel:"M"}))
 p.drawImage(qr,{x:493,y:761,width:73,height:73});text("Verificar certificado",480,751,7,false,navy,90)
 text("CERTIFICADO DE GARANTÍA POR INSTALACIÓN",30,744,15,true,navy,455)
 text(r.codigo+" | "+(manual?"Formulario manual - pendiente de registro":"Registro digital") ,30,732,9,true)
 text("www.renacli.com.ar",30,722,8,false,navy)
 bar("01  TÉCNICO RESPONSABLE - MATRÍCULA VIGENTE AL EMITIR",704)
 fixed("Nombre y apellido",r.tecnico.nombre,30,688,260);fixed("Matrícula / categoría",r.matricula+" / "+r.tecnico.categoria,305,688,260)
 fixed("Teléfono",r.tecnico.telefono,30,658,260);fixed("Localidad / vigencia hasta",r.tecnico.localidad+" / "+fecha(r.tecnico.vencimiento),305,658,260)
 bar("02  CLIENTE E IDENTIFICACIÓN DEL EQUIPO",630)
 const d=r.datos||{}
 const fs=campos.slice(0,12)
 fs.forEach(([k,l],i)=>field(l,d[k],30+(i%2)*275,614-Math.floor(i/2)*26,260))
 bar("03  MEDICIONES Y CONTROLES DE INSTALACIÓN",450)
 campos.slice(12).filter(([k])=>k!=="observaciones").forEach(([k,l],i)=>field(l,d[k],30+(i%3)*181,434-Math.floor(i/3)*23,171))
 text("Estabilidad: micrones mantenidos y duración (min); si varió, micrones iniciales y finales.",30,319,7,false,navy)
 controles.forEach((label,i)=>{
 const col=i%2, row=Math.floor(i/2),x=30+col*275,y=308-row*13
 text(label,x,y,7.2,true,ink,170)
 if(manual){for(let j=0;j<3;j++){p.drawRectangle({x:x+173+j*27,y:y-1,width:6,height:6,borderColor:gray,borderWidth:.7});text(["Sí","No","N/A"][j],x+181+j*27,y,6,false,ink,24)}}
 else text(d.controles?.[i]||"",x+181,y,8,true,navy,75)
 })
 text("Observaciones (aclarar diámetros no conformes / no verificados):",30,260,8,true,navy)
 const obs=limpio(d.observaciones||"")
 let rest=obs
 for(let i=0;i<3;i++){let line=rest;while(line.length&&font.widthOfTextAtSize(line,8)>535)line=line.slice(0,-1);if(line.length<rest.length&&line.lastIndexOf(" ")>20)line=line.slice(0,line.lastIndexOf(" "));if(!manual)text(line,30,250-i*12,8);p.drawLine({start:{x:30,y:247-i*12},end:{x:565,y:247-i*12},thickness:.5,color:gray});rest=rest.slice(line.length).trim()}
 bar("04  GARANTÍA DE INSTALACIÓN - 12 MESES",204)
 field("Fecha de instalación",fecha(r.fecha_instalacion),30,188,165);field("Finalización de garantía",fecha(r.vence),211,188,165);fixed("Plazo","12 meses",392,188,173)
 p.drawRectangle({x:28,y:114,width:539,height:55,color:rgb(1,.97,.91),borderColor:rgb(.72,.36,.09),borderWidth:.8})
 text("IMPORTANTE - AL FIRMAR, EL CLIENTE DECLARA CONOCER ESTAS CONDICIONES",34,159,8.5,true,rgb(.52,.22,.05),525)
 text("Ante una falla o reclamo, comunicarse primero con el técnico responsable indicado en este certificado.",34,149,8,false,ink,525)
 text("No permitir reparaciones, modificaciones ni manipulaciones por terceros sin consultar al técnico.",34,139,8,false,ink,525)
 text("El certificado podrá anularse por intervención no autorizada, respecto de daños atribuibles a ella.",34,129,8,true,ink,525)
 text("Se mantienen los derechos legales, la garantía del fabricante y la cobertura por defectos de instalación.",34,119,8,false,ink,525)
 async function firma(s:string|undefined,x:number){if(!s)return;const im=await pdf.embedPng(Buffer.from(s.split(",")[1],"base64"));const f=Math.min(232/im.width,43/im.height);p.drawImage(im,{x:x+(240-im.width*f)/2,y:67,width:im.width*f,height:im.height*f})}
 await firma(firmaT,30);await firma(firmaC,305)
 for(const x of [30,305])p.drawLine({start:{x,y:64},end:{x:x+260,y:64},thickness:.7,color:gray})
 text("Firma del técnico",30,51,8,true,navy);text("Firma y aclaración del cliente",305,51,8,true,navy)
 text(manual?"Completar, firmar y registrar una foto legible del original.":"Documento registrado electrónicamente. Verificación mediante QR.",30,34,8,false,navy)
 text("RENACLI acredita el registro del documento, no inspecciona ni garantiza la instalación.",30,22,7,false,ink)
 return pdf.save()
}
export async function fotoPdf(image:string,r:any) {
 const bytes=Buffer.from(image.split(",")[1],"base64"),doc=await PDFDocument.create()
 const img=await doc.embedJpg(bytes)
 if(img.width<500||img.height<500||img.width>4000||img.height>4000)throw new Error("Foto inválida")
 const p=doc.addPage([595.28,841.89]);const f=await doc.embedFont(StandardFonts.HelveticaBold)
 const scale=Math.min(555/img.width,778/img.height)
 p.drawText("RENACLI - Registro del formulario manual "+r.codigo,{x:22,y:820,font:f,size:10})
 p.drawImage(img,{x:(595.28-img.width*scale)/2,y:25+(778-img.height*scale)/2,width:img.width*scale,height:img.height*scale})
 return doc.save()
}
export async function copiaPdf(r:any) {
 const doc=await PDFDocument.load(Buffer.from(r.pdf_base64,"base64")),f=await doc.embedFont(StandardFonts.HelveticaBold),normal=await doc.embedFont(StandardFonts.Helvetica)
 for(const p of doc.getPages()){const {width,height}=p.getSize();p.drawText("COPIA - RENACLI",{x:width*.12,y:height*.33,font:f,size:48,rotate:degrees(42),color:rgb(.35,.40,.49),opacity:.25})
 p.drawRectangle({x:16,y:3,width:width-32,height:18,color:rgb(1,1,1),opacity:.94})
 p.drawText(r.modalidad==="manual"?"Copia registrada. Conservar el original firmado por técnico y cliente.":"Copia del certificado electrónico. Autenticidad verificable mediante QR.",{x:20,y:9,size:7.8,font:normal,color:rgb(.15,.19,.26)})}
 return doc.save()
}
