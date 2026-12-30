import { OSUTOURNEY_DISCORD_INVITE } from "@/lib/osutourney-links"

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

const UPDATED = "2026-12-30"

const docs: Record<LegalLocale, Record<LegalDoc["id"], LegalDoc>> = {
  en: {
    terms: {
      id: "terms",
      title: "Terms of Service",
      updated: UPDATED,
      summary:
        "Rules for using OsuTourney to run and join osu! tournaments: accounts, licenses, donation perks and fair play.",
      sections: [
        {
          heading: "Acceptance",
          paragraphs: [
            "OsuTourney is operated by Lehenna S.A.S. de C.V. By using it you agree to these Terms, the osu! community rules, Discord’s terms when you link your account, and the rules of any tournament you join or staff.",
            "If you do not agree, do not use the service.",
          ],
        },
        {
          heading: "The service",
          paragraphs: [
            "OsuTourney provides tournament tooling: public portals, brackets, lobbies, an automated Bancho referee, match sheets, staff workflows, a Discord bot, an API and a desktop referee app.",
            "OsuTourney is not affiliated with osu!, ppy Pty Ltd or Discord.",
          ],
        },
        {
          heading: "Accounts",
          paragraphs: [
            "You sign in with osu!. To register for or organize tournaments you also need to link a Discord account.",
            "You are responsible for activity under your account, for your API keys and for the staff permissions you grant.",
          ],
        },
        {
          heading: "Organizers and prizes",
          paragraphs: [
            "Each organizer is responsible for the rules, decisions, prizes, fees and legal duties of their tournament. OsuTourney is not a party to those arrangements and does not guarantee them.",
            "Organizers must publish clear rules and handle registration and screening data with care.",
          ],
        },
        {
          heading: "Acceptable use",
          paragraphs: [
            "Do not abuse Bancho automation, scrape private data, circumvent license limits, harass others, or publish content that is illegal or that you have no rights to.",
            "We may limit or suspend accounts and tournaments that break these rules.",
          ],
        },
        {
          heading: "Edition licenses",
          paragraphs: [
            "Every tournament can open 2 new editions a year at no cost, with the whole automation and up to 2 refereed lobbies at once.",
            "Edition credits are a one-time purchase (no subscription). They stay with the tournament they were bought for and do not expire. One credit licenses one edition, raises it to 4 lobbies at once and unlocks custom covers; once used it cannot be moved to another edition.",
            "Payments are processed by Paddle, which acts as merchant of record. See the Refunds policy.",
          ],
        },
        {
          heading: "Donations and perks",
          paragraphs: [
            "Donations to the platform are voluntary and create no subscription. With them we may offer license perks, such as extra editions or lobbies, or discounts.",
            "Perks may change or be switched off at any time; what you already paid for, and credits already used, are not affected.",
          ],
        },
        {
          heading: "Availability and liability",
          paragraphs: [
            "The service is provided as is. We aim to keep it available but do not guarantee it: our own failures, or those of Bancho, Discord or other third parties, may affect a tournament.",
            "To the extent the law allows, we are not liable for indirect damages, prizes or tournament outcomes.",
          ],
        },
        {
          heading: "Changes",
          paragraphs: [
            "We may update these Terms; the “Last updated” date will change. Continued use means you accept them.",
          ],
        },
        {
          heading: "Contact",
          paragraphs: [
            "For legal matters, personal data or abuse reports, reach Lehenna S.A.S. de C.V. on the OsuTourney Discord: " + OSUTOURNEY_DISCORD_INVITE + "",
          ],
        },
      ],
    },
    privacy: {
      id: "privacy",
      title: "Privacy Policy",
      updated: UPDATED,
      summary:
        "Which personal data OsuTourney processes, why, who it is shared with and how to ask for correction or deletion.",
      sections: [
        {
          heading: "Controller",
          paragraphs: [
            "Lehenna S.A.S. de C.V. operates OsuTourney and is responsible for the personal data processed to provide the service.",
          ],
        },
        {
          heading: "Data we process",
          paragraphs: [
            "From osu!: identifier, username, avatar and country.",
            "From Discord, when you link it: identifier, username, avatar and the list of servers you belong to.",
            "From your activity: registrations, teams, availability and time zone, screening answers and results, staff roles, scores, comments, support tickets, files you upload and the audit trail of changes.",
            "From purchases: tournament, amount, date and transaction reference. We do not store card details.",
            "Technical: IP address and request data in server logs, for security and rate limits.",
          ],
        },
        {
          heading: "What is public",
          paragraphs: [
            "Tournament pages show the username, avatar, country, team and results of participants and staff.",
          ],
        },
        {
          heading: "Referee app",
          paragraphs: [
            "The Bancho IRC password you enter in the desktop app is kept in your system’s credential store and used to connect to Bancho directly.",
          ],
        },
        {
          heading: "Purposes and legal bases",
          paragraphs: [
            "Run tournaments, sign you in, enforce permissions, record purchases and keep the platform secure.",
            "Where GDPR applies, the bases are performance of a contract, legitimate interest in protecting the platform and consent for optional linking.",
          ],
        },
        {
          heading: "Sharing",
          paragraphs: [
            "With osu! (sign-in), Discord (linking and bot), Paddle (if you buy something) and the infrastructure providers we need. Your tournament staff see the operational data of the event. We do not sell personal data.",
          ],
        },
        {
          heading: "Retention and rights",
          paragraphs: [
            "Tournament and audit data are kept while the tournament needs them and for reasonable security periods.",
            "You can ask for access, correction or deletion of your account data on the OsuTourney Discord (" + OSUTOURNEY_DISCORD_INVITE + "), subject to legal duties and the integrity of results.",
          ],
        },
      ],
    },
    cookies: {
      id: "cookies",
      title: "Cookie Policy",
      updated: UPDATED,
      summary:
        "Cookies and local storage that keep you signed in and remember your preferences.",
      sections: [
        {
          heading: "Session cookies",
          paragraphs: [
            "`auth_access_token` and `auth_refresh_token` are HTTP-only cookies set by the API to keep you signed in. `auth_oauth_nonce` lasts up to ten minutes and protects sign-in and account linking. Account features need them.",
          ],
        },
        {
          heading: "Preferences",
          paragraphs: [
            "The `sidebar_state` cookie remembers for 7 days whether the side menu is open.",
            "Your browser’s local storage keeps theme, season and hemisphere, sounds and motion, time zone, preview volume, the last staff role used and that you dismissed the cookie notice.",
          ],
        },
        {
          heading: "Payments",
          paragraphs: [
            "Paying loads Paddle’s checkout, which may use its own cookies to process the payment and prevent fraud.",
          ],
        },
        {
          heading: "Analytics and ads",
          paragraphs: [
            "OsuTourney uses no third-party advertising or analytics cookies.",
          ],
        },
        {
          heading: "Managing cookies",
          paragraphs: [
            "You can clear site data in your browser: you are signed out and preferences go back to their defaults.",
          ],
        },
      ],
    },
    refunds: {
      id: "refunds",
      title: "Refunds Policy",
      updated: UPDATED,
      summary:
        "How purchases of edition credits and refund requests are handled.",
      sections: [
        {
          heading: "Purchases",
          paragraphs: [
            "Edition credits are a one-time purchase for one tournament. They do not renew and nothing is charged again.",
          ],
        },
        {
          heading: "Refunds",
          paragraphs: [
            "Unused credits can be refunded on request within 14 days of the purchase. A credit already used on an edition is not refunded, except where the law requires it or the charge was made in error.",
            "Ask for a refund on the OsuTourney Discord (" + OSUTOURNEY_DISCORD_INVITE + ") with the tournament and the transaction reference. Paddle returns the money to the same payment method.",
          ],
        },
        {
          heading: "Earlier donations",
          paragraphs: [
            "Time left on a donation made before licenses was turned into edition credits of the tournaments of that Discord server.",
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
            "OsuTourney first-party source code, © Lehenna S.A.S. de C.V., is published under the OsuTourney Community License 1.0 (LicenseRef-Osutourney-Community-1.0). You may read, study, fork, and run it for non-commercial purposes subject to this license.",
          ],
        },
        {
          heading: "Allowed non-commercial use",
          paragraphs: [
            "Non-commercial use — including running tournaments that earn no revenue, self-hosting for your community, study, and contributing patches — is allowed without a fee, provided attribution is preserved.",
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
        "Reglas para usar OsuTourney al organizar o participar en torneos de osu!: cuentas, licencias, ventajas por donación y juego limpio.",
      sections: [
        {
          heading: "Aceptación",
          paragraphs: [
            "OsuTourney es operado por Lehenna S.A.S. de C.V. Al usarlo aceptas estos Términos, las reglas de la comunidad de osu!, los términos de Discord cuando vinculas tu cuenta y las reglas de cada torneo en el que participes o formes parte del staff.",
            "Si no estás de acuerdo, no uses el servicio.",
          ],
        },
        {
          heading: "El servicio",
          paragraphs: [
            "OsuTourney ofrece herramientas de torneo: portales públicos, brackets, lobbies, árbitro automático en Bancho, hojas de partida, flujos de staff, bot de Discord, API y una app de escritorio para referees.",
            "OsuTourney no está afiliado a osu!, ppy Pty Ltd ni Discord.",
          ],
        },
        {
          heading: "Cuentas",
          paragraphs: [
            "Se inicia sesión con osu!. Para inscribirte u organizar torneos también debes vincular una cuenta de Discord.",
            "Eres responsable de la actividad de tu cuenta, de tus llaves de API y de los permisos de staff que otorgas.",
          ],
        },
        {
          heading: "Organizadores y premios",
          paragraphs: [
            "Cada organizador es responsable de las reglas, decisiones, premios, cuotas y obligaciones legales de su torneo. OsuTourney no es parte de esos acuerdos ni garantiza su cumplimiento.",
            "Los organizadores deben publicar reglas claras y tratar con respeto los datos de inscripciones y screenings.",
          ],
        },
        {
          heading: "Uso aceptable",
          paragraphs: [
            "No abuses de la automatización de Bancho, no extraigas datos privados, no evadas los límites de licencia, no acoses a otras personas ni publiques contenido ilegal o sobre el que no tengas derechos.",
            "Podemos limitar o suspender cuentas y torneos que incumplan estas reglas.",
          ],
        },
        {
          heading: "Licencias de edición",
          paragraphs: [
            "Cada torneo puede abrir 2 ediciones nuevas al año sin costo, con toda la automatización y hasta 2 lobbies arbitrados a la vez.",
            "Los créditos de edición son una compra de pago único (sin suscripción). Quedan en el torneo para el que se compraron y no caducan. Un crédito licencia una edición, sube a 4 los lobbies a la vez y habilita portadas propias; una vez usado no se puede pasar a otra edición.",
            "Paddle procesa los pagos como comercio registrado (merchant of record). Consulta la política de reembolsos.",
          ],
        },
        {
          heading: "Donaciones y ventajas",
          paragraphs: [
            "Las donaciones a la plataforma son voluntarias y no crean una suscripción. Con ellas podemos ofrecer ventajas en las licencias, como ediciones o lobbies extra o descuentos.",
            "Las ventajas pueden cambiar o desactivarse en cualquier momento; lo que ya hayas pagado o el crédito ya usado no se ve afectado.",
          ],
        },
        {
          heading: "Disponibilidad y responsabilidad",
          paragraphs: [
            "El servicio se ofrece tal como está. Buscamos que esté siempre disponible, pero no lo garantizamos: fallos propios, de Bancho, Discord u otros terceros pueden afectar un torneo.",
            "Hasta donde la ley lo permita, no respondemos por daños indirectos, premios ni resultados de un torneo.",
          ],
        },
        {
          heading: "Cambios",
          paragraphs: [
            "Podemos actualizar estos Términos; la fecha de “Última actualización” cambiará. Seguir usando el servicio implica aceptarlos.",
          ],
        },
        {
          heading: "Contacto",
          paragraphs: [
            "Para temas legales, datos personales o reportes de abuso, escribe a Lehenna S.A.S. de C.V. en el Discord de OsuTourney: " + OSUTOURNEY_DISCORD_INVITE + "",
          ],
        },
      ],
    },
    privacy: {
      id: "privacy",
      title: "Política de privacidad",
      updated: UPDATED,
      summary:
        "Qué datos personales trata OsuTourney, para qué, con quién se comparten y cómo pedir que se corrijan o borren.",
      sections: [
        {
          heading: "Responsable",
          paragraphs: [
            "Lehenna S.A.S. de C.V. opera OsuTourney y es responsable de los datos personales tratados para prestar el servicio.",
          ],
        },
        {
          heading: "Datos que tratamos",
          paragraphs: [
            "De osu!: identificador, nombre de usuario, avatar y país.",
            "De Discord, cuando lo vinculas: identificador, nombre de usuario, avatar y la lista de servidores a los que perteneces.",
            "De tu actividad: inscripciones, equipos, disponibilidad y zona horaria, respuestas y resultados de screening, roles de staff, puntajes, comentarios, tickets de soporte, archivos que subas y el registro de auditoría de los cambios.",
            "De compras: torneo, monto, fecha y referencia de la transacción. No guardamos datos de tarjeta.",
            "Técnicos: dirección IP y datos de la petición en registros del servidor, para seguridad y límites de uso.",
          ],
        },
        {
          heading: "Qué es público",
          paragraphs: [
            "Las páginas de un torneo muestran el nombre de usuario, avatar, país, equipo y resultados de quienes participan y forman parte del staff.",
          ],
        },
        {
          heading: "App de referee",
          paragraphs: [
            "La contraseña de IRC de Bancho que escribes en la app de escritorio se guarda en el almacén de credenciales de tu sistema y se usa para conectarse directamente a Bancho.",
          ],
        },
        {
          heading: "Para qué y con qué base",
          paragraphs: [
            "Operar torneos, iniciar sesión, aplicar permisos, registrar compras y mantener la seguridad.",
            "Cuando aplique el GDPR, las bases son la ejecución del contrato, el interés legítimo en proteger la plataforma y el consentimiento para vínculos opcionales.",
          ],
        },
        {
          heading: "Con quién se comparten",
          paragraphs: [
            "Con osu! (inicio de sesión), Discord (vinculación y bot), Paddle (si haces una compra) y los proveedores de infraestructura necesarios. El staff de tu torneo ve los datos operativos del evento. No vendemos datos personales.",
          ],
        },
        {
          heading: "Conservación y derechos",
          paragraphs: [
            "Los datos de torneos y auditoría se conservan mientras el torneo los necesite y por periodos razonables de seguridad.",
            "Puedes pedir acceso, corrección o borrado de los datos de tu cuenta en el Discord de OsuTourney (" + OSUTOURNEY_DISCORD_INVITE + "), sujeto a obligaciones legales y a la integridad de los resultados.",
          ],
        },
      ],
    },
    cookies: {
      id: "cookies",
      title: "Política de cookies",
      updated: UPDATED,
      summary:
        "Cookies y almacenamiento local para mantener la sesión y recordar tus preferencias.",
      sections: [
        {
          heading: "Cookies de sesión",
          paragraphs: [
            "`auth_access_token` y `auth_refresh_token` son cookies HTTP-only de la API que mantienen tu sesión. `auth_oauth_nonce` dura hasta diez minutos y protege el inicio de sesión y la vinculación de cuentas. Son necesarias para las funciones con cuenta; sin ellas no hay sesión.",
          ],
        },
        {
          heading: "Preferencias",
          paragraphs: [
            "La cookie `sidebar_state` recuerda durante 7 días si el menú lateral está abierto.",
            "En el almacenamiento local de tu navegador guardamos tema, temporada y hemisferio, sonidos y animaciones, zona horaria, volumen de las vistas previas, el último rol de staff usado y que ya viste el aviso de cookies.",
          ],
        },
        {
          heading: "Pagos",
          paragraphs: [
            "Al pagar se carga el checkout de Paddle, que puede usar sus propias cookies para procesar el pago y prevenir fraude.",
          ],
        },
        {
          heading: "Analítica y anuncios",
          paragraphs: [
            "OsuTourney no usa cookies publicitarias ni de analítica de terceros.",
          ],
        },
        {
          heading: "Gestión",
          paragraphs: [
            "Puedes borrar los datos del sitio desde tu navegador: se cierra la sesión y las preferencias vuelven a su valor inicial.",
          ],
        },
      ],
    },
    refunds: {
      id: "refunds",
      title: "Reembolsos",
      updated: UPDATED,
      summary:
        "Cómo se gestionan las compras de créditos de edición y las solicitudes de reembolso.",
      sections: [
        {
          heading: "Compras",
          paragraphs: [
            "Los créditos de edición son una compra de pago único para un torneo. No se renuevan y no se vuelve a cobrar nada.",
          ],
        },
        {
          heading: "Reembolsos",
          paragraphs: [
            "Los créditos sin usar se pueden reembolsar si se pide dentro de los 14 días posteriores a la compra. Un crédito ya usado en una edición no se reembolsa, salvo que la ley lo exija o el cobro haya sido un error.",
            "Pide el reembolso en el Discord de OsuTourney (" + OSUTOURNEY_DISCORD_INVITE + ") con el torneo y la referencia de la transacción. Paddle devuelve el dinero por el mismo medio de pago.",
          ],
        },
        {
          heading: "Donaciones anteriores",
          paragraphs: [
            "El tiempo que quedaba de una donación hecha antes de las licencias se convirtió en créditos de edición de los torneos de ese servidor de Discord.",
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
            "El código propio de OsuTourney, © Lehenna S.A.S. de C.V., se publica bajo la Licencia Comunitaria OsuTourney 1.0 (LicenseRef-Osutourney-Community-1.0). Puedes leerlo, estudiarlo, hacer fork y ejecutarlo con fines no comerciales según esta licencia.",
          ],
        },
        {
          heading: "Uso no comercial permitido",
          paragraphs: [
            "El uso no comercial —organizar torneos sin ingresos, auto-hospedarlo para tu comunidad, estudiarlo y aportar parches— es gratuito siempre que se conserve la atribución.",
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
