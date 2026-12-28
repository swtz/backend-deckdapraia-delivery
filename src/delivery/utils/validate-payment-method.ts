import { BadRequestException } from '@nestjs/common';
import { PaymentMethod } from '../enums/payment-methods.enum';
import { setDecimalPlaces } from 'src/common/utils/set-decimal-places';

/**
 * @param value quanto será pago com esse método: o total da compra ou, em um
 * pagamento parcial, apenas o valor dele
 */
export const validateChangeIfPaymentMethodIsMoney = ({
  paymentMethod,
  change,
  value,
}: {
  value: number;
  paymentMethod?: PaymentMethod;
  change?: number | null;
}) => {
  if (paymentMethod !== PaymentMethod.Money && change) {
    throw new BadRequestException(
      'Campo troco só existe se o pagamento for em dinheiro',
    );
  }

  if (change && change < value) {
    throw new BadRequestException(
      'O troco não pode ser menor que o valor a ser pago em dinheiro',
    );
  }
};

/**
 * Valida o troco e calcula o valor que sai do caixa (bagValue).
 *
 * @param change troco informado na requisição
 * @param currentChange troco já salvo, mantido apenas em dinheiro
 */
export const resolveChange = ({
  paymentMethod,
  value,
  change,
  currentChange,
}: {
  value: number;
  paymentMethod?: PaymentMethod;
  change?: number | null;
  currentChange?: number | null;
}) => {
  const isMoney = paymentMethod === PaymentMethod.Money;
  const newChange = change ?? (isMoney ? currentChange : null);

  validateChangeIfPaymentMethodIsMoney({
    paymentMethod,
    change: newChange,
    value,
  });

  if (!newChange) {
    return { change: null, bagValue: null };
  }

  return {
    change: newChange,
    bagValue: setDecimalPlaces(newChange - value, 2),
  };
};
