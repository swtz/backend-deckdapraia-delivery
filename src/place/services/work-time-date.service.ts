import { BadRequestException, Injectable } from '@nestjs/common';
import { PlaceService } from './place.service';
import { WorkTimeService } from 'src/work-time/services/work-time.service';
import { UserService } from 'src/user/services/user.service';
import { User } from 'src/user/entities/user.entity';
import { fromZonedTime } from 'date-fns-tz';
import { addDays, format, getUnixTime, isSameDay } from 'date-fns';
import { isISO8601 } from 'class-validator';
import { FindOptionsWhere } from 'typeorm';
import { Role } from 'src/common/role/roles.enum';

/** Janela de um dia de trabalho de um usuário (horário próprio ou da loja) */
export type WorkDateWindow = {
  user: User;
  initDate: Date;
  endDate: Date;
};

const TIMEZONE = 'America/Sao_Paulo';

@Injectable()
export class WorkTimeDateService {
  constructor(
    private readonly placeService: PlaceService,
    private readonly workTimeService: WorkTimeService,
    private readonly userService: UserService,
  ) {}

  async create(
    user: FindOptionsWhere<User>,
    from: string,
    to: string,
    tz = 'America/Sao_Paulo',
  ) {
    if (
      !isISO8601(from, { strict: true }) ||
      !isISO8601(to, { strict: true })
    ) {
      throw new BadRequestException('Data inválida');
    }
    const code = process.env.DEFAULT_PLACE_CODE;
    const place = await this.placeService.findOneByOrFail({
      code,
    });
    const hasUserData = Object.values(user).some(value => value !== undefined);
    const userObject: Record<string, Partial<User> | null> = {
      operator: hasUserData
        ? await this.userService.findOneByOrFail(user)
        : null,
    };
    const { initHour, endHour } = userObject.operator?.workTime
      ? userObject.operator.workTime
      : this.workTimeService.findDefaultFromPlaceOrFail(place);

    const fromDate = from.slice(0, 10);
    const toDate = to.slice(0, 10);
    if (getUnixTime(fromDate) > getUnixTime(toDate)) {
      throw new BadRequestException(
        'A data inicial não pode ser maior do que a data final',
      );
    }
    const utcInitDate = fromZonedTime(`${fromDate}T${initHour}`, tz);
    const utcEndDate = fromZonedTime(`${toDate}T${endHour}`, tz);
    const isAnotherDay =
      getUnixTime(`${fromDate}T${initHour}`) >
      getUnixTime(`${fromDate}T${endHour}`);

    const prettyDate = utcInitDate.toLocaleDateString('pt-BR', {
      dateStyle: 'short',
    });
    if (isSameDay(fromDate, toDate) && isAnotherDay) {
      throw new BadRequestException(
        `A data final termina no dia seguinte à ${prettyDate}`,
      );
    }

    return {
      initDate: utcInitDate,
      endDate: utcEndDate,
    };
  }

  /**
   * Valida um dia de trabalho no formato YYYY-MM-DD (ex.: 2026-12-09).
   */
  parseWorkDate(workDate: string) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(workDate) ||
      !isISO8601(workDate, { strict: true })
    ) {
      throw new BadRequestException('Data inválida');
    }
    return workDate;
  }

  /**
   * Limites de calendário (00:00 do primeiro dia até antes das 00:00 do dia
   * seguinte ao último) para filtrar registros pelo "workDay" salvo, que é a
   * data com o horário inicial de quem abriu (próprio ou da loja).
   */
  workDateBounds(fromWorkDate: string, toWorkDate: string, tz = TIMEZONE) {
    const from = this.parseWorkDate(fromWorkDate);
    const to = this.parseWorkDate(toWorkDate);
    if (from > to) {
      throw new BadRequestException(
        'A data inicial não pode ser maior do que a data final',
      );
    }
    const nextDay = format(
      addDays(new Date(`${to}T12:00:00`), 1),
      'yyyy-MM-dd',
    );
    return {
      initDate: fromZonedTime(`${from}T00:00:00`, tz),
      endDate: new Date(fromZonedTime(`${nextDay}T00:00:00`, tz).getTime() - 1),
    };
  }

  /**
   * Janela do dia de trabalho de cada usuário: o horário próprio dele, se
   * houver, senão o horário padrão da loja. Em turnos que viram o dia, o fim
   * cai no dia seguinte.
   *
   * @param users filtro de um usuário (id, apelido...) ou os papéis dos
   * usuários a considerar (ex.: todos os motoboys)
   */
  async workDateWindows(
    workDate: string,
    users: FindOptionsWhere<User> | Role[],
    tz = TIMEZONE,
  ): Promise<WorkDateWindow[]> {
    const date = this.parseWorkDate(workDate);
    const place = await this.placeService.findOneByOrFail({
      code: process.env.DEFAULT_PLACE_CODE,
    });
    const placeDefault = this.workTimeService.findDefaultFromPlaceOrFail(place);
    const list = Array.isArray(users)
      ? await this.userService.findAllByRoles(users)
      : [await this.userService.findOneByOrFail(users)];

    return list.map(user => {
      const { initHour, endHour } = user.workTime ?? placeDefault;
      const endDay =
        initHour > endHour
          ? format(addDays(new Date(`${date}T12:00:00`), 1), 'yyyy-MM-dd')
          : date;
      return {
        user,
        initDate: fromZonedTime(`${date}T${initHour}`, tz),
        endDate: fromZonedTime(`${endDay}T${endHour}`, tz),
      };
    });
  }
}
