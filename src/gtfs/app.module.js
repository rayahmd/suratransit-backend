"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const gtfs_parser_service_1 = require("./gtfs-parser.service");
const gtfs_expander_service_1 = require("./gtfs-expander.service");
const gtfs_indexer_service_1 = require("./gtfs-indexer.service");
const transfer_candidate_service_1 = require("./transfer-candidate.service");
const osrm_table_service_1 = require("./osrm-table.service");
const gtfs_loader_service_1 = require("./gtfs-loader.service");
const geocoding_service_1 = require("./geocoding.service");
const neareststop_service_1 = require("./neareststop.service");
const mc_raptor_full_service_1 = require("./mc-raptor-full.service");
const trip_planner_service_1 = require("./trip-planner.service");
const trip_planner_controller_1 = require("./trip-planner.controller");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        controllers: [trip_planner_controller_1.TripPlannerController],
        providers: [
            gtfs_parser_service_1.GtfsParserService,
            gtfs_expander_service_1.GtfsExpanderService,
            gtfs_indexer_service_1.GtfsIndexerService,
            transfer_candidate_service_1.TransferCandidateService,
            osrm_table_service_1.OsrmTableService,
            gtfs_loader_service_1.GtfsLoaderService,
            geocoding_service_1.GeocodingService,
            neareststop_service_1.NearestStopService,
            mc_raptor_full_service_1.McRaptorFullService,
            trip_planner_service_1.TripPlannerService,
        ],
    })
], AppModule);
