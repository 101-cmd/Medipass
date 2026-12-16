import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface PublicSettings {
  organizationName: string;
  defaultValidityHours: number;
}

const DEFAULTS: PublicSettings = {
  organizationName: 'Meridian Health Organization',
  defaultValidityHours: 72,
};

/**
 * Safe system settings. Sensitive configuration lives in environment
 * variables; only operator-adjustable display values live here.
 */
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getPublic(): Promise<PublicSettings> {
    const rows = await this.prisma.systemSetting.findMany({
      where: { key: { in: ['organizationName', 'defaultValidityHours'] } },
    });
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      organizationName: map.get('organizationName') ?? DEFAULTS.organizationName,
      defaultValidityHours: Number(map.get('defaultValidityHours') ?? DEFAULTS.defaultValidityHours),
    };
  }

  async update(
    patch: Partial<PublicSettings>,
    adminId: string,
  ): Promise<PublicSettings> {
    const allowed: [keyof PublicSettings, unknown][] = [
      ['organizationName', patch.organizationName],
      ['defaultValidityHours', patch.defaultValidityHours],
    ];
    for (const [key, value] of allowed) {
      if (value === undefined) continue;
      if (key === 'organizationName') {
        if (typeof value !== 'string' || value.trim().length < 2 || value.length > 100) {
          throw new BadRequestException('Organization name must be 2-100 characters');
        }
        await this.prisma.systemSetting.upsert({
          where: { key },
          update: { value: value.trim(), updatedById: adminId },
          create: { key, value: value.trim(), updatedById: adminId },
        });
      } else if (key === 'defaultValidityHours') {
        const hours = Number(value);
        if (!Number.isInteger(hours) || hours < 1 || hours > 720) {
          throw new BadRequestException('Validity must be a whole number of hours between 1 and 720');
        }
        await this.prisma.systemSetting.upsert({
          where: { key },
          update: { value: String(hours), updatedById: adminId },
          create: { key, value: String(hours), updatedById: adminId },
        });
      }
    }
    return this.getPublic();
  }
}
