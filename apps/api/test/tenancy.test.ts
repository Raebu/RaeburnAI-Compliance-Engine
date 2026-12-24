import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from '../src/server.js';

const acme = 'acme-token-0123456789-abcdef';
const beta = 'beta-token-0123456789-abcdef';
const auth = (token: string) => ({ authorization: `Bearer ${token}` });
const release = {
  releaseId: '2026.12.24',
  capturedAt: '2026-12-24T00:00:00.000Z',
  provenance: {
    repository: 'https://github.com/Raebu/RaeburnAI-Router',
    commit: 'a'.repeat(40),
    ref: 'refs/heads/main',
    producer: 'tenancy-test',
    environment: 'staging'
  },
  systems: [
    {
      system: {
        id: 'router',
        name: 'Governed Router',
        owner: 'AI Platform',
        businessUnit: 'Platform',
        purpose: 'Routes governed model requests to approved execution targets.',
        users: ['platform operators'],
        affectedGroups: [],
        modelProviders: [],
        dataCategories: ['operational metadata'],
        personalData: false,
        specialCategoryData: false,
        automatedDecisions: false,
        humanOversight: true,
        publicFacing: false,
        safetyCritical: false,
        employmentOrEducationUse: false,
        biometricUse: false,
        lawEnforcementUse: false,
        criticalInfrastructureUse: false,
        documentation: ['docs/router.md'],
        evidence: { architecture: 'docs/router.md' }
      },
      componentType: 'router',
      deploymentState: 'staging',
      repository: 'https://github.com/Raebu/RaeburnAI-Router',
      version: '1.0.0',
      sourceRef: 'platform-registry:router',
      controls: [],
      evaluations: []
    }
  ]
};

let directory: string;
let app: ReturnType<typeof buildServer>;

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'tenancy-'));
  app = buildServer({ evidenceDirectory: directory, tenantTokens: { [acme]: 'acme', [beta]: 'beta' } });
});
afterAll(async () => {
  await app.close();
  await rm(directory, { recursive: true, force: true });
});

describe('tenant isolation', () => {
  it('requires a known token on every write route', async () => {
    for (const url of [
      '/v1/assessments/run',
      '/v1/inventory/release-snapshot',
      '/v1/governance/release-applicability',
      '/v1/inventory/evidence'
    ]) {
      expect((await app.inject({ method: 'POST', url, payload: {} })).statusCode).toBe(401);
    }
    const unknown = await app.inject({ url: '/v1/inventory/evidence', headers: auth('x'.repeat(32)) });
    expect(unknown.statusCode).toBe(401);
  });

  it('never shows one tenant another tenant’s evidence', async () => {
    const stored = await app.inject({
      method: 'POST',
      url: '/v1/inventory/evidence',
      headers: auth(acme),
      payload: release
    });
    expect(stored.statusCode).toBe(201);
    const url = `/v1/inventory/evidence/${release.releaseId}`;
    expect((await app.inject({ url, headers: auth(acme) })).statusCode).toBe(200);
    expect((await app.inject({ url, headers: auth(beta) })).statusCode).toBe(404);
    const list = await app.inject({ url: '/v1/inventory/evidence', headers: auth(beta) });
    expect(list.json().evidence).toEqual([]);
    const exceptions = await app.inject({ url: '/v1/inventory/exceptions', headers: auth(beta) });
    expect(exceptions.json().exceptions).toEqual([]);
  });

  it('rejects unsafe tenant configuration', () => {
    expect(() => buildServer({ tenantTokens: { [acme]: '../escape' } })).toThrow();
    expect(() => buildServer({ tenantTokens: { short: 'acme' } })).toThrow();
  });
});
