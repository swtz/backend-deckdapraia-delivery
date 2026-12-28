import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreatePartialPaymentDto } from './create-partial-payment.dto';
import { IsBoolean, IsNumber, IsOptional, IsUUID } from 'class-validator';

export class UpdatePartialPaymentDto extends PartialType(
  OmitType(CreatePartialPaymentDto, ['totalPurchase']),
) {
  @IsUUID('4', { message: 'Formato inválido' })
  id!: string;

  @IsOptional()
  @IsBoolean({ message: 'Campo pago precisa ser verdadeiro/falso' })
  isPaid?: boolean;

  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Campo total da compra precisa ser um número' },
  )
  totalPurchase!: number;
}
