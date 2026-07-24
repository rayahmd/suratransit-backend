import { Module } from '@nestjs/common';
import { GtfsParserService } from './gtfs-parser.service';
import { GtfsExpanderService } from './gtfs-expander.service';
import { GtfsIndexerService } from './gtfs-indexer.service';
import { TransferCandidateService } from './transfer-candidate.service';
import { OsrmTableService } from './osrm-table.service';
import { GtfsLoaderService } from './gtfs-loader.service';
import { GeocodingService } from './geocoding.service';
import { NearestStopService } from './neareststop.service';
import { McRaptorFullService } from './mc-raptor-full.service';
import { TripPlannerService } from './trip-planner.service';
import { TripPlannerController } from './trip-planner.controller';

@Module({
  controllers: [TripPlannerController],
  providers: [
    GtfsParserService,
    GtfsExpanderService,
    GtfsIndexerService,
    TransferCandidateService,
    OsrmTableService,
    GtfsLoaderService,
    GeocodingService,
    NearestStopService,
    McRaptorFullService,
    TripPlannerService,
  ],
})
export class AppModule {}