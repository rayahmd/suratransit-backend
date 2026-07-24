"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var GtfsLoaderService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.GtfsLoaderService = void 0;
const common_1 = require("@nestjs/common");
const gtfs_parser_service_1 = require("./gtfs-parser.service");
const gtfs_expander_service_1 = require("./gtfs-expander.service");
const gtfs_indexer_service_1 = require("./gtfs-indexer.service");
const transfer_candidate_service_1 = require("./transfer-candidate.service");
const osrm_table_service_1 = require("./osrm-table.service");
const GTFS_ZIP_PATH = './suratransit_gtfs.zip';
let GtfsLoaderService = GtfsLoaderService_1 = class GtfsLoaderService {
    constructor(parser, expander, indexer, candidateService, osrmTable) {
        this.parser = parser;
        this.expander = expander;
        this.indexer = indexer;
        this.candidateService = candidateService;
        this.osrmTable = osrmTable;
        this.logger = new common_1.Logger(GtfsLoaderService_1.name);
        this.stops = [];
        this.routes = [];
        this.patterns = [];
        this.stopToRoutes = new Map();
        this.transfers = [];
        this.stopById = new Map();
        this.routeById = new Map();
        this.shapesByShapeId = new Map(); // ⬅️ baru
    }
    async onModuleInit() {
        this.logger.log('Memuat GTFS data...');
        const data = this.parser.parseZip(GTFS_ZIP_PATH);
        this.stops = data.stops;
        this.routes = data.routes;
        this.stopById = new Map(this.stops.map((s) => [s.stop_id, s]));
        this.routeById = new Map(this.routes.map((r) => [r.route_id, r]));
        // ⬅️ baru: build shapeId -> array titik [lat, lon] terurut
        const shapesGrouped = new Map();
        for (const pt of data.shapes) {
            if (!shapesGrouped.has(pt.shape_id))
                shapesGrouped.set(pt.shape_id, []);
            shapesGrouped.get(pt.shape_id).push(pt);
        }
        for (const [shapeId, points] of shapesGrouped) {
            const sorted = points
                .sort((a, b) => a.shape_pt_sequence - b.shape_pt_sequence)
                .map((p) => [p.shape_pt_lat, p.shape_pt_lon]);
            this.shapesByShapeId.set(shapeId, sorted);
        }
        this.logger.log(`Shapes dimuat: ${this.shapesByShapeId.size} shape`);
        const expandedTrips = this.expander.expandFrequencies(data.trips, data.stopTimes, data.frequencies);
        this.patterns = this.indexer.buildRoutePatterns(expandedTrips);
        this.stopToRoutes = this.indexer.buildStopToRoutesIndex(this.patterns);
        this.logger.log(`GTFS dimuat: ${this.stops.length} stops, ${this.patterns.length} route patterns`);
        this.logger.log('Menghitung transfer matrix via OSRM (bisa makan waktu beberapa detik)...');
        const candidatePairs = this.candidateService.findCandidatePairs(this.stops);
        this.transfers = await this.osrmTable.buildTransferMatrix(this.stops, candidatePairs);
        this.logger.log(`Transfer matrix selesai: ${this.transfers.length} pasangan`);
    }
    getStops() {
        return this.stops;
    }
    getPatterns() {
        return this.patterns;
    }
    getStopToRoutes() {
        return this.stopToRoutes;
    }
    getTransfers() {
        return this.transfers;
    }
    getStopName(stopId) {
        return this.stopById.get(stopId)?.stop_name ?? stopId;
    }
    getRouteShortName(routeId) {
        const route = this.routeById.get(routeId);
        if (route?.route_short_name)
            return route.route_short_name;
        const parts = routeId.split('-');
        return parts[parts.length - 1].toUpperCase();
    }
    getStopCoord(stopId) {
        const stop = this.stopById.get(stopId);
        return stop ? [stop.stop_lat, stop.stop_lon] : null;
    }
    getShapePoints(shapeId) {
        return this.shapesByShapeId.get(shapeId) ?? [];
    }
};
exports.GtfsLoaderService = GtfsLoaderService;
exports.GtfsLoaderService = GtfsLoaderService = GtfsLoaderService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [gtfs_parser_service_1.GtfsParserService,
        gtfs_expander_service_1.GtfsExpanderService,
        gtfs_indexer_service_1.GtfsIndexerService,
        transfer_candidate_service_1.TransferCandidateService,
        osrm_table_service_1.OsrmTableService])
], GtfsLoaderService);
