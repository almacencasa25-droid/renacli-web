// Base de datos del navegador, aislada por UUID del operador. No se conecta a Supabase.
import type {EvaluacionOperador} from "./evaluaciones-tipos"
export type Datos=Record<string,string>
export type Paso="datos"|"revisar"|"foto"|"disponibilidad"|"clave"|"entrega"|"vincular"|"solicitud"|"enviar"|"pago"|"aceptacion"|"bienvenida"|"final"
export type RegistroPrueba={id:string;matricula:string;datos:Datos;paso:Paso;numerada:boolean;suspendida:boolean;foto:Blob|null;fotoDemo?:string;importe:string;vence?:string;enfriar?:boolean;operacion?:string;fechaPago?:string;evaluacion_id?:string}
const seed=(id:string,nombre:string,matricula:string,domicilio:string,provincia:string,fotoDemo:string,paso:Paso,dni:string):RegistroPrueba=>({id,matricula,datos:{nombre,dni,telefono:"0000000000",email:id+"@example.invalid",domicilio,localidad:"Villa Demostración",provincia},paso,numerada:true,suspendida:false,foto:null,fotoDemo,importe:"52500"})
export const ejemplos=()=>[
 seed("demo-masculino","Martín Vega","RNC-TEST-0001","Calle Ejemplo Norte XXX","Buenos Aires (ficticio)","https://test.renacli.com.ar/masculino.webp","final","00000001"),
 seed("demo-femenino","Lucía Montes","RNC-TEST-0002","Calle Ejemplo Sur XXX","Córdoba (ficticio)","https://test.renacli.com.ar/femenino.webp","clave","00000002")
]
export function nuevoRegistro():RegistroPrueba{return {id:crypto.randomUUID(),matricula:"RNC-XXXXXX",datos:{},paso:"datos",numerada:false,suspendida:false,foto:null,importe:"52500"}}
function terminado(tx:IDBTransaction){return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||Error("Operación cancelada"));tx.onerror=()=>reject(tx.error||Error("Error de almacenamiento"))})}
export async function abrirBase(owner:string):Promise<{db:IDBDatabase;registros:RegistroPrueba[];evaluaciones:EvaluacionOperador[]}>{
 if(!/^[0-9a-f-]{36}$/i.test(owner))throw Error("Operador inválido")
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open("renacli-capacitacion-v1-"+owner,2);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("matriculados_prueba")){const store=req.result.createObjectStore("matriculados_prueba",{keyPath:"id"});for(const r of ejemplos())store.put(r)}if(!req.result.objectStoreNames.contains("evaluaciones_prueba")){const store=req.result.createObjectStore("evaluaciones_prueba",{keyPath:"consulta_id"});for(const r of ejemplosEvaluacion())store.put(r)}};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error("Base de prueba bloqueada"))})
 const tx=db.transaction("matriculados_prueba","readonly"),done=terminado(tx)
 const registros=await new Promise<RegistroPrueba[]>((resolve,reject)=>{const req=tx.objectStore("matriculados_prueba").getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})
 await done
 const evtx=db.transaction("evaluaciones_prueba","readonly"),evdone=terminado(evtx);const evaluaciones=await new Promise<EvaluacionOperador[]>((resolve,reject)=>{const req=evtx.objectStore("evaluaciones_prueba").getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});await evdone;return {db,registros,evaluaciones}
}
export function guardarLocal(db:IDBDatabase,r:RegistroPrueba){const tx=db.transaction("matriculados_prueba","readwrite"),done=terminado(tx);tx.objectStore("matriculados_prueba").put(r);return done}
export function restaurarEjemplos(db:IDBDatabase){const tx=db.transaction("matriculados_prueba","readwrite"),done=terminado(tx),store=tx.objectStore("matriculados_prueba");const registros=ejemplos();store.clear();registros.forEach(r=>store.put(r));return done.then(()=>registros)}

