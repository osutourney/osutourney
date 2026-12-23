import enDashboard from "./locales/en/dashboard.json"
import esDashboard from "./locales/es/dashboard.json"
import { addDashboardMessages } from "./locales"

/**
 * The staff area messages (~120 KB per language). Importing this module adds them to `t()`;
 * screens outside the staff area only load `dashboard-shared.json`.
 */
addDashboardMessages({ en: enDashboard, es: esDashboard })
