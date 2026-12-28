import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  FindOptionsOrder,
  FindOptionsOrderValue,
  FindOptionsWhere,
  Repository,
  Between,
} from 'typeorm';
import { WorkDateWindow } from 'src/place/services/work-time-date.service';
import { Delivery } from './entities/delivery.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { CreateDeliveryDto } from './dto/create-delivery.dto';
import { User } from 'src/user/entities/user.entity';
import { UserService } from 'src/user/services/user.service';
import { CustomerService } from 'src/customer/services/customer.service';
import { AddressService } from 'src/address/address.service';
import { UpdateDeliveryDto } from './dto/update-delivery.dto';
import { PaymentMethodService } from './services/payment-method.service';
import { setDecimalPlaces } from 'src/common/utils/set-decimal-places';
import { TipService } from 'src/tip/tip.service';
import relations from './data/relations/delivery';
import {
  DeliveryFindAllFactory,
  DeliveryTaxFactory,
  FindAllParams,
  TotalPurchaseFactory,
} from './factories/query-factory.';
import { DeliveryManService } from 'src/user/services/delivery-man.service';
import { PartialPaymentService } from './services/partial-payment.service';
import { CreatePartialPaymentDto } from './dto/create-partial-payment.dto';

@Injectable()
export class DeliveryService {
  constructor(
    @InjectRepository(Delivery)
    private readonly deliveryRepository: Repository<Delivery>,
    private readonly paymentMethodService: PaymentMethodService,
    private readonly partialPaymentService: PartialPaymentService,
    private readonly userService: UserService,
    private readonly deliveryManService: DeliveryManService,
    private readonly customerService: CustomerService,
    private readonly addressService: AddressService,
    private readonly tipService: TipService,
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateDeliveryDto, user: User) {
    return this.dataSource.transaction(async manager => {
      const operator = await this.userService.findOneByOrFail(
        { id: user.id },
        undefined,
        manager,
      );
      const motoboy = dto.motoboy
        ? await this.deliveryManService.findOneByOrFail(
            { user: { id: dto.motoboy } },
            true,
            manager,
          )
        : null;
      if (motoboy && !motoboy.motorcycle) {
        throw new UnprocessableEntityException(
          `O motoboy ${motoboy.user.name} não possui uma moto cadastrada`,
        );
      }

      const customer = dto.customer
        ? await this.customerService.findOneByOrFail(
            { id: dto.customer },
            manager,
          )
        : null;
      // Endereço escolhido (precisa ser do cliente) ou, sem ele, o padrão
      const address = dto.customer
        ? await this.addressService.findOneOwnedOrFail(
            dto.address ? { id: dto.address } : { isDefault: true },
            { id: dto.customer },
            manager,
          )
        : null;

      const tip =
        dto.tip && motoboy
          ? await this.tipService.create(dto.tip, motoboy, manager)
          : undefined;

      const delivery = {
        description: dto.description,
        totalPurchase: dto.totalPurchase,
        deliveryTax: dto.deliveryTax,
        motorcycleLicensePlate:
          motoboy && motoboy.motorcycle
            ? motoboy.motorcycle.licensePlate
            : null,
        tip,
        paymentMethod:
          dto.paymentMethod !== null
            ? await this.paymentMethodService.findOneOrCreate(
                dto.paymentMethod,
                manager,
              )
            : null,
        partialPayments: null,
        operator,
        motoboy,
        customer,
        address,
        placeCode: dto.placeCode,
        change: dto.change,
        bagValue: dto.change ? dto.change - dto.totalPurchase : null,
      };
      let created = await this.save(delivery, manager);

      if (dto.paymentMethod === null) {
        if (!dto.partialPayments || dto.partialPayments.length <= 1) {
          throw new BadRequestException(
            'Selecione no mínimo 2 meios de pagamento para usar o pagamento parcial',
          );
        }

        for (const partialPayment of dto.partialPayments) {
          const partialPaymentEntity = await this.partialPaymentService.create(
            partialPayment,
            manager,
          );

          created = await this.save(
            {
              ...delivery,
              partialPayments: created.partialPayments
                ? [...created.partialPayments, partialPaymentEntity]
                : [partialPaymentEntity],
            },
            manager,
          );
        }

        const totalPartialValue = await this.partialPaymentService.sumValueCol(
          {
            delivery: { id: created.id },
          },
          manager,
        );

        if (totalPartialValue > delivery.totalPurchase) {
          throw new BadRequestException(
            'O total dos valores parciais ultrapassa o total da compra',
          );
        }

        if (totalPartialValue < created.totalPurchase) {
          const missingValue = setDecimalPlaces(
            created.totalPurchase - totalPartialValue,
            2,
          );
          throw new BadRequestException(
            `Faltam R$ ${missingValue} para completar o valor total da compra`,
          );
        }
      }

      return this.findOneByOrFail({ id: created.id }, manager);
    });
  }

