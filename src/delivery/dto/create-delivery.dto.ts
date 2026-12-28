import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaymentMethod } from '../enums/payment-methods.enum';
import { CreatePartialPaymentDto } from './create-partial-payment.dto';

export class CreateDeliveryDto {
  @IsOptional()
  @IsString({ message: 'Formato inválido' })
  @IsNotEmpty({ message: 'Campo descrição não pode estar vazio' })
  @MaxLength(255, {
    message: 'A descrição só pode ter no máximo 250 caracteres.',
  })
  description?: string;

  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Campo valor total da compra precisa ser um número' },
  )
  @IsNotEmpty({ message: 'Campo valor total da compra não pode estar vazio' })
  totalPurchase!: number;

  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Campo valor da entrega precisa ser um número' },
  )
  @IsNotEmpty({ message: 'Campo valor da entrega não pode estar vazio' })
  deliveryTax!: number;

  @IsOptional()
  @IsEnum(PaymentMethod, { message: 'Método de pagamento inválido' })
  paymentMethod!: PaymentMethod | null;

  @IsOptional()
  @IsArray({ message: 'Formato inválido' })
  partialPayments!: CreatePartialPaymentDto[] | null;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Campo gorjeta precisa ser um número' },
  )
  tip?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Número inválido' })
  change?: number;

  @IsOptional()
  @IsUUID('4', { message: 'Formato inválido' })
  motoboy!: string | null;

  @IsOptional()
  @IsUUID('4', { message: 'Formato inválido' })
  customer!: string | null;

  /** Endereço do cliente; sem ele, a entrega usa o endereço padrão */
  @IsOptional()
  @IsUUID('4', { message: 'Formato inválido' })
  address?: string;

  @IsNotEmpty({ message: 'Campo estabelecimento não pode estar vazio' })
  @IsString({ message: 'Formato inválido' })
  placeCode!: string;
}
