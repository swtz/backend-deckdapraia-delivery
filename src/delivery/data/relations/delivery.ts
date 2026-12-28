import { full } from 'src/user/data/relations/delivery-man';

export default {
  operator: { workTime: true },
  motoboy: full,
  customer: true,
  address: true,
  paymentMethod: true,
  partialPayments: { paymentMethod: true },
  tip: true,
};