  async update(dto: UpdateDeliveryDto, operator: User, id: string) {
    return this.dataSource.transaction(async manager => {
      const delivery = await this.findOneOwnedByOrFail(
        operator,
        { id },
        manager,
      );

      if (dto.motoboy) {
        if (!delivery.motoboy || dto.motoboy !== delivery.motoboy.id) {
          const newMotoboy = await this.deliveryManService.findOneByOrFail(
            { user: { id: dto.motoboy } },
            false,
            manager,
          );

          if (delivery.tip !== null) {
            await this.tipService.update(
              {
                id: delivery.tip.id,
                motoboy: newMotoboy,
              },
              manager,
            );
          }

          delivery.motoboy = newMotoboy;
        }
      }

      if (dto.address && delivery.customer) {
        if (!delivery.address || dto.address !== delivery.address.id) {
          const customerId = dto.customer ? dto.customer : delivery.customer.id;
          const newOwnedAddress = await this.addressService.findOneOwnedOrFail(
            { id: dto.address },
            { id: customerId },
            manager,
          );
          delivery.address = newOwnedAddress;
        }
      }

      if (dto.customer) {
        if (!delivery.customer || dto.customer !== delivery.customer.id) {
          const newCustomer = await this.customerService.findOneByOrFail(
            { id: dto.customer },
            manager,
          );
          // Endereço escolhido junto com o novo cliente ou, sem ele, o padrão
          const newAddress = await this.addressService.findOneOwnedOrFail(
            dto.address ? { id: dto.address } : { isDefault: true },
            { id: dto.customer },
            manager,
          );

          delivery.customer = newCustomer;
          delivery.address = newAddress;
        }
      }

      if (delivery.motoboy) {
        if (dto.tip || dto.tip === 0) {
          if (delivery.tip === null) {
            delivery.tip = await this.tipService.create(
              dto.tip,
              delivery.motoboy,
              manager,
            );
          } else {
            delivery.tip = await this.tipService.update(
              {
                id: delivery.tip.id,
                amount: dto.tip,
              },
              manager,
            );
          }
        }
      }

      delivery.isPaid = dto.isPaid ?? delivery.isPaid;
      delivery.deliveryTax = dto.deliveryTax ?? delivery.deliveryTax;
      delivery.description = dto.description ?? delivery.description;
      delivery.placeCode = dto.placeCode ?? delivery.placeCode;
      delivery.change = dto.change ?? delivery.change;
      delivery.totalPurchase = dto.totalPurchase ?? delivery.totalPurchase;

      if (dto.change && dto.totalPurchase) {
        delivery.bagValue = dto.change - dto.totalPurchase;
      } else if (dto.change) {
        delivery.bagValue = dto.change - delivery.totalPurchase;
      } else if (delivery.change && dto.totalPurchase) {
        delivery.bagValue = delivery.change - dto.totalPurchase;
      }

      let updated = await this.save(delivery, manager);
      updated = await this.findOneByOrFail({ id: updated.id }, manager);

      if (dto.paymentMethod) {
        if (
          (updated.paymentMethod &&
            updated.paymentMethod.name !== dto.paymentMethod) ||
          (!updated.paymentMethod && !updated.partialPayments)
        ) {
          const newPaymentMethod =
            await this.paymentMethodService.findOneOrCreate(
              dto.paymentMethod,
              manager,
            );

          updated.paymentMethod = newPaymentMethod;
          return this.save(updated, manager);
        }

        if (updated.partialPayments) {
          for (const partialPayment of updated.partialPayments) {
            await this.partialPaymentService.remove(partialPayment.id, manager);
          }

          const newPaymentMethod =
            await this.paymentMethodService.findOneOrCreate(
              dto.paymentMethod,
              manager,
            );

          updated.paymentMethod = newPaymentMethod;
          updated.partialPayments = null;
          return this.save(updated, manager);
        }
      }

      if (!dto.paymentMethod && dto.partialPayments) {
        if (!updated.paymentMethod && updated.partialPayments) {
          if (updated.partialPayments.length > dto.partialPayments.length) {
            throw new UnprocessableEntityException('Quantidade inválida');
          }

          for (const partialPaymentDto of dto.partialPayments) {
            await this.partialPaymentService.update(partialPaymentDto, manager);
          }

          updated = await this.findOneByOrFail({ id: updated.id }, manager);

          const totalPartialValue =
            await this.partialPaymentService.sumValueCol(
              {
                delivery: { id: updated.id },
              },
              manager,
            );

          if (totalPartialValue > delivery.totalPurchase) {
            throw new BadRequestException(
              'O total dos valores parciais ultrapassa o total da compra',
            );
          }

          if (totalPartialValue < updated.totalPurchase) {
            const missingValue = setDecimalPlaces(
              updated.totalPurchase - totalPartialValue,
              2,
            );
            throw new BadRequestException(
              `Faltam R$ ${missingValue} para completar o valor total da compra`,
            );
          }
        }
      }

      updated = await this.save(updated, manager);
      return this.findOneByOrFail({ id: updated.id }, manager);
    });
  }

