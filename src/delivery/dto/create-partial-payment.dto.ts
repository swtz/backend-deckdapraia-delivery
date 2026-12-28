import { IsEnum, IsNumber, IsOptional } from 'class-validator';
import { PaymentMethod } from '../enums/payment-methods.enum';

export class CreatePartialPaymentDto {
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Campo total da compra precisa ser um número' },
  )
  totalPurchase!: number;

  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Campo valor parcial precisa ser um número' },
  )
  value!: number;

  @IsEnum(PaymentMethod, { message: 'Método de pagamento inválido' })
  paymentMethod!: PaymentMethod;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Número inválido' })
  change?: number;
}
