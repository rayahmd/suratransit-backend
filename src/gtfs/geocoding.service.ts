import { Injectable } from '@nestjs/common';

export interface GeocodedPlace {
    displayName: string;
    lat: number;
    lon: number;
}

@Injectable()
export class GeocodingService {
    private readonly NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

    // Bounding box Gerbangkertosusila, dipakai buat "viewbox" supaya hasil
    // pencarian diprioritaskan di area ini (bukan hard filter -- Nominatim
    // masih bisa balikin hasil di luar box kalau nggak ketemu apa-apa).
    private readonly VIEWBOX = '112.4,-6.95,112.95,-7.55'; // minlon,maxlat,maxlon,minlat

    async geocode(query: string): Promise<GeocodedPlace[]> {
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

        const results = (await res.json()) as any[];

        return results.map((r) => ({
            displayName: r.display_name,
            lat: parseFloat(r.lat),
            lon: parseFloat(r.lon),
        }));
    }
}