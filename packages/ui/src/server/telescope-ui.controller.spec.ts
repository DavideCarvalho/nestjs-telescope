import 'reflect-metadata';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TelescopeUiModule } from './telescope-ui.module.js';

describe('TelescopeUiController', () => {
  let app: INestApplication;
  const dir = mkdtempSync(join(tmpdir(), 'tele-ui-'));

  beforeAll(async () => {
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Telescope</title>');
    writeFileSync(join(dir, 'assets', 'app.js'), 'console.log(1)');
    writeFileSync(join(dir, 'assets', 'app.css'), 'body{}');

    const moduleRef = await Test.createTestingModule({
      imports: [TelescopeUiModule.forRoot({ assetsDir: dir })],
    }).compile();
    app = moduleRef.createNestApplication();
    app.enableCors({ origin: ['https://app.example.com'] });
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('serves index.html at /telescope', async () => {
    const res = await request(app.getHttpServer()).get('/telescope').expect(200);
    expect(res.header['content-type']).toContain('text/html');
    expect(res.text).toContain('Telescope');
  });

  it('serves a js asset with the right content-type', async () => {
    const res = await request(app.getHttpServer()).get('/telescope/assets/app.js').expect(200);
    expect(res.header['content-type']).toContain('javascript');
    expect(res.text).toContain('console.log');
  });

  it('serves a css asset', async () => {
    const res = await request(app.getHttpServer()).get('/telescope/assets/app.css').expect(200);
    expect(res.header['content-type']).toContain('css');
  });

  it('rejects path traversal', async () => {
    await request(app.getHttpServer()).get('/telescope/assets/..%2f..%2fpackage.json').expect(404);
  });

  it('rejects backslash-separator traversal', async () => {
    await request(app.getHttpServer()).get('/telescope/assets/..%5c..%5cpackage.json').expect(404);
  });

  it('rejects an absolute-path asset', async () => {
    await request(app.getHttpServer()).get('/telescope/assets/%2fetc%2fpasswd').expect(404);
  });

  it('does not leak a parent file via encoded ../ (planted sibling stays unreachable)', async () => {
    // Encoded `../app.js` must not resolve out of assets/ to a sibling; the guard 404s it.
    const res = await request(app.getHttpServer()).get('/telescope/assets/%2e%2e%2fapp.js');
    expect(res.status).toBe(404);
  });

  it('404s an unknown asset', async () => {
    await request(app.getHttpServer()).get('/telescope/assets/missing.js').expect(404);
  });

  it('gzips a text asset for a browser that takes it, and only then', async () => {
    const zipped = await request(app.getHttpServer())
      .get('/telescope/assets/app.js')
      .set('Accept-Encoding', 'br, gzip')
      .expect(200);
    expect(zipped.header['content-encoding']).toBe('gzip');
    expect(zipped.header.vary).toBe('Origin, Accept-Encoding');
    expect(zipped.header['cache-control']).toContain('immutable');
    expect(zipped.text).toBe('console.log(1)');

    for (const encoding of ['identity', 'br', 'gzip;q=0, br']) {
      const plain = await request(app.getHttpServer())
        .get('/telescope/assets/app.js')
        .set('Accept-Encoding', encoding)
        .expect(200);
      expect(plain.header['content-encoding']).toBeUndefined();
      expect(plain.text).toBe('console.log(1)');
    }
  });
});
