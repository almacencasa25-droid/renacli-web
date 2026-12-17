import { NextResponse } from "next/server"

export async function GET(_request: Request, {params}: {params: Promise<{codigo:string}>}) {
  const {codigo}=await params
  const base="https://www.renacli.com.ar"
  // El QR M de las credenciales impresas abre la ficha de inscripción.
  // La comprobación del PDF sigue disponible por su URL independiente.
  if(/^RPDF-[A-F0-9]{16}$/.test(codigo)){
    return NextResponse.redirect(base+"/verificar/"+codigo,307)
  }
  if(/^RNC-\d{6}$/.test(codigo)){
    return NextResponse.redirect(base+"/valoracion-tecnico/"+codigo,307)
  }
  return NextResponse.json({error:"Código no válido."},{status:404})
}
