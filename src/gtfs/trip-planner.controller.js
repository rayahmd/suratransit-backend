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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TripPlannerController = void 0;
const common_1 = require("@nestjs/common");
const trip_planner_service_1 = require("./trip-planner.service");
let TripPlannerController = class TripPlannerController {
    constructor(tripPlanner) {
        this.tripPlanner = tripPlanner;
    }
    async plan(from, to, time) {
        if (!from)
            throw new common_1.BadRequestException('Parameter "from" wajib diisi');
        if (!to)
            throw new common_1.BadRequestException('Parameter "to" wajib diisi');
        if (!time)
            throw new common_1.BadRequestException('Parameter "time" wajib diisi, format HH:mm');
        return this.tripPlanner.planTrip(from, to, time);
    }
    getNearbyStops(lat, lon, limit) {
        if (!lat || !lon) {
            throw new common_1.BadRequestException('Parameter "lat" dan "lon" wajib diisi');
        }
        const latNum = parseFloat(lat);
        const lonNum = parseFloat(lon);
        if (isNaN(latNum) || isNaN(lonNum)) {
            throw new common_1.BadRequestException('lat dan lon wajib angka valid');
        }
        const limitNum = limit ? parseInt(limit, 10) : 5;
        return this.tripPlanner.getNearbyStops(latNum, lonNum, limitNum);
    }
    async geocode(query) {
        if (!query || query.trim().length < 2)
            return [];
        return this.tripPlanner.searchPlaces(query);
    }
};
exports.TripPlannerController = TripPlannerController;
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, common_1.Query)('from')),
    __param(1, (0, common_1.Query)('to')),
    __param(2, (0, common_1.Query)('time')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", Promise)
], TripPlannerController.prototype, "plan", null);
__decorate([
    (0, common_1.Get)('nearby-stops'),
    __param(0, (0, common_1.Query)('lat')),
    __param(1, (0, common_1.Query)('lon')),
    __param(2, (0, common_1.Query)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", void 0)
], TripPlannerController.prototype, "getNearbyStops", null);
__decorate([
    (0, common_1.Get)('geocode'),
    __param(0, (0, common_1.Query)('query')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], TripPlannerController.prototype, "geocode", null);
exports.TripPlannerController = TripPlannerController = __decorate([
    (0, common_1.Controller)('plan'),
    __metadata("design:paramtypes", [trip_planner_service_1.TripPlannerService])
], TripPlannerController);
