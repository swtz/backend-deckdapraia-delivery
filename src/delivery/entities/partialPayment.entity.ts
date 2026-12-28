import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PaymentMethod } from './payment-method.entity';
import { Delivery } from './delivery.entity';

@Entity()
export class PartialPayment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'float' })
  value!: number;

  @Column({ type: 'float', nullable: true })
  change!: number | null;

  @Column({ type: 'float', nullable: true })
  bagValue!: number | null;

  @Column({ default: false })
  isPaid!: boolean;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;

  @ManyToOne(() => PaymentMethod, {
    nullable: true,
    onDelete: 'SET NULL',
    onUpdate: 'SET NULL',
  })
  paymentMethod!: PaymentMethod | null;

  @ManyToOne(() => Delivery, delivery => delivery.partialPayments, {
    nullable: true,
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  })
  delivery!: Delivery | null;
}
