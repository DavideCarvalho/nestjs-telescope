import 'reflect-metadata';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { telescopeRecord } from '../record/telescope-record.js';
import { InMemoryStorageProvider } from '../storage/in-memory-storage-provider.js';
import { TelescopeModule } from './telescope.module.js';
import { TelescopeService } from './telescope.service.js';
import {
  TelescopeRequestMiddleware,
  telescopeRequestCapture,
} from './telescope-request.middleware.js';

@Controller()
class AppController {
  @Get('ok')
  ok(): string {
    return 'ok';
  }
  @Get('boom')
  boom(): never {
    throw new Error('boom');
  }
}

describe('enabled: false', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.restoreAllMocks();
  });

  async function boot(module: ReturnType<typeof TelescopeModule.forRoot>, manual = false) {
    const built = await Test.createTestingModule({
      imports: [module],
      controllers: [AppController],
    }).compile();
    const created = built.createNestApplication({ logger: false });
    if (manual) created.use(telescopeRequestCapture(created.get(TelescopeService)));
    await created.init();
    app = created;
    return created;
  }

  it.each(['forRoot', 'forRootAsync', 'manual capture'])(
    'records nothing and leaves requests alone (%s)',
    async (how) => {
      const storage = new InMemoryStorageProvider();
      const store = vi.spyOn(storage, 'store');
      const use = vi.spyOn(TelescopeRequestMiddleware.prototype, 'use');
      const options = { enabled: false, storage, authorize: () => true };
      const running = await boot(
        how === 'forRootAsync'
          ? TelescopeModule.forRootAsync({ useFactory: () => options })
          : TelescopeModule.forRoot(options),
        how === 'manual capture',
      );
      const service = running.get(TelescopeService);
      const beginBatch = vi.spyOn(service, 'beginBatch');

      await request(running.getHttpServer()).get('/ok').expect(200, 'ok');
      await request(running.getHttpServer()).get('/boom').expect(500);
      telescopeRecord({ type: 'query', content: { sql: 'select 1' } });
      service.record({ type: 'query', content: { sql: 'select 1' } });
      await service.flush();

      expect(store).not.toHaveBeenCalled();
      expect(beginBatch).not.toHaveBeenCalled();
      expect(use).toHaveBeenCalledTimes(how === 'manual capture' ? 2 : 0);
      expect(service.getHealth()).toMatchObject({ recorded: 0, droppedCount: 0 });
    },
  );
});
