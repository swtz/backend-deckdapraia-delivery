import { PartialType } from '@nestjs/mapped-types';
import { CreatePartialPaymentDto } from './create-partial-payment.dto';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';

export class UpdatePartialPaymentDto extends PartialType(
  CreatePartialPaymentDto,
) {
  /** Sem id, um novo pagamento parcial é adicionado à entrega */
  @IsOptional()
  @IsUUID('4', { message: 'Formato inválido' })
  id?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'Campo pago precisa ser verdadeiro/falso' })
  isPaid?: boolean | null;
}
