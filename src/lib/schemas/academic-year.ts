import { z } from "zod"

const LABEL_REGEX = /^\d{4}-\d{4}$/

export const academicYearSchema = z
  .object({
    label: z
      .string()
      .trim()
      .regex(LABEL_REGEX, { message: 'Formato "YYYY-YYYY" (es. 2025-2026)' }),
    startDate: z.date(),
    endDate: z.date(),
    associationFeeEur: z
      .number()
      .min(0, { message: "Contributo non valido" })
      .max(1000),
    monthlyRenewalDay: z
      .number()
      .int()
      .min(1)
      .max(31)
      .optional(),
  })
  .refine((d) => d.startDate < d.endDate, {
    message: "Data fine deve essere successiva all'inizio",
    path: ["endDate"],
  })
  .refine(
    (d) => {
      const [start, end] = d.label.split("-").map(Number)
      return end === start + 1
    },
    {
      message: "I due anni devono essere consecutivi (es. 2025-2026)",
      path: ["label"],
    },
  )
  // «2027-2028» con le date del 2026 nasceva senza una parola: l'anno
  // diventava corrente nel momento sbagliato
  .superRefine((d, ctx) => {
    const [start, end] = d.label.split("-").map(Number)
    if (end !== start + 1) return
    if (d.startDate.getUTCFullYear() !== start) {
      ctx.addIssue({
        code: "custom",
        message: `L'anno ${d.label} deve iniziare nel ${start}`,
        path: ["startDate"],
      })
    }
    if (d.endDate.getUTCFullYear() !== end) {
      ctx.addIssue({
        code: "custom",
        message: `L'anno ${d.label} deve finire nel ${end}`,
        path: ["endDate"],
      })
    }
  })

export type AcademicYearValues = z.infer<typeof academicYearSchema>
