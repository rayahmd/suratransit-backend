import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { GtfsParserService } from './gtfs-parser.service';
import { GtfsExpanderService } from './gtfs-expander.service';
import { GtfsIndexerService, RoutePattern } from './gtfs-indexer.service';
import { TransferCandidateService } from './transfer-candidate.service';
import { OsrmTableService, Transfer } from './osrm-table.service';
import { GtfsStop, GtfsRoute, GtfsShape } from './interfaces/gtfs-raw.interface';

const GTFS_ZIP_PATH = './suratransit_gtfs.zip';

@Injectable()
export class GtfsLoaderService implements OnModuleInit {
  private readonly logger = new Logger(GtfsLoaderService.name);

  private stops: GtfsStop[] = [];
  private routes: GtfsRoute[] = [];
  private patterns: RoutePattern[] = [];
  private stopToRoutes = new Map<string, string[]>();
  private transfers: Transfer[] = [];

  private stopById = new Map<string, GtfsStop>();
  private routeById = new Map<string, GtfsRoute>();
  private shapesByShapeId = new Map<string, Array<[number, number]>>(); // ⬅️ baru

  constructor(
    private readonly parser: GtfsParserService,
    private readonly expander: GtfsExpanderService,
    private readonly indexer: GtfsIndexerService,
    private readonly candidateService: TransferCandidateService,
    private readonly osrmTable: OsrmTableService,
  ) {}

  async onModuleInit() {
    this.logger.log('Memuat GTFS data...');
    const data = this.parser.parseZip(GTFS_ZIP_PATH);
    this.stops = data.stops;
    this.routes = data.routes;

    this.stopById = new Map(this.stops.map((s) => [s.stop_id, s]));
    this.routeById = new Map(this.routes.map((r) => [r.route_id, r]));

    // ⬅️ baru: build shapeId -> array titik [lat, lon] terurut
    const shapesGrouped = new Map<string, GtfsShape[]>();
    for (const pt of data.shapes) {
      if (!shapesGrouped.has(pt.shape_id)) shapesGrouped.set(pt.shape_id, []);
      shapesGrouped.get(pt.shape_id)!.push(pt);
    }
    for (const [shapeId, points] of shapesGrouped) {
      const sorted = points
        .sort((a, b) => a.shape_pt_sequence - b.shape_pt_sequence)
        .map((p): [number, number] => [p.shape_pt_lat, p.shape_pt_lon]);
      this.shapesByShapeId.set(shapeId, sorted);
    }
    this.logger.log(`Shapes dimuat: ${this.shapesByShapeId.size} shape`);

    const expandedTrips = this.expander.expandFrequencies(
      data.trips,
      data.stopTimes,
      data.frequencies,
    );
    this.patterns = this.indexer.buildRoutePatterns(expandedTrips);
    this.stopToRoutes = this.indexer.buildStopToRoutesIndex(this.patterns);
    this.logger.log(
      `GTFS dimuat: ${this.stops.length} stops, ${this.patterns.length} route patterns`,
    );

    this.logger.log('Menghitung transfer matrix via OSRM (bisa makan waktu beberapa detik)...');
    const candidatePairs = this.candidateService.findCandidatePairs(this.stops);
    this.transfers = await this.osrmTable.buildTransferMatrix(this.stops, candidatePairs);
    this.logger.log(`Transfer matrix selesai: ${this.transfers.length} pasangan`);
  }

  getStops(): GtfsStop[] {
    return this.stops;
  }

  getPatterns(): RoutePattern[] {
    return this.patterns;
  }

  getStopToRoutes(): Map<string, string[]> {
    return this.stopToRoutes;
  }

  getTransfers(): Transfer[] {
    return this.transfers;
  }

  getStopName(stopId: string): string {
    return this.stopById.get(stopId)?.stop_name ?? stopId;
  }

  getRouteShortName(routeId: string): string {
    const route = this.routeById.get(routeId);
    if (route?.route_short_name) return route.route_short_name;

    const parts = routeId.split('-');
    return parts[parts.length - 1].toUpperCase();
  }

  getStopCoord(stopId: string): [number, number] | null {
    const stop = this.stopById.get(stopId);
    return stop ? [stop.stop_lat, stop.stop_lon] : null;
  }

  getShapePoints(shapeId: string): Array<[number, number]> {
    return this.shapesByShapeId.get(shapeId) ?? [];
  }
}