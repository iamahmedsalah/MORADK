import { HttpException } from '@nestjs/common';

export function fail(status: number, code: string, details?: Record<string, unknown>): never {
  throw new HttpException({ code, ...(details && { details }) }, status);
}
