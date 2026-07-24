"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GtfsIndexerService = void 0;
const common_1 = require("@nestjs/common");
let GtfsIndexerService = class GtfsIndexerService {
    buildRoutePatterns(expandedTrips) {
        const patternMap = new Map();
        for (const trip of expandedTrips) {
            const stopIds = trip.stopTimes.map(st => st.stopId);
            const patternKey = `${trip.routeId}::${stopIds.join(',')}`;
            if (!patternMap.has(patternKey)) {
                patternMap.set(patternKey, {
                    routeId: trip.routeId,
                    patternKey,
                    stopIds,
                    trips: [],
                });
            }
            patternMap.get(patternKey).trips.push(trip);
        }
        const patterns = Array.from(patternMap.values());
        // sort trips dalam tiap pattern by departure time di stop pertama
        for (const pattern of patterns) {
            pattern.trips.sort((a, b) => a.stopTimes[0].departure - b.stopTimes[0].departure);
        }
        return patterns;
    }
    buildStopToRoutesIndex(patterns) {
        const index = new Map();
        for (const pattern of patterns) {
            for (const stopId of pattern.stopIds) {
                if (!index.has(stopId)) {
                    index.set(stopId, []);
                }
                const routeList = index.get(stopId);
                if (!routeList.includes(pattern.patternKey)) {
                    routeList.push(pattern.patternKey);
                }
            }
        }
        return index;
    }
};
exports.GtfsIndexerService = GtfsIndexerService;
exports.GtfsIndexerService = GtfsIndexerService = __decorate([
    (0, common_1.Injectable)()
], GtfsIndexerService);
