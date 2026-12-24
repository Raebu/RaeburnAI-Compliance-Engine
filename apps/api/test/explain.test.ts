import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { assessSystem, buildRemediationRoadmap } from '@raeburnai/compliance-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { explain, ruleSummary } from '../src/explain.js';

const result = assessSystem({
  id: 'sys-1',
  name: 'Screening tool',
  owner: 'People team',
  businessUnit: 'HR',
  purpose: 'Rank job applications for review.',
  personalData: true
});
const roadmap = buildRemediationRoadmap(result);

describe('assessment explanation', () => {
  let server: Server;
  let url: string;
  let status = 200;
  let content = '';

  beforeAll(async () => {
    server = createServer((request, response) => {
      request.resume();
      request.on('end', () => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ choices: [{ message: { content } }] }));
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.close();
  });

  const env = () => ({ RAEBURNAI_ROUTER_URL: url, RAEBURNAI_ROUTER_KEY: 'k' });

  it('uses the rules when no router is configured', async () => {
    await expect(explain(result, roadmap, {})).resolves.toEqual({
      summary: ruleSummary(result, roadmap),
      source: 'rules'
    });
  });

  it('uses the model wording when it adds no figures', async () => {
    status = 200;
    content = 'This tool needs more controls before release.';
    await expect(explain(result, roadmap, env())).resolves.toEqual({ summary: content, source: 'model' });
  });

  it.each([
    [503, 'x'],
    [200, 'Fines reach 35000000 euros.'],
    [200, '']
  ])('keeps the rule summary on %s %s', async (code, text) => {
    status = code;
    content = text;
    await expect(explain(result, roadmap, env())).resolves.toMatchObject({ source: 'rules' });
  });
});
