import {PDFDocument,StandardFonts,rgb} from "pdf-lib"
import QRCode from "qrcode"
import {autorizadoEconomia,dbEconomia,dinero,fechaCorta} from "../../../economia"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function texto(v:unknown){return String(v??"Sin informar").replace(/[^\x20-\x7e\xa0-\xff]/g," ")}
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
 if(!await autorizadoEconomia())return new Response("Acceso no autorizado",{status:401})
 const {id}=await params
 if(!uuid.test(id))return new Response("No encontrado",{status:404})
 const {data:o,error}=await dbEconomia().from("renacli_ordenes_pago").select("id,estado,importe,matricula_snapshot,vencimiento_snapshot,fecha_contable,medio_contable,pagado_en,comprobante_numero,comprobante_emitido_en,comprobante_titular,comprobante_concepto,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot").eq("id",id).maybeSingle()
 if(error)return new Response("No disponible",{status:503})
 if(!o?.comprobante_numero||!["aplicado","pagado","pagado_manual","bonificado"].includes(o.estado))return new Response("Comprobante no disponible",{status:404})
 const bon=o.estado==="bonificado"
 const doc=await PDFDocument.create()
 const page=doc.addPage([595.28,841.89])
 const normal=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold)
 const navy=rgb(.106,.227,.42),gray=rgb(.28,.33,.39),black=rgb(.09,.12,.17),green=rgb(.05,.42,.22),light=rgb(.94,.96,.98)
 const draw=(v:unknown,x:number,y:number,size=12,font=normal,color=black)=>{const t=texto(v);page.drawText(t,{x,y,size,font,color})}
 const wrap=(v:unknown,font=normal,size=12,max=475)=>{const chunks:string[]=[];let line="";for(const word of texto(v).split(/\s+/)){let next=line?line+" "+word:word;if(font.widthOfTextAtSize(next,size)>max&&line){chunks.push(line);line=word}else line=next}if(line)chunks.push(line);return chunks.map(s=>s.length>120?s.slice(0,117)+"...":s)}
 page.drawRectangle({x:0,y:728,width:595.28,height:114,color:navy})
 draw("RENACLI",42,785,30,bold,rgb(1,1,1))
 draw("Registro Nacional de Climatización y Refrigeración",42,755,13,normal,rgb(1,1,1))
 draw(bon?"CONSTANCIA DE BONIFICACIÓN":"CONSTANCIA DE PAGO",42,680,24,bold,navy)
 draw(o.comprobante_numero,42,651,14,bold)
 let y=611
 const fields=[
 ["Titular",o.comprobante_titular],["Matrícula",o.matricula_snapshot],["Concepto",o.comprobante_concepto==="Alta"?"Matriculación":o.comprobante_concepto],["Fecha de emisión",fechaCorta(o.comprobante_emitido_en)],["Fecha de pago",bon?"No corresponde":fechaCorta(o.fecha_contable||o.pagado_en)],["Medio",bon?"Bonificación 100%":o.medio_contable||"Mercado Pago"],["Período hasta",fechaCorta(o.vencimiento_snapshot)]]
 for(const [label,value] of fields){draw(label,42,y,10,bold,gray);const lines=wrap(value,bold,13,338).slice(0,3);for(let i=0;i<lines.length;i++)draw(lines[i],198,y-i*15,13,bold);y-=Math.max(37,lines.length*15+15)}
 if(o.arancel_snapshot!=null){
  const desc=Number(o.descuento_snapshot||0)
  const label=o.promocion_snapshot||(o.beneficio_snapshot==="enfriar"?"Beneficio ENFRI.AR":o.beneficio_snapshot==="especial"?"Bonificación especial":"Descuento aplicado")
  if(o.procedencia_tramite==="enfriar"){draw("Gestión: a través de ENFRI.AR",42,y,11,bold,navy);y-=16}
  draw("Arancel original: "+dinero(o.arancel_snapshot),42,y,10,normal,gray);y-=14
  for(const linea of wrap(label+": "+desc+"% · "+dinero(Number(o.arancel_snapshot)*desc/100),normal,10,500).slice(0,2)){draw(linea,42,y,10,normal,gray);y-=13}
  if(o.procedencia_tramite==="enfriar"){draw("Beneficio exclusivo de altas; no acumulable con promociones.",42,y,9,normal,gray);y-=13}
 }
 y-=5
 page.drawRectangle({x:42,y:y-48,width:511,height:65,color:light})
 draw(bon?"TOTAL A ABONAR":"TOTAL ABONADO",56,y-10,11,bold,gray)
 draw(dinero(o.importe),56,y-35,23,bold,green)
 const url="https://www.renacli.com.ar/verificar-pago/"+id
 const qr=await doc.embedPng(await QRCode.toBuffer(url,{width:240,margin:2,errorCorrectionLevel:"M"}))
 page.drawImage(qr,{x:42,y:92,width:104,height:104})
 draw("Verificá la autenticidad mediante el QR.",158,164,11,bold,navy)
 draw("www.renacli.com.ar",158,145,11,normal,navy)
 draw("Constancia administrativa. No reemplaza la factura fiscal.",42,56,10,normal,gray)
 const bytes=await doc.save()
 return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="'+o.comprobante_numero+'.pdf"',"Cache-Control":"private, no-store"}})
}
