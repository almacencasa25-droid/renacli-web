import { Suspense, type ReactNode } from "react"
import { cookies } from "next/headers"
import { createHash, timingSafeEqual } from "node:crypto"
import SolapasAdmin from "./solapas-admin"

export default async function AdministradorLayout({children}:{children:ReactNode}){
  const password=process.env.RENACLI_ADMIN_PASSWORD
  const token=(await cookies()).get("renacli_admin_session")?.value||""
  const esperado=Buffer.from(createHash("sha256").update(password||"").digest("hex"))
  const recibido=Buffer.from(token)
  const autorizado=!!password&&recibido.length===esperado.length&&timingSafeEqual(recibido,esperado)
  return <>{autorizado&&<Suspense fallback={null}><SolapasAdmin/></Suspense>}{children}</>
}
