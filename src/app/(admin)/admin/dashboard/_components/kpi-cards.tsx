"use client"

import Link from "next/link"
import {
  AlertCircle,
  GraduationCap,
  UserCheck,
  Users,
} from "lucide-react"

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { athleteStatusHref } from "@/lib/athletes/list-filters"

interface KpiCardsProps {
  stats: {
    athletesTotal: number
    athletesActive: number
    athletesTrial: number
    athletesSuspended: number
    parentsTotal: number
  }
}

export function KpiCards({ stats }: KpiCardsProps) {
  // «Attive» uguale a «Totali» è lo stesso numero scritto due volte: la
  // card compare solo quando dice qualcosa in più
  const allActive = stats.athletesActive === stats.athletesTotal

  const cards = [
    {
      title: "Allieve totali",
      value: stats.athletesTotal,
      icon: GraduationCap,
      href: "/admin/athletes",
      description: allActive
        ? "Tutte con iscrizione confermata"
        : "Iscritte (escluse eliminate)",
      emphasis: false,
    },
    ...(allActive
      ? []
      : [
          {
            title: "Attive",
            value: stats.athletesActive,
            icon: UserCheck,
            href: athleteStatusHref("solo-attive"),
            description: "Iscrizione confermata",
            emphasis: false,
          },
        ]),
    {
      title: "In prova",
      value: stats.athletesTrial,
      icon: AlertCircle,
      href: athleteStatusHref("in-prova"),
      description: "Lezioni di prova",
      emphasis: false,
    },
    {
      title: "Genitori",
      value: stats.parentsTotal,
      icon: Users,
      href: "/admin/parents",
      description: "Tutori registrati",
      emphasis: false,
    },
  ]

  return (
    // Mai una card sola su una riga: quattro stanno 2×2 e poi in fila, tre
    // stanno in fila da 640 in su (prima, a tre colonne, la quarta restava
    // sola sotto le altre)
    <div
      className={
        cards.length === 4
          ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
          : "grid gap-4 sm:grid-cols-3"
      }
    >
      {cards.map((card) => {
        const Icon = card.icon
        return (
          <Link
            key={card.title}
            href={card.href}
            className="transition-transform hover:scale-[1.02]"
          >
            <Card
              className={
                card.emphasis
                  ? "h-full border-destructive/50 bg-destructive/5"
                  : "h-full"
              }
            >
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {card.title}
                </CardTitle>
                <Icon
                  className={
                    card.emphasis
                      ? "h-4 w-4 text-destructive"
                      : "h-4 w-4 text-muted-foreground"
                  }
                />
              </CardHeader>
              <CardContent>
                <div
                  className={
                    card.emphasis
                      ? "text-3xl font-bold text-destructive"
                      : "text-3xl font-bold"
                  }
                >
                  {card.value}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {card.description}
                </p>
              </CardContent>
            </Card>
          </Link>
        )
      })}
    </div>
  )
}
