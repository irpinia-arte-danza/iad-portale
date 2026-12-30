// L'invio automatico dei promemoria è spento (il cron non è in vercel.json):
// i solleciti si mandano a mano da Scadenze. Finché è false la scheda
// «Promemoria» non compare in Impostazioni; il codice resta. Per riaccenderlo
// servono tutti e due: questo a true e il cron in vercel.json.
export const AUTO_REMINDERS_ENABLED: boolean = false
