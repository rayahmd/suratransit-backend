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
Object.defineProperty(exports, "__esModule", { value: true });
exports.TripPlannerService = void 0;
const common_1 = require("@nestjs/common");
const gtfs_loader_service_1 = require("./gtfs-loader.service");
const geocoding_service_1 = require("./geocoding.service");
const neareststop_service_1 = require("./neareststop.service");
const mc_raptor_full_service_1 = require("./mc-raptor-full.service");
const gtfs_shape_utils_1 = require("./gtfs-shape-utils");
const geo_utils_1 = require("./geo-utils");
let TripPlannerService = class TripPlannerService {
    constructor(gtfsLoader, geocoding, nearestStop, mcRaptor) {
        this.gtfsLoader = gtfsLoader;
        this.geocoding = geocoding;
        this.nearestStop = nearestStop;
        this.mcRaptor = mcRaptor;
    }
    async planTrip(fromQuery, toQuery, timeString) {
        const departureTime = this.parseTimeToSeconds(timeString);
        const stops = this.gtfsLoader.getStops();
        const [fromPlaces, toPlaces] = await Promise.all([
            this.geocoding.geocode(fromQuery),
            this.geocoding.geocode(toQuery),
        ]);
        if (fromPlaces.length === 0) {
            throw new common_1.NotFoundException(`Lokasi asal "${fromQuery}" tidak ditemukan`);
        }
        if (toPlaces.length === 0) {
            throw new common_1.NotFoundException(`Lokasi tujuan "${toQuery}" tidak ditemukan`);
        }
        const fromPlace = fromPlaces[0];
        const toPlace = toPlaces[0];
        const [fromNearest, toNearest] = await Promise.all([
            this.nearestStop.findNearestStop(fromPlace.lat, fromPlace.lon, stops),
            this.nearestStop.findNearestStop(toPlace.lat, toPlace.lon, stops),
        ]);
        if (!fromNearest) {
            throw new common_1.NotFoundException('Tidak ada halte yang ditemukan dekat lokasi asal');
        }
        if (!toNearest) {
            throw new common_1.NotFoundException('Tidak ada halte yang ditemukan dekat lokasi tujuan');
        }
        const effectiveDepartureTime = departureTime + fromNearest.walkingDurationSeconds;
        const journeys = this.mcRaptor.findParetoOptimalJourneys(this.gtfsLoader.getPatterns(), this.gtfsLoader.getStopToRoutes(), this.gtfsLoader.getTransfers(), fromNearest.stopId, toNearest.stopId, effectiveDepartureTime);
        return {
            origin: {
                query: fromQuery,
                resolvedName: fromPlace.displayName,
                nearestStop: fromNearest.stopName,
                walkToStopSeconds: fromNearest.walkingDurationSeconds,
            },
            destination: {
                query: toQuery,
                resolvedName: toPlace.displayName,
                nearestStop: toNearest.stopName,
                walkToStopSeconds: toNearest.walkingDurationSeconds,
            },
            journeys: journeys.map((j) => this.enrichJourney(j)),
        };
    }
    getNearbyStops(lat, lon, limit = 5) {
        const stops = this.gtfsLoader.getStops();
        return stops
            .map((stop) => ({
            stopId: stop.stop_id,
            stopName: stop.stop_name,
            lat: stop.stop_lat,
            lon: stop.stop_lon,
            distanceMeters: (0, geo_utils_1.haversineDistanceMeters)(lat, lon, stop.stop_lat, stop.stop_lon),
        }))
            .sort((a, b) => a.distanceMeters - b.distanceMeters)
            .slice(0, limit);
    }
    async searchPlaces(query, limit = 8) {
        const places = await this.geocoding.geocode(query);
        return places.slice(0, limit).map((p) => ({
            displayName: p.displayName,
            lat: p.lat,
            lon: p.lon,
        }));
    }
    enrichJourney(journey) {
        return {
            arrivalTime: journey.arrivalTime,
            numTransfers: journey.numTransfers,
            legs: journey.legs.map((leg) => {
                const fromCoord = this.gtfsLoader.getStopCoord(leg.fromStop);
                const toCoord = this.gtfsLoader.getStopCoord(leg.toStop);
                let shape = null;
                if (leg.type === 'transit' && leg.shapeId && fromCoord && toCoord) {
                    const fullShape = this.gtfsLoader.getShapePoints(leg.shapeId);
                    shape = (0, gtfs_shape_utils_1.sliceShapeBetweenStops)(fullShape, fromCoord, toCoord);
                }
                return {
                    ...leg,
                    fromStopName: this.gtfsLoader.getStopName(leg.fromStop),
                    toStopName: this.gtfsLoader.getStopName(leg.toStop),
                    routeShortName: leg.routeId ? this.gtfsLoader.getRouteShortName(leg.routeId) : undefined,
                    fromLat: fromCoord?.[0] ?? null,
                    fromLon: fromCoord?.[1] ?? null,
                    toLat: toCoord?.[0] ?? null,
                    toLon: toCoord?.[1] ?? null,
                    shape,
                };
            }),
        };
    }
    parseTimeToSeconds(time) {
        const match = /^(\d{1,2}):(\d{2})$/.exec(time);
        if (!match) {
            throw new common_1.BadRequestException(`Format waktu tidak valid: "${time}". Gunakan format HH:mm, misal "14:30".`);
        }
        const hours = parseInt(match[1], 10);
        const minutes = parseInt(match[2], 10);
        if (hours < 0 || hours > 47 || minutes < 0 || minutes > 59) {
            throw new common_1.BadRequestException(`Waktu tidak valid: "${time}"`);
        }
        return hours * 3600 + minutes * 60;
    }
};
exports.TripPlannerService = TripPlannerService;
exports.TripPlannerService = TripPlannerService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [gtfs_loader_service_1.GtfsLoaderService,
        geocoding_service_1.GeocodingService,
        neareststop_service_1.NearestStopService,
        mc_raptor_full_service_1.McRaptorFullService])
], TripPlannerService);
