"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OsrmTableService = void 0;
// src/gtfs/osrm-table.service.ts
const common_1 = require("@nestjs/common");
let OsrmTableService = class OsrmTableService {
    constructor() {
        this.OSRM_BASE_URL = process.env.OSRM_URL || 'http://localhost:5000';
    }
    async buildTransferMatrix(stops, candidatePairs) {
        const stopById = new Map(stops.map(s => [s.stop_id, s]));
        // Group kandidat by 'from' stop
        const groupedByFrom = new Map();
        for (const pair of candidatePairs) {
            if (!groupedByFrom.has(pair.from)) {
                groupedByFrom.set(pair.from, []);
            }
            groupedByFrom.get(pair.from).push(pair.to);
        }
        const transfers = [];
        for (const [fromStopId, toStopIds] of groupedByFrom) {
            const fromStop = stopById.get(fromStopId);
            if (!fromStop)
                continue;
            const destStops = toStopIds
                .map(id => stopById.get(id))
                .filter((s) => s !== undefined);
            if (destStops.length === 0)
                continue;
            // OSRM /table format: coordinates lon,lat dipisah ';', source index 0 = fromStop
            const coords = [
                `${fromStop.stop_lon},${fromStop.stop_lat}`,
                ...destStops.map(s => `${s.stop_lon},${s.stop_lat}`),
            ].join(';');
            const url = `${this.OSRM_BASE_URL}/table/v1/foot/${coords}?sources=0&annotations=duration`;
            try {
                const res = await fetch(url);
                const json = await res.json();
                if (json.code !== 'Ok') {
                    console.warn(`OSRM error untuk stop ${fromStopId}:`, json.message);
                    continue;
                }
                const durations = json.durations[0]; // baris pertama, karena sources=0
                destStops.forEach((destStop, idx) => {
                    const duration = durations[idx + 1]; // +1 karena index 0 di durations adalah fromStop sendiri
                    if (duration !== null && duration !== undefined) {
                        transfers.push({
                            fromStop: fromStopId,
                            toStop: destStop.stop_id,
                            durationSeconds: Math.round(duration),
                        });
                    }
                });
            }
            catch (err) {
                console.error(`Gagal fetch OSRM buat stop ${fromStopId}:`, err);
            }
        }
        return transfers;
    }
};
exports.OsrmTableService = OsrmTableService;
exports.OsrmTableService = OsrmTableService = __decorate([
    (0, common_1.Injectable)()
], OsrmTableService);
