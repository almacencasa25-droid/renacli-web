import { cookies } from "next/headers"
import { createHash,timingSafeEqual } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
export async function adminCredenciales(){
 const password=process.env.RENACLI_ADMIN_PASSWORD
 const cookie=(await cookies()).get("renacli_admin_session")?.value
 if(!password||!cookie)return false
 const a=Buffer.from(cookie),b=Buffer.from(createHash("sha256").update(password).digest("hex"))
 return a.length===b.length&&timingSafeEqual(a,b)
}
export function dbCredenciales(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,secret=process.env.SUPABASE_SECRET_KEY
 if(!url||!secret)throw Error("Configuración incompleta")
 return createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
}
