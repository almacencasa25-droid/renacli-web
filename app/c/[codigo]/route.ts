import { NextResponse } from "next/server"

export async function GET(_request: Request, {params}: {params: Promise<{codigo:string}>}) {
  const {codigo}=await params
  const base="https://www.renacli.com.ar"
  // Los QR compactos conservan los verificadores y valoraciones existentes.
  if(/^RPDF-[A-F0-9]{16}$/.test(codigo)){
    return NextResponse.redirect(base+"/verificar-documento/"+codigo,307)
  }
  if(/^RNC-\d{6}$/.test(codigo)){
    return NextResponse.redirect(base+"/matriculado/"+codigo+"#calificacion",307)
  }
  return NextResponse.json({error:"Código no válido."},{status:404})
}
