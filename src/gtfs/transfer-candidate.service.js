"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TransferCandidateService = void 0;
// src/gtfs/transfer-candidate.service.ts
const common_1 = require("@nestjs/common");
let TransferCandidateService = class TransferCandidateService {
    constructor() {
        this.MAX_RADIUS_METERS = 750;
    }
    findCandidatePairs(stops) {
        const pairs = [];
        for (let i = 0; i < stops.length; i++) {
            for (let j = 0; j < stops.length; j++) {
                if (i === j)
                    continue;
                const dist = this.haversineDistance(stops[i].stop_lat, stops[i].stop_lon, stops[j].stop_lat, stops[j].stop_lon);
                if (dist <= this.MAX_RADIUS_METERS) {
                    pairs.push({ from: stops[i].stop_id, to: stops[j].stop_id });
                }
            }
        }
        return pairs;
    }
    haversineDistance(lat1, lon1, lat2, lon2) {
        const R = 6371000; // radius bumi meter
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                Math.sin(dLon / 2) ** 2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
};
exports.TransferCandidateService = TransferCandidateService;
exports.TransferCandidateService = TransferCandidateService = __decorate([
    (0, common_1.Injectable)()
], TransferCandidateService);
