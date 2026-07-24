"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NearestStopService = void 0;
const common_1 = require("@nestjs/common");
let NearestStopService = class NearestStopService {
    constructor() {
        this.OSRM_BASE_URL = 'http://localhost:5000';
        this.CANDIDATE_COUNT = 5; // berapa kandidat teratas yang divalidasi ke OSRM
    }
    async findNearestStop(lat, lon, stops) {
        // Tahap 1: filter kandidat pakai euclidean distance (cepat, tanpa network call)
        const withDistance = stops
            .map((stop) => ({
            stop,
            euclideanDist: this.haversineDistance(lat, lon, stop.stop_lat, stop.stop_lon),
        }))
            .sort((a, b) => a.euclideanDist - b.euclideanDist)
            .slice(0, this.CANDIDATE_COUNT);
        if (withDistance.length === 0)
            return null;
        // Tahap 2: validasi jarak jalan kaki SEBENARNYA lewat OSRM /table,
        // sekali call buat semua kandidat sekaligus
        const coords = [
            `${lon},${lat}`,
            ...withDistance.map((c) => `${c.stop.stop_lon},${c.stop.stop_lat}`),
        ].join(';');
        const url = `${this.OSRM_BASE_URL}/table/v1/foot/${coords}?sources=0&annotations=duration,distance`;
        const res = await fetch(url);
        const json = await res.json();
        if (json.code !== 'Ok') {
            // Fallback: kalau OSRM gagal, pakai hasil euclidean saja
            const best = withDistance[0];
            return {
                stopId: best.stop.stop_id,
                stopName: best.stop.stop_name,
                walkingDurationSeconds: -1, // -1 menandakan estimasi, bukan hasil OSRM asli
                walkingDistanceMeters: Math.round(best.euclideanDist),
            };
        }
        const durations = json.durations[0];
        const distances = json.distances[0];
        let bestIdx = 0;
        let bestDuration = Infinity;
        for (let i = 0; i < withDistance.length; i++) {
            const d = durations[i + 1]; // +1 karena index 0 = titik asal itu sendiri
            if (d !== null && d < bestDuration) {
                bestDuration = d;
                bestIdx = i;
            }
        }
        const best = withDistance[bestIdx];
        return {
            stopId: best.stop.stop_id,
            stopName: best.stop.stop_name,
            walkingDurationSeconds: Math.round(bestDuration),
            walkingDistanceMeters: Math.round(distances[bestIdx + 1]),
        };
    }
    haversineDistance(lat1, lon1, lat2, lon2) {
        const R = 6371000;
        const dLat = ((lat2 - lat1) * Math.PI) / 180;
        const dLon = ((lon2 - lon1) * Math.PI) / 180;
        const a = Math.sin(dLat / 2) ** 2 +
            Math.cos((lat1 * Math.PI) / 180) *
                Math.cos((lat2 * Math.PI) / 180) *
                Math.sin(dLon / 2) ** 2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
};
exports.NearestStopService = NearestStopService;
exports.NearestStopService = NearestStopService = __decorate([
    (0, common_1.Injectable)()
], NearestStopService);
