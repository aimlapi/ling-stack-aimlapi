import type { ProviderTemplate } from "../../types.js";

/** Bundled template preselected when a workspace has no model presets yet. */
export const firstRunProviderTemplateId = "aimlapi";

/**
 * Pick the template for a plain "Add model" action. A workspace without any
 * presets starts from the first-run template; once any preset exists the
 * editor keeps its previous fallback so configured users see no change.
 */
export function selectFirstRunProviderTemplate({
  templates,
  providerCount,
  fallbackTemplate,
}: {
  readonly templates: readonly ProviderTemplate[];
  readonly providerCount: number;
  readonly fallbackTemplate: ProviderTemplate;
}): ProviderTemplate {
  if (providerCount > 0) {
    return fallbackTemplate;
  }
  return templates.find((template) => template.templateId === firstRunProviderTemplateId) ?? fallbackTemplate;
}
