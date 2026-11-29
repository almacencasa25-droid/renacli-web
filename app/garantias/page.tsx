import type { Metadata } from "next"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import GarantiasApp from "./GarantiasApp"

export const metadata: Metadata = {
 title:"Garantías de instalación | RENACLI",
 description:"Sector exclusivo para técnicos matriculados vigentes. Certificados manuales y digitales de garantía de instalación.",
 manifest:"/garantias/manifest.webmanifest",
 alternates:{canonical:"/garantias"},
 robots:{index:true,follow:true},
 icons:{icon:"/garantias/icon-192.png",apple:"/garantias/icon-192.png"},
 appleWebApp:{capable:true,statusBarStyle:"default",title:"RENACLI Garantías"}
}
export default function GarantiasPage(){
 return <div className="min-h-dvh bg-slate-50 flex flex-col"><SiteHeader/><main className="flex-1"><GarantiasApp/></main><SiteFooter/></div>
}
