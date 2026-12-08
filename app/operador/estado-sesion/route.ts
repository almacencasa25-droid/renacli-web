import {NextResponse} from "next/server"
import {operador} from "../sesion"
export const dynamic="force-dynamic"
export async function GET(){const u=await operador();return NextResponse.json({modo_prueba:u?.modo_prueba===true},{status:u?200:401,headers:{"Cache-Control":"private, no-store"}})}
