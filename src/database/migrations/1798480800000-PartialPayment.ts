import { MigrationInterface, QueryRunner } from 'typeorm';

export class PartialPayment1798480800000 implements MigrationInterface {
  name = 'PartialPayment1798480800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Já existe se o synchronize rodou com a entidade antes desta migration
    if (await queryRunner.hasTable('partial_payment')) return;

    await queryRunner.query(
      `CREATE TABLE "partial_payment" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "value" double precision NOT NULL,
        "change" double precision,
        "bagValue" double precision,
        "isPaid" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "paymentMethodId" uuid,
        "deliveryId" uuid,
        CONSTRAINT "PK_4cd2c9936200d6523130b78eb43" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `ALTER TABLE "partial_payment" ADD CONSTRAINT "FK_d9986eddee0a7663160e59b86e1" FOREIGN KEY ("paymentMethodId") REFERENCES "payment_method"("id") ON DELETE SET NULL ON UPDATE SET NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "partial_payment" ADD CONSTRAINT "FK_1b4d3bea8bef0879cecf5f52299" FOREIGN KEY ("deliveryId") REFERENCES "delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "partial_payment"`);
  }
}
