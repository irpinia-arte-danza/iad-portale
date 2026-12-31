"use server"

import { requireAdmin } from "@/lib/auth/require-admin"
import { emailQuotaBlock } from "@/lib/resend/send-quota"

// Per gli invii di gruppo che partono uno alla volta dal browser (ricevute,
// inviti): si chiede una volta sola, per tutto il gruppo, prima del primo
export async function checkEmailQuota(
  count: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAdmin()
  const block = await emailQuotaBlock(Math.trunc(Number(count) || 0))
  return block ? { ok: false, error: block } : { ok: true }
}
