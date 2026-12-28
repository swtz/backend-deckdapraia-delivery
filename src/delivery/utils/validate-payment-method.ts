import { BadRequestException } from '@nestjs/common';
import { PaymentMethod } from '../enums/payment-methods.enum';

export const validateChangeIfPaymentMethodIsMoney = ({
  paymentMethod,
  change,
  totalPurchase,
}: {
  totalPurchase: number;
  paymentMethod: PaymentMethod;
  change: number | null;
}) => {
  if (paymentMethod !== PaymentMethod.Money && change) {
    throw new BadRequestException(
      'Campo troco só existe se a entrega for paga no dinheiro',
    );
  }

  if (change && change < totalPurchase) {
    throw new BadRequestException(
      'O troco não pode ser menor que o total da compra',
    );
  }
};
