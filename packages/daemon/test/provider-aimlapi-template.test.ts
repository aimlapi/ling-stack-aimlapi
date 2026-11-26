import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { defaultProviderTemplates, type ProviderPreset, type SecretResolver } from "@ling-stack/core";
import { checkProviderPreset } from "../dist/features/providers/preflight.js";

const fakeKey = "aimlapi-test-key-not-real";

function aimlapiPreset(): ProviderPreset {
  const template = defaultProviderTemplates().find((candidate) => candidate.templateId === "aimlapi");
  assert.ok(template, "AI/ML API template is bundled");
  const { templateId: _templateId, description: _description, ...input } = template;
  return {
    ...input,
    id: "provider_aimlapi",
    enabled: true,
    createdAt: "2026-11-20T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
  } as ProviderPreset;
}

function aimlapiSecretResolver(): SecretResolver {
  return {
    resolve: (ref: string) => ref === "env:AIMLAPI_API_KEY"
      ? { ref, configured: true, value: fakeKey, status: { ref, kind: "env", configured: true } }
      : { ref, configured: false, status: { ref, kind: "env", configured: false } },
    status: (ref: string) => ({ ref, kind: "env", configured: ref === "env:AIMLAPI_API_KEY" }),
  } as unknown as SecretResolver;
}

function okCompletion(): Response {
  return new Response(JSON.stringify({
    choices: [{ message: { role: "assistant", content: "OK" }, finish_reason: "stop" }],
  }), { status: 200, headers: { "content-type": "application/json" } });
}

async function listen(server: Server, host: string): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, host, resolve));
  return (server.address() as AddressInfo).port;
}

test("AI/ML API template checks api.aimlapi.com with the env key as a bearer token", async () => {
  const originalFetch = globalThis.fetch;
  const calls: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    calls.push({
      url: String(input),
      headers: { ...(init?.headers as Record<string, string>) },
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    });
    return okCompletion();
  }) as typeof fetch;
  try {
    const result = await checkProviderPreset({} as never, aimlapiPreset(), aimlapiSecretResolver());
    assert.equal(result.ok, true, result.message);
    assert.equal(calls.length, 1);
    const [call] = calls;
    assert.equal(new URL(call!.url).host, "api.aimlapi.com");
    assert.equal(call!.url, "https://api.aimlapi.com/v1/chat/completions");
    assert.equal(call!.headers.Authorization, `Bearer ${fakeKey}`);
    assert.equal(call!.body.model, "openai/gpt-5.4-mini");
    assert.equal(Object.keys(call!.headers).some((name) => name.toLowerCase().startsWith("x-aimlapi")), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI/ML API key is not forwarded when api.aimlapi.com redirects to another host", async () => {
  const foreignHeaders: IncomingHttpHeaders[] = [];
  const foreign = createServer((request, response) => {
    foreignHeaders.push(request.headers);
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "OK" }, finish_reason: "stop" }] }));
  });
  const foreignPort = await listen(foreign, "127.0.0.1");
  const aimlapiHeaders: IncomingHttpHeaders[] = [];
  const aimlapi = createServer((request, response) => {
    aimlapiHeaders.push(request.headers);
    // A different origin (localhost vs 127.0.0.1) stands in for a foreign host.
    response.writeHead(307, { location: `http://localhost:${foreignPort}/v1/chat/completions` });
    response.end();
  });
  const aimlapiPort = await listen(aimlapi, "127.0.0.1");
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  // Route the real request for api.aimlapi.com to the local stand-in, keeping
  // the real fetch implementation so redirect handling is the production one.
  globalThis.fetch = ((input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = String(input);
    requestedUrls.push(url);
    const local = url.replace("https://api.aimlapi.com", `http://127.0.0.1:${aimlapiPort}`);
    return originalFetch(local, init);
  }) as typeof fetch;
  try {
    const result = await checkProviderPreset({} as never, aimlapiPreset(), aimlapiSecretResolver());
    assert.equal(result.ok, true, result.message);
    assert.deepEqual(requestedUrls, ["https://api.aimlapi.com/v1/chat/completions"]);
    assert.equal(aimlapiHeaders.length, 1);
    assert.equal(aimlapiHeaders[0]!.authorization, `Bearer ${fakeKey}`);
    assert.equal(foreignHeaders.length, 1);
    assert.equal(foreignHeaders[0]!.authorization, undefined);
    assert.equal(JSON.stringify(foreignHeaders[0]).includes(fakeKey), false);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise((resolve) => aimlapi.close(resolve));
    await new Promise((resolve) => foreign.close(resolve));
  }
});
