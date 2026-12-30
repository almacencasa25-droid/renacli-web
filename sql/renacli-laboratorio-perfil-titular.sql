alter table public.renacli_laboratorio_matriculados add column titular_matricula text check (titular_matricula='RNC-447052');
update public.renacli_laboratorio_matriculados set titular_matricula='RNC-447052',nombre='Claudio Alejandro',apellido='SOTO GONZALEZ',dni='',email='',telefono='',domicilio='',localidad='',provincia='',especialidad=''
where matricula='RNC-111111' and exists(select 1 from public.matriculados where id=3 and numero_matricula='RNC-447052' and estado='vigente');
comment on column public.renacli_laboratorio_matriculados.matricula is 'Clave interna histórica del laboratorio; no es una matrícula pública. Usar titular_matricula en la interfaz.';
comment on column public.renacli_laboratorio_matriculados.titular_matricula is 'Matrícula autorizada para la vista de laboratorio, sin modificación de la credencial real.';
