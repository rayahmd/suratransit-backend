"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GeocodingService = void 0;
const common_1 = require("@nestjs/common");
let GeocodingService = class GeocodingService {
    constructor() {
        this.NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
        // Bounding box Gerbangkertosusila, dipakai buat "viewbox" supaya hasil
        // pencarian diprioritaskan di area ini (bukan hard filter -- Nominatim
        // masih bisa balikin hasil di luar box kalau nggak ketemu apa-apa).
        this.VIEWBOX = '112.4,-6.95,112.95,-7.55'; // minlon,maxlat,maxlon,minlat
    }
    async geocode(query) {
        const params = new URLSearchParams({
            q: query,
            format: 'json',
            viewbox: this.VIEWBOX,
            bounded: '0', // 0 = prioritaskan tapi jangan exclude di luar box
            limit: '5',
            countrycodes: 'id',
        });
        const url = `${this.NOMINATIM_URL}?${params.toString()}`;
        const res = await fetch(url, {
            headers: {
                // WAJIB diisi sesuai kebijakan penggunaan Nominatim -- ganti dengan
                // identitas proyekmu, bukan browser default.
                'User-Agent': 'SuraTransit/1.0 (personal project, contact: rayaahmadsyarif@gmail.com)',
            },
        });
        if (!res.ok) {
            throw new Error(`Geocoding gagal: ${res.status} ${res.statusText}`);
        }
        const results = (await res.json());
        return results.map((r) => ({
            displayName: r.display_name,
            lat: parseFloat(r.lat),
            lon: parseFloat(r.lon),
        }));
    }
};
exports.GeocodingService = GeocodingService;
exports.GeocodingService = GeocodingService = __decorate([
    (0, common_1.Injectable)()
], GeocodingService);
