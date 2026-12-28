import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateDeliveryDto } from './create-delivery.dto';
import { IsArray, IsBoolean, IsOptional } from 'class-validator';
import { UpdatePartialPaymentDto } from './update-partial-payment.dto';

export class UpdateDeliveryDto extends PartialType(
  OmitType(CreateDeliveryDto, ['partialPayments']),
) {
  @IsOptional()
  @IsBoolean({ message: 'Campo pago precisa ser verdadeiro/falso' })
  isPaid?: boolean;

  @IsOptional()
  @IsArray()
  partialPayments!: UpdatePartialPaymentDto[] | null;
}
