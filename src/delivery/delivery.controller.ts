import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseArrayPipe,
  ParseBoolPipe,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { DeliveryService } from './delivery.service';
import { AuthenticatedRequest } from 'src/auth/types/authenticated-request.type';
import { CreateDeliveryDto } from './dto/create-delivery.dto';
import { Roles } from 'src/common/role/decorators/roles.decorator';
import { Role } from 'src/common/role/roles.enum';
import { UpdateDeliveryDto } from './dto/update-delivery.dto';
import { ResponseDeliveryDto } from './dto/response-delivery.dto';
import { PaymentMethod } from './enums/payment-methods.enum';
import { ParseBrPhonePipe } from 'src/user/pipes/format-br-phone.pipe';
import { WorkTimeDateService } from 'src/place/services/work-time-date.service';
import { ParseEmailPipe } from 'src/user/pipes/format-email.pipe';
import { ParsePlaceCodePipe } from 'src/place/pipes/parse-place-code.pipe';
import {
  CommonType,
  ParseOrderParamsPipe,
} from './pipes/parse-order-params.pipe';
import { deliveryOrderMap } from 'src/common/data/entity-instructions/ordering';
import { FindOptionsOrder, FindOptionsOrderValue } from 'typeorm';
import { Delivery } from './entities/delivery.entity';
import { CreatePartialPaymentDto } from './dto/create-partial-payment.dto';
import { validateChangeIfPaymentMethodIsMoney } from './utils/validate-payment-method';
import { UpdatePartialPaymentDto } from './dto/update-partial-payment.dto';

@Roles(Role.Admin, Role.Operator)
@Controller('delivery')
export class DeliveryController {
  constructor(
    private readonly deliveryService: DeliveryService,
    private readonly workTimeDateService: WorkTimeDateService,
  ) {}