  async turnToPartialPayments(
    id: string,
    userData: User,
    dtos: CreatePartialPaymentDto[],
  ) {
    return this.dataSource.transaction(async manager => {
      let delivery = await this.findOneOwnedByOrFail(userData, { id }, manager);

      if (delivery.partialPayments && delivery.partialPayments.length > 1) {
        throw new UnprocessableEntityException(
          'Já existem pagamentos parciais para essa entrega',
        );
      }

      for (const dto of dtos) {
        const partialPayment = await this.partialPaymentService.create(
          dto,
          manager,
        );

        delivery = await this.save(
          {
            ...delivery,
            partialPayments: delivery.partialPayments
              ? [...delivery.partialPayments, partialPayment]
              : [partialPayment],
            paymentMethod: null,
          },
          manager,
        );
      }

      const totalPartialValue = await this.partialPaymentService.sumValueCol(
        { delivery: { id: delivery.id } },
        manager,
      );

      if (totalPartialValue > delivery.totalPurchase) {
        throw new BadRequestException(
          'O total dos valores parciais ultrapassa o total da compra',
        );
      }

      if (totalPartialValue < delivery.totalPurchase) {
        const missingValue = setDecimalPlaces(
          delivery.totalPurchase - totalPartialValue,
          2,
        );
        throw new BadRequestException(
          `Faltam R$ ${missingValue} para completar o valor total da compra`,
        );
      }

      return delivery;
    });
  }

  async attachTo(motoboy: User, id: string) {
    const user = await this.userService.findOneByOrFail(
      { id: motoboy.id },
      'motoboy-essencial',
    );
    const delivery = await this.findOneByOrFail({ id });
    if (!user.deliveryMan) {
      throw new ForbiddenException('Acesso negado');
    }
    if (!user.deliveryMan.motorcycle) {
      throw new UnprocessableEntityException(
        'Você precisa ter uma moto cadastrada',
      );
    }
    delivery.motoboy = user.deliveryMan;
    delivery.motorcycleLicensePlate = user.deliveryMan.motorcycle.licensePlate;

    const updated = await this.save(delivery);
    return this.findOneByOrFail({ id: updated.id });
  }

  async findOneOwnedByOrFail(
    user: User,
    deliveryData: FindOptionsWhere<Delivery>,
    manager?: EntityManager,
  ) {
    const delivery = await this.findOneOwnedBy(user, deliveryData, manager);

    if (!delivery) {
      throw new NotFoundException('Entrega não encontrada');
    }

    return delivery;
  }

  async findOneOwnedBy(
    user: User,
    deliveryData: FindOptionsWhere<Delivery>,
    manager?: EntityManager,
  ) {
    const repo = manager
      ? manager.getRepository(Delivery)
      : this.deliveryRepository;
    const { isLoggedUserMotoboy } = await this.userService.getUserAndEntityAuth(
      user,
      user.id,
    );
    const queryObject: FindOptionsWhere<Delivery> = isLoggedUserMotoboy
      ? { motoboy: { id: user.id } }
      : { operator: { id: user.id } };

    const delivery = await repo.findOne({
      where: {
        ...deliveryData,
        ...queryObject,
      },
      relations,
    });

    return delivery;
  }

