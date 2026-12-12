import { MigrationInterface, QueryRunner } from 'typeorm';

// Escrita à mão: o TypeORM (e o migration:generate) apaga e recria a coluna
// quando o tamanho do varchar muda, o que perderia os dados de Address
export class BagValueAndAddressLengths1797093189439 implements MigrationInterface {
  name = 'BagValueAndAddressLengths1797093189439';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "delivery" ADD "bagValue" double precision`,
    );
    // Mesma regra do DeliveryService: sem troco (null ou 0) não há bolsa
    await queryRunner.query(
      `UPDATE "delivery" SET "bagValue" = "change" - "totalPurchase" WHERE "change" IS NOT NULL AND "change" <> 0`,
    );

    await queryRunner.query(
      `ALTER TABLE "customer" ALTER COLUMN "lastName" DROP NOT NULL`,
    );

    await queryRunner.query(
      `ALTER TABLE "address" ALTER COLUMN "complement" TYPE character varying(56)`,
    );
    await queryRunner.query(
      `ALTER TABLE "address" ALTER COLUMN "referencePoint" TYPE character varying(56)`,
    );
    await queryRunner.query(
      `ALTER TABLE "address" ALTER COLUMN "city" TYPE character varying(56)`,
    );
    await queryRunner.query(
      `ALTER TABLE "address" ALTER COLUMN "city" SET DEFAULT 'Balneário Gaivota'`,
    );
    await queryRunner.query(
      `UPDATE "address" SET "city" = 'Balneário Gaivota' WHERE "city" = 'BALNEARIO_GAIVOTA'`,
    );
  }

  // Falha se já houver textos com mais de 32 caracteres em Address ou
  // clientes sem sobrenome: ajuste esses dados antes de reverter
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "address" SET "city" = 'BALNEARIO_GAIVOTA' WHERE "city" = 'Balneário Gaivota'`,
    );
    await queryRunner.query(
      `ALTER TABLE "address" ALTER COLUMN "city" SET DEFAULT 'BALNEARIO_GAIVOTA'`,
    );
    await queryRunner.query(
      `ALTER TABLE "address" ALTER COLUMN "city" TYPE character varying(32)`,
    );
    await queryRunner.query(
      `ALTER TABLE "address" ALTER COLUMN "referencePoint" TYPE character varying(32)`,
    );
    await queryRunner.query(
      `ALTER TABLE "address" ALTER COLUMN "complement" TYPE character varying(32)`,
    );

    await queryRunner.query(
      `ALTER TABLE "customer" ALTER COLUMN "lastName" SET NOT NULL`,
    );

    await queryRunner.query(`ALTER TABLE "delivery" DROP COLUMN "bagValue"`);
  }
}