  @Post('me')
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateDeliveryDto,
    @Body(
      'partialPayments',
      new ParseArrayPipe({ items: CreatePartialPaymentDto, optional: true }),
    )
    partialPaymentDtos: CreatePartialPaymentDto[] | null,
    @Body('placeCode', ParsePlaceCodePipe)
    placeCode: string,
  ) {
    if (!dto.paymentMethod && !partialPaymentDtos) {
      throw new BadRequestException('Informe o modo que a entrega será paga');
    }

    if (dto.paymentMethod === null) {
      if (!partialPaymentDtos || partialPaymentDtos.length <= 1) {
        throw new BadRequestException(
          'Selecione no mínimo 2 meios de pagamento para usar o pagamento parcial',
        );
      }

      for (const partialPayment of partialPaymentDtos) {
        validateChangeIfPaymentMethodIsMoney({
          totalPurchase: partialPayment.totalPurchase,
          paymentMethod: partialPayment.paymentMethod,
          change: partialPayment.change ? partialPayment.change : 0,
        });
      }
    }

    if (dto.paymentMethod) {
      validateChangeIfPaymentMethodIsMoney({
        totalPurchase: dto.totalPurchase,
        paymentMethod: dto.paymentMethod,
        change: dto.change ? dto.change : 0,
      });
    }

    const delivery = await this.deliveryService.create(
      { ...dto, placeCode },
      req.user,
    );
    return new ResponseDeliveryDto(delivery);
  }

  @Patch('me/:id')
  async update(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateDeliveryDto,
    @Body('placeCode', ParsePlaceCodePipe) placeCode: string,
    @Body(
      'partialPayments',
      new ParseArrayPipe({ items: UpdatePartialPaymentDto, optional: true }),
    )
    partialPaymentDtos: UpdatePartialPaymentDto[] | null,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const delivery = await this.deliveryService.update(
      { ...dto, placeCode, partialPayments: partialPaymentDtos },
      req.user,
      id,
    );
    return new ResponseDeliveryDto(delivery);
  }

  @Patch('me/:id/partial-payments')
  async turnToPartialPayments(
    @Req() req: AuthenticatedRequest,
    @Body(
      'partialPayments',
      new ParseArrayPipe({ items: CreatePartialPaymentDto }),
    )
    partialPaymentDtos: CreatePartialPaymentDto[],
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    if (!partialPaymentDtos || partialPaymentDtos.length <= 1) {
      throw new BadRequestException(
        'Selecione no mínimo 2 meios de pagamento para usar o pagamento parcial',
      );
    }
    const delivery = await this.deliveryService.turnToPartialPayments(
      id,
      req.user,
      partialPaymentDtos,
    );
    return new ResponseDeliveryDto(delivery);
  }

  @Roles(Role.Motoboy)
  @Patch('me/attachTo/:id')
  async attachTo(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const delivery = await this.deliveryService.attachTo(req.user, id);
    return new ResponseDeliveryDto(delivery);
  }

  @Delete('me/:id')
  async remove(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const delivery = await this.deliveryService.remove(req.user, id);
    return new ResponseDeliveryDto(delivery);
  }

  @Roles(Role.Operator, Role.Motoboy, Role.Admin)
  @Get()
  async findAll(
    @Query('type', new ParseEnumPipe(Role, { optional: true })) type: Role,
    @Query('nickname') nickname: string,
    @Query('id', new ParseUUIDPipe({ optional: true })) id: string,
    @Query('name') name: string,
    @Query('lastName') lastName: string,
    @Query('email', ParseEmailPipe) email: string,
    @Query('phone', ParseBrPhonePipe) phone: string,
    @Query('secondPhone', ParseBrPhonePipe) secondPhone: string,
    @Query('placeCode', ParsePlaceCodePipe) placeCode: string,
    @Query('motorcycleLicensePlate') motorcycleLicensePlate: string,
    @Query('from') fromDate: string,
    @Query('to') toDate: string,
    @Query('workDate') workDate: string,
    @Query(
      'paymentMethod',
      new ParseEnumPipe(PaymentMethod, { optional: true }),
    )
    paymentMethod: PaymentMethod,
    @Query('isPaid', new ParseBoolPipe({ optional: true })) isPaid: boolean,
    @Query(new ParseOrderParamsPipe<CommonType<Delivery>>(deliveryOrderMap))
    orderParams: {
      [K in keyof FindOptionsOrder<Delivery>]: FindOptionsOrderValue;
    },
  ) {
    // Por dia de trabalho (YYYY-MM-DD): cada entrega entra pela janela do seu
    // dono, com o horário próprio dele ou o da loja. "type" diz quem é o dono:
    // sem type, quem lançou (Admin ou Tele-vendas); motoboy, o motoboy.
    // Filtrando um usuário (id, apelido...), vale só a janela dele.
    if (workDate) {
      const userFilter = {
        nickname,
        id,
        name,
        lastName,
        email,
        phone,
        secondPhone,
      };
      const hasUser = Object.values(userFilter).some(
        value => value !== undefined,
      );
      const roles = type === undefined ? [Role.Admin, Role.Operator] : [type];
      const windows = await this.workTimeDateService.workDateWindows(
        workDate,
        hasUser ? userFilter : roles,
      );
      const deliveries = await this.deliveryService.findAllByWorkDate(
        {
          owner: type === Role.Motoboy ? 'motoboy' : 'operator',
          windows,
          isPaid,
          paymentMethod,
          placeCode,
          motorcycleLicensePlate,
        },
        orderParams,
      );
      return deliveries.map(delivery => new ResponseDeliveryDto(delivery));
    }

    const userData = {
      nickname,
      id,
      name,
      lastName,
      email,
      phone,
      secondPhone,
      placeCode: type === undefined ? undefined : placeCode,
    };
    const dateObject: {
      initDate?: Date;
      endDate?: Date;
    } = { initDate: undefined, endDate: undefined };

    if (fromDate && toDate) {
      const { initDate, endDate } = await this.workTimeDateService.create(
        userData,
        fromDate,
        toDate,
      );

      dateObject.initDate = initDate;
      dateObject.endDate = endDate;
    }

    const deliveries = await this.deliveryService.findAll(
      {
        type,
        userData,
        isPaid,
        paymentMethod,
        placeCode,
        motorcycleLicensePlate: motorcycleLicensePlate,
        from: dateObject.initDate,
        to: dateObject.endDate,
      },
      orderParams,
    );
    const parsedDeliveries = deliveries.map(
      delivery => new ResponseDeliveryDto(delivery),
    );
    return parsedDeliveries;
  }

  @Roles(Role.Admin, Role.Operator, Role.Motoboy)
  @Get('me')
  async findAllOwned(@Req() req: AuthenticatedRequest) {
    const deliveries = await this.deliveryService.findAllOwned(req.user);
    const parsedDeliveries = deliveries.map(
      delivery => new ResponseDeliveryDto(delivery),
    );
    return parsedDeliveries;
  }

  @Get(':id')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const delivery = await this.deliveryService.findOneByOrFail({ id });
    return new ResponseDeliveryDto(delivery);
  }
}
