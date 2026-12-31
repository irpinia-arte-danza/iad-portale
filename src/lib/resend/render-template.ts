import { prisma } from "@/lib/prisma";
import { templateProblem } from "./template-catalog";
import { originalTemplate } from "./template-originals";
import {
  substituteVariables,
  substituteVariablesHtml,
  type TemplateVars,
} from "./template-vars";

export type RenderedTemplate = {
  slug: string;
  subject: string;
  bodyHtml: string;
  bodyText: string | null;
};

// Il modello così com'è salvato, da comporre altrove. Lancia se non si può usare
export async function getActiveTemplate(slug: string) {
  const template = await prisma.emailTemplate.findUnique({
    where: { slug },
  });

  if (!template) {
    // Il testo arriva con una migration: se il codice è in linea da prima,
    // si usa quello di partenza
    const original = originalTemplate(slug);
    if (original) return { slug, ...original };
    throw new Error(`EmailTemplate not found: ${slug}`);
  }

  if (!template.isActive) {
    throw new Error(`EmailTemplate is not active: ${slug}`);
  }

  // Un testo salvato prima del controllo al salvataggio: meglio fermarsi che
  // mandare alle famiglie il codice fra parentesi
  const problem = templateProblem(template, template);
  if (problem) {
    throw new Error(`EmailTemplate not usable: ${slug}. ${problem}`);
  }

  return template;
}

export async function renderTemplate(
  slug: string,
  vars: TemplateVars,
): Promise<RenderedTemplate> {
  const template = await getActiveTemplate(slug);

  return {
    slug: template.slug,
    subject: substituteVariables(template.subject, vars),
    // Nel corpo HTML i valori passano per l'escape: un nome non è HTML
    bodyHtml: substituteVariablesHtml(template.bodyHtml, vars),
    bodyText: template.bodyText ? substituteVariables(template.bodyText, vars) : null,
  };
}
