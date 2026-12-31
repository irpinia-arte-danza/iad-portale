import { beforeEach, describe, expect, it, vi } from "vitest"

import { FakeStorage } from "@/lib/supabase/testing/fake-storage"

// Il logo di prima si vede finché il nuovo non è salvato

const OLD = "https://storage.test/object/public/brand/logo-light-1.png"
const storage = new FakeStorage()
const brand = { logoUrl: OLD as string, updateFails: false }

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth/require-admin", () => ({ requireAdmin: async () => ({ userId: "u-admin" }) }))
vi.mock("@/lib/logging/log-error", () => ({ logError: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))
vi.mock("@/lib/supabase/admin-client", () => ({ createAdminClient: () => storage.client() }))
vi.mock("@/lib/resend/send-email", () => ({ sendEmail: vi.fn() }))
vi.mock("./audit-helpers", () => ({ logSettingsChange: vi.fn() }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    brandSettings: {
      findUniqueOrThrow: async () => ({ ...brand }),
      update: async ({ data }: { data: { logoUrl: string } }) => {
        if (brand.updateFails) throw new Error("db down")
        brand.logoUrl = data.logoUrl
      },
      count: async ({ where }: { where: { logoUrl: string } }) =>
        where.logoUrl === brand.logoUrl ? 1 : 0,
    },
  },
}))

const { uploadLogo } = await import("./actions")

function logo(): FormData {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
  const fd = new FormData()
  fd.set("file", new File([png], "logo.png", { type: "image/png" }))
  return fd
}

describe("sostituire il logo", () => {
  beforeEach(() => {
    storage.reset()
    storage.files.set("brand/logo-light-1.png", "vecchio")
    Object.assign(brand, { logoUrl: OLD, updateFails: false })
  })

  it("va a buon fine: resta solo il nuovo", async () => {
    expect(await uploadLogo("logo-light", logo())).toMatchObject({ ok: true })
    expect(brand.logoUrl).not.toBe(OLD)
    expect(storage.files.size).toBe(1)
    expect(storage.files.has("brand/logo-light-1.png")).toBe(false)
  })

  it.each(["storage", "database"])("errore del %s: il vecchio resta", async (what) => {
    if (what === "storage") storage.refuse.add("upload")
    else brand.updateFails = true
    expect(await uploadLogo("logo-light", logo())).toMatchObject({ ok: false })
    expect(brand.logoUrl).toBe(OLD)
    expect([...storage.files.keys()]).toEqual(["brand/logo-light-1.png"])
  })

  it.each([
    ["image/webp", [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]],
    ["image/svg+xml", [0x3c, 0x73, 0x76, 0x67]],
  ])("%s non si stampa nei PDF: rifiutato", async (type, bytes) => {
    const fd = new FormData()
    fd.set("file", new File([new Uint8Array(bytes)], "logo", { type }))
    expect(await uploadLogo("logo-light", fd)).toMatchObject({
      ok: false,
      error: "Formato non ammesso: carica un PNG o JPEG.",
    })
    expect(brand.logoUrl).toBe(OLD)
  })
})
