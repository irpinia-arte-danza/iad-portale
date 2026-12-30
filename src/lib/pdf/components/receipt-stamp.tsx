import { Document, Page, Text, View } from "@react-pdf/renderer"

import { PDF_FONT, PDF_FONT_BOLD } from "../fonts"

// Il timbro da appoggiare sopra una ricevuta (cancelled-stamp.ts): una pagina
// trasparente grande come l'originale, con una fascia di testo nel margine
// alto e la filigrana diagonale. Usa il font delle ricevute, così il motivo
// dello storno esce intero anche con lettere straniere.

const PAGE_MARGIN = 36
const LINE = { maxLines: 1, textOverflow: "ellipsis" } as const

export type ReceiptStampProps = {
  size: { width: number; height: number }
  watermark: string
  headline: string
  detail: string | null
  color: string
}

export function ReceiptStamp({
  size,
  watermark,
  headline,
  detail,
  color,
}: ReceiptStampProps) {
  const full = { position: "absolute", top: 0, left: 0, ...size } as const
  return (
    <Document>
      <Page size={[size.width, size.height]} style={{ color }}>
        <View
          style={{ position: "absolute", top: 8, left: PAGE_MARGIN, right: PAGE_MARGIN }}
        >
          <Text style={{ fontFamily: PDF_FONT_BOLD, fontSize: 8.5, ...LINE }}>
            {headline}
          </Text>
          {detail ? (
            <Text style={{ fontFamily: PDF_FONT, fontSize: 8, ...LINE }}>
              {detail}
            </Text>
          ) : null}
        </View>
        <View style={{ ...full, alignItems: "center", justifyContent: "center" }}>
          <Text
            style={{
              fontFamily: PDF_FONT_BOLD,
              fontSize: 72,
              opacity: 0.18,
              transform: "rotate(-30deg)",
            }}
          >
            {watermark}
          </Text>
        </View>
      </Page>
    </Document>
  )
}
