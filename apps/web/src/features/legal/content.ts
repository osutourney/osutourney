export type LegalSection = { heading: string; paragraphs: string[] }

export type LegalDoc = {
  id: "terms" | "privacy" | "cookies" | "refunds" | "license"
  title: string
  updated: string
  summary: string
  sections: LegalSection[]
}

type LegalLocale = "en" | "es"

/** Full legal prose ships in EN/ES; other UI locales fall back to English body. */
function localeOf(lng: string): LegalLocale {
  const code = lng.toLowerCase().split("-")[0] ?? "en"
  return code === "es" ? "es" : "en"
}

const UPDATED = "2026-11-28"

const docs: Record<LegalLocale, Record<LegalDoc["id"], LegalDoc>> = {
  en: {
    terms: {
      id: "terms",
      title: "Terms of Service",
      updated: UPDATED,
      summary:
        "Rules for using OsuTourney to run and join osu! tournaments, including Discord identity, voluntary donations, and fair play.",
      sections: [
        {
          heading: "Acceptance",
          paragraphs: [
            "By accessing OsuTourney you agree to these Terms, Discord’s Terms of Service, osu! community guidelines, and the rules of any tournament you join or staff.",
            "If you do not agree, do not use the service.",
          ],
        },
        {
          heading: "The service",
          paragraphs: [
            "OsuTourney provides tournament tooling: public portals, brackets, lobbies, sheets, staff workflows, and related APIs operated by Nest services.",
            "Every tournament feature is free for every Discord guild. Optional donations support the project but never gate or restrict features.",
          ],
        },
        {
          heading: "Accounts",
          paragraphs: [
            "You authenticate with Discord. Optional osu! linking may be required by tournament staff for eligibility.",
            "You are responsible for activity under your Discord account and for keeping staff permissions appropriate inside each guild.",
          ],
        },
        {
          heading: "Acceptable use",
          paragraphs: [
            "Do not abuse Bancho automation, scrape private data, circumvent entitlements, harass participants, or publish CSAM or other illegal content.",
            "Tournament hosts must publish clear rules and respect player privacy for registrations and screenings.",
          ],
        },
        {
          heading: "Donations",
          paragraphs: [
            "Donations are voluntary $5 USD support for one month. They are not a purchase, a subscription, or a feature unlock.",
            "No plan gating or checkout exists in the web app. See the donation info page and the Refunds policy for details.",
          ],
        },
        {
          heading: "Availability & changes",
          paragraphs: [
            "We aim for high availability but do not guarantee uninterrupted service. Realtime, Bancho, Discord, and third-party outages may affect tournaments.",
            "We may update these Terms; the “Last updated” date will change. Continued use after updates constitutes acceptance.",
          ],
        },
        {
          heading: "Contact",
          paragraphs: [
            "For legal or abuse reports, contact the platform operators via the Discord community linked from the site.",
          ],
        },
      ],
    },
    privacy: {
      id: "privacy",
      title: "Privacy Policy",
      updated: UPDATED,
      summary:
        "How OsuTourney processes osu! identity, linked Discord data, tournament records, and session cookies on the API host.",
      sections: [
        {
          heading: "Who we are",
          paragraphs: [
            "OsuTourney operates the web app and Nest API used to manage osu! tournaments. This policy describes personal data processed to provide that service.",
          ],
        },
        {
          heading: "Data we process",
          paragraphs: [
            "osu! account identifiers, username, avatar, and country needed for login, eligibility, rankings, and lobby scoring.",
            "Discord account identifiers, username, avatar, and guild membership when you link Discord, which is required to register for or organize tournaments.",
            "Tournament operational data: registrations, teams, staff roles, match scores, sheets, and audit logs generated while you use the product.",
            "Donation records (guild id, amount, and month of support) when voluntarily provided — no card details are stored by us.",
          ],
        },
        {
          heading: "Cookies & sessions",
          paragraphs: [
            "Authentication uses HTTP-only cookies (`auth_access_token`, `auth_refresh_token`) set by the API host with credentials included from the browser.",
            "Theme preference may be stored locally in your browser. See the Cookies page for details.",
          ],
        },
        {
          heading: "Purposes & legal bases",
          paragraphs: [
            "Operate tournaments, authenticate users, enforce staff permissions, record voluntary donations, and keep security/audit trails.",
            "Where GDPR/UK GDPR applies, processing is based on contract performance, legitimate interests in securing the platform, and consent where required for optional linking.",
          ],
        },
        {
          heading: "Sharing",
          paragraphs: [
            "We share data with osu! (login), Discord (account linking), payment providers only when a donation is processed through them, and infrastructure providers needed to host the API and web app.",
            "Tournament staff in your guild can see operational data required to run their event. We do not sell personal data.",
          ],
        },
        {
          heading: "Retention & rights",
          paragraphs: [
            "Tournament and audit data are retained while the guild/event needs them and for legitimate security periods afterward.",
            "You may request access, correction, or deletion of account-linked data via support, subject to legal retention and tournament integrity needs.",
          ],
        },
      ],
    },
    cookies: {
      id: "cookies",
      title: "Cookie Policy",
      updated: UPDATED,
      summary:
        "Cookies and local storage used for authentication, preferences, and a one-time cookie notice.",
      sections: [
        {
          heading: "Essential authentication cookies",
          paragraphs: [
            "`auth_access_token` and `auth_refresh_token` are HTTP-only cookies set by the Nest API. They keep you signed in and are sent only with credentialed requests to the API origin. `auth_oauth_nonce` lasts up to ten minutes and protects the sign-in and account-linking round trip.",
            "These cookies are required for dashboard, billing, sheets, and other authenticated features. Disabling them logs you out.",
          ],
        },
        {
          heading: "Local preferences",
          paragraphs: [
            "Theme (light/dark) is stored in local browser storage so your preference survives reloads.",
            "A cookie-notice acknowledgment key may be stored locally after you dismiss the banner so we do not show it on every visit.",
          ],
        },
        {
          heading: "Analytics & ads",
          paragraphs: [
            "OsuTourney does not set third-party advertising cookies in the default product build.",
          ],
        },
        {
          heading: "Managing cookies",
          paragraphs: [
            "You can clear site data in your browser. Clearing API cookies ends your session. Clearing local storage resets theme and the cookie notice.",
          ],
        },
      ],
    },
    refunds: {
      id: "refunds",
      title: "Refunds & Donation Policy",
      updated: UPDATED,
      summary:
        "How voluntary $5 USD donations, legacy entitlement records, and refund requests are handled.",
      sections: [
        {
          heading: "Donations",
          paragraphs: [
            "Donations are voluntary $5 USD support for one month. They do not create an entitlement, unlock features, or renew automatically.",
          ],
        },
        {
          heading: "Checkout",
          paragraphs: [
            "The web app no longer offers checkout. If a legacy payment record exists, contact support with the guild id and transaction reference.",
          ],
        },
        {
          heading: "Cancellations",
          paragraphs: [
            "There is nothing to cancel: donations are one-month support and do not renew. Legacy entitlement records may remain visible as read-only status on the billing page.",
          ],
        },
        {
          heading: "Refunds",
          paragraphs: [
            "Because donations are voluntary and not a purchase of features, refund requests are handled case by case by the platform operators and applicable law.",
            "Contact support promptly with the guild id and transaction reference if you were charged in error.",
          ],
        },
        {
          heading: "Ops overrides",
          paragraphs: [
            "Platform operators may adjust legacy entitlement records for support cases. Those actions are audited on the API.",
          ],
        },
      ],
    },
    license: {
      id: "license",
      title: "OsuTourney Community License 1.0",
      updated: UPDATED,
      summary:
        "Source-available license: non-commercial use with attribution is free; commercial use requires a written money or sponsorship agreement.",
      sections: [
        {
          heading: "Source available",
          paragraphs: [
            "OsuTourney first-party source code is published under the OsuTourney Community License 1.0 (LicenseRef-Osutourney-Community-1.0). You may read, study, fork, and run it for non-commercial purposes subject to this license.",
          ],
        },
        {
          heading: "Allowed non-commercial use",
          paragraphs: [
            "Non-commercial use — including running tournaments, self-hosting for your community, study, and contributing patches — is allowed without a fee, provided attribution is preserved.",
          ],
        },
        {
          heading: "Commercial use requires written authorization",
          paragraphs: [
            "Commercial use requires prior written authorization from the copyright holders through a money or sponsorship agreement. Ask the platform operators before any commercial deployment, redistribution as a paid product, or paid hosting of OsuTourney.",
            "Non-monetary contributions such as code, design, documentation, translations, or community help are welcome but do not count as a money or sponsorship agreement and do not grant commercial rights.",
          ],
        },
        {
          heading: "Attribution",
          paragraphs: [
            "You must keep copyright notices, the project name, and a link to the original source in any copy, fork, or derivative. Do not present the work as solely your own.",
          ],
        },
        {
          heading: "No relicensing",
          paragraphs: [
            "You may not relicense OsuTourney source code under a different license, including permissive or proprietary licenses, without written permission from the copyright holders.",
          ],
        },
      ],
    },
  },
  es: {
    terms: {
      id: "terms",
      title: "Términos del servicio",
      updated: UPDATED,
      summary:
        "Reglas para usar OsuTourney al organizar o participar en torneos de osu!, incluyendo Discord, donaciones voluntarias y juego limpio.",
      sections: [
        {
          heading: "Aceptación",
          paragraphs: [
            "Al usar OsuTourney aceptas estos Términos, los de Discord, las normas de la comunidad de osu! y las reglas de cada torneo en el que participes o staffees.",
            "Si no estás de acuerdo, no uses el servicio.",
          ],
        },
        {
          heading: "El servicio",
          paragraphs: [
            "OsuTourney ofrece herramientas de torneo: portales públicos, brackets, lobbies, sheets, flujos de staff y APIs Nest asociadas.",
            "Todas las funciones de torneo son gratis para cada guild de Discord. Las donaciones opcionales apoyan el proyecto pero nunca bloquean ni restringen funciones.",
          ],
        },
        {
          heading: "Cuentas",
          paragraphs: [
            "La autenticación es con Discord. El enlace opcional a osu! puede exigirlo el staff para elegibilidad.",
            "Eres responsable de la actividad bajo tu cuenta de Discord y de los permisos de staff en cada guild.",
          ],
        },
        {
          heading: "Uso aceptable",
          paragraphs: [
            "No abuses de la automatización Bancho, no extraigas datos privados, no evadas entitlements, no acoses participantes ni publiques contenido ilegal.",
            "Los hosts deben publicar reglas claras y respetar la privacidad en registros y screenings.",
          ],
        },
        {
          heading: "Donaciones",
          paragraphs: [
            "Las donaciones son apoyo voluntario de $5 USD por un mes. No son una compra, una suscripción ni un desbloqueo de funciones.",
            "No hay bloqueos por plan ni checkout en la web. Consulta la página de donaciones y la política de reembolsos.",
          ],
        },
        {
          heading: "Disponibilidad y cambios",
          paragraphs: [
            "Buscamos alta disponibilidad, pero no garantizamos servicio ininterrumpido. Caídas de realtime, Bancho, Discord u otros terceros pueden afectar torneos.",
            "Podemos actualizar estos Términos; la fecha “Última actualización” cambiará. Seguir usando el servicio implica aceptación.",
          ],
        },
        {
          heading: "Contacto",
          paragraphs: [
            "Para temas legales o reportes de abuso, contacta a los operadores a través de la comunidad Discord enlazada desde el sitio.",
          ],
        },
      ],
    },
    privacy: {
      id: "privacy",
      title: "Política de privacidad",
      updated: UPDATED,
      summary:
        "Cómo OsuTourney trata identidad de osu!, datos vinculados de Discord, registros de torneo y cookies de sesión en el host de la API.",
      sections: [
        {
          heading: "Quiénes somos",
          paragraphs: [
            "OsuTourney opera la web y la API Nest para gestionar torneos de osu!. Esta política describe los datos personales tratados para prestar ese servicio.",
          ],
        },
        {
          heading: "Datos que tratamos",
          paragraphs: [
            "Identificadores de osu!, nombre de usuario, avatar y país necesarios para login, elegibilidad, rankings y scoring de lobby.",
            "Identificadores de Discord, nombre de usuario, avatar y membresía de guild cuando vinculas Discord, requisito para inscribirte u organizar torneos.",
            "Datos operativos del torneo: registros, equipos, roles de staff, scores, sheets y auditoría generada al usar el producto.",
            "Registros de donaciones (guild id, monto y mes de apoyo) cuando se aportan voluntariamente — no guardamos datos de tarjeta.",
          ],
        },
        {
          heading: "Cookies y sesiones",
          paragraphs: [
            "La autenticación usa cookies HTTP-only (`auth_access_token`, `auth_refresh_token`) en el host de la API, enviadas con `credentials: include` desde el navegador.",
            "La preferencia de tema puede guardarse en almacenamiento local. Ver la página de Cookies.",
          ],
        },
        {
          heading: "Finalidades",
          paragraphs: [
            "Operar torneos, autenticar usuarios, aplicar permisos de staff, registrar donaciones voluntarias y mantener trazas de seguridad.",
            "Cuando aplique GDPR, las bases son ejecución de contrato, interés legítimo en asegurar la plataforma y consentimiento cuando se requiera para vínculos opcionales.",
          ],
        },
        {
          heading: "Compartición",
          paragraphs: [
            "Compartimos datos con osu! (login), Discord (vinculación de cuenta), proveedores de pago solo si una donación se procesa con ellos y proveedores de infraestructura necesarios.",
            "El staff del guild ve los datos operativos del evento. No vendemos datos personales.",
          ],
        },
        {
          heading: "Conservación y derechos",
          paragraphs: [
            "Los datos de torneo y auditoría se conservan mientras el guild/evento los necesite y por periodos de seguridad legítimos.",
            "Puedes solicitar acceso, corrección o borrado de datos ligados a tu cuenta vía soporte, sujeto a retención legal e integridad del torneo.",
          ],
        },
      ],
    },
    cookies: {
      id: "cookies",
      title: "Política de cookies",
      updated: UPDATED,
      summary:
        "Cookies y almacenamiento local usados para autenticación, preferencias y el aviso de cookies.",
      sections: [
        {
          heading: "Cookies esenciales de autenticación",
          paragraphs: [
            "`auth_access_token` y `auth_refresh_token` son cookies HTTP-only de la API Nest. Mantienen la sesión y solo se envían a la API con credenciales. `auth_oauth_nonce` dura hasta diez minutos y protege el inicio de sesión y la vinculación de cuentas.",
            "Son necesarias para dashboard, billing, sheets y otras funciones autenticadas. Desactivarlas cierra la sesión.",
          ],
        },
        {
          heading: "Preferencias locales",
          paragraphs: [
            "El tema (claro/oscuro) se guarda en almacenamiento local del navegador.",
            "Tras aceptar el aviso de cookies, guardamos una clave local para no mostrar el banner en cada visita.",
          ],
        },
        {
          heading: "Analítica y anuncios",
          paragraphs: [
            "La build por defecto de OsuTourney no establece cookies publicitarias de terceros.",
          ],
        },
        {
          heading: "Gestión",
          paragraphs: [
            "Puedes borrar los datos del sitio en el navegador. Borrar cookies de la API cierra la sesión; borrar local storage reinicia tema y el aviso.",
          ],
        },
      ],
    },
    refunds: {
      id: "refunds",
      title: "Reembolsos y donaciones",
      updated: UPDATED,
      summary:
        "Cómo se gestionan las donaciones voluntarias de $5 USD, los registros de entitlement antiguos y las solicitudes de reembolso.",
      sections: [
        {
          heading: "Donaciones",
          paragraphs: [
            "Las donaciones son apoyo voluntario de $5 USD por un mes. No crean entitlements, desbloquean funciones ni se renuevan automáticamente.",
          ],
        },
        {
          heading: "Checkout",
          paragraphs: [
            "La web ya no ofrece checkout. Si existe un registro de pago antiguo, contacta soporte con el guild id y la referencia de transacción.",
          ],
        },
        {
          heading: "Cancelaciones",
          paragraphs: [
            "No hay nada que cancelar: las donaciones son apoyo de un mes y no se renuevan. Los registros antiguos pueden seguir visibles como estado de solo lectura en la página de billing.",
          ],
        },
        {
          heading: "Reembolsos",
          paragraphs: [
            "Como las donaciones son voluntarias y no una compra de funciones, las solicitudes de reembolso se atienden caso por caso según la legislación aplicable.",
            "Contacta soporte pronto con el guild id y la referencia de transacción si hubo un cobro erróneo.",
          ],
        },
        {
          heading: "Overrides de ops",
          paragraphs: [
            "Los operadores pueden ajustar registros de entitlement antiguos en casos de soporte. Esas acciones quedan auditadas en la API.",
          ],
        },
      ],
    },
    license: {
      id: "license",
      title: "Licencia Comunitaria OsuTourney 1.0",
      updated: UPDATED,
      summary:
        "Licencia de código disponible: uso no comercial con atribución es gratuito; el uso comercial requiere un acuerdo escrito de dinero o patrocinio.",
      sections: [
        {
          heading: "Código disponible",
          paragraphs: [
            "El código propio de OsuTourney se publica bajo la Licencia Comunitaria OsuTourney 1.0 (LicenseRef-Osutourney-Community-1.0). Puedes leerlo, estudiarlo, hacer fork y ejecutarlo con fines no comerciales según esta licencia.",
          ],
        },
        {
          heading: "Uso no comercial permitido",
          paragraphs: [
            "El uso no comercial —organizar torneos, auto-hospedarlo para tu comunidad, estudiarlo y aportar parches— es gratuito siempre que se conserve la atribución.",
          ],
        },
        {
          heading: "El uso comercial requiere autorización escrita",
          paragraphs: [
            "El uso comercial requiere autorización escrita previa de los titulares mediante un acuerdo de dinero o patrocinio. Consulta a los operadores antes de cualquier despliegue comercial, redistribución como producto de pago o hosting de pago de OsuTourney.",
            "Las contribuciones no monetarias como código, diseño, documentación, traducciones o ayuda comunitaria son bienvenidas, pero no cuentan como acuerdo de dinero o patrocinio ni otorgan derechos comerciales.",
          ],
        },
        {
          heading: "Atribución",
          paragraphs: [
            "Debes conservar los avisos de copyright, el nombre del proyecto y un enlace al código original en cada copia, fork o derivado. No presentes la obra como exclusivamente tuya.",
          ],
        },
        {
          heading: "Sin relicenciamiento",
          paragraphs: [
            "No puedes relicenciar el código de OsuTourney bajo otra licencia, incluidas licencias permisivas o propietarias, sin permiso escrito de los titulares.",
          ],
        },
      ],
    },
  },
}

export function getLegalDoc(id: LegalDoc["id"], lng: string): LegalDoc {
  return docs[localeOf(lng)][id]!
}