export function ejemplosEvaluacion():EvaluacionOperador[]{return [{consulta_id:"aspirante-demo-1",tramite:"REN-PRUEBA-0001",dni:"00000003",nombre:"Aspirante de prueba 1",email:"aspirante1@example.invalid",telefono:"0000000000",evaluacion_id:null,codigo:null,habilitada:false,aprobado:null,estado_examen:null,porcentaje:null,maximos:3,usados:0,aprobado_final:false,matriculado_id:null},{consulta_id:"aspirante-demo-2",tramite:"REN-PRUEBA-0002",dni:"00000004",nombre:"Aspirante de prueba 2",email:"aspirante2@example.invalid",telefono:"0000000000",evaluacion_id:"EVAL-PRUEBA-0002",codigo:"RNC-EVAL-XXXXXX",habilitada:true,aprobado:false,estado_examen:"finalizada",porcentaje:60,maximos:3,usados:1,aprobado_final:false,matriculado_id:null}]}
export function guardarEvaluacionLocal(db:IDBDatabase,r:EvaluacionOperador){const tx=db.transaction("evaluaciones_prueba","readwrite"),done=terminado(tx);tx.objectStore("evaluaciones_prueba").put(r);return done}
export function matricularEvaluacionLocal(db:IDBDatabase,r:RegistroPrueba,e:EvaluacionOperador){const tx=db.transaction(["matriculados_prueba","evaluaciones_prueba"],"readwrite"),done=terminado(tx);tx.objectStore("matriculados_prueba").put(r);tx.objectStore("evaluaciones_prueba").put({...e,matriculado_id:r.id});return done}
export function restaurarEvaluaciones(db:IDBDatabase){const tx=db.transaction("evaluaciones_prueba","readwrite"),done=terminado(tx),store=tx.objectStore("evaluaciones_prueba");const rows=ejemplosEvaluacion();store.clear();rows.forEach(r=>store.put(r));return done.then(()=>rows)}

const perfiles=[["Nicolás Herrera","Merlo","Buenos Aires"],["Carolina Méndez","Morón","Buenos Aires"],["Gabriel Torres","Córdoba","Córdoba"],["Valeria Molina","La Plata","Buenos Aires"]]
export const demoraSimulada=()=>20000+Math.floor(Math.random()*40001)
export function buscarCrearAspirante(db:IDBDatabase,dni:string,intentos:number):Promise<EvaluacionOperador[]>{
 if(!/^[0-9]{7,8}$/.test(dni))return Promise.reject(Error("Ingresá un DNI de 7 u 8 dígitos."))
 const tx=db.transaction(["evaluaciones_prueba","matriculados_prueba"],"readwrite"),done=terminado(tx),store=tx.objectStore("evaluaciones_prueba")
 let registros:EvaluacionOperador[]=[]
 const req=store.getAll()
 req.onsuccess=()=>{registros=req.result;if(registros.some(r=>r.dni===dni))return;const m=tx.objectStore("matriculados_prueba").getAll();m.onsuccess=()=>{const existente=(m.result as RegistroPrueba[]).find(r=>r.numerada&&r.datos.dni===dni),n=registros.filter(r=>String(r.consulta_id).startsWith("auto-")).length,perfil=perfiles[n%perfiles.length],id="auto-"+dni;
 const r:EvaluacionOperador={consulta_id:id,tramite:"REN-PRUEBA-"+String(n+3).padStart(4,"0"),dni,nombre:existente?.datos.nombre||perfil[0],email:existente?.datos.email||"aspirante"+(n+3)+"@example.invalid",telefono:existente?.datos.telefono||"0000000000",domicilio:existente?.datos.domicilio||"Calle de demostración "+(100+n),localidad:existente?.datos.localidad||perfil[1],provincia:existente?.datos.provincia||perfil[2],evaluacion_id:null,codigo:null,habilitada:false,aprobado:null,estado_examen:null,porcentaje:null,maximos:intentos,usados:0,aprobado_final:false,matriculado_id:existente?.id||null};store.add(r);registros.push(r)}}
 return done.then(()=>registros)
}
export function avanzarSimulaciones(db:IDBDatabase,ahora=Date.now()):Promise<EvaluacionOperador[]>{
 const tx=db.transaction("evaluaciones_prueba","readwrite"),done=terminado(tx),store=tx.objectStore("evaluaciones_prueba");let registros:EvaluacionOperador[]=[]
 const req=store.getAll();req.onsuccess=()=>{registros=(req.result as EvaluacionOperador[]).map(r=>{if(!r.habilitada||r.aprobado_final||r.matriculado_id||r.usados>=r.maximos)return r;if(!r.simulacion_hasta){const x={...r,simulacion_hasta:ahora+demoraSimulada()};store.put(x);return x}if(r.simulacion_hasta>ahora)return r;const ok=Math.random()<0.7,usados=r.usados+1;const x={...r,estado_examen:"finalizada",aprobado:ok,aprobado_final:ok,porcentaje:ok?90:60,usados,simulacion_hasta:ok||usados>=r.maximos?null:ahora+demoraSimulada()};store.put(x);return x})}
 return done.then(()=>registros)
}
