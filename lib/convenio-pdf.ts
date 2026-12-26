import { PDFDocument, StandardFonts, rgb } from "pdf-lib"
import sharp from "sharp"
import { MODELO_CONVENIO } from "./convenio-modelo"
import type { Campos } from "./convenios-numerados"

const azul=rgb(12/255,69/255,111/255),blanco=rgb(1,1,1),gris=rgb(87/255,105/255,123/255)
export async function construirConvenio(numero:string,datos?:Campos,firmas?:[Buffer,Buffer]) {
 const doc=await PDFDocument.load(Buffer.from(MODELO_CONVENIO,"base64"))
 const normal=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold)
 const form=doc.getForm()
 if(!datos)form.getTextField("descuento").setText("") // papel: completar el descuento acordado a mano
 if(datos){
  for(const [key,value] of Object.entries(datos)){
   const f=form.getTextField(key)
   // Evitar cortar texto en la apariencia estática.
   const fontSize=key==="descuento"?19:key==="condiciones"?9:10
   const {width}=f.acroField.getWidgets()[0].getRectangle()
   const valuePdf=key==="fecha"?value.split("-").reverse().join("/"):value
   const safe=valuePdf.replace(/[\u2018\u2019]/g,"'").replace(/[\u201C\u201D]/g,'"').replace(/[\u2013\u2014]/g,"-")
   for(const line of safe.split(/\r?\n/))normal.encodeText(line)
   let size=fontSize
   if(key==="condiciones"){
    let lineas=0
    for(const paragraph of safe.split(/\r?\n/)){
     let line=""
     for(const word of paragraph.split(/\s+/)){
      if(normal.widthOfTextAtSize(word,size)>width-8)throw new Error("El texto excede el espacio del convenio: condiciones particulares")
      const next=line?line+" "+word:word
      if(normal.widthOfTextAtSize(next,size)>width-8&&line){lineas++;line=word}else line=next
     }
     lineas++
    }
    if(lineas>4)throw new Error("El texto excede el espacio del convenio: condiciones particulares")
   }
   if(key!=="condiciones"&&safe){
    size=Math.min(size,(width-8)/normal.widthOfTextAtSize(safe,1))
    if(size<7)throw new Error("El texto excede el espacio del convenio: "+key)
   }
   f.setFontSize(size);f.setText(safe)
  }
 }
 form.updateFieldAppearances(normal)
 form.flatten()
 for(const [idx,page] of doc.getPages().entries()){
  const W=page.getWidth(),H=page.getHeight()
  const text=(v:string,x:number,top:number,size:number,font=normal,color=blanco)=>page.drawText(v,{x,y:H-top,size,font,color})
  const right=(v:string,top:number,size:number,font=normal)=>text(v,W-43-font.widthOfTextAtSize(v,size),top,size,font)
  page.drawRectangle({x:270,y:H-83,width:W-270,height:45,color:azul})
  right("Número de convenio",54,9)
  right(numero,72,12,bold)
  if(idx===0){
   page.drawRectangle({x:42,y:H-195,width:W-85,height:19,color:blanco})
   text(firmas?"Convenio formalizado por ambas partes":"Formulario reservado · completar y firmar",43,188,10,normal,gris)
  }
  if(idx===1&&firmas){
   for(let i=0;i<2;i++){
    const sig=await doc.embedPng(firmas[i])
    const boxW=224,boxH=37,scale=Math.min(boxW/sig.width,boxH/sig.height)
    page.drawImage(sig,{x:(i===0?43:309)+9+(boxW-sig.width*scale)/2,y:H-667+(boxH-sig.height*scale)/2,width:sig.width*scale,height:sig.height*scale})
   }
  }
 }
 doc.setTitle("RENACLI | "+numero)
 return Buffer.from(await doc.save())
}
export async function validarFirma(raw:string):Promise<Buffer>{
 if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(raw)||raw.length>550000)throw new Error("Firma inválida")
 const source=sharp(Buffer.from(raw.split(",")[1],"base64"),{limitInputPixels:2000000})
 const meta=await source.metadata()
 if(meta.format!=="png"||!meta.width||!meta.height||meta.width<20||meta.height<20)throw new Error("Firma inválida")
 const image=await source.flatten({background:"#ffffff"}).resize({width:720,height:240,fit:"inside",withoutEnlargement:true}).removeAlpha().png().toBuffer()
 const {data,info}=await sharp(image).raw().toBuffer({resolveWithObject:true})
 let ink=0,minX=info.width,maxX=0,minY=info.height,maxY=0
 for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++){
  const i=(y*info.width+x)*info.channels
  if(data[i]<180&&data[i+1]<180&&data[i+2]<180){ink++;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
 }
 if(ink<35||maxX-minX<12||maxY-minY<5)throw new Error("Las dos firmas deben contener trazos")
 return sharp(image).extract({left:Math.max(0,minX-4),top:Math.max(0,minY-4),width:Math.min(info.width-1,maxX+4)-Math.max(0,minX-4)+1,height:Math.min(info.height-1,maxY+4)-Math.max(0,minY-4)+1}).png().toBuffer()
}
export async function documentoPapel(files:File[]):Promise<Buffer>{
 if(!files.length||files.length>4||files.reduce((n,f)=>n+f.size,0)>3200000)throw new Error("Adjuntá un PDF o hasta 4 fotos; máximo total 3,2 MB")
 if(files.length===1){
  const raw=Buffer.from(await files[0].arrayBuffer())
  if(raw.subarray(0,5).toString()==="%PDF-"){
   const doc=await PDFDocument.load(raw)
   if(doc.getPageCount()<1||doc.getPageCount()>12)throw new Error("El PDF debe tener entre 1 y 12 páginas")
   return raw // conservar exactamente el documento firmado original
  }
 }
 const doc=await PDFDocument.create()
 for(const f of files){
  const source=sharp(Buffer.from(await f.arrayBuffer()),{limitInputPixels:30000000})
  const meta=await source.metadata()
  if(!["jpeg","png","webp"].includes(meta.format||""))throw new Error("Seleccioná un PDF o fotos JPG, PNG o WebP")
  const jpg=await source.rotate().resize({width:1700,height:2400,fit:"inside",withoutEnlargement:true}).flatten({background:"#fff"}).jpeg({quality:80}).toBuffer()
  const im=await doc.embedJpg(jpg),page=doc.addPage([595.28,841.89])
  const k=Math.min(563/im.width,810/im.height)
  page.drawImage(im,{x:(595.28-im.width*k)/2,y:(841.89-im.height*k)/2,width:im.width*k,height:im.height*k})
 }
 return Buffer.from(await doc.save())
}
