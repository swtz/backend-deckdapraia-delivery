import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsPhoneNumber,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateCustomerDto {
  @IsString({ message: 'Formato inválido' })
  @IsNotEmpty({ message: 'Campo nome não pode estar vazio' })
  @MaxLength(130, {
    message: 'O nome só pode ter no máximo 130 caracteres.',
  })
  @MinLength(2, { message: 'O nome precisa ter no mínimo 2 caracteres' })
  name!: string;

  @IsOptional()
  @IsString({ message: 'Formato inválido' })
  @MaxLength(130, {
    message: 'O sobrenome só pode ter no máximo 130 caracteres.',
  })
  @MinLength(2, { message: 'O sobrenome precisa ter no mínimo 2 caracteres' })
  lastName!: string;

  @IsString({ message: 'Formato inválido' })
  @IsNotEmpty({ message: 'Campo apelido não pode estar vazio' })
  @MaxLength(130, {
    message: 'O apelido só pode ter no máximo 130 caracteres.',
  })
  @MinLength(1, { message: 'O apelido precisar ter no mínimo 1 caractere.' })
  nickname!: string;

  @IsPhoneNumber('BR', { message: 'Telefone inválido' })
  phone!: string;

  @IsOptional()
  @IsPhoneNumber('BR', { message: 'Telefone inválido' })
  secondPhone: string | undefined;

  @IsOptional()
  @IsEmail({}, { message: 'E-mail inválido' })
  email: string | undefined;
}
