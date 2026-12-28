import { IsEnum, IsNumber, IsOptional, IsPositive, Min } from 'class-validator';
import { PaymentMethod } from '../enums/payment-methods.enum';

export class CreatePartialPaymentDto {
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Campo valor parcial precisa ser um número' },
  )
  @IsPositive({ message: 'Campo valor parcial precisa ser maior que zero' })
  value!: number;

  @IsEnum(PaymentMethod, { message: 'Método de pagamento inválido' })
  paymentMethod!: PaymentMethod;

  /** Quantia que o cliente vai entregar em dinheiro (troco para quanto) */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Número inválido' })
  @Min(0, { message: 'Campo troco não pode ser negativo' })
  change?: number | null;
}
