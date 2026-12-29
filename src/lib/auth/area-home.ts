import { areaOf } from "./proxy-matcher"

// Dove riportare chi è finito su una pagina di errore o inesistente: la home
// dell'area in cui si trova. Fuori dalle aree si passa da "/", che manda chi
// è già entrato alla sua dashboard e gli altri all'accesso.
export function areaHome(pathname: string | null): { href: string; label: string } {
  switch (pathname ? areaOf(pathname) : null) {
    case "/admin":
      return { href: "/admin/dashboard", label: "Vai alla dashboard" }
    case "/teacher":
      return { href: "/teacher/dashboard", label: "Vai alla home" }
    case "/parent":
      return { href: "/parent/dashboard", label: "Vai alla home" }
    case "/tessere":
      return { href: "/tessere", label: "Vai alle tessere" }
    default:
      return { href: "/", label: "Vai alla pagina iniziale" }
  }
}
