import type { PaymentMethod } from "@prisma/client"
import { describe, expect, it } from "vitest"

import {
  areAllPaymentsTraceable,
  deductionOutcome,
  isTraceablePaymentMethod,
  receiptPaymentNotice,
} from "./traceability"

describe("isTraceablePaymentMethod", () => {
  it("contanti non tracciabili", () => {
    expect(isTraceablePaymentMethod("CASH")).toBe(false)
  })

  it("bonifico, POS e link SumUp tracciabili", () => {
    expect(isTraceablePaymentMethod("TRANSFER")).toBe(true)
    expect(isTraceablePaymentMethod("POS")).toBe(true)
    expect(isTraceablePaymentMethod("SUMUP_LINK")).toBe(true)
  })

  it("'Altro' non si dichiara tracciabile", () => {
    expect(isTraceablePaymentMethod("OTHER")).toBe(false)
  })
})

describe("areAllPaymentsTraceable (ricevuta cumulativa)", () => {
  it("singolo pagamento: segue il metodo", () => {
    expect(areAllPaymentsTraceable(["TRANSFER"])).toBe(true)
    expect(areAllPaymentsTraceable(["CASH"])).toBe(false)
  })

  it("tutti tracciabili: vale", () => {
    expect(areAllPaymentsTraceable(["TRANSFER", "POS", "SUMUP_LINK"])).toBe(true)
  })

  it("basta un contante per perdere la dicitura sull'intero importo", () => {
    expect(areAllPaymentsTraceable(["TRANSFER", "CASH"])).toBe(false)
    expect(areAllPaymentsTraceable(["CASH", "POS", "TRANSFER"])).toBe(false)
  })

  it("un metodo 'Altro' fa perdere la dicitura", () => {
    expect(areAllPaymentsTraceable(["POS", "OTHER"])).toBe(false)
  })

  it("nessun pagamento: niente dicitura", () => {
    expect(areAllPaymentsTraceable([])).toBe(false)
  })
})

const giorno = (iso: string) => new Date(`${iso}T00:00:00.000Z`)

describe("deductionOutcome", () => {
  const esito = (nascita: string, pagamento: string, methods: PaymentMethod[] = ["POS"]) =>
    deductionOutcome({
      methods,
      dateOfBirth: giorno(nascita),
      paymentDate: giorno(pagamento),
    })

  it("17 anni, POS → detraibile", () => {
    expect(esito("2009-06-15", "2026-12-30")).toBe("DEDUCTIBLE")
  })

  it("19 anni, POS → non detraibile, maggiorenne", () => {
    expect(esito("2007-06-15", "2026-12-30")).toBe("ADULT")
  })

  it("conta l'anno solare: chi compie 18 anni resta detraibile fino a dicembre", () => {
    expect(esito("2008-03-01", "2026-12-31")).toBe("DEDUCTIBLE")
    expect(esito("2008-12-31", "2027-01-01")).toBe("ADULT")
  })

  it("chi compie 5 anni nell'anno è detraibile già da gennaio, chi ne compie 4 no", () => {
    expect(esito("2021-12-31", "2026-01-02")).toBe("DEDUCTIBLE")
    expect(esito("2022-01-01", "2026-12-31")).toBe("TOO_YOUNG")
  })

  it("contanti → non detraibile, come prima", () => {
    expect(esito("2012-06-15", "2026-12-30", ["CASH"])).toBe("NOT_TRACEABLE")
  })

  it("adulta in contanti: la ragione è l'età, non il metodo", () => {
    expect(esito("1980-06-15", "2026-12-30", ["CASH"])).toBe("ADULT")
  })
})

describe("receiptPaymentNotice", () => {
  const minorenne = {
    dateOfBirth: giorno("2012-06-15"),
    paymentDate: giorno("2026-12-30"),
  }

  it("tutti tracciabili → dicitura di detraibilità", () => {
    expect(receiptPaymentNotice({ ...minorenne, methods: ["TRANSFER"] })).toEqual({
      kind: "TAX_DEDUCTION",
    })
    expect(
      receiptPaymentNotice({ ...minorenne, methods: ["POS", "TRANSFER"] }),
    ).toEqual({ kind: "TAX_DEDUCTION" })
  })

  it("contanti → riga neutra con il metodo", () => {
    expect(receiptPaymentNotice({ ...minorenne, methods: ["CASH"] })).toEqual({
      kind: "PAYMENT_METHOD",
      methods: ["CASH"],
    })
  })

  it("metodi misti → riga neutra con i metodi, senza duplicati", () => {
    expect(
      receiptPaymentNotice({
        ...minorenne,
        methods: ["TRANSFER", "CASH", "TRANSFER"],
      }),
    ).toEqual({ kind: "PAYMENT_METHOD", methods: ["TRANSFER", "CASH"] })
  })

  it("adulta con POS → riga neutra, niente dicitura", () => {
    expect(
      receiptPaymentNotice({
        methods: ["POS"],
        dateOfBirth: giorno("1980-06-15"),
        paymentDate: giorno("2026-12-30"),
      }),
    ).toEqual({ kind: "PAYMENT_METHOD", methods: ["POS"] })
  })
})
