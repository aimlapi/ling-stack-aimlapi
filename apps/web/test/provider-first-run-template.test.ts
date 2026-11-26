import assert from "node:assert/strict";
import test from "node:test";
import { selectFirstRunProviderTemplate } from "../src/features/providers/provider-first-run-template.ts";
import type { ProviderTemplate } from "../src/types.ts";

function template(templateId: string, providerId = templateId): ProviderTemplate {
  return {
    templateId,
    kind: "openai-compatible",
    displayName: templateId,
    description: "",
    providerId,
    model: "model",
    api: "openai-completions",
    capabilities: ["chat"],
    enabled: false,
  } as unknown as ProviderTemplate;
}

const custom = template("custom-openai-compatible");
const templates = [custom, template("openai-gpt", "openai"), template("aimlapi")];

test("an empty workspace starts the new preset from the AI/ML API template", () => {
  const selected = selectFirstRunProviderTemplate({ templates, providerCount: 0, fallbackTemplate: custom });
  assert.equal(selected.templateId, "aimlapi");
});

test("a workspace with any preset keeps the previous custom fallback", () => {
  const selected = selectFirstRunProviderTemplate({ templates, providerCount: 1, fallbackTemplate: custom });
  assert.equal(selected, custom);
});

test("the custom fallback is kept when the daemon does not ship the AI/ML API template", () => {
  const selected = selectFirstRunProviderTemplate({
    templates: [custom, template("openai-gpt", "openai")],
    providerCount: 0,
    fallbackTemplate: custom,
  });
  assert.equal(selected, custom);
});
