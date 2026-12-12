import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { ConfigModule } from '@nestjs/config';
import { UserModule } from './user/user.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeliveryModule } from './delivery/delivery.module';
import { VoucherModule } from './voucher/voucher.module';
import { CustomerModule } from './customer/customer.module';
import { AddressModule } from './address/address.module';
import { PayoutModule } from './payout/payout.module';
import { TipModule } from './tip/tip.module';
import { SettlementModule } from './settlement/settlement.module';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PlaceModule } from './place/place.module';
import { WorkTimeModule } from './work-time/work-time.module';

@Module({
  imports: [
    AuthModule,
    UserModule,
    VoucherModule,
    DeliveryModule,
    AddressModule,
    CustomerModule,
    PayoutModule,
    SettlementModule,
    TipModule,
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot({
      throttlers: [
        {
          ttl: 10000,
          limit: 10,
          blockDuration: 5000,
        },
      ],
    }),
    TypeOrmModule.forRootAsync({
      useFactory: () => {
        const nodeEnv = process.env.NODE_ENV || 'development';

        if (nodeEnv === 'development') {
          if (process.env.DB_TYPE === 'better-sqlite3') {
            return {
              type: process.env.DB_TYPE,
              database: process.env.DB_DATABASE || './db.sqlite',
              synchronize: true,
              autoLoadEntities: true,
            };
          }

          return {
            type: 'postgres',
            host: process.env.DEV_DB_HOST,
            port: parseInt(process.env.DEV_DB_PORT || '5432', 10),
            username: process.env.DEV_DB_USERNAME,
            password: process.env.DEV_DB_PASSWORD,
            database: process.env.DEV_DB_DATABASE,
            // CUIDADO COM O A CONFIGURAÇÃO ABAIXO
            synchronize: true,
            autoLoadEntities: true,
          };
        }

        // CUIDADO: synchronize altera o schema a partir das entidades.
        // Útil para testes; desligue (DB_SYNCHRONIZE=false) com dados reais
        const synchronize = process.env.DB_SYNCHRONIZE !== 'false';
        // Bancos gerenciados (ex.: Neon) exigem SSL. Ligado por padrão com
        // DATABASE_URL e desligado com os campos separados; DB_SSL força
        const sslEnv = process.env.DB_SSL;
        // Migrations pendentes rodam ao iniciar a API, numa única transação.
        // Com synchronize ligado elas também rodam, antes da sincronização
        const migrations = {
          migrations: [__dirname + '/database/migrations/*.js'],
          migrationsRun: true,
        };

        if (process.env.DATABASE_URL) {
          return {
            type: 'postgres',
            url: process.env.DATABASE_URL,
            ssl: sslEnv === 'false' ? false : { rejectUnauthorized: true },
            synchronize,
            autoLoadEntities: true,
            ...migrations,
          };
        }

        return {
          type: 'postgres',
          host: process.env.DB_HOST,
          port: parseInt(process.env.DB_PORT || '5432', 10),
          username: process.env.DB_USERNAME,
          password: process.env.DB_PASSWORD,
          database: process.env.DB_DATABASE,
          ssl: sslEnv === 'true' ? { rejectUnauthorized: true } : false,
          synchronize,
          autoLoadEntities: true,
          ...migrations,
        };
      },
    }),
    PlaceModule,
    WorkTimeModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
