export type ScadenzeSort = "dueDate_asc" | "dueDate_desc" | "amount_desc"

type Sortable = {
  id: string
  dueDate: Date
  amountCents: number
  athlete: { firstName: string; lastName: string }
}

const byText = new Intl.Collator("it", { sensitivity: "base" }).compare

// A parità di data (o di importo) cognome e nome: le rate del 10 escono in
// ordine alfabetico e due sorelle restano vicine
export function compareScadenze(
  sort: ScadenzeSort = "dueDate_asc",
): (a: Sortable, b: Sortable) => number {
  return (a, b) => {
    const byDate = a.dueDate.getTime() - b.dueDate.getTime()
    const primary =
      sort === "amount_desc"
        ? b.amountCents - a.amountCents
        : sort === "dueDate_desc"
          ? -byDate
          : byDate
    return (
      primary ||
      byText(a.athlete.lastName, b.athlete.lastName) ||
      byText(a.athlete.firstName, b.athlete.firstName) ||
      // Stessa allieva: prima la rata più vecchia, poi un ordine fisso
      byDate ||
      byText(a.id, b.id)
    )
  }
}
