import {NextRequest,NextResponse} from "next/server"
import {BASE,ORIGIN,STATE_COOKIE,CODE_COOKIE,cookieOptions,habilitado,validarIntento,cifrar} from "../../drive"
export const dynamic="force-dynamic"
export async function GET(req:NextRequest){
 const url=req.nextUrl;let ok=false;let token="";
 try{if(!habilitado()||url.hostname!=="www.renacli.com.ar"||url.searchParams.has("error"))throw Error("Autorización cancelada");
 const x=validarIntento(req.cookies.get(STATE_COOKIE)?.value||""),code=url.searchParams.get("code");
 if(!code||code.length>2048||url.searchParams.get("state")!==x.state)throw Error("Autorización inválida");
 token=cifrar(JSON.stringify({...x,code}),"oauth-code");ok=true;
 }catch{}
 const href=ORIGIN+BASE+"?resultado="+(ok?"confirmar_drive":"drive_cancelado");
 const html='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RENACLI · Google Drive</title></head><body style="font-family:system-ui;background:#eef2f7;color:#172033;padding:32px"><main style="max-width:600px;margin:30px auto;background:white;border-radius:14px;padding:28px"><h1>RENACLI · Google Drive</h1><p>'+(ok?'Google devolvió la autorización. Volvé al administrador para verificar la cuenta y realizar la prueba de conexión.':'No se completó la autorización. Volvé al administrador y revisá la configuración.')+'</p><a style="display:inline-block;background:#1b3a6b;color:white;border-radius:8px;padding:14px 18px;text-decoration:none;font-weight:bold" href="'+href+'">Continuar en el administrador</a></main></body></html>';
 const res=new NextResponse(html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}});
 res.cookies.set(STATE_COOKIE,"",{...cookieOptions,maxAge:0});res.cookies.set(CODE_COOKIE,token,{...cookieOptions,maxAge:ok?600:0});return res
}
