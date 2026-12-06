import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { InternalServerErrorException, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { parseCorsWhitelist } from './common/utils/parse-cors-whitelist';
import { NestExpressApplication } from '@nestjs/platform-express';

async function bootstrap() {
  const code = process.env.DEFAULT_PLACE_CODE;

  if (!code) {
    throw new InternalServerErrorException(
      'DEFAULT_PLACE_CODE not found in .env file',
    );
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // O frontend (Next.js) encaminha as requisições por um proxy próprio e envia
  // o IP real do usuário em 'X-Forwarded-For'. Confiar nesse proxy faz com que
  // 'req.ip' (usado pelo ThrottlerGuard) seja o IP do usuário, e não o do Next.
  app.set('trust proxy', process.env.TRUST_PROXY || 'loopback');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const corsWhiteList = parseCorsWhitelist(process.env.CORS_WHITELIST ?? '');

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (...args: any[]) => void,
    ) => {
      if (!origin || corsWhiteList.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error('Not allowed by CORS'), false);
      // É possível mudar a abordagem acima, ou seja, não levantar uma exceção
      // quando a Origin é desconhecida pelo servidor
    },
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  // PORT: porta definida pela hospedagem (ex.: Render), usada se APP_PORT faltar
  await app.listen(process.env.APP_PORT ?? process.env.PORT ?? 3001);
}
void bootstrap();
