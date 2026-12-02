-- Allow only the backend to read the access metadata needed by the admin and credential app.
grant select (matriculado_id, habilitada, dispositivo_id, dispositivo_vinculado_at) on public.credenciales_app_tecnico to service_role;