  async findAllOwned(user: User) {
    const { isLoggedUserMotoboy } = await this.userService.getUserAndEntityAuth(
      user,
      user.id,
    );
    const queryObject = isLoggedUserMotoboy
      ? { motoboy: { id: user.id } }
      : { operator: { id: user.id } };

    const deliveries = await this.deliveryRepository.find({
      where: queryObject,
      order: {
        createdAt: 'DESC',
      },
      relations,
    });

    return deliveries;
  }

  async findOneByOrFail(
    deliveryData: FindOptionsWhere<Delivery>,
    manager?: EntityManager,
  ) {
    const delivery = await this.findOneBy(deliveryData, manager);

    if (!delivery) {
      throw new NotFoundException('Entrega não encontrada');
    }

    return delivery;
  }

  async findOneBy(
    deliveryData: FindOptionsWhere<Delivery>,
    manager?: EntityManager,
  ) {
    const repo = manager
      ? manager.getRepository(Delivery)
      : this.deliveryRepository;
    const delivery = await repo.findOne({
      where: deliveryData,
      relations,
    });

    return delivery;
  }

  async findAll(
    queryParams: FindAllParams,
    orderParams?: {
      [K in keyof FindOptionsOrder<Delivery>]: FindOptionsOrderValue;
    },
  ) {
    const queryFactory = new DeliveryFindAllFactory();
    const queryObject = queryFactory.factoryMethod(queryParams);
    const deliveries = await this.deliveryRepository.find({
      where: queryObject,
      order: orderParams,
      relations,
    });

    return deliveries;
  }

  /**
   * Entregas de um dia de trabalho em que cada uma entra pela janela do seu
   * dono: quem lançou ("operator") ou o motoboy, cada um com o horário próprio
   * ou o da loja (ver WorkTimeDateService.workDateWindows).
   */
  async findAllByWorkDate(
    queryParams: Omit<FindAllParams, 'type' | 'userData' | 'from' | 'to'> & {
      owner: 'operator' | 'motoboy';
      windows: WorkDateWindow[];
    },
    orderParams?: {
      [K in keyof FindOptionsOrder<Delivery>]: FindOptionsOrderValue;
    },
  ) {
    const { owner, windows, ...filters } = queryParams;
    if (!windows.length) return [];

    const base = new DeliveryFindAllFactory().factoryMethod(filters);
    const where = windows.map(({ user, initDate, endDate }) => ({
      ...base,
      ...(owner === 'motoboy'
        ? { motoboy: { user: { id: user.id } } }
        : { operator: { id: user.id } }),
      createdAt: Between(initDate, endDate),
    }));

    return this.deliveryRepository.find({
      where,
      order: orderParams,
      relations,
    });
  }

  async sumDeliveryTaxCol(queryParams: FindAllParams) {
    const queryFactory = new DeliveryTaxFactory();
    const queryObject = queryFactory.factoryMethod(queryParams);
    const total = await this.deliveryRepository.sum('deliveryTax', queryObject);

    if (!total) {
      return 0;
    }

    return setDecimalPlaces(total, 2);
  }

  async sumTotalPurchaseCol(queryParams: FindAllParams) {
    const queryFactory = new TotalPurchaseFactory();
    const queryObject = queryFactory.factoryMethod(queryParams);
    const total = await this.deliveryRepository.sum(
      'totalPurchase',
      queryObject,
    );

    if (!total) {
      return 0;
    }

    return setDecimalPlaces(total, 2);
  }

  async remove(user: User, id: string) {
    return this.dataSource.transaction(async manager => {
      const delivery = await this.findOneOwnedByOrFail(user, { id }, manager);
      if (delivery.tip !== null) {
        await this.tipService.remove(delivery.tip.id, manager);
      }
      await manager.getRepository(Delivery).delete({ id });
      return delivery;
    });
  }

  async save(delivery: Partial<Delivery>, manager?: EntityManager) {
    const repo = manager
      ? manager.getRepository(Delivery)
      : this.deliveryRepository;
    return repo.save(delivery);
  }
}
