import { describe, expect, it } from "vitest"

import {
  bounceLogMessage,
  emailFailureReason,
  sendFailureReason,
  withFailureReason,
} from "./failure-reason"

describe("email non inviata", () => {
  it.each([
    ["Invalid `to` field. The email address needs to follow the `email@example.com` format.", "indirizzo non valido"],
    ["You have exceeded your daily email sending quota.", "limite di invii raggiunto"],
    ["You have exceeded your monthly email sending quota.", "limite di invii raggiunto"],
    ["Too many requests. Please limit the number of requests per second.", "limite di invii raggiunto"],
    ["Unable to fetch data. The request could not be resolved.", "servizio email non raggiungibile"],
    ["API is temporarily unavailable", "servizio email non raggiungibile"],
    ["connect ETIMEDOUT 10.0.0.1:443", "servizio email non raggiungibile"],
    ["The operation was aborted due to timeout", "servizio email non raggiungibile"],
    // Guasti nostri: non si dà la colpa all'indirizzo della famiglia
    ["Invalid `from` field. The email address needs to follow the `email@example.com` format.", "errore del servizio email"],
    ["The example.com domain is not verified.", "errore del servizio email"],
    ["An unexpected error occurred.", "errore del servizio email"],
    ["Errore invio", "errore del servizio email"],
    [null, "errore del servizio email"],
  ])("%s → %s", (raw, label) => {
    expect(emailFailureReason("FAILED", raw)).toBe(label)
    expect(sendFailureReason(raw)).toBe(label)
  })
})

describe("email respinta", () => {
  it.each([
    ["Permanent/General: The recipient's email provider sent a hard bounce message.", "casella piena o inesistente"],
    ["Permanent/Suppressed: The address is on the suppression list.", "casella piena o inesistente"],
    ["Transient/MailboxFull: The recipient's inbox was full.", "casella piena o inesistente"],
    // Righe salvate prima del sottotipo
    ["Permanent: smtp; 550 5.1.1 user unknown", "casella piena o inesistente"],
    ["Transient: 452 4.2.2 The email account is over quota", "casella piena o inesistente"],
    ["Permanent/General: 550 5.1.2 Domain not found", "indirizzo non valido"],
    ["Permanent/MessageRejected: rejected", "errore del servizio email"],
    ["Permanent/General: 550 5.7.1 blocked by policy", "errore del servizio email"],
    ["Transient/AttachmentRejected: attachment", "errore del servizio email"],
    ["Transient/General: try again later", "errore del servizio email"],
    ["Undetermined/Undetermined: no detail", "errore del servizio email"],
    [null, "errore del servizio email"],
  ])("%s → %s", (raw, label) => {
    expect(emailFailureReason("BOUNCED", raw)).toBe(label)
  })
})

it("nessun motivo quando l'email è andata", () => {
  for (const status of ["PENDING", "SENT", "DELIVERED", "OPENED", "COMPLAINED"] as const) {
    expect(emailFailureReason(status, "Permanent: vecchio")).toBeNull()
  }
})

it("al browser non arriva il testo grezzo", () => {
  const row = withFailureReason({
    id: "1",
    status: "BOUNCED",
    errorMessage: "Permanent: smtp; 550 5.1.1 user unknown",
  })
  expect(row).toEqual({ id: "1", status: "BOUNCED", failureReason: "casella piena o inesistente" })
})

it("il webhook salva tipo e sottotipo", () => {
  expect(bounceLogMessage({ type: "Transient", subType: "MailboxFull", message: "full" })).toBe(
    "Transient/MailboxFull: full",
  )
  expect(bounceLogMessage({ type: "Permanent" })).toBe("Permanent: no detail")
  expect(bounceLogMessage({})).toBe("unknown: no detail")
})
