/** ISO 3166-1 alpha-2 codes used by the tournament region picker. */
export const COUNTRY_CODES = (
  "DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW " +
  "AF AM AZ BH BD BT BN KH CN GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE " +
  "AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA " +
  "AG BS BB BZ CA CR CU DM DO SV GD GT HT HN JM MX NI PA KN LC VC TT US " +
  "AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU " +
  "AR BO BR CL CO EC GY PY PE SR UY VE"
).trim().split(/\s+/)

export function flagImageUrl(code: string, width = 160) {
  return `https://flagcdn.com/w${width}/${code.trim().toLowerCase()}.png`
}

export function countryName(code: string, locale = "en") {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code.toUpperCase()) ?? code
  } catch {
    return code
  }
}
