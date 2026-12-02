-- Route the first contact message through the existing chat automation.
create or replace function public.renacli_registrar_mensaje_inicial()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.cerrado_en is null and new.estado='pendiente' and btrim(coalesce(new.mensaje,''))<>'' then
  insert into public.mensajes_tramites(consulta_id,autor,mensaje,visible_solicitante,es_mensaje_sistema,created_at)
  select new.id,'solicitante',new.mensaje,true,false,new.created_at
  where not exists(select 1 from public.mensajes_tramites m where m.consulta_id=new.id and m.autor='solicitante' and m.mensaje=new.mensaje);
 end if;
 return new;
end $$;
revoke all on function public.renacli_registrar_mensaje_inicial() from public,anon,authenticated;
create or replace trigger renacli_mensaje_inicial after insert on public.consultas_contacto for each row execute function public.renacli_registrar_mensaje_inicial();

-- Only informational templates receive matching phrases; payment and exam confirmations remain manual.
insert into public.frases_respuestas_automaticas(respuesta_id,frase,tipo_coincidencia,activo)
select r.id,v.frase,v.tipo,true from (values ('inscripcion','cuanto cuesta la matricula','contiene'),
('inscripcion','sacar matricula','contiene'),
('inscripcion','sacar la matricula','contiene'),
('inscripcion','matricularme','contiene'),
('inscripcion','matricula','exacta'),
('renovacion','renovar mi matricula','contiene'),
('renovacion','renovacion','exacta'),
('renovacion','cuanto cuesta renovar','contiene'),
('banco_requisitos','requisitos','contiene'),
('banco_requisitos','que necesito','contiene'),
('banco_requisitos','documentacion necesaria','contiene'),
('banco_sin-certificado','no tengo certificado','contiene'),
('banco_sin-certificado','perdi el certificado','contiene'),
('banco_sin-certificado','sin certificado','contiene'),
('banco_sin-certificado','no tengo diploma','contiene'),
('banco_con-certificado','tengo certificado','contiene'),
('banco_otra-matricula','matricula de otra institucion','contiene'),
('banco_otra-matricula','matricula vencida de otra','contiene'),
('banco_solicitar-evaluacion','solicitar evaluacion','contiene'),
('banco_solicitar-evaluacion','como rendir','contiene'),
('banco_solicitar-evaluacion','quiero rendir','contiene'),
('banco_evaluacion-error','no puedo ingresar a la evaluacion','contiene'),
('banco_evaluacion-error','error de evaluacion','contiene'),
('banco_aranceles','aranceles','exacta'),
('banco_aranceles','lista de precios','contiene'),
('banco_promocion','descuento','exacta'),
('banco_promocion','promocion','exacta'),
('banco_instalar','descargar credencial','contiene'),
('banco_instalar','instalar la aplicacion','contiene'),
('banco_instalar','como instalar','contiene'),
('banco_clave-error','matricula o clave incorrecta','contiene'),
('banco_clave-error','clave incorrecta','contiene'),
('banco_terminos','terminos y condiciones','contiene'),
('banco_mi-argentina','mi argentina','contiene'),
('banco_alcance','validez nacional','contiene'),
('banco_alcance','alcance nacional','contiene'),
('banco_privado','es oficial','contiene'),
('banco_privado','organismo estatal','contiene'),
('banco_privado','registro privado','contiene'),
('banco_garantia-marca','garantia del fabricante','contiene'),
('banco_garantia-marca','garantia de fabrica','contiene'),
('banco_categoria','que categoria','contiene'),
('banco_electricidad','certificado de electricidad','contiene'),
('banco_calificaciones','calificar al tecnico','contiene'),
('banco_pdf','certificado pdf','contiene'),
('banco_pdf','certificado de acreditacion','contiene'),
('banco_garantias','certificado de garantia','contiene'),
('banco_garantias','aplicacion de garantias','contiene'),
('banco_cuando-pagar','cuando se paga','contiene'),
('banco_cuando-pagar','cuando abono','contiene'),
('banco_cuando-pagar','como se abona','contiene'),
('banco_comprobante','comprobante de pago','contiene'),
('banco_comprobante','constancia de pago','contiene')) v(codigo,frase,tipo)
join public.respuestas_automaticas r on r.codigo=v.codigo
where not exists(select 1 from public.frases_respuestas_automaticas f where f.respuesta_id=r.id and f.frase=v.frase and f.tipo_coincidencia=v.tipo);
-- Prefer specific questions to generic enrollment phrases.
update public.respuestas_automaticas set prioridad=5 where codigo in ('banco_sin-certificado','banco_otra-matricula','banco_evaluacion-error','banco_clave-error','banco_garantia-marca');
update public.respuestas_automaticas set prioridad=8 where codigo in ('banco_requisitos','banco_con-certificado','banco_solicitar-evaluacion','banco_mi-argentina','banco_electricidad','banco_cuando-pagar','banco_comprobante');
update public.respuestas_automaticas set respuesta_plantilla='Hola. Para obtener tu matrícula RENACLI necesitamos DNI frente y dorso, foto tipo carnet con fondo claro, certificado de curso o matrícula anterior, correo y teléfono. Si no tenés certificado, podés solicitar una evaluación online. El valor vigente de primera matriculación es {{precio_inscripcion}}. El pago se realiza después de visualizar tu credencial digital. Podés continuar por este chat.' where codigo='inscripcion';
update public.respuestas_automaticas set respuesta_plantilla='La evaluación de RENACLI es online y de opción múltiple. Si ya solicitaste la evaluación, Administración debe habilitarla. Después podés ingresar en https://www.renacli.com.ar/evaluacion con tu número de trámite y DNI. No se confirma la aprobación hasta verificar el resultado.' where codigo='evaluacion';
