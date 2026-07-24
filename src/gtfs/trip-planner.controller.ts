import { Controller, Get, Query, BadRequestException } from '@nestjs/common';
import { TripPlannerService } from './trip-planner.service';

@Controller('plan')
export class TripPlannerController {
  constructor(private readonly tripPlanner: TripPlannerService) { }

  @Get()
  async plan(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('time') time?: string,
  ) {
    if (!from) throw new BadRequestException('Parameter "from" wajib diisi');
    if (!to) throw new BadRequestException('Parameter "to" wajib diisi');
    if (!time) throw new BadRequestException('Parameter "time" wajib diisi, format HH:mm');

    return this.tripPlanner.planTrip(from, to, time);
  }

  @Get('nearby-stops')
  getNearbyStops(
    @Query('lat') lat?: string,
    @Query('lon') lon?: string,
    @Query('limit') limit?: string,
  ) {
    if (!lat || !lon) {
      throw new BadRequestException('Parameter "lat" dan "lon" wajib diisi');
    }
    const latNum = parseFloat(lat);
    const lonNum = parseFloat(lon);
    if (isNaN(latNum) || isNaN(lonNum)) {
      throw new BadRequestException('lat dan lon wajib angka valid');
    }
    const limitNum = limit ? parseInt(limit, 10) : 5;
    return this.tripPlanner.getNearbyStops(latNum, lonNum, limitNum);
  }

  @Get('geocode')
  async geocode(@Query('query') query?: string) {
    if (!query || query.trim().length < 2) return [];
    return this.tripPlanner.searchPlaces(query);
  }
}

