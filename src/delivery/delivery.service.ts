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
  includePartialPayments,
} from './factories/query-factory.';
import { DeliveryManService } from 'src/user/services/delivery-man.service';
import { PartialPaymentService } from './services/partial-payment.service';
import { CreatePartialPaymentDto } from './dto/create-partial-payment.dto';
import { UpdatePartialPaymentDto } from './dto/update-partial-payment.dto';
import { PartialPayment } from './entities/partialPayment.entity';
import { resolveChange } from './utils/validate-payment-method';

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

      this.validatePaymentData(dto);

      const delivery = {
        description: dto.description,
        totalPurchase: dto.totalPurchase,
        deliveryTax: dto.deliveryTax,
        motorcycleLicensePlate:
          motoboy && motoboy.motorcycle
            ? motoboy.motorcycle.licensePlate
            : null,
        tip,
        paymentMethod: dto.paymentMethod
          ? await this.paymentMethodService.findOneOrCreate(
              dto.paymentMethod,
              manager,
            )
          : null,
        operator,
        motoboy,
        customer,
        address,
        placeCode: dto.placeCode,
        ...(dto.paymentMethod
          ? resolveChange({
              paymentMethod: dto.paymentMethod,
              value: dto.totalPurchase,
              change: dto.change,
            })
          : { change: null, bagValue: null }),
      };
      const created = await this.save(delivery, manager);

      if (!dto.paymentMethod) {
        const partialPayments = await this.partialPaymentService.sync(
          created.id,
          [],
          (dto.partialPayments ?? []).map(item => ({ ...item, isPaid: false })),
          manager,
        );
        this.validatePartialPaymentsTotal(partialPayments, dto.totalPurchase);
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

      delivery.deliveryTax = dto.deliveryTax ?? delivery.deliveryTax;
      delivery.description = dto.description ?? delivery.description;
      delivery.placeCode = dto.placeCode ?? delivery.placeCode;
      delivery.totalPurchase = dto.totalPurchase ?? delivery.totalPurchase;

      await this.updatePayment(delivery, dto, manager);

      return this.findOneByOrFail({ id }, manager);
    });
  }

  async turnToPartialPayments(
    id: string,
    userData: User,
    dtos: CreatePartialPaymentDto[],
  ) {
    return this.dataSource.transaction(async manager => {
      const delivery = await this.findOneOwnedByOrFail(
        userData,
        { id },
        manager,
      );

      if (delivery.partialPayments && delivery.partialPayments.length > 0) {
        throw new UnprocessableEntityException(
          'Já existem pagamentos parciais para essa entrega',
        );
      }

      await this.updatePayment(delivery, { partialPayments: dtos }, manager);

      return this.findOneByOrFail({ id }, manager);
    });
  }

  /**
   * Aplica os dados de pagamento e salva a entrega.
   *
   * - paymentMethod: pagamento único, remove os parciais existentes
   * - partialPayments: a entrega fica exatamente com os parciais enviados
   *
   * Com parciais, a entrega está paga quando todos eles estão pagos.
   */
  private async updatePayment(
    delivery: Delivery,
    dto: Pick<
      UpdateDeliveryDto,
      | 'paymentMethod'
      | 'partialPayments'
      | 'isPaid'
      | 'change'
      | 'totalPurchase'
    >,
    manager: EntityManager,
  ) {
    const { partialPayments: current, ...data } = delivery;
    const currentPartialPayments = current ?? [];
    const isPartial =
      !dto.paymentMethod &&
      (!!dto.partialPayments || currentPartialPayments.length > 0);

    this.validatePaymentData(dto, isPartial);

    if (!isPartial) {
      for (const partialPayment of currentPartialPayments) {
        await this.partialPaymentService.remove(partialPayment.id, manager);
      }

      if (dto.paymentMethod) {
        data.paymentMethod = await this.paymentMethodService.findOneOrCreate(
          dto.paymentMethod,
          manager,
        );
      }

      const hasPaymentData =
        dto.paymentMethod ||
        typeof dto.change === 'number' ||
        typeof dto.totalPurchase === 'number';

      if (hasPaymentData) {
        Object.assign(
          data,
          resolveChange({
            paymentMethod: data.paymentMethod?.name,
            value: data.totalPurchase,
            change: dto.change,
            currentChange: data.change,
          }),
        );
      }

      data.isPaid = dto.isPaid ?? data.isPaid;
      await this.save(data, manager);
      return;
    }

    // Marcar a entrega como paga (ou não paga) vale para todos os parciais.
    // Se o valor enviado é o mesmo já salvo, quem decide são os parciais.
    const newIsPaid =
      typeof dto.isPaid === 'boolean' && dto.isPaid !== data.isPaid
        ? dto.isPaid
        : undefined;
    // Um pagamento único já pago continua pago ao ser dividido
    const defaultIsPaid =
      currentPartialPayments.length === 0 ? data.isPaid : undefined;
    const dtos: UpdatePartialPaymentDto[] =
      dto.partialPayments ?? currentPartialPayments.map(({ id }) => ({ id }));
    // Entrega não paga com todos os parciais pagos é contraditório: vale o da
    // entrega. Se algum parcial não está pago, cada um mantém o que foi enviado
    const unpayAll = newIsPaid === false && dtos.every(item => item.isPaid);

    const partialPayments = await this.partialPaymentService.sync(
      data.id,
      currentPartialPayments,
      dtos.map(item => ({
        ...item,
        isPaid: unpayAll
          ? false
          : newIsPaid || (item.isPaid ?? newIsPaid ?? defaultIsPaid),
      })),
      manager,
    );
    this.validatePartialPaymentsTotal(partialPayments, data.totalPurchase);

    data.paymentMethod = null;
    data.change = null;
    data.bagValue = null;
    data.isPaid = partialPayments.every(item => item.isPaid);
    await this.save(data, manager);
  }

  private validatePaymentData(
    dto: Pick<
      UpdateDeliveryDto,
      'paymentMethod' | 'partialPayments' | 'change'
    >,
    isPartial = !dto.paymentMethod,
  ) {
    if (dto.paymentMethod && dto.partialPayments?.length) {
      throw new BadRequestException(
        'Escolha entre um único método de pagamento ou pagamentos parciais',
      );
    }

    if (!isPartial) return;

    if (dto.partialPayments && dto.partialPayments.length <= 1) {
      throw new BadRequestException(
        'Selecione no mínimo 2 meios de pagamento para usar o pagamento parcial',
      );
    }

    if (dto.change) {
      throw new BadRequestException(
        'Informe o troco no pagamento parcial em dinheiro',
      );
    }
  }

  private validatePartialPaymentsTotal(
    partialPayments: PartialPayment[],
    totalPurchase: number,
  ) {
    const missingValue = setDecimalPlaces(
      totalPurchase -
        partialPayments.reduce((total, { value }) => total + value, 0),
      2,
    );

    if (missingValue < 0) {
      throw new BadRequestException(
        'O total dos valores parciais ultrapassa o total da compra',
      );
    }

    if (missingValue > 0) {
      throw new BadRequestException(
        `Faltam R$ ${missingValue} para completar o valor total da compra`,
      );
    }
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
      where: includePartialPayments(queryObject, queryParams.paymentMethod),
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
    const where = windows.flatMap(({ user, initDate, endDate }) =>
      includePartialPayments(
        {
          ...base,
          ...(owner === 'motoboy'
            ? { motoboy: { user: { id: user.id } } }
            : { operator: { id: user.id } }),
          createdAt: Between(initDate, endDate),
        },
        filters.paymentMethod,
      ),
    );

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
