"use client"

import Link from "next/link"
import { Menu, X } from "lucide-react"
import { useState } from "react"
import LogoRenacli from "./logo-renacli"

export function SiteHeader({ institucional = false }: { institucional?: boolean } = {}) {
  const [menuAbierto, setMenuAbierto] =
    useState(false)

  function cerrarMenu() {
    setMenuAbierto(false)
  }

  return (
    <header className="relative border-b border-primary/20 bg-primary text-primary-foreground">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-6 sm:py-6">
        <Link
          href="/"
          onClick={cerrarMenu}
          className="flex min-w-0 items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-primary sm:gap-4"
        >
          <LogoRenacli />
        </Link>

        {institucional && <nav className="rnc-header-links" aria-label="Accesos principales"><a href="#verificar">Verificar matrícula</a><a href="#credencial">Credencial digital</a><Link href="/tramite">Trámites</Link><Link href="/#convenios" className="hidden lg:inline">Convenios</Link><a href="#contacto">Contacto</a></nav>}
        <button
          type="button"
          onClick={() =>
            setMenuAbierto(
              (abierto) => !abierto
            )
          }
          aria-label={
            menuAbierto
              ? "Cerrar menú"
              : "Abrir menú"
          }
          aria-expanded={menuAbierto}
          aria-controls="menu-renacli"
          className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-primary-foreground/25 bg-primary-foreground/10 transition hover:bg-primary-foreground/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {menuAbierto ? (
            <X
              className="size-6"
              aria-hidden="true"
            />
          ) : (
            <Menu
              className="size-6"
              aria-hidden="true"
            />
          )}
        </button>
      </div>

      {menuAbierto ? (
        <nav
          id="menu-renacli"
          aria-label="Menú principal RENACLI"
          className="absolute right-4 top-[76px] z-50 w-[min(290px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-background text-foreground shadow-xl sm:right-6 sm:top-[88px]"
        >
          <Link
            href="/"
            onClick={cerrarMenu}
            className="block border-b border-border px-5 py-4 text-sm font-semibold transition hover:bg-muted"
          >
            Inicio / Verificar matrícula
          </Link>

          <Link href="/garantias" onClick={cerrarMenu} className="block border-b border-border bg-blue-50 px-5 py-4 text-sm font-bold text-[#1b3a6b] transition hover:bg-blue-100">
            Matriculados · Garantías de instalación
          </Link>

          <Link
            href="/#convenios"
            onClick={cerrarMenu}
            className="block border-b border-border px-5 py-4 text-sm font-semibold transition hover:bg-muted"
          >
            Convenios y alianzas institucionales
          </Link>

          <Link
            href="/reglamento"
            onClick={cerrarMenu}
            className="block border-b border-border px-5 py-4 text-sm font-semibold transition hover:bg-muted"
          >
            Reglamento General
          </Link>

          <Link
            href="/privacidad"
            onClick={cerrarMenu}
            className="block border-b border-border px-5 py-4 text-sm font-semibold transition hover:bg-muted"
          >
            Política de Privacidad
          </Link>

          <Link
            href="/administrador/acceso"
            onClick={cerrarMenu}
            className="block px-5 py-4 text-sm font-semibold transition hover:bg-muted"
          >
            Administración
          </Link>
        </nav>
      ) : null}

      <div
        aria-hidden="true"
        className="h-1 bg-accent"
      />
    </header>
  )
}
