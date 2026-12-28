import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, FindOptionsWhere, Repository } from 'typeorm';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PartialPayment } from '../entities/partialPayment.entity';
import { CreatePartialPaymentDto } from '../dto/create-partial-payment.dto';
import { PaymentMethodService } from './payment-method.service';
import { setDecimalPlaces } from 'src/common/utils/set-decimal-places';
import { UpdatePartialPaymentDto } from '../dto/update-partial-payment.dto';

@Injectable()
export class PartialPaymentService {
  constructor(
    @InjectRepository(PartialPayment)
    private readonly partialPaymentRepository: Repository<PartialPayment>,
    private readonly paymentMethodService: PaymentMethodService,
  ) {}

  async create(dto: CreatePartialPaymentDto, manager?: EntityManager) {
    const partialPayment: Pick<
      PartialPayment,
      'value' | 'paymentMethod' | 'change' | 'bagValue'
    > = {
      value: dto.value,
      paymentMethod: await this.paymentMethodService.findOneOrCreate(
        dto.paymentMethod,
        manager,
      ),
      change: dto.change ? dto.change : null,
      bagValue: dto.change ? dto.change - dto.totalPurchase : null,
    };

    const created = await this.save(partialPayment, manager);
    return this.findOneByOrFail({ id: created.id }, manager);
  }

  async update(dto: UpdatePartialPaymentDto, manager?: EntityManager) {
    const partialPayment = await this.findOneByOrFail({ id: dto.id }, manager);
    const newPartialPayment: Pick<
      PartialPayment,
      'id' | 'value' | 'paymentMethod' | 'change' | 'bagValue' | 'isPaid'
    > = {
      id: dto.id,
      value: dto.value ?? partialPayment.value,
      change: dto.change ?? partialPayment.change,
      paymentMethod: dto.paymentMethod
        ? await this.paymentMethodService.findOneOrCreate(
            dto.paymentMethod,
            manager,
          )
        : partialPayment.paymentMethod,
      bagValue: partialPayment.bagValue,
      isPaid: dto.isPaid ?? partialPayment.isPaid,
    };

    if (dto.change) {
      partialPayment.bagValue = dto.change - dto.totalPurchase;
    } else {
      partialPayment.bagValue = partialPayment.change
        ? partialPayment.change - dto.totalPurchase
        : 0;
    }

    const updated = await this.save(newPartialPayment, manager);
    return this.findOneByOrFail({ id: updated.id }, manager);
  }

  async sumValueCol(
    queryParams?: FindOptionsWhere<PartialPayment>,
    manager?: EntityManager,
  ) {
    const repo = manager
      ? manager.getRepository(PartialPayment)
      : this.partialPaymentRepository;
    const total = await repo.sum('value', queryParams);

    if (!total) {
      return 0;
    }

    return setDecimalPlaces(total, 2);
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
    const partialPayment = await this.findOneByOrFail({ id });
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
