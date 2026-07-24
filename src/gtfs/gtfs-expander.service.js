"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GtfsExpanderService = void 0;
const common_1 = require("@nestjs/common");
let GtfsExpanderService = class GtfsExpanderService {
    expandFrequencies(trips, stopTimes, frequencies) {
        const expanded = [];
        const stopTimesByTrip = new Map();
        for (const st of stopTimes) {
            if (!stopTimesByTrip.has(st.trip_id)) {
                stopTimesByTrip.set(st.trip_id, []);
            }
            stopTimesByTrip.get(st.trip_id).push(st);
        }
        for (const [tripId, sts] of stopTimesByTrip) {
            sts.sort((a, b) => a.stop_sequence - b.stop_sequence);
        }
        for (const freq of frequencies) {
            const baseTrip = trips.find(t => t.trip_id === freq.trip_id);
            const baseStopTimes = stopTimesByTrip.get(freq.trip_id);
            if (!baseTrip || !baseStopTimes || baseStopTimes.length === 0)
                continue;
            const startSec = this.parseGtfsTime(freq.start_time);
            const endSec = this.parseGtfsTime(freq.end_time);
            const firstDeparture = this.parseGtfsTime(baseStopTimes[0].departure_time);
            for (let t = startSec; t < endSec; t += freq.headway_secs) {
                const offset = t - firstDeparture;
                expanded.push({
                    id: `${freq.trip_id}_${t}`,
                    routeId: baseTrip.route_id,
                    shapeId: baseTrip.shape_id,
                    stopTimes: baseStopTimes.map(st => ({
                        stopId: st.stop_id,
                        arrival: this.parseGtfsTime(st.arrival_time) + offset,
                        departure: this.parseGtfsTime(st.departure_time) + offset,
                        sequence: st.stop_sequence,
                    })),
                });
            }
        }
        return expanded;
    }
    parseGtfsTime(time) {
        const [h, m, s] = time.split(':').map(Number);
        return h * 3600 + m * 60 + s;
    }
};
exports.GtfsExpanderService = GtfsExpanderService;
exports.GtfsExpanderService = GtfsExpanderService = __decorate([
    (0, common_1.Injectable)()
], GtfsExpanderService);
