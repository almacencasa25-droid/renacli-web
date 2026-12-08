// Base de datos del navegador, aislada por UUID del operador. No se conecta a Supabase.
export type Datos=Record<string,string>
export type Paso="datos"|"revisar"|"foto"|"disponibilidad"|"clave"|"entrega"|"vincular"|"solicitud"|"enviar"|"pago"|"aceptacion"|"bienvenida"|"final"
export type RegistroPrueba={id:string;matricula:string;datos:Datos;paso:Paso;numerada:boolean;suspendida:boolean;foto:Blob|null;fotoDemo?:string;importe:string;vence?:string;enfriar?:boolean;operacion?:string;fechaPago?:string}
const seed=(id:string,nombre:string,matricula:string,domicilio:string,provincia:string,fotoDemo:string,paso:Paso,dni:string):RegistroPrueba=>({id,matricula,datos:{nombre,dni,telefono:"0000000000",email:id+"@example.invalid",domicilio,localidad:"Villa Demostración",provincia},paso,numerada:true,suspendida:false,foto:null,fotoDemo,importe:"52500"})
export const ejemplos=()=>[
 seed("demo-masculino","Martín Vega","RNC-TEST-0001","Calle Ejemplo Norte XXX","Buenos Aires (ficticio)","https://test.renacli.com.ar/masculino.webp","final","00000001"),
 seed("demo-femenino","Lucía Montes","RNC-TEST-0002","Calle Ejemplo Sur XXX","Córdoba (ficticio)","https://test.renacli.com.ar/femenino.webp","clave","00000002")
]
export function nuevoRegistro():RegistroPrueba{return {id:crypto.randomUUID(),matricula:"RNC-XXXXXX",datos:{},paso:"datos",numerada:false,suspendida:false,foto:null,importe:"52500"}}
function terminado(tx:IDBTransaction){return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||Error("Operación cancelada"));tx.onerror=()=>reject(tx.error||Error("Error de almacenamiento"))})}
export async function abrirBase(owner:string):Promise<{db:IDBDatabase;registros:RegistroPrueba[]}>{
 if(!/^[0-9a-f-]{36}$/i.test(owner))throw Error("Operador inválido")
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open("renacli-capacitacion-v1-"+owner,1);req.onupgradeneeded=()=>{const store=req.result.createObjectStore("matriculados_prueba",{keyPath:"id"});for(const r of ejemplos())store.put(r)};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error("Base de prueba bloqueada"))})
 const tx=db.transaction("matriculados_prueba","readonly"),done=terminado(tx)
 const registros=await new Promise<RegistroPrueba[]>((resolve,reject)=>{const req=tx.objectStore("matriculados_prueba").getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})
 await done
 return {db,registros}
}
export function guardarLocal(db:IDBDatabase,r:RegistroPrueba){const tx=db.transaction("matriculados_prueba","readwrite"),done=terminado(tx);tx.objectStore("matriculados_prueba").put(r);return done}
export function restaurarEjemplos(db:IDBDatabase){const tx=db.transaction("matriculados_prueba","readwrite"),done=terminado(tx),store=tx.objectStore("matriculados_prueba");const registros=ejemplos();store.clear();registros.forEach(r=>store.put(r));return done.then(()=>registros)}
