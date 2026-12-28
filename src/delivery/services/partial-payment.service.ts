import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, FindOptionsWhere, Repository } from 'typeorm';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PartialPayment } from '../entities/partialPayment.entity';
import { CreatePartialPaymentDto } from '../dto/create-partial-payment.dto';
import { PaymentMethodService } from './payment-method.service';
import { UpdatePartialPaymentDto } from '../dto/update-partial-payment.dto';
import { Delivery } from '../entities/delivery.entity';
import { resolveChange } from '../utils/validate-payment-method';

@Injectable()
export class PartialPaymentService {
  constructor(
    @InjectRepository(PartialPayment)
    private readonly partialPaymentRepository: Repository<PartialPayment>,
    private readonly paymentMethodService: PaymentMethodService,
  ) {}

  async create(
    dto: CreatePartialPaymentDto & { isPaid?: boolean },
    deliveryId: string,
    manager?: EntityManager,
  ) {
    const partialPayment = {
      value: dto.value,
      paymentMethod: await this.paymentMethodService.findOneOrCreate(
        dto.paymentMethod,
        manager,
      ),
      ...resolveChange(dto),
      isPaid: dto.isPaid ?? false,
      delivery: { id: deliveryId } as Delivery,
    };

    const created = await this.save(partialPayment, manager);
    return this.findOneByOrFail({ id: created.id }, manager);
  }

  async update(
    partialPayment: PartialPayment,
    dto: UpdatePartialPaymentDto,
    manager?: EntityManager,
  ) {
    const paymentMethod = dto.paymentMethod
      ? await this.paymentMethodService.findOneOrCreate(
          dto.paymentMethod,
          manager,
        )
      : partialPayment.paymentMethod;
    const value = dto.value ?? partialPayment.value;

    const updated = await this.save(
      {
        id: partialPayment.id,
        value,
        paymentMethod,
        ...resolveChange({
          paymentMethod: paymentMethod?.name,
          value,
          change: dto.change,
          currentChange: partialPayment.change,
        }),
        isPaid: dto.isPaid ?? partialPayment.isPaid,
      },
      manager,
    );
    return this.findOneByOrFail({ id: updated.id }, manager);
  }

  /**
   * Deixa a entrega com exatamente os pagamentos enviados: com id, atualiza;
   * sem id, adiciona; os que não foram enviados são removidos.
   */
  async sync(
    deliveryId: string,
    current: PartialPayment[],
    dtos: UpdatePartialPaymentDto[],
    manager?: EntityManager,
  ) {
    const ids = dtos.filter(dto => dto.id).map(dto => dto.id);

    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Há pagamentos parciais repetidos');
    }

    if (ids.some(id => !current.some(item => item.id === id))) {
      throw new NotFoundException(
        'Pagamento parcial não existe para essa entrega',
      );
    }

    for (const partialPayment of current) {
      if (!ids.includes(partialPayment.id)) {
        await this.remove(partialPayment.id, manager);
      }
    }

    const partialPayments: PartialPayment[] = [];

    for (const dto of dtos) {
      const existing = current.find(item => item.id === dto.id);

      if (existing) {
        partialPayments.push(await this.update(existing, dto, manager));
        continue;
      }

      if (!dto.value || !dto.paymentMethod) {
        throw new BadRequestException(
          'Informe o valor e o método do novo pagamento parcial',
        );
      }

      partialPayments.push(
        await this.create(
          {
            value: dto.value,
            paymentMethod: dto.paymentMethod,
            change: dto.change,
            isPaid: dto.isPaid ?? false,
          },
          deliveryId,
          manager,
        ),
      );
    }

    return partialPayments;
  }

  findOneBy(
    partialPaymentData: FindOptionsWhere<PartialPayment>,
    manager?: EntityManager,
  ) {
    const repo = manager
      ? manager.getRepository(PartialPayment)
      : this.partialPaymentRepository;
    return repo.findOne({
      where: partialPaymentData,
      relations: { delivery: true, paymentMethod: true },
    });
  }

  async findOneByOrFail(
    partialPaymentData: FindOptionsWhere<PartialPayment>,
    manager?: EntityManager,
  ) {
    const partialPayment = await this.findOneBy(partialPaymentData, manager);

    if (!partialPayment) {
      throw new NotFoundException('Pagamento parcial não existe');
    }

    return partialPayment;
  }

  async remove(id: string, manager?: EntityManager) {
    const partialPayment = await this.findOneByOrFail({ id }, manager);
    const repo = manager
      ? manager.getRepository(PartialPayment)
      : this.partialPaymentRepository;

    await repo.delete({ id });
    return partialPayment;
  }

  async save(
    partialPaymentData: Partial<PartialPayment>,
    manager?: EntityManager,
  ) {
    const repo = manager
      ? manager.getRepository(PartialPayment)
      : this.partialPaymentRepository;
    return repo.save(partialPaymentData);
  }
}
