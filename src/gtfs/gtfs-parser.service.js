"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GtfsParserService = void 0;
const common_1 = require("@nestjs/common");
const adm_zip_1 = __importDefault(require("adm-zip"));
const sync_1 = require("csv-parse/sync");
let GtfsParserService = class GtfsParserService {
    parseZip(zipPath) {
        const zip = new adm_zip_1.default(zipPath);
        const readCsv = (filename) => {
            const entry = zip.getEntry(filename);
            if (!entry)
                return [];
            const content = entry.getData().toString('utf-8');
            return (0, sync_1.parse)(content, {
                columns: true,
                skip_empty_lines: true,
                cast: (value, context) => {
                    if (context.column === 'stop_lat' || context.column === 'stop_lon' ||
                        context.column === 'headway_secs' || context.column === 'stop_sequence' ||
                        context.column === 'shape_pt_lat' || context.column === 'shape_pt_lon' ||
                        context.column === 'shape_pt_sequence') {
                        return parseFloat(value);
                    }
                    return value;
                },
            });
        };
        return {
            stops: readCsv('stops.txt'),
            routes: readCsv('routes.txt'),
            trips: readCsv('trips.txt'),
            stopTimes: readCsv('stop_times.txt'),
            frequencies: readCsv('frequencies.txt'),
            shapes: readCsv('shapes.txt'),
        };
    }
};
exports.GtfsParserService = GtfsParserService;
exports.GtfsParserService = GtfsParserService = __decorate([
    (0, common_1.Injectable)()
], GtfsParserService);
