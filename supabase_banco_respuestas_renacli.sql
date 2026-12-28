create table if not exists public.renacli_respuestas_manuales (
 codigo text primary key default gen_random_uuid()::text,
 categoria text not null check(length(categoria) between 1 and 100),
 titulo text not null check(length(titulo) between 1 and 160),
 texto text not null check(length(texto) between 1 and 10000),
 actualizado_en timestamptz not null default now()
);
alter table public.renacli_respuestas_manuales enable row level security;
revoke all on public.renacli_respuestas_manuales from public,anon,authenticated;
grant select,insert,update,delete on public.renacli_respuestas_manuales to service_role;
insert into public.renacli_respuestas_manuales(codigo,categoria,titulo,texto) values
('inicio','Atención','Primer contacto','¡Hola! Gracias por comunicarte con RENACLI, Registro Nacional de Climatización y Refrigeración.
¿En qué podemos ayudarte?
1. Matriculación
2. Renovación
3. Ampliación
4. Evaluación
5. Requisitos
6. Verificación
7. Otras consultas'),
('info','Matriculación','Información y beneficios','❄️ *RENACLI | Matriculación*
Nuestra matrícula está destinada a técnicos e instaladores de climatización y refrigeración que deseen acreditar sus conocimientos y brindar confianza a sus clientes.
✅ Número individual de matrícula.
✅ Credencial digital con QR de verificación.
✅ Categoría técnica según conocimientos acreditados.
✅ Calificaciones de clientes.
✅ Solicitud de certificado PDF.
✅ Acceso a la aplicación de garantías de instalaciones.
Trámite online desde todo el país.
www.renacli.com.ar'),
('requisitos','Matriculación','Requisitos y documentación','📋 *Documentación necesaria*
• Foto del frente y dorso del DNI.
• Foto tipo carnet con fondo claro.
• Certificado de capacitación o credencial de otra institución.
• Correo electrónico y teléfono.
Si no tenés certificado, podés solicitar una evaluación.
Podés enviar la documentación por este medio o iniciar el trámite en https://www.renacli.com.ar/#contacto'),
('sin-certificado','Matriculación','Experiencia sin certificado o certificado perdido','No es indispensable contar con un certificado. Si tenés experiencia en el rubro o perdiste tu certificado, podés acreditar tus conocimientos mediante una evaluación online de RENACLI. Si la aprobás, podremos continuar con tu matriculación.'),
('con-certificado','Matriculación','Tengo certificado de curso','Envianos una foto de tu certificado para evaluar su contenido y determinar la categoría correspondiente. Si acredita los conocimientos requeridos, no será necesario realizar una evaluación adicional.'),
('otra-matricula','Matriculación','Matrícula de otra institución','Podemos evaluar tu credencial anterior, incluso si está vencida, para gestionar una matriculación en RENACLI. Necesitamos foto del frente y dorso de la credencial y del DNI, foto tipo carnet con fondo claro, correo y teléfono. Te informaremos la categoría correspondiente.'),
('solicitar-evaluacion','Evaluaciones','Cómo solicitar la evaluación','📝 *Evaluación RENACLI*
1. Ingresá a https://www.renacli.com.ar/#contacto
2. Seleccioná Evaluación y completá tus datos y DNI.
3. Guardá el número de trámite.
4. Avisanos para habilitarte la evaluación.
Una vez habilitada, ingresá con tu número de trámite y DNI. Es online, de opción múltiple y podrás conocer el resultado al finalizar.'),
('evaluacion-habilitada','Evaluaciones','Evaluación habilitada','✅ Tu evaluación RENACLI ya está habilitada.
Ingresá en https://www.renacli.com.ar/evaluacion con tu número de trámite y DNI. Al finalizar, avisanos para verificar el resultado y continuar.'),
('evaluacion-aprobada','Evaluaciones','Evaluación aprobada','¡Felicitaciones! Aprobaste la evaluación de conocimientos. Podemos continuar con la matriculación. Verificaremos tu documentación y te informaremos cómo activar tu credencial digital.'),
('evaluacion-error','Evaluaciones','Error de acceso o número de trámite','Verificá el número de trámite completo y el DNI con el que realizaste la solicitud. Si no encontrás tu número o continúa el error, avisanos para revisar tus datos. Podés enviarnos una captura del error sin mostrar claves.'),
('aranceles','Pagos y aranceles','Precios vigentes','💳 *Aranceles RENACLI*
{{aranceles}}
La matrícula tiene vigencia de un año. Los aranceles futuros serán los vigentes al momento del trámite.'),
('promocion','Pagos y aranceles','Promoción vigente','❄️ *RENACLI | Matriculación*
{{promocion_alta}}
Incluye la matrícula por un año, credencial digital, verificación, calificaciones y acceso a la aplicación de garantías.'),
('instalar','Credencial digital','Instalar credencial digital','📲 *Instalá tu credencial RENACLI*
Ingresá desde el teléfono que vas a vincular:
https://renacli-credencial.vercel.app/instalar
Instalá la aplicación, ingresá tu matrícula completa (incluidas las letras RNC) y el código de vinculación que te proporcionemos. Leé y aceptá los términos y condiciones. Verificá tus datos y avisanos cuando hayas ingresado. No compartas tu código.'),
('vincular','Credencial digital','Datos de vinculación','🔐 *Activación de tu credencial*
Matrícula: [MATRÍCULA]
Código de vinculación: [CLAVE]
https://renacli-credencial.vercel.app/instalar
Ingresá ambos datos respetando mayúsculas y minúsculas. El código es personal.'),
('clave-error','Credencial digital','Matrícula o clave incorrecta','Verificá que tu número incluya RNC y el guion, y que el código respete mayúsculas y minúsculas. Si el problema continúa, avisanos para revisar la vinculación.'),
('terminos','Credencial digital','Aceptar términos y condiciones','Para completar la activación de tu credencial, leé y aceptá los términos y condiciones de RENACLI. Esto permite habilitar las funciones correspondientes y la verificación de tus datos. Avisanos cuando lo hayas realizado.'),
('cambio-telefono','Credencial digital','Cambio, robo o pérdida del teléfono','La credencial se vincula a un solo teléfono. Si cambiás de dispositivo o sufrís un robo o extravío, comunicate con RENACLI. Tras verificar tu identidad, podremos desvincular el dispositivo anterior y generar una nueva vinculación. No necesitás matricularte nuevamente.'),
('mi-argentina','Credencial digital','¿Figura en Mi Argentina?','La matrícula RENACLI no está integrada en Mi Argentina. Contamos con nuestra propia aplicación de credencial digital, donde podés visualizar tu foto, matrícula, categoría, vencimiento y estado. Tus clientes pueden verificar tu registro mediante el QR.'),
('alcance','Categorías y vigencia','Alcance nacional','RENACLI es un registro de alcance nacional. Podés matricularte desde cualquier provincia y tu registro se puede verificar online desde todo el país. No sustituye las habilitaciones específicas exigibles en determinadas jurisdicciones o actividades.'),
('privado','Categorías y vigencia','Registro privado y habilitación oficial','RENACLI es un registro privado de técnicos de climatización y refrigeración. Su matrícula acredita que estás registrado y cumpliste nuestros requisitos. No constituye una habilitación estatal ni reemplaza otras autorizaciones legalmente exigibles.'),
('garantia-marca','Servicios y beneficios','Garantías de equipos nuevos','Tu matrícula RENACLI permite identificar y verificar tu registro como técnico. Podés utilizar estos datos cuando se solicite identificar al instalador. Cada fabricante establece sus condiciones de garantía y puede exigir instaladores autorizados o certificaciones específicas. Consultá los requisitos de la marca.'),
('categoria','Categorías y vigencia','Categoría técnica asignada','La categoría se determina según conocimientos y especialidades acreditados mediante certificados o evaluaciones. Te informaremos la categoría exacta antes de finalizar el trámite. Si realizás nuevas capacitaciones, podrás solicitar una ampliación conservando tu número.'),
('ampliacion','Categorías y vigencia','Ampliación de categoría','Si adquiriste nuevos conocimientos o realizaste nuevas capacitaciones, envianos los certificados para evaluar una ampliación. Conservarás tu matrícula y su vencimiento vigente. El costo será el arancel aplicable al cambio de categoría.'),
('electricidad','Categorías y vigencia','Certificado de electricidad','RENACLI acredita conocimientos de climatización y refrigeración. Los certificados de electricidad complementan tu formación, pero por sí solos no permiten ampliar una categoría de refrigeración ni obtener una habilitación como electricista.'),
('renovacion','Categorías y vigencia','Vigencia y renovación anual','La matrícula RENACLI tiene vigencia de un año. Consultá el vencimiento en tu credencial. Para mantenerla vigente deberás renovarla anualmente. No se realizan cobros mensuales por el período acreditado.'),
('calificaciones','Servicios y beneficios','Calificaciones de clientes','⭐ Tu credencial permite que tus clientes valoren tus trabajos. Compartiles el acceso para que califiquen tu servicio y contribuyan a fortalecer tu reputación profesional. Las calificaciones son independientes de tu categoría técnica.'),
('pdf','Servicios y beneficios','Certificado de acreditación PDF','Podés solicitar un certificado de acreditación en PDF con código único de validación para comprobar su autenticidad y vigencia. Podrás presentarlo ante clientes o entidades que lo soliciten.'),
('garantias','Servicios y beneficios','Aplicación de garantías','🛠️ *Certificados de garantía RENACLI*
Podés generar garantías de instalaciones, digitales con firma del técnico y cliente en pantalla, o para imprimir.
Ingresá con matrícula y DNI en https://www.renacli.com.ar/garantias
Podés usarla en la web o instalarla. Es opcional.'),
('cuando-pagar','Pagos y aranceles','Cuándo se abona','Primero gestionamos tu registro y te proporcionamos los datos de vinculación. Una vez que puedas visualizar la credencial, te indicaremos cómo abonar. Para las nuevas altas provisorias, tenés un máximo de 3 horas desde la generación de la solicitud para abonar e informar el pago. Si no se registra el pago o su aviso en ese plazo, el acceso se deshabilitará y el teléfono será desvinculado.'),
('pendiente','Pagos y aranceles','Pago pendiente','Hola, te contactamos desde RENACLI porque el pago de tu matrícula todavía figura pendiente de acreditación. Si ya abonaste, avisanos para verificarlo. Si aún no lo hiciste, utilizá el enlace que te proporcionamos. Estamos a disposición ante cualquier inconveniente.'),
('acreditado','Pagos y aranceles','Pago acreditado','✅ *Pago acreditado*
Te informamos que el pago de tu matrícula RENACLI fue acreditado correctamente. Gracias por formar parte de nuestro registro. Desde la credencial podrás compartir la verificación de tu matrícula y solicitar calificaciones a tus clientes. ¡Mucho éxito!'),
('comprobante','Pagos y aranceles','Comprobante y facturación','Una vez acreditado el pago, RENACLI podrá emitir la constancia correspondiente. Si necesitás factura fiscal, informanos y envianos tus datos de facturación para gestionar la solicitud. La constancia de pago no es una factura fiscal.'),
('verificar','Servicios y beneficios','Verificar matrícula','🔎 Ingresá en https://www.renacli.com.ar/ y buscá la sección de verificación. Escribí el número completo de matrícula o escaneá el QR de la credencial para consultar su estado y los datos habilitados.'),
('seguimiento','Atención','Seguimiento de consultas','Hola, te contactamos desde RENACLI por tu consulta sobre matriculación. ¿Pudiste reunir la documentación o tenés alguna duda sobre el procedimiento? Estamos a disposición para ayudarte a continuar.'),
('origen','Atención','Cómo nos conociste','¿Cómo conociste RENACLI? ¿Facebook, Instagram, Google, una institución de capacitación, recomendación de otro técnico u otro medio? Esto nos ayuda a conocer las promociones que podrían corresponderte y mejorar nuestra atención.'),
('bienvenida','Atención','Bienvenida al matriculado','❄️ *¡Bienvenido a RENACLI!*
Gracias por confiar en nosotros y formar parte del Registro Nacional de Climatización y Refrigeración. Nuestro objetivo es acompañarte en tu crecimiento profesional y brindar herramientas para fortalecer tu imagen y la confianza de tus clientes.
¡Excelente temporada!
Equipo RENACLI
www.renacli.com.ar')
on conflict(codigo) do nothing;
-- New drafts are deliberately inactive and have no detection phrases.
-- Transaction-specific confirmations remain manual until reviewed.
insert into public.respuestas_automaticas(codigo,titulo,categoria,respuesta_plantilla,prioridad,activo,es_fallback,requiere_intervencion)
select 'banco_'||codigo,titulo,categoria,case when codigo in ('aranceles','promocion') then 'Consultanos por los aranceles y descuentos vigentes para tu trámite.' else texto end,500,false,false,true
from public.renacli_respuestas_manuales
where codigo in ('inicio','info','requisitos','sin-certificado','con-certificado','otra-matricula','solicitar-evaluacion','evaluacion-habilitada','evaluacion-aprobada','evaluacion-error','aranceles','promocion','instalar','vincular','clave-error','terminos','cambio-telefono','mi-argentina','alcance','privado','garantia-marca','categoria','ampliacion','electricidad','renovacion','calificaciones','pdf','garantias','cuando-pagar','pendiente','acreditado','comprobante','verificar','seguimiento','origen','bienvenida')
and not exists(select 1 from public.respuestas_automaticas a where a.codigo='banco_'||renacli_respuestas_manuales.codigo);
