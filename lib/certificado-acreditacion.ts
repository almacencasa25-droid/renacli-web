import { PDFDocument, StandardFonts, rgb } from "pdf-lib"
import QRCode from "qrcode"
import { logoPdf } from "@/lib/garantias"
type Certificado={apellido_nombre:string;numero_matricula:string;categoria_tecnica:string;especialidad:string;fecha_emision:string;fecha_vencimiento:string}
export async function certificadoAcreditacion(c:Certificado,codigo:string,emitido:string){
 const pdf=await PDFDocument.create(),p=pdf.addPage([595.28,841.89]),normal=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold)
 const W=p.getWidth(),H=p.getHeight(),navy=rgb(.025,.12,.28),cyan=rgb(0,.65,.82),ink=rgb(.06,.12,.22),muted=rgb(.29,.36,.45),light=rgb(.92,.96,.99),border=rgb(.75,.81,.87),white=rgb(1,1,1),green=rgb(.08,.43,.2)
 function text(s:string,x:number,y:number,size:number,strong=false,color=ink,max=510){
  const f=strong?bold:normal;let v=String(s||"").replace(/[\r\n]+/g," ").replace(/[^\x20-\x7e\xa0-\xff]/g," ")
  while(f.widthOfTextAtSize(v,size)>max&&size>7)size-=.25
  if(f.widthOfTextAtSize(v,size)>max){while(v&&f.widthOfTextAtSize(v+"...",size)>max)v=v.slice(0,-1);v+="..."}
  p.drawText(v,{x,y,size,font:f,color})
 }
 function center(s:string,y:number,size:number,strong=false,color=ink,max=515){const f=strong?bold:normal;while(f.widthOfTextAtSize(s,size)>max&&size>7)size-=.25;text(s,(W-Math.min(max,f.widthOfTextAtSize(s,size)))/2,y,size,strong,color,max)}
 function rect(x:number,y:number,width:number,height:number,color=light){p.drawRectangle({x,y,width,height,color})}
 const date=(v:string)=>v.slice(0,10).split("-").reverse().join("/")
 pdf.setTitle("Certificado de acreditación RENACLI "+c.numero_matricula);pdf.setAuthor("RENACLI - Registro Nacional de Climatización y Refrigeración");pdf.setCreator("RENACLI")
 rect(0,H-140,W,140,navy);rect(0,H-147,W,7,cyan)
 const logo=await logoPdf(pdf)
 if(!logo)throw Error("No se pudo recuperar el logotipo institucional.")
 const scale=Math.min(450/logo.width,99/logo.height)
 p.drawImage(logo,{x:(W-logo.width*scale)/2,y:H-111+(99-logo.height*scale)/2,width:logo.width*scale,height:logo.height*scale})
 center("Registro Nacional de Climatización y Refrigeración",H-130,13,true,white)
 center("CERTIFICADO DE ACREDITACIÓN",H-190,26,true,navy)
 center("Técnico matriculado RENACLI",H-218,17,true,ink)
 rect(39,H-234,W-78,2,cyan)
 center("Se certifica que:",H-270,15,false,muted)
 rect(34,H-333,W-68,49,light);center(c.apellido_nombre,H-315,25,true,navy,499)
 const cat=c.categoria_tecnica.toLowerCase()
 const categoria=cat==="inverter"?"Técnico avanzado":cat==="superior"?"Técnico superior":cat==="base"?"Técnico acreditado":c.categoria_tecnica
 const rows=[["Matrícula",c.numero_matricula],["Categoría",categoria],["Estado al emitir","VIGENTE"],["Especialidad",c.especialidad],["Emisión de matrícula",date(c.fecha_emision)],["Vencimiento",date(c.fecha_vencimiento)]]
 rows.forEach(([label,value],i)=>{const y=H-350-(i+1)*37;p.drawRectangle({x:37,y,width:W-74,height:37,borderColor:border,borderWidth:.65,color:white});rect(37,y,177,37,light);text(label,48,y+13,12,true,navy,165);text(value,226,y+12,14,true,i===2?green:ink,W-272)})
 center("RENACLI certifica que el titular se encuentra registrado",H-607,13)
 center("en la categoría indicada. La vigencia debe comprobarse",H-625,13)
 center("en el registro institucional.",H-643,13)
 const qr=await pdf.embedPng(await QRCode.toBuffer("https://www.renacli.com.ar/verificar-documento/"+codigo,{width:420,margin:3,errorCorrectionLevel:"M"}))
 p.drawRectangle({x:37,y:68,width:W-74,height:117,color:light,borderColor:border,borderWidth:1})
 p.drawImage(qr,{x:47,y:77,width:97,height:97});rect(156,80,2,92,cyan)
 text("VERIFICACIÓN DEL DOCUMENTO",170,157,14,true,navy,370)
 text(codigo,170,135,14,true,ink,370)
 text("www.renacli.com.ar",170,113,13,true,navy,370)
 text("Certificado emitido: "+date(emitido),170,93,10,false,muted,370)
 center("Registro privado. No sustituye habilitaciones exigidas por autoridades competentes.",49,8.3,false,muted)
 center("Documento verificable. No modificar ni adulterar.",34,9,true,navy)
 rect(0,0,W,13,navy);rect(0,13,W,4,cyan)
 return Buffer.from(await pdf.save())
}
