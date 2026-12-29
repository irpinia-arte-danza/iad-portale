import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

// Le due route delle ricevute stanno fuori da /admin: il secondo fattore
// dell'admin lo controllano loro, con accountForRoute.

const RECEIPT = "00000000-0000-4000-8000-0000000000d1"
const state = {
  role: "ADMIN",
  aal: "aal1",
  recoveryPass: false,
  user: { id: "u1" } as null | { id: string },
  error: null as unknown,
  dbDown: false,
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user }, error: state.error }) },
  }),
}))
vi.mock("@/lib/auth/account-state", () => ({
  NO_ACCESS_ROUTE: "/auth/no-access",
  resolveAccountState: async (userId: string) => {
    if (state.dbDown) throw new Error("Can't reach database server")
    return { state: "ok", userId, role: state.role, parentId: "p1", teacherId: null, athleteId: null }
  },
}))
vi.mock("@/lib/auth/mfa", () => ({
  sessionLevelOf: async () => ({ aal: state.aal, sessionId: "s1" }),
  recoveryPassIsValid: () => state.recoveryPass,
}))
vi.mock("@/lib/prisma", () => ({ prisma: { athlete: { count: async () => 1 } } }))
vi.mock("@/lib/receipts/cancelled-stamp", () => ({ stampCancelledReceipt: vi.fn() }))
vi.mock("@/lib/receipts/receipt-document", () => ({
  ReceiptRenderError: class extends Error {},
  receiptPdfFileName: () => ({ ascii: "r.pdf", utf8: "r.pdf" }),
  loadReceiptForPdf: async () => ({
    id: RECEIPT,
    status: "VALID",
    payerId: "p1",
    payment: { athleteId: "a1", deletedAt: null, athlete: { deletedAt: null } },
  }),
}))
vi.mock("@/lib/receipts/receipt-pdf-store", () => ({
  ReceiptArchiveError: class extends Error {},
  readReceiptPdf: async () => ({ pdf: new Uint8Array([1]), source: "archive" }),
}))
vi.mock("@/lib/receipts/receipt-preview", () => ({
  renderReceiptPreviewPdf: async () => ({ ok: true, pdf: new Uint8Array([1]) }),
}))

const receipt = await import("./[receiptId]/route")
const preview = await import("./anteprima/[paymentId]/route")

const ROUTES: [string, () => Promise<Response>][] = [
  [
    "/ricevute/[receiptId]",
    () =>
      receipt.GET(new NextRequest(`https://area.test/ricevute/${RECEIPT}`), {
        params: Promise.resolve({ receiptId: RECEIPT }),
      }),
  ],
  [
    "/ricevute/anteprima/[paymentId]",
    () =>
      preview.GET(new NextRequest(`https://area.test/ricevute/anteprima/${RECEIPT}`), {
        params: Promise.resolve({ paymentId: RECEIPT }),
      }),
  ],
]

beforeEach(() => {
  Object.assign(state, {
    role: "ADMIN",
    aal: "aal1",
    recoveryPass: false,
    user: { id: "u1" },
    error: null,
    dbDown: false,
  })
})

describe.each(ROUTES)("%s", (_name, get) => {
  it("admin con la sola password (aal1): alla verifica, nessun PDF", async () => {
    const response = await get()
    expect(response.headers.get("location")).toBe("https://area.test/verifica-2fa")
    expect(response.headers.get("content-type")).not.toBe("application/pdf")
  })

  it("admin con i sei numeri (aal2): PDF", async () => {
    state.aal = "aal2"
    expect((await get()).headers.get("content-type")).toBe("application/pdf")
  })

  it("admin con un codice di recupero: PDF", async () => {
    state.recoveryPass = true
    expect((await get()).headers.get("content-type")).toBe("application/pdf")
  })

  it("anonimo: login. Supabase o database giù: pagina 503, nessun PDF", async () => {
    state.user = null
    expect((await get()).headers.get("location")).toBe("https://area.test/login")
    state.error = { name: "AuthRetryableFetchError", status: 0 }
    expect((await get()).status).toBe(503)
    state.user = { id: "u1" }
    state.error = null
    state.dbDown = true
    expect((await get()).status).toBe(503)
  })
})

it("genitore: scarica la sua ricevuta come prima, senza secondo fattore", async () => {
  state.role = "PARENT"
  const response = await ROUTES[0][1]()
  expect(response.status).toBe(200)
  expect(response.headers.get("content-type")).toBe("application/pdf")
})
